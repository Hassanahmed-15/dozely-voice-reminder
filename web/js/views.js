// Every screen of the app. Each view returns HTML and a mount() that wires it up.
import { $, $$, esc, icon, toast, sheet, confirmBox, fmt12, fmtHM, pad, initials, inText, ago, shrinkImage, isUrdu } from "./ui.js";
import { dayKey, bpClass, sugarClass } from "./store.js";
import { lineChart, sparkline, ring } from "./charts.js";
import { Orb } from "./orb.js";

const logo = (cls = "") => `<a class="logo ${cls}" href="#/"><span class="logo-mark"><span></span></span>dozely</a>`;
const greetWord = () => { const h = new Date().getHours(); return h < 5 ? "Good night" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"; };
const FORMS = ["tablet", "capsule", "syrup", "drops", "injection", "inhaler", "cream", "sachet", "other"];
const TIMING = { any: "Any time", after_food: "After food", before_food: "Before food", with_food: "With food", empty_stomach: "Empty stomach", bedtime: "At bedtime" };
const formIcon = (f) => (f === "syrup" || f === "drops" ? "drop" : f === "capsule" || f === "tablet" ? "pill" : "box");

/* =========================================================== landing */
export function landing(app) {
  const html = `<div class="landing">
  <div class="aurora"><i></i><i></i><i></i></div><div class="gridbg"></div>
  <nav class="lnav"><div class="lnav-in">${logo()}
    <div class="lnav-links"><a href="#features">Features</a><a href="#how">How it works</a><a href="#pakistan">Made for Pakistan</a><a href="#safety">Safety</a></div>
    <div class="row"><a class="btn ghost" href="#/signin">Sign in</a><a class="btn primary" href="#/signup">Get started</a></div></div></nav>
  <div class="wrap">
    <section class="hero">
      <div>
        <span class="eyebrow"><b>New</b> Scan a prescription, get it explained in Urdu</span>
        <h1>Never miss a dose. <span class="grad">Just say it.</span></h1>
        <p class="lead">Dozely is a voice assistant for your medicines. Speak in Urdu, Roman Urdu or English, snap your prescription, and it reminds you at the right time, out loud, every time.</p>
        <div class="row"><a class="btn primary lg" href="#/signup">${icon("spark")} Create free account</a><button class="btn lg" data-guest>Try without an account</button></div>
        <div class="trust"><span>${icon("shield")} Private by design</span><span>${icon("offline")} Works offline</span><span>${icon("globe")} اردو · English</span></div>
      </div>
      <div class="stage-mock" aria-hidden="true">
        <div class="float f1"><span class="fi" style="background:var(--brand-soft);color:var(--brand-2)">${icon("heart")}</span><div><b>BP 122/81</b><small>Normal · today 8:10 AM</small></div></div>
        <div class="float f2"><span class="fi" style="background:var(--amber-soft);color:var(--amber)">${icon("cart")}</span><div><b>Augmentin</b><small>3 left · refill tomorrow</small></div></div>
        <div class="float f3"><span class="fi" style="background:var(--red-soft);color:var(--red)">${icon("alert")}</span><div><b>Double-check</b><small>Panadol + Calpol: same medicine</small></div></div>
        <div class="phone"><div class="phone-in"><div class="phone-notch"></div>
          <div class="ph-top"><small>Good evening</small><h4>Hassan's medicines</h4></div>
          <div class="ph-orb"></div>
          <div class="ph-chat">
            <div class="bub me">Panadol raat 10 baje yaad dilana</div>
            <div class="bub bot">Theek hai! Panadol roz raat 10 baje. 🔔</div>
            <div class="bub me">BP 122 over 81</div>
            <div class="bub bot">Saved. That's in the normal range.</div>
          </div>
          <div class="ph-alarm"><small>10:00 PM · Dawai ka waqt</small><b>Panadol 500mg</b><small>آپ کی دوا کا وقت ہو گیا ہے</small></div>
        </div></div>
      </div>
    </section>
  </div>
  <div class="wrap logos" aria-hidden="true"><span>Urdu</span><span>·</span><span>Roman Urdu</span><span>·</span><span>English</span><span>·</span><span>1+0+1</span><span>·</span><span>BD · TDS · SOS</span></div>

  <section class="section" id="features"><div class="wrap">
    <div class="kicker">Everything in one place</div>
    <h2>A pharmacist, an alarm clock<br>and a health diary in your pocket.</h2>
    <div class="bento">
      <div class="tile t-a"><h3>Talk to it like a person</h3><p>“Dopahar do baje Augmentin yaad dilana.” Dozely understands Urdu, Roman Urdu and English, sets the reminder and answers out loud. Our own speech model runs on your phone.</p>
        <div class="art"><div class="wave">${Array.from({ length: 38 }, (_, i) => `<i style="height:${18 + Math.abs(Math.sin(i * 0.7)) * 42}px;animation-delay:${(i % 9) * 0.08}s"></i>`).join("")}</div></div></div>
      <div class="tile t-b"><h3>Alarm that speaks</h3><p>“آپ کی دوا کا وقت ہو گیا ہے.” A full-screen alarm in your language until you take it.</p><div class="art"><span class="badge bad">${icon("bell")} 10:00 PM · Panadol</span></div></div>
      <div class="tile t-c"><h3>Scan your prescription</h3><p>Reads the doctor's handwriting, explains each medicine simply and double-checks for mistakes.</p>
        <div class="art"><div class="mini-rx">Tab Augmentin 625 · 1+0+1 · 5d<br>Tab Calpol 500 · 1+1+1<br><span class="badge bad" style="font-family:var(--sans)">Same medicine as Panadol</span></div></div></div>
      <div class="tile t-d"><h3>Snap the box</h3><p>Point the camera at a strip or a box. Name, strength, pack size and directions are filled in for you.</p><div class="art"><span class="badge info">${icon("camera")} Panadol Extra · 20 tablets</span></div></div>
      <div class="tile t-e"><h3>Never run out</h3><p>Dozely counts your tablets and warns you before the last dose.</p>
        <div class="art list"><div><small class="muted">Metformin · 12 days</small><div class="stockbar"><i style="width:70%"></i></div></div><div><small class="muted">Augmentin · last 2</small><div class="stockbar out"><i style="width:12%"></i></div></div></div></div>
      <div class="tile t-f"><h3>BP & sugar diary</h3><p>Say “BP 130 over 85” or “sugar 140 fasting”. See trends and what is normal, in plain words.</p><div class="art">${sparkline([128, 131, 126, 134, 129, 124, 122, 125], "var(--violet)")}</div></div>
      <div class="tile t-g"><h3>Yours, everywhere</h3><p>Sign in to sync across phone and laptop. Health data is stored privately and never sold. Works offline too.</p><div class="art row"><span class="badge ok">${icon("shield")} Private</span><span class="badge violet">${icon("offline")} Offline ready</span></div></div>
    </div>
  </div></section>

  <section class="section" id="how"><div class="wrap">
    <div class="kicker">How it works</div><h2>Set up in under a minute.</h2>
    <div class="steps">
      <div class="step"><h3>Add your medicines</h3><p>Speak, type, snap the box or scan the prescription. Dozely fills in the times.</p></div>
      <div class="step"><h3>Get reminded, out loud</h3><p>At the exact minute, a chime and a voice in Urdu and English. Tap “Le li” when done.</p></div>
      <div class="step"><h3>Stay on track</h3><p>See today's progress, refill warnings and your BP and sugar trends at a glance.</p></div>
    </div>
  </div></section>

  <section class="section" id="pakistan"><div class="wrap pk">
    <div><div class="kicker">Made for Pakistan</div><h2>Understands how prescriptions are actually written.</h2>
      <p class="lead" style="margin-top:14px">Many patients leave the clinic or pharmacy unsure of what they were prescribed. Dozely reads the shorthand and explains it in simple Urdu and English.</p>
      <p class="ur" style="font-size:1.3rem;margin:0">دوا کا نام، کب لینی ہے، کتنے دن، سب آسان زبان میں</p></div>
    <div class="notation">
      <code>1+0+1</code><span>Morning and night</span><code>1+1+1</code><span>Three times a day</span><code>BD · TDS</code><span>Twice · three times daily</span>
      <code>SOS</code><span>Only when needed</span><code>x 5 days</code><span>Course length, reminders stop by themselves</span><code>Syp 2 tsp</code><span>Syrup, two teaspoons (10 ml)</span>
    </div>
  </div></section>

  <div class="wrap" id="safety"><div class="cta">
    <h2>Your health, on time.</h2>
    <p>Free to use. Dozely helps you remember and understand your medicines; it does not replace your doctor or pharmacist.</p>
    <a class="btn lg" href="#/signup">Create free account</a>
  </div></div>
  <footer class="foot"><div class="wrap"><span>© ${new Date().getFullYear()} Dozely · Built in Pakistan</span><span>In an emergency call Rescue 1122</span></div></footer>
</div>`;
  return { html, mount(el) { $("[data-guest]", el).onclick = () => { app.auth.setGuest(true); location.hash = "#/home"; }; } };
}

/* =========================================================== auth */
export function authView(app, mode = "signin") {
  const up = mode === "signup";
  const html = `<div class="auth">
  <div class="auth-art">${logo()}<canvas id="auth-orb"></canvas>
    <h2>${up ? "Your medicines,<br>remembered." : "Welcome back."}</h2>
    <p>Voice reminders in Urdu and English, prescription scanning, pill counts, BP and sugar, synced on all your devices.</p></div>
  <div class="auth-form"><form class="auth-card" novalidate>
    <h1>${up ? "Create your account" : "Sign in"}</h1>
    <div class="seg"><button type="button" class="${up ? "" : "on"}" data-go="signin">Sign in</button><button type="button" class="${up ? "on" : ""}" data-go="signup">Create account</button></div>
    ${up ? `<label class="field">Your name<input name="name" autocomplete="name" placeholder="e.g. Hassan Ahmed" required></label>` : ""}
    <label class="field">Email<input name="email" type="email" autocomplete="email" placeholder="you@example.com" required></label>
    <label class="field">Password ${up ? "<small>At least 8 characters</small>" : ""}<input name="password" type="password" autocomplete="${up ? "new-password" : "current-password"}" minlength="8" required></label>
    <div class="err" role="alert"></div>
    <button class="btn primary lg" type="submit">${up ? "Create account" : "Sign in"}</button>
    <div class="or">or</div>
    <button class="btn lg" type="button" data-guest>Continue without an account</button>
    <p class="muted" style="font-size:.8rem;margin:0">Without an account, data stays on this device and Gemini voice, scanning and sync are off.</p>
  </form></div></div>`;
  return {
    html,
    mount(el) {
      new Orb($("#auth-orb", el));
      $$("[data-go]", el).forEach((b) => (b.onclick = () => (location.hash = `#/${b.dataset.go}`)));
      $("[data-guest]", el).onclick = () => { app.auth.setGuest(true); location.hash = "#/home"; };
      const f = $("form", el);
      f.onsubmit = async (e) => {
        e.preventDefault();
        const d = Object.fromEntries(new FormData(f));
        const btn = $("button[type=submit]", f), err = $(".err", f);
        btn.disabled = true; err.textContent = "";
        try {
          if (up) await app.auth.signup(d.name, d.email, d.password); else await app.auth.login(d.email, d.password);
          await app.onSignedIn();
          location.hash = "#/home";
        } catch (ex) { err.textContent = ex.message; } finally { btn.disabled = false; }
      };
    },
  };
}

/* =========================================================== shell */
const NAV = [["home", "Home", "home"], ["meds", "Medicines", "pill"], ["scan", "Scan", "scan"], ["health", "Health", "heart"], ["settings", "Settings", "gear"]];
export function shell(app, route, inner) {
  const u = app.auth.user, name = app.store.settings.name || u?.name || "Guest";
  const low = app.store.lowStock().length;
  return `<div class="shell">
  <aside class="side">${logo()}
    <nav class="nav">${NAV.map(([r, l, i]) => `<a href="#/${r}" class="${route === r ? "on" : ""}">${icon(i)}${l}${r === "meds" && low ? `<span class="count">${low}</span>` : ""}</a>`).join("")}</nav>
    <div class="side-cta"><b>${app.ai.on ? "Gemini Live is on" : "On-device mode"}</b>${app.ai.on ? "Talk hands-free: press Live on Home." : u ? "Gemini is not configured on this site." : "Sign in for Gemini voice, scanning and sync."}</div>
    <div class="side-user"><span class="avatar">${esc(initials(name))}</span><div><b>${esc(name)}</b><small>${u ? esc(u.email) : "Not signed in"}</small></div>
      ${u ? `<button class="btn ghost icon sm" data-logout title="Sign out">${icon("logout")}</button>` : `<a class="btn sm" href="#/signin">Sign in</a>`}</div>
  </aside>
  <div class="main">
    <div class="mtop">${logo()}<div class="row"><a class="avatar" href="#/settings" aria-label="Settings">${esc(initials(name))}</a></div></div>
    <div id="view">${inner}</div>
  </div>
  <nav class="tabs">${NAV.map(([r, l, i]) => `<a href="#/${r}" class="${route === r ? "on" : ""} ${r === "scan" ? "fab" : ""}">${icon(i)}<span>${l}</span></a>`).join("")}</nav>
</div>`;
}

/* =========================================================== home */
export function home(app) {
  const s = app.store, name = s.settings.name || app.auth.user?.name || "";
  const html = `
  <div class="topbar"><div><h1>${greetWord()}${name ? `, ${esc(name.split(" ")[0])}` : ""}</h1><div class="sub">${new Date().toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" })}</div></div>
    <div class="row"><a class="btn" href="#/scan">${icon("scan")} Scan</a><button class="btn primary" data-add>${icon("plus")} Add medicine</button></div></div>
  <div id="h-banner"></div>
  <div class="cards">
    <section class="card assist c8">
      <div class="orb-wrap"><canvas id="home-orb"></canvas><button class="orb-btn" id="orb-btn" aria-label="Tap to talk"></button></div>
      <div>
        <div class="assist-state" id="assist-state">Ready</div>
        <p class="cap-you" id="cap-you"></p>
        <p class="cap-bot" id="cap-bot">How can I help with your medicines today?</p>
      </div>
      <div>
        <form class="ask" id="ask" autocomplete="off"><input id="ask-in" dir="auto" placeholder="Type or tap the mic: Urdu, Roman Urdu, English" aria-label="Message">
          <button class="mic" type="button" id="mic" aria-label="Speak">${icon("mic")}</button>
          <button class="livebtn" type="button" id="live-btn" title="Hands-free conversation">${icon("wave")}<span>Live</span></button></form>
        <div class="suggest">${["Panadol raat 10 baje yaad dilana", "BP 128 over 84", "Aaj kaunsi dawai hai?", "Sugar 110 fasting", "I bought 20 Panadol"].map((t) => `<button class="chip" data-say="${esc(t)}">${esc(t)}</button>`).join("")}</div>
      </div>
    </section>
    <section class="card c4" id="h-next"></section>
    <section class="card c7" id="h-today"></section>
    <div class="c5" style="display:grid;gap:18px;align-content:start"><section class="card" id="h-refill"></section><section class="card" id="h-vitals"></section></div>
  </div>`;
  return {
    html,
    mount(el) {
      app.mountAssistant(el);
      $("[data-add]", el).onclick = () => medEditor(app);
      this.update(el);
    },
    update(el) {
      const now = new Date(), doses = s.doses(now), next = s.next(now);
      const counted = doses.filter((d) => d.state !== "later"), taken = counted.filter((d) => d.state === "taken").length;
      const low = s.lowStock();
      const due = doses.filter((d) => d.state === "due");
      $("#h-banner", el).innerHTML = (!app.auth.user ? `<div class="banner info">${icon("info")} You're in on-device mode. Sign in to unlock Gemini voice, prescription scanning and sync.<a class="btn sm" href="#/signup">Create account</a></div>` : "")
        + (due.length ? `<div class="banner warn">${icon("bell")} ${esc(due.map((d) => d.med.name).join(", "))} ${due.length > 1 ? "are" : "is"} due now.<button class="btn sm" data-takeall>Mark taken</button></div>` : "")
        + low.filter((x) => x.out || x.last).map((x) => `<div class="banner bad">${icon("cart")} ${x.out ? `You're out of ${esc(x.med.name)}.` : `Last dose of ${esc(x.med.name)} left.`} Buy more today.<button class="btn sm" data-refill="${x.med.id}">I bought more</button></div>`).join("");
      $("#h-next", el).innerHTML = `<div class="card-h"><span class="ico v">${icon("clock")}</span><h3>Next dose</h3></div>` + (next
        ? `<div class="next-big">${fmtHM(next.time)}</div><p style="margin:6px 0 2px;font-weight:700;font-size:1.05rem">${esc(next.med.name)} <span class="muted" style="font-weight:600">· ${next.med.doseQty} ${esc(next.med.unit)}</span></p>
           <span class="badge ${next.inMin < 30 ? "warn" : "ok"}">${next.tomorrow ? "Tomorrow, " : ""}${inText(next.inMin)}</span>
           <div class="grid2" style="margin-top:18px"><div><small class="muted">Medicines</small><div class="next-big" style="font-size:1.5rem">${s.meds.length}</div></div><div><small class="muted">Taken today</small><div class="next-big" style="font-size:1.5rem">${taken}/${counted.length}</div></div></div>`
        : `<div class="empty-state"><span class="ico g">${icon("pill")}</span>No reminders yet.<br>Try “Panadol raat 10 baje”.</div>`);
      $("#h-today", el).innerHTML = `<div class="card-h"><span class="ico g">${icon("check")}</span><h3>Today</h3><a href="#/meds" class="btn ghost sm">All medicines ${icon("chevron")}</a></div>` + (doses.length
        ? `<div class="ring-row"><div class="ring-num">${ring(counted.length ? taken / counted.length : 0)}<b>${counted.length ? Math.round((100 * taken) / counted.length) : 0}%</b></div><div><b style="font-size:1.05rem">${taken} of ${counted.length} doses taken</b><br><small class="muted">${doses.filter((d) => d.state === "missed").length ? `${doses.filter((d) => d.state === "missed").length} missed · ` : ""}tap the circle when you take one</small></div></div>
           <ul class="doses">${doses.map((d) => doseRow(d, next)).join("")}</ul>`
        : `<div class="empty-state"><span class="ico g">${icon("clock")}</span>Your schedule for today will appear here.</div>`);
      $("#h-refill", el).innerHTML = `<div class="card-h"><span class="ico a">${icon("cart")}</span><h3>Pill stock</h3></div>` + stockList(s);
      const bp = s.vitals("bp", 30), sg = s.vitals("sugar", 30), lb = bp.at(-1), ls = sg.at(-1);
      $("#h-vitals", el).innerHTML = `<div class="card-h"><span class="ico r">${icon("heart")}</span><h3>Vitals</h3><a class="btn ghost sm" href="#/health">Log ${icon("chevron")}</a></div>
        <div class="grid2"><div><small class="muted">Blood pressure</small><div class="vital"><span class="big">${lb ? `${lb.sys}/${lb.dia}` : "—"}</span></div>${lb ? `<span class="badge ${bpClass(lb.sys, lb.dia).tone}">${bpClass(lb.sys, lb.dia).label}</span>` : `<small class="muted">No reading</small>`}${sparkline(bp.map((v) => v.sys), "var(--violet)")}</div>
        <div><small class="muted">Sugar</small><div class="vital"><span class="big">${ls ? ls.value : "—"}</span><span class="unit">${ls ? "mg/dL" : ""}</span></div>${ls ? `<span class="badge ${sugarClass(ls.value, ls.context).tone}">${sugarClass(ls.value, ls.context).label}</span>` : `<small class="muted">No reading</small>`}${sparkline(sg.map((v) => v.value), "var(--amber)")}</div></div>`;
      wireDoseButtons(app, el);
      $("[data-takeall]", el)?.addEventListener("click", () => due.forEach((d) => app.takeKey(d.key)));
      $$("[data-refill]", el).forEach((b) => (b.onclick = () => refillSheet(app, b.dataset.refill)));
    },
  };
}

function doseRow(d, next) {
  const isNext = next && !next.tomorrow && next.key === d.key;
  const sub = d.state === "taken" ? `Taken ${new Date(d.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : d.state === "snoozed" ? `Snoozed until ${new Date(d.until).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : d.state === "missed" ? "Missed" : d.state === "due" ? "Due now" : d.state === "later" ? "Starts tomorrow" : TIMING[d.med.timing] || "";
  return `<li class="dose ${d.state} ${isNext ? "next" : ""}"><span class="t">${fmtHM(d.time)}<small>${d.med.doseQty} ${esc(d.med.unit)}</small></span>
    <span class="n"><b>${esc(d.med.name)} ${d.med.strength ? `<span class="muted" style="font-weight:600">${esc(d.med.strength)}</span>` : ""}</b><small>${sub}</small></span>
    <button class="take" data-take="${esc(d.key)}" aria-label="${d.state === "taken" ? "Undo" : "Mark taken"}">${icon("check")}</button></li>`;
}
function wireDoseButtons(app, el) {
  $$("[data-take]", el).forEach((b) => (b.onclick = () => {
    const key = b.dataset.take;
    if (app.store.status(key)?.state === "taken") app.store.untake(key); else app.takeKey(key);
  }));
}
function stockList(s) {
  const tracked = s.meds.map((m) => ({ m, ...s.stockInfo(m) })).filter((x) => x.known);
  if (!tracked.length) return `<p class="muted" style="margin:0;font-size:.9rem">Add how many tablets you have to get refill warnings before you run out.</p>`;
  return `<div class="list">${tracked.sort((a, b) => (a.daysLeft ?? 99) - (b.daysLeft ?? 99)).slice(0, 4).map((x) => {
    const pct = x.perDay ? Math.min(100, (x.daysLeft / 30) * 100) : Math.min(100, x.stock * 5);
    return `<div><div class="row" style="justify-content:space-between"><b style="font-size:.9rem">${esc(x.m.name)}</b><small class="${x.low ? "" : "muted"}" style="${x.low ? "color:var(--amber);font-weight:700" : ""}">${x.out ? "Out" : `${x.stock} left${x.daysLeft != null ? ` · ${Math.floor(x.daysLeft)} days` : ""}`}</small></div>
      <div class="stockbar ${x.out ? "out" : x.low ? "low" : ""}"><i style="width:${Math.max(4, pct)}%"></i></div></div>`;
  }).join("")}</div>`;
}

/* =========================================================== medicines */
export function meds(app) {
  const s = app.store;
  const html = `<div class="topbar"><div><h1>Medicines</h1><div class="sub">${s.meds.length} active</div></div>
    <div class="row"><a class="btn" href="#/scan">${icon("camera")} Scan</a><button class="btn primary" data-add>${icon("plus")} Add</button></div></div>
    <div id="m-list"></div>
    <h2 style="font-size:1.2rem;margin:34px 0 14px">Scanned prescriptions</h2><div id="m-rx"></div>`;
  return {
    html,
    mount(el) { $("[data-add]", el).onclick = () => medEditor(app); this.update(el); },
    update(el) {
      const list = s.meds;
      $("#m-list", el).innerHTML = list.length ? `<div class="meds">${list.map((m) => medCard(s, m)).join("")}</div>`
        : `<div class="card empty-state"><span class="ico g">${icon("pill")}</span><b style="color:var(--ink)">No medicines yet</b><br>Add one by voice on Home, type it, or scan a box or prescription.<div class="row" style="justify-content:center;margin-top:14px"><button class="btn primary" data-add2>${icon("plus")} Add medicine</button><a class="btn" href="#/scan">${icon("scan")} Scan</a></div></div>`;
      $("[data-add2]", el)?.addEventListener("click", () => medEditor(app));
      $$("[data-edit]", el).forEach((b) => (b.onclick = () => medEditor(app, s.med(b.dataset.edit))));
      $$("[data-del]", el).forEach((b) => (b.onclick = async () => { if (await confirmBox(`Delete ${s.med(b.dataset.del).name} and its reminders?`)) s.removeMed(b.dataset.del); }));
      $$("[data-refill]", el).forEach((b) => (b.onclick = () => refillSheet(app, b.dataset.refill)));
      $$("[data-prn]", el).forEach((b) => (b.onclick = () => { const r = s.takeAsNeeded(b.dataset.prn); app.afterTake(r); }));
      $("#m-rx", el).innerHTML = s.rx.length ? `<div class="list">${s.rx.map((r) => `<div class="card li" style="padding:14px">${r.thumb ? `<img src="${r.thumb}" alt="" style="width:56px;height:56px;object-fit:cover;border-radius:12px">` : `<span class="ico b">${icon("doc")}</span>`}
        <div><b>${esc(r.doctor || "Prescription")}${r.diagnosis ? ` · ${esc(r.diagnosis)}` : ""}</b><small>${ago(r.at)} · ${r.meds?.length || 0} medicines${r.checks?.some((c) => c.level === "danger") ? ` · <span style="color:var(--red);font-weight:700">safety warning</span>` : ""}</small></div>
        <button class="btn sm" data-rx="${r.id}">View</button></div>`).join("")}</div>` : `<p class="muted">Scanned prescriptions will be kept here with their explanation.</p>`;
      $$("[data-rx]", el).forEach((b) => (b.onclick = () => rxDetail(s.rx.find((r) => r.id === b.dataset.rx))));
    },
  };
}
function medCard(s, m) {
  const st = s.stockInfo(m), c = s.courseDay(m);
  const doses = s.doses().filter((d) => d.med.id === m.id);
  return `<article class="card med">
    <div class="med-top"><span class="ico ${m.asNeeded ? "v" : "g"}">${icon(formIcon(m.form))}</span>
      <div><h3>${esc(m.name)} ${m.strength ? `<span class="muted" style="font-weight:500;font-size:.9rem">${esc(m.strength)}</span>` : ""}</h3>
      <small>${m.doseQty} ${esc(m.unit)}${m.asNeeded ? " · only when needed" : ` · ${m.times.length}× a day`}${TIMING[m.timing] && m.timing !== "any" ? ` · ${TIMING[m.timing].toLowerCase()}` : ""}</small></div>
      <div class="menu row" style="gap:2px"><button class="btn ghost icon sm" data-edit="${m.id}" aria-label="Edit">${icon("edit")}</button><button class="btn ghost icon sm" data-del="${m.id}" aria-label="Delete">${icon("trash")}</button></div></div>
    ${m.asNeeded ? `<div class="row"><span class="badge violet">As needed</span><small class="muted">${s.takenAsNeededToday(m.id)} taken today</small></div>`
      : `<div class="times">${m.times.map((t) => { const d = doses.find((x) => x.time === t); return `<span class="badge ${d?.state === "taken" ? "ok" : d?.state === "missed" ? "bad" : ""}">${icon("clock")} ${fmtHM(t)}</span>`; }).join("")}</div>`}
    ${m.forWhat?.en || m.how?.en ? `<div class="how">${esc(m.how?.en || m.forWhat?.en)}${m.how?.ur || m.forWhat?.ur ? `<span class="ur">${esc(m.how?.ur || m.forWhat?.ur)}</span>` : ""}</div>` : ""}
    ${c ? `<div><div class="row" style="justify-content:space-between"><small class="muted">Course</small><small><b>Day ${Math.min(c.day, c.of)}</b> of ${c.of}</small></div><div class="stockbar"><i style="width:${Math.min(100, (c.day / c.of) * 100)}%;background:var(--violet)"></i></div></div>` : ""}
    ${st.known ? `<div><div class="row" style="justify-content:space-between"><small class="muted">In stock</small><small style="${st.low ? "color:var(--amber);font-weight:700" : ""}">${st.out ? "Out of stock" : `${st.stock} ${esc(m.unit)}${st.stock === 1 ? "" : "s"}${st.daysLeft != null ? ` · ${Math.floor(st.daysLeft)} days` : ""}`}</small></div><div class="stockbar ${st.out ? "out" : st.low ? "low" : ""}"><i style="width:${Math.max(4, st.daysLeft != null ? Math.min(100, (st.daysLeft / 30) * 100) : Math.min(100, st.stock * 5))}%"></i></div></div>` : ""}
    <div class="med-foot">${m.asNeeded ? `<button class="btn sm primary" data-prn="${m.id}">${icon("check")} Took one now</button>` : ""}<button class="btn sm" data-refill="${m.id}">${icon("cart")} ${st.known ? "Refill" : "Track stock"}</button>${m.source === "prescription" ? `<span class="badge info">From prescription</span>` : m.source === "box" ? `<span class="badge info">From photo</span>` : ""}</div>
  </article>`;
}

export function medEditor(app, med = null, prefill = {}) {
  const m = med || { name: prefill.name || "", strength: "", form: "tablet", doseQty: 1, unit: "tablet", times: prefill.times || [], asNeeded: false, timing: "any", durationDays: null, stock: null, notes: "" };
  const names = app.ear.assets ? app.ear.tabletNames.map((t) => t.latin) : [];
  const body = `<form class="set-group" id="med-form">
    <div class="grid2"><label class="field">Medicine name<input name="name" list="med-names" value="${esc(m.name)}" required placeholder="e.g. Panadol"></label>
      <label class="field">Strength <small>optional</small><input name="strength" value="${esc(m.strength)}" placeholder="500 mg"></label></div>
    <datalist id="med-names">${names.map((n) => `<option value="${esc(n)}">`).join("")}</datalist>
    <div class="grid3"><label class="field">Form<select name="form">${FORMS.map((f) => `<option ${f === m.form ? "selected" : ""}>${f}</option>`).join("")}</select></label>
      <label class="field">Each dose<input name="doseQty" type="number" min="0.25" step="0.25" value="${m.doseQty}"></label>
      <label class="field">Unit<select name="unit">${["tablet", "capsule", "tsp", "ml", "drop", "puff", "sachet", "injection"].map((u) => `<option ${u === m.unit ? "selected" : ""}>${u}</option>`).join("")}</select></label></div>
    <div class="field">When to take it
      <div class="row"><label class="chip"><input type="checkbox" name="asNeeded" ${m.asNeeded ? "checked" : ""}> Only when needed (SOS)</label></div>
      <div id="times" class="row"></div>
      <div class="row"><button type="button" class="chip" data-addtime>${icon("plus")} Add time</button>${[["Morning", ["09:00"]], ["Night", ["21:00"]], ["1+0+1", ["09:00", "21:00"]], ["1+1+1", ["09:00", "14:00", "21:00"]]].map(([l, ts]) => `<button type="button" class="chip" data-preset='${JSON.stringify(ts)}'>${l}</button>`).join("")}</div>
      <div id="ampm-hint"></div>
    </div>
    <div class="grid3"><label class="field">Food<select name="timing">${Object.entries(TIMING).map(([k, v]) => `<option value="${k}" ${k === m.timing ? "selected" : ""}>${v}</option>`).join("")}</select></label>
      <label class="field">For how many days <small>blank = ongoing</small><input name="durationDays" type="number" min="1" value="${m.durationDays ?? ""}"></label>
      <label class="field">Tablets you have <small>for refill alerts</small><input name="stock" type="number" min="0" step="0.5" value="${m.stock ?? ""}"></label></div>
    <label class="field">Notes <small>optional</small><input name="notes" value="${esc(m.notes)}"></label>
    <div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">${icon("check")} ${med ? "Save changes" : "Add medicine"}</button></div>
  </form>`;
  sheet(med ? `Edit ${m.name}` : "Add a medicine", body, {
    wide: true,
    onMount(el, close) {
      let times = [...m.times];
      const box = $("#times", el);
      const draw = () => {
        box.innerHTML = times.map((t, i) => `<span class="chip"><input type="time" value="${t}" data-i="${i}" style="border:0;background:none;width:auto;height:26px;padding:0"><button type="button" class="btn ghost icon sm" data-rm="${i}" style="width:24px;height:24px" aria-label="Remove">${icon("x")}</button></span>`).join("") || `<small class="muted">No times yet</small>`;
        $$("[data-i]", box).forEach((x) => (x.onchange = () => (times[+x.dataset.i] = x.value)));
        $$("[data-rm]", box).forEach((x) => (x.onclick = () => { times.splice(+x.dataset.rm, 1); draw(); }));
      };
      draw();
      if (prefill.ambiguous) {
        $("#ampm-hint", el).innerHTML = `<div class="banner warn" style="margin:6px 0 0">${icon("info")} Morning or evening?<button type="button" class="btn sm" data-ap="am">AM</button><button type="button" class="btn sm" data-ap="pm" style="margin-left:6px">PM</button></div>`;
        $$("[data-ap]", el).forEach((b) => (b.onclick = () => { times = times.map((t) => { let [h, mm] = t.split(":").map(Number); h = h % 12 + (b.dataset.ap === "pm" ? 12 : 0); return `${pad(h)}:${pad(mm)}`; }); draw(); $("#ampm-hint", el).innerHTML = ""; }));
      }
      $("[data-addtime]", el).onclick = () => { times.push("09:00"); draw(); };
      $$("[data-preset]", el).forEach((b) => (b.onclick = () => { times = JSON.parse(b.dataset.preset); draw(); }));
      $("#med-form", el).onsubmit = (e) => {
        e.preventDefault();
        const d = Object.fromEntries(new FormData(e.target));
        if (!d.name.trim()) return toast("Please enter the medicine name.");
        const asNeeded = !!d.asNeeded;
        if (!asNeeded && !times.length) return toast("Add at least one time, or choose 'only when needed'.");
        const patch = { name: d.name.trim(), strength: d.strength, form: d.form, doseQty: Number(d.doseQty) || 1, unit: d.unit, times: asNeeded ? [] : times, asNeeded, timing: d.timing,
          durationDays: d.durationDays ? Number(d.durationDays) : null, stock: d.stock === "" ? null : Number(d.stock), notes: d.notes };
        if (med) app.store.updateMed(med.id, patch); else app.onMedAdded(app.store.addMed({ ...patch, source: prefill.source || "manual" }));
        close();
        toast(med ? "Saved." : `${patch.name} added.`);
      };
    },
  });
}

function refillSheet(app, id) {
  const m = app.store.med(id);
  sheet(`Stock: ${m.name}`, `<p class="muted" style="margin:0">${m.stock != null ? `You have ${m.stock} ${m.unit}s now.` : "Stock is not tracked yet."}</p>
    <div class="grid2"><label class="field">I bought<input name="add" type="number" min="0" placeholder="e.g. 20"></label><label class="field">Or set exact count<input name="set" type="number" min="0"></label></div>
    <div class="row" style="justify-content:flex-end"><button class="btn primary" data-save>${icon("check")} Update</button></div>`, {
    onMount(el, close) {
      $("[data-save]", el).onclick = () => {
        const add = $("[name=add]", el).value, set = $("[name=set]", el).value;
        if (set !== "") app.store.refill(id, Number(set), "set"); else if (add !== "") app.store.refill(id, Number(add)); else return toast("Enter a number.");
        close(); toast(`${m.name}: ${app.store.med(id).stock} in stock.`);
      };
    },
  });
}

function rxDetail(r) {
  sheet(r.doctor || "Prescription", `${r.thumb ? `<img src="${r.thumb}" alt="" style="max-width:120px;border-radius:12px">` : ""}
    <p style="margin:0">${esc(r.summary?.en || "")}</p><p class="ur" style="margin:0">${esc(r.summary?.ur || "")}</p>
    ${(r.checks || []).map(checkHtml).join("")}
    <p class="muted" style="margin:0;font-size:.85rem">${(r.meds || []).map(esc).join(" · ")}</p>`, { wide: true });
}
// Our own fixed safety rule, independent of which AI model answered: two medicines with the same
// active ingredient are always shown as a danger (e.g. Panadol + Calpol are both paracetamol).
const KNOWN = { panadol: "paracetamol", calpol: "paracetamol", "panadol extra": "paracetamol", febrol: "paracetamol", paramol: "paracetamol", tylenol: "paracetamol", disprol: "paracetamol",
  brufen: "ibuprofen", advil: "ibuprofen", nurofen: "ibuprofen", disprin: "aspirin", loprin: "aspirin", ponstan: "mefenamic acid", augmentin: "amoxicillin", amoxil: "amoxicillin", risek: "omeprazole", omeprazole: "omeprazole", glucophage: "metformin", metformin: "metformin" };
function ingredients(m) {
  const g = `${m.generic || ""}+${KNOWN[(m.name || "").toLowerCase()] || ""}`.toLowerCase();
  return new Set(g.split(/[+,/&]|\band\b|\bwith\b/).map((x) => x.replace(/\(.*?\)|[0-9.]+\s*(mg|mcg|g|ml)\b/g, "").replace(/\b(acid|tablets?|caps?|syrup)\b/g, (w) => (w === "acid" ? w : "")).replace(/\s+/g, " ").trim()).filter((x) => x.length > 3));
}
export function duplicateChecks(found, existing, checks) {
  const all = [...found.map((m) => ({ ...m, mine: false })), ...existing.map((m) => ({ name: m.name, generic: m.generic, mine: true }))];
  const out = checks.map((c) => ({ ...c }));
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const a = all[i], b = all[j];
    if (a.mine && b.mine) continue;
    if (a.name.toLowerCase() === b.name.toLowerCase()) continue;
    const same = [...ingredients(a)].find((x) => [...ingredients(b)].some((y) => y.includes(x) || x.includes(y)));
    if (!same) continue;
    const hit = out.find((c) => c.en.toLowerCase().includes(a.name.toLowerCase().split(" ")[0]) && c.en.toLowerCase().includes(b.name.toLowerCase().split(" ")[0]));
    if (hit) hit.level = "danger";
    else out.unshift({ level: "danger", en: `${a.name} and ${b.name}${b.mine ? " (which you already take)" : ""} contain the same medicine (${same}). Taking both can be an overdose. Ask your doctor or pharmacist which one to take.`, ur: `${a.name} اور ${b.name} میں ایک ہی دوا (${same}) ہے۔ دونوں لینے سے دوا زیادہ ہو سکتی ہے۔ ڈاکٹر یا فارماسسٹ سے پوچھیں کہ کون سی لینی ہے۔` });
  }
  return out.sort((x, y) => ["danger", "warning", "info"].indexOf(x.level) - ["danger", "warning", "info"].indexOf(y.level));
}
const checkHtml = (c) => `<div class="check ${c.level}">${icon(c.level === "info" ? "info" : "alert")}<div>${esc(c.en)}<span class="ur">${esc(c.ur || "")}</span></div></div>`;

/* =========================================================== health */
export function health(app) {
  const s = app.store;
  let kind = sessionStorage.getItem("dz.vk") || "bp";
  const html = `<div class="topbar"><div><h1>Health</h1><div class="sub">Blood pressure and sugar diary</div></div>
    <div class="row"><div class="seg" id="vk"><button data-k="bp">Blood pressure</button><button data-k="sugar">Sugar</button></div></div></div>
    <div class="cards"><section class="card c4" id="v-form"></section><section class="card c8" id="v-chart"></section><section class="card c12" id="v-list"></section></div>`;
  return {
    html,
    mount(el) {
      $$("#vk button", el).forEach((b) => (b.onclick = () => { kind = b.dataset.k; sessionStorage.setItem("dz.vk", kind); this.update(el, true); }));
      this.update(el, true);
    },
    update(el, formToo = false) {
      $$("#vk button", el).forEach((b) => b.classList.toggle("on", b.dataset.k === kind));
      if (formToo) {
        $("#v-form", el).innerHTML = kind === "bp"
          ? `<div class="card-h"><span class="ico r">${icon("heart")}</span><h3>Log blood pressure</h3></div><form class="set-group" id="vf"><div class="grid2"><label class="field">Top number<input name="sys" type="number" inputmode="numeric" min="50" max="260" placeholder="120" required></label><label class="field">Bottom number<input name="dia" type="number" inputmode="numeric" min="30" max="160" placeholder="80" required></label></div><label class="field">Pulse <small>optional</small><input name="pulse" type="number" inputmode="numeric" min="30" max="220" placeholder="72"></label><button class="btn primary">${icon("plus")} Save reading</button><small class="muted">Tip: on Home just say “BP 120 over 80”.</small></form>`
          : `<div class="card-h"><span class="ico a">${icon("drop")}</span><h3>Log blood sugar</h3></div><form class="set-group" id="vf"><label class="field">Sugar (mg/dL)<input name="value" type="number" inputmode="numeric" min="20" max="600" placeholder="110" required></label><label class="field">When<select name="context"><option value="fasting">Fasting (before breakfast)</option><option value="after_meal">2 hours after a meal</option><option value="random">Other time</option></select></label><button class="btn primary">${icon("plus")} Save reading</button><small class="muted">Tip: say “sugar 140 fasting”.</small></form>`;
        $("#vf", el).onsubmit = (e) => {
          e.preventDefault();
          const d = Object.fromEntries(new FormData(e.target));
          const v = kind === "bp" ? s.addVital({ kind, sys: +d.sys, dia: +d.dia, pulse: d.pulse ? +d.pulse : null }) : s.addVital({ kind, value: +d.value, context: d.context });
          const c = kind === "bp" ? bpClass(v.sys, v.dia) : sugarClass(v.value, v.context);
          toast(`Saved · ${c.label}${c.urgent ? ". Please get medical help now (1122)." : ""}`, c.urgent ? 8000 : 3200);
          e.target.reset();
        };
      }
      const xs = s.vitals(kind, 30);
      const avg = (f) => Math.round(xs.reduce((a, v) => a + f(v), 0) / xs.length);
      $("#v-chart", el).innerHTML = `<div class="card-h"><h3>Last 30 days</h3><div class="legend">${kind === "bp" ? `<span><i style="background:var(--violet)"></i>Top</span><span><i style="background:var(--blue)"></i>Bottom</span><span><i style="background:var(--brand-soft)"></i>Normal range</span>` : `<span><i style="background:var(--amber)"></i>Sugar</span><span><i style="background:var(--brand-soft)"></i>Normal range</span>`}</div></div>`
        + (kind === "bp"
          ? lineChart({ series: [{ color: "var(--violet)", points: xs.map((v) => ({ t: v.at, v: v.sys })) }, { color: "var(--blue)", points: xs.map((v) => ({ t: v.at, v: v.dia })) }], bands: [{ from: 60, to: 80, color: "var(--brand-soft)" }, { from: 90, to: 120, color: "var(--brand-soft)" }], yMin: 50, yMax: 190, unit: " mmHg" })
          : lineChart({ series: [{ color: "var(--amber)", points: xs.map((v) => ({ t: v.at, v: v.value })) }], bands: [{ from: 70, to: 140, color: "var(--brand-soft)" }], yMin: 40, yMax: Math.max(260, ...xs.map((v) => v.value + 20)), unit: " mg/dL" }))
        + (xs.length ? `<div class="row" style="margin-top:10px"><span class="badge">Average ${kind === "bp" ? `${avg((v) => v.sys)}/${avg((v) => v.dia)}` : `${avg((v) => v.value)} mg/dL`}</span><span class="badge">${xs.length} readings</span></div>` : "");
      const all = [...s.vitals(kind, 365)].reverse();
      $("#v-list", el).innerHTML = `<div class="card-h"><h3>Readings</h3></div>` + (all.length ? `<table class="t"><thead><tr><th>When</th><th>Reading</th><th>Status</th><th></th></tr></thead><tbody>${all.slice(0, 40).map((v) => {
        const c = kind === "bp" ? bpClass(v.sys, v.dia) : sugarClass(v.value, v.context);
        return `<tr><td>${new Date(v.at).toLocaleString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</td><td><b>${kind === "bp" ? `${v.sys}/${v.dia}` : `${v.value} mg/dL`}</b>${kind === "bp" && v.pulse ? ` <small class="muted">pulse ${v.pulse}</small>` : kind === "sugar" ? ` <small class="muted">${v.context.replace("_", " ")}</small>` : ""}</td><td><span class="badge ${c.tone}">${c.label}</span></td><td style="text-align:right"><button class="btn ghost icon sm" data-dv="${v.id}" aria-label="Delete">${icon("trash")}</button></td></tr>`;
      }).join("")}</tbody></table>` : `<div class="empty-state">No readings yet.</div>`)
        + `<p class="muted" style="font-size:.8rem;margin:12px 0 0">Ranges are general guidance for adults, not a diagnosis. Ask your doctor what targets are right for you.</p>`;
      $$("[data-dv]", el).forEach((b) => (b.onclick = () => s.removeVital(b.dataset.dv)));
    },
  };
}

/* =========================================================== scan */
export function scan(app) {
  const html = `<div class="topbar"><div><h1>Scan</h1><div class="sub">Photo of a prescription or a medicine pack</div></div></div>
    <div id="scan-body"></div>`;
  return {
    html,
    mount(el) { this.el = el; this.pick(); },
    update() {},
    pick() {
      const el = this.el;
      $("#scan-body", el).innerHTML = `${!app.auth.user ? `<div class="banner info">${icon("info")} Scanning uses Gemini and needs a free account.<a class="btn sm" href="#/signup">Create account</a></div>` : ""}
        <div class="scan-pick">
          <button class="pick" data-kind="prescription"><span class="ico b">${icon("doc")}</span><h3>Scan a prescription</h3><p>Reads every medicine, explains it in simple Urdu and English, double-checks for duplicates and unsafe doses, then sets reminders.</p><span class="badge info">${icon("camera")} Take photo or upload</span></button>
          <button class="pick" data-kind="box"><span class="ico g">${icon("box")}</span><h3>Snap a medicine box</h3><p>Point at a box, strip or bottle. Name, strength, pack size and directions are filled in, and stock is tracked.</p><span class="badge ok">${icon("camera")} Take photo or upload</span></button>
        </div>
        <input type="file" id="scan-file" accept="image/*" capture="environment" hidden>
        <p class="muted" style="font-size:.82rem;margin-top:16px">${icon("shield")} Photos are sent to Gemini only to read them, and are not stored. Always confirm with your pharmacist.</p>`;
      const file = $("#scan-file", el);
      $$("[data-kind]", el).forEach((b) => (b.onclick = () => {
        if (!app.auth.user) { location.hash = "#/signin"; return; }
        this.kind = b.dataset.kind; file.value = ""; file.click();
      }));
      file.onchange = () => file.files[0] && this.run(file.files[0]);
    },
    async run(f) {
      const el = this.el;
      let img;
      try { img = await shrinkImage(f); } catch { return toast("That file is not a photo I can read."); }
      $("#scan-body", el).innerHTML = `<div class="scanning"><img src="${img.dataUrl}" alt="Your photo"><span class="tag" id="scan-tag">Reading ${this.kind === "box" ? "the pack" : "the prescription"}…</span></div>`;
      const started = Date.now();
      const tick = setInterval(() => {
        const s = Math.round((Date.now() - started) / 1000), tag = $("#scan-tag", el);
        if (!tag) return clearInterval(tick);
        tag.textContent = s < 12 ? tag.textContent : s < 30 ? "Checking doses and duplicates…" : "Google is busy, trying another model…";
      }, 1000);
      try {
        const r = await fetch("api/scan", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" },
          body: JSON.stringify({ kind: this.kind, image: img.base64, mime: img.mime, existing: app.store.meds.map((m) => `${m.name}${m.generic ? ` (${m.generic})` : ""}`) }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || `failed (${r.status})`);
        clearInterval(tick);
        this.review(j.data, img);
      } catch (e) {
        clearInterval(tick);
        $("#scan-body", el).innerHTML = `<div class="card empty-state"><span class="ico r">${icon("alert")}</span><b style="color:var(--ink)">Couldn't read that photo</b><br>${esc(e.message)}<div class="row" style="justify-content:center;margin-top:14px"><button class="btn primary" data-again>Try again</button></div></div>`;
        $("[data-again]", el).onclick = () => this.pick();
      }
    },
    review(d, img) {
      const el = this.el, box = this.kind === "box";
      const list = box ? (d.is_medicine ? [{ ...d.medicine, _stock: d.pack_count }] : []) : (d.medicines || []);
      if (!list.length) {
        $("#scan-body", el).innerHTML = `<div class="card empty-state"><span class="ico a">${icon("info")}</span>${box ? "I couldn't find a medicine pack in this photo." : "I couldn't find medicines in this photo."} Try a clearer, closer photo in good light.<div class="row" style="justify-content:center;margin-top:14px"><button class="btn primary" data-again>Try again</button></div></div>`;
        $("[data-again]", el).onclick = () => this.pick();
        return;
      }
      const checks = duplicateChecks(list, app.store.meds, d.checks || []);
      $("#scan-body", el).innerHTML = `<div class="cards">
        <section class="card c4"><img src="${img.dataUrl}" alt="Your photo" style="width:100%;border-radius:14px">
          ${!box ? `<div class="set-group" style="margin-top:14px">${d.doctor ? `<div><small class="muted">Doctor</small><br><b>${esc(d.doctor)}</b>${d.clinic ? `<br><small class="muted">${esc(d.clinic)}</small>` : ""}</div>` : ""}${d.diagnosis ? `<div><small class="muted">For</small><br><b>${esc(d.diagnosis)}</b></div>` : ""}${d.advice ? `<div><small class="muted">Advice</small><br>${esc(d.advice)}</div>` : ""}</div>` : `<div class="set-group" style="margin-top:14px">${d.expiry ? `<div><small class="muted">Expiry</small><br><b>${esc(d.expiry)}</b></div>` : ""}${d.manufacturer ? `<div><small class="muted">Maker</small><br>${esc(d.manufacturer)}</div>` : ""}</div>`}
        </section>
        <section class="c8" style="display:grid;gap:14px;align-content:start">
          ${!box ? `<div class="card"><div class="card-h"><span class="ico b">${icon("spark")}</span><h3>In simple words</h3><div class="seg" id="lang"><button class="on" data-l="en">English</button><button data-l="ur">اردو</button></div></div><p id="sum" style="margin:0">${esc(d.summary_en)}</p></div>` : ""}
          ${checks.length ? `<div class="card"><div class="card-h"><span class="ico ${checks.some((c) => c.level === "danger") ? "r" : "a"}">${icon("shield")}</span><h3>Double-check</h3></div><div class="list">${checks.map(checkHtml).join("")}</div></div>` : ""}
          <div class="card"><div class="card-h"><span class="ico g">${icon("pill")}</span><h3>${list.length} medicine${list.length > 1 ? "s" : ""} found</h3><small class="muted" style="margin-left:auto">Untick any you don't want reminders for</small></div>
            <div class="list">${list.map((m, i) => rxMed(m, i)).join("")}</div>
            <div class="row" style="justify-content:flex-end;margin-top:16px"><button class="btn" data-again>Scan another</button><button class="btn primary lg" data-addall>${icon("check")} Add to my medicines</button></div></div>
        </section></div>`;
      $("[data-again]", el).onclick = () => this.pick();
      $$("#lang button", el).forEach((b) => (b.onclick = () => { $$("#lang button", el).forEach((x) => x.classList.toggle("on", x === b)); const p = $("#sum", el); p.textContent = b.dataset.l === "ur" ? d.summary_ur : d.summary_en; p.className = b.dataset.l === "ur" ? "ur" : ""; p.style.margin = "0"; }));
      $("[data-addall]", el).onclick = () => {
        const rx = !box ? app.store.addRx({ doctor: d.doctor, clinic: d.clinic, date: d.date, diagnosis: d.diagnosis, summary: { en: d.summary_en, ur: d.summary_ur }, checks, meds: list.map((m) => m.name), thumb: img.thumb }) : null;
        let n = 0;
        $$(".rx-med", el).forEach((row, i) => {
          if (!$("input[type=checkbox]", row).checked) return;
          const m = list[i], q = (k) => $(`[name=${k}]`, row).value;
          const times = q("times").split(/[,\s]+/).filter((t) => /^\d{1,2}:\d{2}$/.test(t)).map((t) => t.padStart(5, "0"));
          app.onMedAdded(app.store.addMed({ name: q("name"), generic: m.generic, strength: m.strength, form: m.form, doseQty: Number(q("dose")) || m.dose_qty || 1, unit: m.dose_unit || "tablet",
            times, asNeeded: m.as_needed || !times.length, timing: m.timing, durationDays: q("days") ? Number(q("days")) : null, stock: q("stock") === "" ? null : Number(q("stock")),
            forWhat: { en: m.for_what_en, ur: m.for_what_ur }, how: { en: m.how_en, ur: m.how_ur }, source: box ? "box" : "prescription", rxId: rx?.id }));
          n++;
        });
        toast(`${n} medicine${n === 1 ? "" : "s"} added with reminders.`);
        location.hash = "#/meds";
      };
    },
  };
}
function rxMed(m, i) {
  const lowConf = (m.confidence ?? 1) < 0.7;
  return `<div class="rx-med"><input type="checkbox" checked aria-label="Add ${esc(m.name)}"><div>
    <div class="row" style="justify-content:space-between"><b style="font-size:1.02rem">${esc(m.name)} ${m.strength ? `<span class="muted" style="font-weight:600">${esc(m.strength)}</span>` : ""}</b>
      <span class="conf" style="color:${lowConf ? "var(--amber)" : "var(--brand-2)"}">${lowConf ? "Please check" : "Clear"}${m.as_written ? ` · “${esc(m.as_written)}”` : ""}</span></div>
    <div style="font-size:.9rem;margin-top:4px">${esc(m.for_what_en)} ${esc(m.how_en || "")}</div>
    <div class="ur" style="font-size:.95rem;color:var(--ink-2)">${esc(m.for_what_ur)} ${esc(m.how_ur || "")}</div>
    ${m.unclear ? `<div class="check warning" style="margin-top:6px;padding:8px 10px">${icon("alert")}<div>${esc(m.unclear)}</div></div>` : ""}
    <div class="grid3"><label class="field">Name<input name="name" value="${esc(m.name)}"></label><label class="field">Times <small>${m.as_needed ? "as needed" : "24-hour, comma separated"}</small><input name="times" value="${esc((m.times || []).join(", "))}"></label><label class="field">Each dose (${esc(m.dose_unit || "tablet")})<input name="dose" type="number" step="0.25" value="${m.dose_qty || 1}"></label></div>
    <div class="grid3"><label class="field">Days <small>blank = ongoing</small><input name="days" type="number" value="${m.duration_days ?? ""}"></label><label class="field">In stock <small>optional</small><input name="stock" type="number" value="${m._stock ?? ""}"></label></div>
  </div></div>`;
}

/* =========================================================== settings */
export function settings(app) {
  const s = app.store.settings, u = app.auth.user;
  const html = `<div class="topbar"><div><h1>Settings</h1><div class="sub">${u ? `Signed in as ${esc(u.email)}` : "Not signed in"}</div></div></div>
  <div class="cards">
    <section class="card c6"><div class="card-h"><span class="ico g">${icon("user")}</span><h3>Account</h3></div>
      <div class="set-row"><div><b>Your name</b><small>Used in greetings and alarms</small></div><input id="s-name" value="${esc(s.name)}"></div>
      <div class="set-row"><div><b>${u ? "Signed in" : "Sync and Gemini"}</b><small>${u ? "Your data syncs to your account." : "Create an account to back up and use Gemini."}</small></div>${u ? `<button class="btn danger" data-logout>${icon("logout")} Sign out</button>` : `<a class="btn primary" href="#/signup">Create account</a>`}</div>
    </section>
    <section class="card c6"><div class="card-h"><span class="ico v">${icon("mic")}</span><h3>Assistant</h3></div>
      <div class="set-row"><div><b>Who listens</b><small>Dozely model is ours and works offline</small></div><select id="s-ear"><option value="dozely">Dozely model</option><option value="gemini" ${app.ai.on ? "" : "disabled"}>Gemini (more accurate)</option></select></div>
      <div class="set-row"><div><b>Reply language</b></div><select id="s-lang"><option value="auto">Same as I speak</option><option value="ur">Urdu</option><option value="en">English</option></select></div>
      <div class="set-row"><div><b>Voice</b></div><select id="s-voice">${["Kore", "Sulafat", "Leda", "Zephyr", "Puck", "Charon", "Gacrux"].map((v) => `<option>${v}</option>`).join("")}</select></div>
    </section>
    <section class="card c6"><div class="card-h"><span class="ico r">${icon("bell")}</span><h3>Alarms</h3></div>
      <div class="set-row"><div><b>Alarm says</b></div><select id="s-alarm"><option value="both">Urdu, then English</option><option value="ur">Urdu only</option><option value="en">English only</option></select></div>
      <div class="set-row"><div><b>Refill warning</b><small>Warn when this many days are left</small></div><select id="s-refill">${[2, 3, 5, 7].map((n) => `<option value="${n}">${n} days</option>`).join("")}</select></div>
      <div class="set-row"><div><b>Test</b><small>Alarms ring while Dozely is open</small></div><div class="row"><button class="btn" data-test>${icon("bell")} Test alarm</button><button class="btn" data-notify>Notifications</button><button class="btn" data-wake>Keep screen on</button></div></div>
    </section>
    <section class="card c6"><div class="card-h"><span class="ico b">${icon("sun")}</span><h3>Appearance & data</h3></div>
      <div class="set-row"><div><b>Theme</b></div><div class="seg" id="s-theme">${[["auto", "Auto"], ["light", "Light"], ["dark", "Dark"]].map(([v, l]) => `<button data-v="${v}" class="${s.theme === v ? "on" : ""}">${l}</button>`).join("")}</div></div>
      <div class="set-row"><div><b>Export</b><small>Download all your data</small></div><button class="btn" data-export>Download</button></div>
      <div class="set-row"><div><b>Delete everything</b><small>Medicines, readings and history</small></div><button class="btn danger" data-wipe>Delete</button></div>
    </section>
    <section class="card c12"><p class="muted" style="margin:0;font-size:.86rem">${icon("shield")} Dozely helps you remember and understand your medicines. It is not a doctor and can make mistakes; always follow your doctor's and pharmacist's advice. In an emergency call Rescue 1122.</p></section>
  </div>`;
  return {
    html,
    mount(el) {
      $("#s-lang", el).value = s.lang; $("#s-voice", el).value = s.voice; $("#s-alarm", el).value = s.alarmLang; $("#s-ear", el).value = app.ai.on ? s.ear : "dozely"; $("#s-refill", el).value = s.refillDays;
      const bind = (id, key, num) => ($(id, el).onchange = (e) => { s[key] = num ? Number(e.target.value) : e.target.value.trim(); app.store.save(); });
      bind("#s-name", "name"); bind("#s-lang", "lang"); bind("#s-voice", "voice"); bind("#s-alarm", "alarmLang"); bind("#s-ear", "ear"); bind("#s-refill", "refillDays", true);
      $$("#s-theme button", el).forEach((b) => (b.onclick = () => { s.theme = b.dataset.v; app.store.save(); app.applyTheme(); $$("#s-theme button", el).forEach((x) => x.classList.toggle("on", x === b)); }));
      $("[data-test]", el).onclick = () => app.testAlarm();
      $("[data-notify]", el).onclick = async () => { if (!("Notification" in window)) return toast("No notifications in this browser."); toast((await Notification.requestPermission()) === "granted" ? "Notifications on." : "Notifications blocked."); };
      $("[data-wake]", el).onclick = () => app.toggleWake();
      $("[data-export]", el).onclick = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(app.store.d, null, 2)], { type: "application/json" })); a.download = `dozely-${dayKey()}.json`; a.click(); };
      $("[data-wipe]", el).onclick = async () => { if (await confirmBox("Delete all medicines, readings and history?")) { app.store.wipe(); toast("Everything deleted."); } };
    },
  };
}
