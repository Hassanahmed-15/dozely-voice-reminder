import { Store, dayKey, cacheGet, cacheSet } from "./store.js";
import { Auth } from "./auth.js";
import { $, $$, esc, icon, toast, fmt12, fmtHM, pad, isUrdu } from "./ui.js";
import { Orb } from "./orb.js";
import { Mic } from "./mic.js";
import { DozelyEar } from "./ear.js";
import { IntentModel, LocalBrain, TOOL_DECLARATIONS, makeTools, systemInstruction } from "./brain.js";
import { Ringer, alarmLines } from "./alarm.js";
import { to24 } from "./textparse.js";
import * as V from "./views.js";

const store = new Store();
const auth = new Auth(store);
const ringer = new Ringer();
const root = $("#root");
const app = {
  store, auth, ringer, ear: new DozelyEar(), intents: new IntentModel(),
  ai: { on: false }, local: null, live: null, liveMod: null, orbs: {}, view: null, active: null,
};
window.dozely = app; // handy for testing in the console

// ---------------------------------------------------------------- routing
const APP_ROUTES = { home: V.home, meds: V.meds, scan: V.scan, health: V.health, settings: V.settings };
function route() {
  const r = location.hash.replace(/^#\/?/, "").split("?")[0];
  const signed = auth.user || auth.guest;
  if (r && !APP_ROUTES[r] && r !== "signin" && r !== "signup") {
    const target = document.getElementById(r);
    if (target) { target.scrollIntoView({ behavior: "smooth" }); return; }
  }
  if (!r) { if (signed) return (location.hash = "#/home"); return render(V.landing(app)); }
  if (r === "signin" || r === "signup") { if (auth.user) return (location.hash = "#/home"); return render(V.authView(app, r)); }
  if (!APP_ROUTES[r]) return (location.hash = signed ? "#/home" : "#/");
  if (!signed) return (location.hash = "#/");
  const view = APP_ROUTES[r](app);
  root.innerHTML = V.shell(app, r, view.html);
  app.view = view;
  view.mount($("#view"));
  $$("[data-logout]").forEach((b) => (b.onclick = logout));
  window.scrollTo(0, 0);
}
function render(view) {
  app.view = view;
  root.innerHTML = view.html;
  view.mount(root);
  window.scrollTo(0, 0);
}
addEventListener("hashchange", route);
// Tapping the tab of the page you are already on starts that page fresh (e.g. a new scan).
document.addEventListener("click", (e) => {
  const a = e.target.closest('a[href^="#/"]');
  if (a && a.getAttribute("href") === location.hash && !e.defaultPrevented) { e.preventDefault(); route(); }
});
store.on(() => {
  const el = $("#view");
  if (el && app.view?.update) app.view.update(el);
  const low = store.lowStock().length, a = $('.nav a[href="#/meds"]');
  if (a) { a.querySelector(".count")?.remove(); if (low) a.insertAdjacentHTML("beforeend", `<span class="count">${low}</span>`); }
});
async function logout() {
  closeLive();
  await auth.logout();
  app.ai.on = false;
  location.hash = "#/";
}
app.onSignedIn = async () => { await checkAi(); refreshLocalNames(); };

// ---------------------------------------------------------------- theme, wake lock
app.applyTheme = () => {
  const t = store.settings.theme;
  if (t === "auto") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
};
let wakeLock = null;
app.toggleWake = async () => {
  try {
    if (wakeLock) { await wakeLock.release(); wakeLock = null; return toast("Screen can sleep again."); }
    wakeLock = await navigator.wakeLock.request("screen");
    toast("Screen will stay on while Dozely is open.");
  } catch { toast("This browser cannot keep the screen on."); }
};

// ---------------------------------------------------------------- assistant
const STATES = { idle: "Ready", listening: "Listening", thinking: "Thinking", speaking: "Speaking", alarm: "Medicine time" };
function setState(s) {
  Object.values(app.orbs).forEach((o) => o.setState(s));
  const el = $("#assist-state"), lv = $("#live-state");
  if (el) el.textContent = STATES[s] || s;
  if (lv) lv.textContent = s === "idle" ? "Listening" : STATES[s] || s;
}
const setLevel = (v) => Object.values(app.orbs).forEach((o) => o.setLevel(v));
function showUser(t) { for (const id of ["cap-you", "live-you"]) { const e = $(`#${id}`); if (e) e.textContent = t; } }
function showBot(t) { for (const id of ["cap-bot", "live-bot"]) { const e = $(`#${id}`); if (e) { e.textContent = t; e.classList.toggle("urdu", isUrdu(t)); } } }
let botBuf = "", botDone = true, userBuf = "", userFresh = true;
function streamBot(chunk) {
  if (chunk === null) { botDone = true; return; }
  if (botDone) { botBuf = ""; botDone = false; }
  botBuf += chunk;
  showBot(botBuf.trim());
}
function speakLocal(text, lang) {
  if (!("speechSynthesis" in window) || lang === "ru") return;
  const v = speechSynthesis.getVoices().find((x) => x.lang.toLowerCase().startsWith(lang === "ur" ? "ur" : "en"));
  if (!v) return;
  const u = new SpeechSynthesisUtterance(text);
  u.voice = v; u.lang = v.lang;
  u.onstart = () => setState("speaking"); u.onend = () => setState("idle");
  speechSynthesis.cancel(); speechSynthesis.speak(u);
}

app.mountAssistant = (el) => {
  app.orbs.home = new Orb($("#home-orb", el));
  $("#ask", el).onsubmit = (e) => {
    e.preventDefault();
    const t = $("#ask-in", el).value.trim();
    if (!t) return;
    $("#ask-in", el).value = "";
    showUser(t); think(t);
  };
  $$("[data-say]", el).forEach((b) => (b.onclick = () => { showUser(b.dataset.say); think(b.dataset.say); }));
  $("#mic", el).onclick = () => micToggle();
  $("#orb-btn", el).onclick = () => (app.live?.player.sources.size ? app.live.interrupt() : micToggle());
  $("#live-btn", el).onclick = () => openLive();
  setState("idle");
};

async function think(text, voice = null) {
  if (app.ai.on && app.live) {
    try {
      const a = app.active;
      const msg = voice
        ? `[Dozely model voice] Rough phonetic reading: "${voice.heard}". Detector guesses (can be wrong; trust the sounds if they disagree): medicine ${voice.tablet_found ? voice.tablet : `unsure, closest ${voice.tablet}`}; time ${voice.time_found ? `${voice.hour}:${pad(voice.minute)}, part of day ${voice.period}` : "none found"}.${a ? ` (An alarm is ringing for ${a.med.name}.)` : ""}`
        : a ? `${text}\n(An alarm is ringing now for ${a.med.name}.)` : text;
      await app.live.sendText(msg);
      return;
    } catch (e) {
      console.warn(e);
      toast(e.status === 401 ? "Please sign in again to use Gemini." : "Gemini is not reachable, using the on-device brain.");
    }
  }
  if (!app.local) return toast("Still loading, one moment…");
  setState("thinking");
  const res = app.local.handle(text, voice);
  setTimeout(() => {
    showBot(res.reply);
    setState("idle");
    if (res.confirm) {
      const t = res.confirm.time;
      const h24 = t ? to24(t.hour, t.period) : null;
      const times = t ? [`${pad(h24 ?? t.hour % 12)}:${pad(t.minute)}`] : [];
      V.medEditor(app, null, { name: res.confirm.name, times, ambiguous: t && h24 == null, source: voice ? "voice" : "text" });
    }
    speakLocal(res.reply, res.lang);
  }, 200);
}
app.think = think;

let recorder = null, busy = false;
async function micToggle(fromAlarm = false) {
  unlock();
  if (store.settings.ear === "gemini" && app.ai.on && !fromAlarm) return openLive();
  if (recorder) return finishRecording();
  if (busy) return;
  if (!app.ear.session) return toast("The speech model is still loading…");
  try {
    recorder = new Mic({ onLevel: setLevel });
    await recorder.start();
    recorder.fromAlarm = fromAlarm;
    $(fromAlarm ? "#a-mic" : "#mic")?.classList.add("rec");
    if (!fromAlarm) setState("listening");
    recorder.limit = setTimeout(finishRecording, 9000);
  } catch (e) { recorder = null; toast("Microphone not available: " + e.message); }
}
async function finishRecording() {
  const rec = recorder;
  if (!rec) return;
  recorder = null;
  clearTimeout(rec.limit);
  $("#mic")?.classList.remove("rec"); $("#a-mic")?.classList.remove("rec");
  const wav = await rec.stop();
  if (wav.length < 16000 * 0.4) { setState(app.active ? "alarm" : "idle"); return toast("Too short. Tap, speak, then tap again."); }
  busy = true; $("#mic")?.classList.add("busy");
  if (!rec.fromAlarm) setState("thinking");
  try {
    const u = await app.ear.understand(wav);
    showUser(`🎙 ${u.heard || "(nothing clear)"}`);
    if (rec.fromAlarm && !app.ai.on) {
      const { intent } = app.intents.predict(u.heard);
      if (intent === "snooze") snooze(10); else if (intent === "mark_taken") takeDose(); else toast("Didn't catch that. Tap Taken or Snooze.");
    } else await think(null, u);
  } catch (e) { toast("Could not understand the audio: " + e.message); setState("idle"); }
  finally { busy = false; $("#mic")?.classList.remove("busy"); }
}

// ---------------------------------------------------------------- Gemini Live
const tools = makeTools(store, { takeDose: (n) => takeDose(n), snooze: (m) => snooze(m), onAdded: (m) => app.onMedAdded(m) });
async function checkAi() {
  try {
    const h = await (await fetch("api/health", { cache: "no-store" })).json();
    app.ai.on = !!(h.ai && auth.user);
    if (app.ai.on && !app.live) {
      app.liveMod = await import("./live.js");
      app.live = new app.liveMod.LiveBrain({
        instruction: () => systemInstruction(store),
        tools: TOOL_DECLARATIONS,
        getVoice: () => store.settings.voice,
        getVocabulary: () => [...new Set([...store.meds.map((m) => m.name), ...(app.ear.assets ? app.ear.tabletNames.map((t) => t.latin) : [])])],
        onTool: async (name, args) => (tools[name] ? tools[name](args) : { ok: false, error: "unknown tool" }),
        onUserText: (t) => { if (userFresh) { userBuf = ""; userFresh = false; } userBuf += t; showUser(userBuf.trim()); },
        onBotText: (t) => { if (t === null) userFresh = true; streamBot(t); },
        onState: (s) => setState(app.active ? "alarm" : s),
        onLevel: setLevel,
        onClose: (reason, wasListening) => {
          if (liveOpen && wasListening) {
            // Google ends sessions every ~10 minutes. Reconnect quietly while Live is open.
            const now = Date.now();
            reconnects = reconnects.filter((t) => now - t < 60000);
            if (reconnects.length < 3) { reconnects.push(now); setTimeout(() => liveOpen && app.live.startListening().catch(() => closeLive("Live stopped: connection lost.")), 400); return; }
            closeLive("Live stopped" + (reason ? `: ${reason}` : "."));
          }
          $("#mic")?.classList.remove("rec");
          setState(app.active ? "alarm" : "idle");
        },
      });
    }
  } catch { app.ai.on = false; }
  return app.ai.on;
}

let liveOpen = false, reconnects = [];
async function openLive() {
  unlock();
  if (!auth.user) { toast("Sign in to talk hands-free with Gemini Live."); location.hash = "#/signin"; return; }
  if (!app.ai.on || !app.live) return toast("Gemini is not available right now.");
  if (liveOpen) return;
  liveOpen = true;
  app.live.player.prime(); // inside the tap, so phones allow sound
  const ov = document.createElement("div");
  ov.className = "live"; ov.id = "live";
  ov.innerHTML = `<div class="live-top"><span class="logo"><span class="logo-mark"><span></span></span>dozely</span><span class="badge">Gemini Live · اردو · English</span></div>
    <canvas id="live-orb"></canvas><div class="live-state" id="live-state">Connecting</div>
    <p class="live-you" id="live-you"></p><p class="live-bot" id="live-bot">Bolein… Speak naturally. I'm listening.</p>
    <div class="live-actions"><button class="btn lg end" id="live-end">${icon("x")} End</button></div>
    <div class="live-hint">Tap the orb to interrupt. Use headphones for the best experience.</div>`;
  document.body.append(ov);
  app.orbs.live = new Orb($("#live-orb", ov));
  $("#live-orb", ov).onclick = () => app.live.interrupt();
  $("#live-end", ov).onclick = () => closeLive();
  try { await app.live.startListening(); }
  catch (e) { closeLive("Could not start Live: " + e.message); }
}
async function closeLive(msg) {
  if (!liveOpen) return;
  liveOpen = false;
  try { await app.live?.stopListening(); } catch {}
  app.live?.close();
  delete app.orbs.live;
  $("#live")?.remove();
  setState(app.active ? "alarm" : "idle");
  if (msg) toast(msg);
}

// ---------------------------------------------------------------- doses & stock
app.takeKey = (key) => {
  const r = store.take(key);
  if (app.active && app.active.key === key) closeAlarm();
  app.afterTake(r);
  return r;
};
app.afterTake = (r) => {
  if (!r) return;
  if (r.stock === 0) notify(`Out of ${r.med.name}`, `You've used the last ${r.med.unit}. Buy more today.`);
  else if (r.last) notify(`Last dose of ${r.med.name}`, `Only ${r.stock} ${r.med.unit} left. Buy more today.`);
  else if (r.low) toast(`${r.med.name}: ${r.stock} left. Refill soon.`);
  else toast(`${r.med.name} marked as taken.`);
};
function takeDose(name) {
  const n = (name || "").toLowerCase();
  if (app.active && (!n || app.active.med.name.toLowerCase().includes(n))) return app.takeKey(app.active.key);
  const now = new Date(), mins = now.getHours() * 60 + now.getMinutes();
  const pool = store.doses().filter((d) => d.state !== "taken" && d.state !== "later" && (!n || d.med.name.toLowerCase().includes(n) || n.includes(d.med.name.toLowerCase())));
  const d = pool.filter((x) => x.h * 60 + x.m <= mins).pop() || pool[0];
  if (d) return app.takeKey(d.key);
  const prn = n && store.meds.find((m) => m.asNeeded && (m.name.toLowerCase().includes(n) || n.includes(m.name.toLowerCase())));
  if (prn) { const r = store.takeAsNeeded(prn.id); app.afterTake(r); return r; }
  return null;
}
function snooze(minutes = 10) {
  const now = new Date(), mins = now.getHours() * 60 + now.getMinutes();
  const d = app.active || store.doses().filter((x) => (x.state === "due" || x.state === "missed") && x.h * 60 + x.m <= mins).pop();
  if (!d) return null;
  store.setStatus(d.key, { state: "snoozed", until: Date.now() + minutes * 60000 });
  if (app.active) closeAlarm();
  return d;
}
function notify(title, body) {
  toast(`${title}. ${body}`, 6000);
  if ("Notification" in window && Notification.permission === "granted") { try { new Notification(title, { body, icon: "icon.svg" }); } catch {} }
}
function refillCheck() {
  const key = `dozely.refill.${dayKey()}`;
  try { if (localStorage.getItem(key)) return; } catch {}
  const low = store.lowStock();
  if (!low.length) return;
  notify("Time to refill", low.map((x) => `${x.med.name} (${x.out ? "out" : `${x.stock} left`})`).join(", "));
  try { localStorage.setItem(key, "1"); } catch {}
}

// ---------------------------------------------------------------- alarm voice + alarm
const voiceKey = (t) => `${store.settings.voice}|${t}`;
app.onMedAdded = (m) => { refreshLocalNames(); prepareAlarmVoice(m); return m; };
async function prepareAlarmVoice(m) {
  if (!app.ai.on || !app.liveMod || m.asNeeded) return;
  for (const line of alarmLines(m.name, store.settings.name, store.settings.alarmLang)) {
    if (await cacheGet(voiceKey(line.text))) continue;
    try { await cacheSet(voiceKey(line.text), (await app.liveMod.speakExactly(line.text, { voice: store.settings.voice })).buffer); }
    catch (e) { console.warn("alarm voice", e.message); }
  }
}

async function fireAlarm(d, test = false) {
  if (app.active) return;
  const m = d.med, st = store.stockInfo(m);
  const last = st.known && st.stock > 0 && st.stock <= m.doseQty, out = st.known && st.stock <= 0;
  app.active = { ...d, test };
  const lines = alarmLines(m.name, store.settings.name, store.settings.alarmLang, { last });
  const ov = document.createElement("div");
  ov.className = "alarm"; ov.id = "alarm"; ov.setAttribute("role", "alertdialog");
  ov.innerHTML = `<div class="alarm-waves"><i></i><i></i><i></i></div>
    <p class="alarm-k">Dawai ka waqt · Time for your medicine</p><h2>${esc(m.name)}</h2>
    <div class="dose-line">${fmtHM(d.time)} · ${m.doseQty} ${esc(m.unit)}${m.doseQty === 1 ? "" : "s"}${m.timing && m.timing !== "any" ? ` · ${esc(m.timing.replace("_", " "))}` : ""}</div>
    <p class="say ${lines[0].lang === "ur" ? "ur" : ""}">${esc(lines[0].text)}</p>
    ${last ? `<div class="last">${icon("cart")} Last dose left. Buy more today.</div>` : out ? `<div class="last">${icon("cart")} Out of stock. Buy more today.</div>` : ""}
    <div class="alarm-actions"><button class="btn taken" id="a-taken">${icon("check")} Le li · Taken</button><button class="btn snz" id="a-snooze">Snooze 10 min</button></div>
    <button class="alarm-mic" id="a-mic">${icon("mic")} Or just say it</button>`;
  document.body.append(ov);
  setState("alarm");
  document.title = `⏰ ${m.name} · Dozely`;
  $("#a-taken", ov).onclick = () => { if (test) { closeAlarm(); toast("Test alarm stopped."); } else app.takeKey(d.key); };
  $("#a-snooze", ov).onclick = () => { if (test) closeAlarm(); else { snooze(10); toast(`I'll remind you about ${m.name} in 10 minutes.`); } };
  $("#a-mic", ov).onclick = () => micToggle(true);
  const clips = [];
  for (const l of lines) { const b = await cacheGet(voiceKey(l.text)); clips.push({ ...l, pcm: b ? new Int16Array(b) : null }); }
  ringer.start(clips);
  if (!clips.some((c) => c.pcm) && app.ai.on && app.liveMod) {
    (async () => {
      const fresh = [];
      for (const l of lines) { try { fresh.push({ ...l, pcm: await app.liveMod.speakExactly(l.text, { voice: store.settings.voice }) }); } catch { fresh.push(l); } }
      if (app.active?.key === d.key && fresh.some((c) => c.pcm)) ringer.start(fresh);
    })();
  }
  if ("Notification" in window && Notification.permission === "granted") {
    try { new Notification(`Time for ${m.name}`, { body: lines[0].text, tag: d.key, requireInteraction: true, icon: "icon.svg" }); } catch {}
  }
  app.active.timer = setTimeout(() => {
    if (app.active?.key !== d.key) return;
    if (!test) store.setStatus(d.key, { state: "missed" });
    closeAlarm();
    showBot(`You missed ${m.name}. Say "I took it" if you have taken it.`);
  }, 3 * 60 * 1000);
}
function closeAlarm() {
  if (!app.active) return;
  clearTimeout(app.active.timer);
  ringer.stop();
  app.active = null;
  $("#alarm")?.remove();
  document.title = "Dozely Medicine Assistant";
  setState("idle");
}
app.fireAlarm = fireAlarm;
app.testAlarm = () => {
  unlock();
  const m = store.meds.find((x) => !x.asNeeded) || { id: "demo", name: "Panadol", doseQty: 1, unit: "tablet", timing: "after_food", stock: null };
  const now = new Date();
  fireAlarm({ key: `${m.id}@test`, med: m, time: `${pad(now.getHours())}:${pad(now.getMinutes())}` }, true);
};

let lastMinute = "";
setInterval(() => {
  const now = new Date(), minute = `${dayKey(now)} ${now.getHours()}:${now.getMinutes()}`;
  if (minute !== lastMinute) { lastMinute = minute; const el = $("#view"); if (el && app.view?.update && !$(".sheet-bg")) app.view.update(el); if (now.getMinutes() === 0) refillCheck(); }
  if (app.active || !(auth.user || auth.guest)) return;
  for (const d of store.doses(now)) {
    const exact = d.h === now.getHours() && d.m === now.getMinutes() && !store.status(d.key);
    const snoozeDue = store.status(d.key)?.state === "snoozed" && d.state === "due";
    if (exact || snoozeDue) { fireAlarm(d); break; }
  }
}, 1000);

// ---------------------------------------------------------------- boot
let unlocked = false;
function unlock() { if (!unlocked) unlocked = ringer.unlock(); }
addEventListener("pointerdown", unlock, { capture: true });

function refreshLocalNames() {
  if (!app.intents.j) return;
  app.local = new LocalBrain(store, app.intents, app.ear.tabletNames, { takeDose, snooze, onAdded: app.onMedAdded });
}

(async function boot() {
  app.applyTheme();
  await auth.check().catch(() => {});
  route();
  checkAi().then(() => { if (app.view?.update && $("#view")) route(); });
  try {
    await app.ear.load();
    await app.intents.load(app.ear.tabletNames);
    refreshLocalNames();
  } catch (e) { console.warn("model load", e); }
  setTimeout(refillCheck, 4000);
  if ("speechSynthesis" in window) speechSynthesis.getVoices();
})();
