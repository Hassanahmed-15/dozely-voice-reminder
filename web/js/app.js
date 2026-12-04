import { Orb } from "./orb.js";
import { Store, pad, fmt12, dayKey, cacheGet, cacheSet } from "./store.js";
import { Mic } from "./mic.js";
import { DozelyEar } from "./ear.js";
import { IntentModel, LocalBrain, TOOL_DECLARATIONS, makeTools, systemInstruction, detectLang } from "./brain.js";
import { Ringer, alarmLines } from "./alarm.js";
import { to24 } from "./textparse.js";
import { encodeWav } from "./audio.js";

const $ = (id) => document.getElementById(id);
const store = new Store();
const orb = new Orb($("orb"), $("orb-hit"));
const ringer = new Ringer();
const ear = new DozelyEar();
const intents = new IntentModel();
let local = null, live = null, liveMod = null, ai = { on: false, model: "" };
let busy = false, recorder = null, active = null, liveMode = false;
const STATE_TEXT = { idle: "Tap the orb or the mic to talk", listening: "Listening", thinking: "Thinking", speaking: "Speaking", alarm: "Medicine time" };

// ---------- small ui helpers ----------
function setState(s) {
  orb.setState(s);
  const el = $("state");
  el.textContent = liveMode && s !== "alarm" ? `Live · ${STATE_TEXT[s] === STATE_TEXT.idle ? "Listening" : STATE_TEXT[s]}` : STATE_TEXT[s] || s;
  el.classList.toggle("live", s !== "idle");
}
function toast(msg, ms = 3500) {
  const t = $("toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (t.hidden = true), ms);
}
const isUrduScript = (s) => /[؀-ۿ]/.test(s);
function showUser(text) { $("cap-user").textContent = text; $("suggest").hidden = true; }
function showBot(text) {
  const el = $("cap-bot");
  el.textContent = text;
  el.classList.toggle("urdu", isUrduScript(text));
}
let botBuf = "", botDone = true, userBuf = "", userFresh = true;
function streamBot(chunk) {
  if (chunk === null) { botDone = true; return; }
  if (botDone) { botBuf = ""; botDone = false; }
  botBuf += chunk;
  showBot(botBuf.trim());
}

function speakLocal(text, lang) {
  if (!("speechSynthesis" in window)) return;
  const want = lang === "ur" ? ["ur"] : lang === "en" ? ["en"] : [];
  const v = speechSynthesis.getVoices().find((x) => want.some((w) => x.lang.toLowerCase().startsWith(w)));
  if (!v) return; // Roman Urdu read by an English voice sounds wrong, so stay silent instead.
  const u = new SpeechSynthesisUtterance(text);
  u.voice = v; u.lang = v.lang; u.rate = 1;
  u.onstart = () => setState("speaking");
  u.onend = () => setState("idle");
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
}

// ---------- doses: taken / snooze ----------
function takeDose(name) {
  const today = store.today();
  let d = null;
  if (active && (!name || active.tablet.toLowerCase().includes(name.toLowerCase()))) d = active;
  else {
    const n = (name || "").toLowerCase();
    const pool = today.filter((x) => x.state !== "taken" && x.state !== "tomorrow" && (!n || x.tablet.toLowerCase().includes(n) || n.includes(x.tablet.toLowerCase())));
    const mins = new Date().getHours() * 60 + new Date().getMinutes();
    d = pool.filter((x) => x.h * 60 + x.m <= mins).pop() || pool[0] || null;
  }
  if (!d) return null;
  store.setStatus(d.id, { state: "taken", at: Date.now() });
  if (active && active.id === d.id) closeAlarm();
  return d;
}
function snooze(minutes = 10) {
  const today = store.today();
  const mins = new Date().getHours() * 60 + new Date().getMinutes();
  const d = active || today.filter((x) => (x.state === "due" || x.state === "missed") && x.h * 60 + x.m <= mins).pop();
  if (!d) return null;
  store.setStatus(d.id, { state: "snoozed", until: Date.now() + minutes * 60000 });
  if (active) closeAlarm();
  return d;
}
const hooks = { takeDose, snooze, onAdded: (r) => prepareAlarmVoice(r) };
const tools = makeTools(store, hooks);

// ---------- the brain ----------
async function think(text, voice = null) {
  if (ai.on && live) {
    try {
      const msg = voice
        ? `[Dozely model voice] Rough phonetic reading: "${voice.heard}". Detector guesses (they can be wrong; if they disagree with the sounds, trust the sounds): medicine ${voice.tablet_found ? voice.tablet : `unsure, closest ${voice.tablet}`}; time ${voice.time_found ? `${voice.hour}:${pad(voice.minute)}, part of day ${voice.period}` : "none found"}.${active ? ` (An alarm is ringing now for ${active.tablet}.)` : ""}`
        : active ? `${text}\n(An alarm is ringing now for ${active.tablet}.)` : text;
      await live.sendText(msg);
      return;
    } catch (e) {
      console.warn(e);
      toast("Gemini is not reachable, using the on-device brain.");
    }
  }
  setState("thinking");
  const res = local.handle(text, voice);
  setTimeout(() => {
    showBot(res.reply);
    if (res.confirm) showConfirm(res.confirm, voice);
    setState("idle");
    speakLocal(res.reply, res.lang === "ru" ? null : res.lang);
  }, 250);
}

$("ask").addEventListener("submit", (e) => {
  e.preventDefault();
  const text = $("text").value.trim();
  if (!text) return;
  $("text").value = "";
  unlock();
  showUser(text);
  think(text);
});
document.querySelectorAll("#suggest button").forEach((b) => b.addEventListener("click", () => { unlock(); showUser(b.textContent); think(b.textContent); }));

// ---------- microphone ----------
async function micToggle(fromAlarm = false) {
  unlock();
  if (store.settings.ear === "gemini" && ai.on && !fromAlarm) {
    if (live.listening) { await live.stopListening(); $("mic").classList.remove("rec"); return; }
    try { await live.startListening(); $("mic").classList.add("rec"); } catch (e) { toast("Microphone or Gemini not available: " + e.message); }
    return;
  }
  if (recorder) return finishRecording();
  if (busy) return;
  try {
    recorder = new Mic({ onLevel: (v) => orb.setLevel(v) });
    await recorder.start();
    (fromAlarm ? $("a-mic") : $("mic")).classList.add("rec");
    if (!fromAlarm) setState("listening");
    recorder.fromAlarm = fromAlarm;
    recorder.limit = setTimeout(finishRecording, 9000);
  } catch (e) {
    recorder = null;
    toast("Microphone not available: " + e.message);
  }
}

async function finishRecording() {
  const rec = recorder;
  if (!rec) return;
  recorder = null;
  clearTimeout(rec.limit);
  $("mic").classList.remove("rec"); $("a-mic").classList.remove("rec");
  const wav = await rec.stop();
  if (wav.length < 16000 * 0.4) { setState(active ? "alarm" : "idle"); return toast("That was too short. Tap, speak, then tap again."); }
  busy = true;
  $("mic").classList.add("busy");
  if (!rec.fromAlarm) setState("thinking");
  try {
    const u = await ear.understand(wav);
    u.wav = wav;
    showUser(`🎙 ${u.heard || "(nothing clear)"}`);
    if (rec.fromAlarm && !ai.on) {
      const { intent } = intents.predict(u.heard);
      if (intent === "snooze") snooze(10); else if (intent === "mark_taken") takeDose(); else toast("Didn't catch that. Tap Taken or Snooze.");
    } else {
      await think(null, u);
    }
    lastVoice = u;
  } catch (e) {
    toast("Could not understand the audio: " + e.message);
    setState("idle");
  } finally {
    busy = false;
    $("mic").classList.remove("busy");
  }
}
let lastVoice = null;
$("mic").addEventListener("click", () => micToggle());
$("orb-hit").addEventListener("click", () => micToggle());
$("a-mic").addEventListener("click", () => micToggle(true));

$("live").addEventListener("click", async () => {
  unlock();
  if (!ai.on) return toast("Live needs the Gemini brain. Ask the site owner to add a Gemini API key.");
  if (liveMode) {
    liveMode = false;
    $("live").setAttribute("aria-pressed", "false");
    await live.stopListening();
    live.close();
    setState("idle");
    return;
  }
  try {
    liveMode = true;
    $("live").setAttribute("aria-pressed", "true");
    await live.startListening();
    toast("Live conversation on. Just talk, Dozely answers. Tap Live again to stop.");
  } catch (e) {
    liveMode = false;
    $("live").setAttribute("aria-pressed", "false");
    toast("Could not start Live: " + e.message);
    setState("idle");
  }
});

// ---------- confirm card (used by the on-device brain) ----------
function showConfirm({ tablet, time }, voice) {
  $("confirm").hidden = false;
  $("c-tablet").value = tablet || "";
  $("ampm").hidden = true;
  $("c-time").value = "";
  if (time) {
    const h24 = to24(time.hour, time.period);
    if (h24 == null) { $("c-time").value = `${pad(time.hour % 12)}:${pad(time.minute)}`; $("ampm").hidden = false; }
    else $("c-time").value = `${pad(h24)}:${pad(time.minute)}`;
  }
  const dl = $("c-download");
  if (voice?.wav) { dl.href = URL.createObjectURL(encodeWav(voice.wav, 16000)); dl.download = `dozely_${Date.now()}.wav`; dl.hidden = false; } else dl.hidden = true;
  $("c-heard").textContent = voice ? `Sounds: “${voice.heard}”. Best tablet ${voice.tablet} (fit ${voice.tablet_fit.toFixed(2)}), best time ${voice.time_phrase} (fit ${voice.time_fit.toFixed(2)}). Fits near 0 are clean matches.` : "";
  $("c-heard").parentElement.hidden = !voice;
}
document.querySelectorAll("#ampm button").forEach((b) => b.addEventListener("click", () => {
  const [h, m] = $("c-time").value.split(":").map(Number);
  $("c-time").value = `${pad(b.dataset.ap === "pm" ? (h % 12) + 12 : h % 12)}:${pad(m)}`;
  $("ampm").hidden = true;
}));
$("c-cancel").addEventListener("click", () => ($("confirm").hidden = true));
$("c-save").addEventListener("click", () => {
  const tablet = $("c-tablet").value.trim(), time = $("c-time").value;
  if (!tablet) return toast("Please type the medicine name.");
  if (!time) return toast("Please set the time.");
  if (!$("ampm").hidden) return toast("Please choose AM or PM.");
  const [h, m] = time.split(":").map(Number);
  const r = store.add({ tablet, h, m });
  prepareAlarmVoice(r);
  $("confirm").hidden = true;
  showBot(`Saved. I'll remind you to take ${r.tablet} at ${fmt12(h, m)} every day.`);
});

// ---------- today panel ----------
const STATE_LABEL = { upcoming: "Upcoming", taken: "Taken", missed: "Missed", snoozed: "Snoozed", tomorrow: "Starts tomorrow", due: "Due now" };
function renderToday() {
  const now = new Date();
  const doses = store.today(now);
  const counted = doses.filter((d) => d.state !== "tomorrow");
  const taken = counted.filter((d) => d.state === "taken").length;
  $("ring-num").textContent = `${taken}/${counted.length}`;
  $("ring-fg").style.strokeDashoffset = 314.16 * (1 - (counted.length ? taken / counted.length : 0));
  const next = store.next(now);
  $("next-name").textContent = next ? next.tablet : "—";
  $("next-in").textContent = next ? `${fmt12(next.h, next.m)} · in ${next.inMin >= 60 ? `${Math.floor(next.inMin / 60)}h ${next.inMin % 60}m` : `${next.inMin} min`}` : "";
  $("today-mini").textContent = counted.length ? `${taken} of ${counted.length} taken${next ? ` · next ${next.tablet} ${fmt12(next.h, next.m)}` : ""}` : "No doses yet";
  $("empty").hidden = store.reminders.length > 0;
  $("timeline").innerHTML = doses.map((d) => {
    const nextUp = next && !next.tomorrow && next.id === d.id;
    const sub = d.state === "taken" ? `Taken at ${new Date(d.takenAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`
      : d.state === "snoozed" ? `Snoozed until ${new Date(d.until).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : STATE_LABEL[d.state];
    return `<li class="${d.state}${nextUp ? " next-up" : ""}"><span class="t">${fmt12(d.h, d.m)}</span><span class="dot"></span>
      <span class="name" dir="auto">${esc(d.tablet)}<span class="sub">${sub}${d.repeat === "once" ? " · once" : ""}</span></span>
      <button class="del" data-id="${d.id}" aria-label="Delete ${esc(d.tablet)}">✕</button></li>`;
  }).join("");
  $("timeline").querySelectorAll(".del").forEach((b) => b.addEventListener("click", () => store.remove(b.dataset.id)));
  const known = ear.assets ? ear.tabletNames.map((t) => t.latin) : [];
  $("tablet-list").innerHTML = [...new Set([...known, ...store.reminders.map((r) => r.tablet)])].map((n) => `<option value="${esc(n)}">`).join("");
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
store.on(renderToday);
$("today-handle").addEventListener("click", () => {
  const open = $("today").classList.toggle("open");
  $("today-handle").setAttribute("aria-expanded", String(open));
});

// ---------- alarms ----------
const voiceKey = (text) => `${store.settings.voice}|${text}`;
async function prepareAlarmVoice(r) {
  if (!ai.on || !liveMod) return;
  for (const line of alarmLines(r.tablet, store.settings.name, store.settings.alarmLang)) {
    if (await cacheGet(voiceKey(line.text))) continue;
    try {
      const pcm = await liveMod.speakExactly(line.text, { voice: store.settings.voice, accessCode: store.settings.accessCode });
      await cacheSet(voiceKey(line.text), pcm.buffer);
    } catch (e) { console.warn("alarm voice", e); }
  }
}

async function fireAlarm(d, test = false) {
  if (active) return;
  active = { ...d, test };
  $("alarm-name").textContent = d.tablet;
  $("alarm-time").textContent = fmt12(d.h, d.m);
  const lines = alarmLines(d.tablet, store.settings.name, store.settings.alarmLang);
  $("alarm-say").textContent = lines[0].text;
  $("alarm-say").classList.toggle("urdu", lines[0].lang === "ur");
  $("alarm").hidden = false;
  setState("alarm");
  document.title = `⏰ ${d.tablet} · Dozely`;
  const clips = [];
  for (const l of lines) {
    const buf = await cacheGet(voiceKey(l.text));
    clips.push({ ...l, pcm: buf ? new Int16Array(buf) : null });
  }
  ringer.start(clips);
  if (!clips.some((c) => c.pcm) && ai.on) prepareAlarmVoice(d).then(async () => {
    if (!active || active.id !== d.id) return;
    const fresh = [];
    for (const l of lines) { const b = await cacheGet(voiceKey(l.text)); fresh.push({ ...l, pcm: b ? new Int16Array(b) : null }); }
    if (fresh.some((c) => c.pcm)) ringer.start(fresh);
  });
  if ("Notification" in window && Notification.permission === "granted") {
    try { new Notification(`Time for ${d.tablet}`, { body: lines[0].text, tag: "dozely-" + d.id, requireInteraction: true, icon: "icon.svg" }); } catch {}
  }
  active.timeout = setTimeout(() => {
    if (!active || active.id !== d.id) return;
    if (!active.test) store.setStatus(d.id, { state: "missed" });
    closeAlarm();
    showBot(`You missed ${d.tablet}. Say "I took it" if you have taken it.`);
  }, 3 * 60 * 1000);
}
function closeAlarm() {
  if (!active) return;
  clearTimeout(active.timeout);
  ringer.stop();
  active = null;
  $("alarm").hidden = true;
  document.title = "Dozely Medicine Assistant";
  setState("idle");
}
$("a-taken").addEventListener("click", () => {
  if (!active) return;
  const name = active.tablet;
  if (active.test) closeAlarm(); else takeDose(name);
  showBot(`Shabash! ${name} marked as taken.`);
});
$("a-snooze").addEventListener("click", () => {
  if (!active) return;
  const name = active.tablet;
  if (active.test) closeAlarm(); else snooze(10);
  showBot(`Okay, I'll remind you about ${name} again in 10 minutes.`);
});

let lastMinute = "";
setInterval(() => {
  const now = new Date();
  $("clock").textContent = now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const minute = `${dayKey(now)} ${now.getHours()}:${now.getMinutes()}`;
  if (minute !== lastMinute) { lastMinute = minute; renderToday(); }
  if (active) return;
  for (const d of store.today(now)) {
    const exact = d.h === now.getHours() && d.m === now.getMinutes() && !store.status(d.id);
    const snoozeDue = d.state === "due";
    if (exact || snoozeDue) { fireAlarm(d); break; }
  }
}, 1000);

// ---------- settings ----------
function openSettings() {
  const s = store.settings;
  $("s-name").value = s.name;
  $("s-lang").value = s.lang;
  $("s-voice").value = s.voice;
  $("s-alarm").value = s.alarmLang;
  $("s-code").value = s.accessCode;
  document.querySelectorAll("#s-ear button").forEach((b) => b.classList.toggle("on", b.dataset.v === s.ear));
  $("settings").hidden = false;
}
$("open-settings").addEventListener("click", openSettings);
$("close-settings").addEventListener("click", () => ($("settings").hidden = true));
$("settings").addEventListener("click", (e) => { if (e.target === $("settings")) $("settings").hidden = true; });
const bindSetting = (id, key, after) => $(id).addEventListener("change", () => { store.settings[key] = $(id).value.trim(); store.saveSettings(); after?.(); });
bindSetting("s-name", "name", greet);
bindSetting("s-lang", "lang");
bindSetting("s-voice", "voice");
bindSetting("s-alarm", "alarmLang");
bindSetting("s-code", "accessCode", checkAi);
document.querySelectorAll("#s-ear button").forEach((b) => b.addEventListener("click", () => {
  if (b.dataset.v === "gemini" && !ai.on) return toast("Gemini is not set up on this site yet.");
  store.settings.ear = b.dataset.v;
  store.saveSettings();
  document.querySelectorAll("#s-ear button").forEach((x) => x.classList.toggle("on", x === b));
  chips();
}));
$("s-test").addEventListener("click", () => {
  unlock();
  $("settings").hidden = true;
  const d = store.today()[0] || { id: "test", tablet: "Panadol", h: new Date().getHours(), m: new Date().getMinutes() };
  fireAlarm(d, true);
});
$("s-notify").addEventListener("click", async () => {
  if (!("Notification" in window)) return toast("This browser has no notifications.");
  const p = await Notification.requestPermission();
  $("s-notify").textContent = p === "granted" ? "Notifications on" : "Notifications blocked";
});
let wakeLock = null;
$("s-wake").addEventListener("click", async () => {
  try {
    if (wakeLock) { await wakeLock.release(); wakeLock = null; $("s-wake").textContent = "Keep screen on"; return; }
    wakeLock = await navigator.wakeLock.request("screen");
    $("s-wake").textContent = "Screen stays on";
  } catch { toast("This browser cannot keep the screen on."); }
});
$("s-clear").addEventListener("click", () => {
  if (!confirm("Delete all reminders?")) return;
  [...store.reminders].forEach((r) => store.remove(r.id));
  toast("All reminders deleted.");
});

function greet() {
  const h = new Date().getHours();
  const part = h < 12 ? "Subah bakhair" : h < 17 ? "Assalam-o-alaikum" : "Shaam bakhair";
  $("greet").innerHTML = `${part}${store.settings.name ? `, <em>${esc(store.settings.name)}</em>` : ""}`;
}

function chips() {
  const earChip = $("chip-ear"), brainChip = $("chip-brain");
  const geminiEar = store.settings.ear === "gemini" && ai.on;
  earChip.querySelector("em").textContent = geminiEar ? "Gemini" : ear.session ? "Dozely model" : "loading…";
  earChip.className = "chip " + (geminiEar ? "ai" : ear.session ? "on" : "");
  brainChip.querySelector("em").textContent = ai.on ? "Gemini Live" : local ? "On-device" : "starting…";
  brainChip.className = "chip " + (ai.on ? "ai" : local ? "on" : "");
  $("live").disabled = !ai.on;
}

// ---------- start ----------
let unlocked = false;
function unlock() {
  if (unlocked) return;
  unlocked = ringer.unlock();
  if (unlocked) $("unlock").hidden = true;
}
addEventListener("pointerdown", unlock, { capture: true });

async function checkAi() {
  try {
    const h = await (await fetch("api/health", { cache: "no-store" })).json();
    $("s-code-wrap").hidden = !h.accessCode;
    if (!h.ai) throw new Error("not configured");
    if (!liveMod) liveMod = await import("./live.js");
    live = live || new liveMod.LiveBrain({
      getAccessCode: () => store.settings.accessCode,
      getVoice: () => store.settings.voice,
      getVocabulary: () => [...new Set([...store.reminders.map((r) => r.tablet), ...(ear.assets ? ear.tabletNames.map((t) => t.latin) : [])])],
      instruction: () => systemInstruction(store),
      tools: TOOL_DECLARATIONS,
      onTool: async (name, args) => (tools[name] ? tools[name](args) : { ok: false, error: "unknown tool" }),
      onUserText: (t) => { if (userFresh) { userBuf = ""; userFresh = false; } userBuf += t; showUser(userBuf.trim()); },
      onBotText: (t) => { if (t === null) userFresh = true; streamBot(t); },
      onState: (s) => setState(active ? "alarm" : s),
      onLevel: (v) => orb.setLevel(v),
      onClose: (reason) => {
        if (liveMode) { liveMode = false; $("live").setAttribute("aria-pressed", "false"); toast("Live conversation ended" + (reason ? `: ${reason}` : "")); }
        $("mic").classList.remove("rec");
        setState(active ? "alarm" : "idle");
      },
    });
    ai = { on: true, model: h.model };
  } catch {
    ai = { on: false };
  }
  chips();
}

(async function boot() {
  greet();
  renderToday();
  setState("idle");
  chips();
  checkAi();
  try {
    await ear.load();
    await intents.load(ear.tabletNames);
    local = new LocalBrain(store, intents, [...ear.tabletNames, ...store.reminders.map((r) => ({ latin: r.tablet, urdu: "" }))], hooks);
  } catch (e) {
    toast("The Dozely speech model could not load: " + e.message, 6000);
  }
  renderToday();
  chips();
  if ("speechSynthesis" in window) speechSynthesis.getVoices();
})();

// Test hook: lets automated checks fire an alarm or read the state.
window.dozely = { store, fireAlarm, think, get ai() { return ai; } };
