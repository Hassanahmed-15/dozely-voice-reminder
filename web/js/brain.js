// The thinking part: our own intent model + parsers (work offline), the tools Gemini may call,
// and the instructions that make Gemini behave like Dozely.
import { parseText, to24 } from "./textparse.js";
import { pad, fmt12, fmtHM } from "./ui.js";
import { bpClass, sugarClass } from "./store.js";

// ---------- our intent model (trained in src/train_intent.py) ----------
const RULES = [
  ["delete_reminder", /\b(delete|remove|cancel|turn off|stop remind\w*|hata\w*|band kar\w*|khatam kar\w*|nikal\w*)\b|ہٹا|بند کر|ختم کر/],
  ["mark_taken", /\b(le li|kha li|khali hai|took|taken|had my|kha chuka|le chuka|le chuki|kha chuki)\b|لے لی|کھا لی/],
  ["snooze", /\b(snooze|later|not now|abhi nahi|thori der|thora ruk\w*|again in|(minute|minat|mint|ghante|ghanta) baad)\b|ابھی نہیں|تھوڑی دیر|منٹ بعد/],
];

export class IntentModel {
  async load(tabletNames) {
    const j = await (await fetch("intent.json")).json();
    this.j = j;
    this.tabs = [...tabletNames].sort((a, b) => b.latin.length - a.latin.length);
    const q = Uint8Array.from(atob(j.weights_int8_b64), (c) => c.charCodeAt(0));
    const k = j.intents.length;
    this.W = new Float32Array(j.buckets * k);
    for (let i = 0; i < q.length; i++) this.W[i] = ((q[i] << 24) >> 24) * j.scale[i % k];
    return this;
  }
  normalize(text) {
    let t = " " + text.toLowerCase().replace(/\s+/g, " ") + " ";
    for (const tab of this.tabs) {
      t = t.split(" " + tab.latin.toLowerCase() + " ").join(" ⓣ ");
      if (tab.urdu) t = t.split(" " + tab.urdu + " ").join(" ⓣ ");
    }
    return t.replace(/[0-9]/g, "0").replace(/[.,!?،۔؟]/g, " ").replace(/\s+/g, " ");
  }
  static fnv(s) { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.codePointAt(0), 16777619) >>> 0; return h; }
  predict(text) {
    const rule = RULES.filter(([, re]) => re.test(text.toLowerCase()));
    if (rule.length === 1) return { intent: rule[0][0], by: "rule" };
    const { buckets, intents, bias } = this.j;
    const t = Array.from(this.normalize(text));
    const v = new Float64Array(buckets);
    for (const n of [2, 3, 4]) for (let i = 0; i + n <= t.length; i++) v[IntentModel.fnv(t.slice(i, i + n).join("")) % buckets] += 1;
    for (const w of t.join("").split(/\s+/).filter(Boolean)) v[IntentModel.fnv("w:" + w) % buckets] += 1;
    let norm = 0;
    for (let i = 0; i < buckets; i++) { v[i] = Math.log1p(v[i]); norm += v[i] * v[i]; }
    norm = Math.sqrt(norm) + 1e-8;
    const k = intents.length, z = bias.slice();
    for (let i = 0; i < buckets; i++) if (v[i]) for (let c = 0; c < k; c++) z[c] += (v[i] / norm) * this.W[i * k + c];
    let best = 0;
    for (let c = 1; c < k; c++) if (z[c] > z[best]) best = c;
    return { intent: intents[best], by: "model" };
  }
}

// ---------- parsers for vitals and stock ----------
export function parseVitals(text) {
  const t = text.toLowerCase();
  const bp = t.match(/(\d{2,3})\s*(?:\/|over|par|بٹا|by)\s*(\d{2,3})/);
  if (bp && (/\b(bp|pressure|b\.p)\b|بلڈ|پریشر|فشار/.test(t) || +bp[1] > +bp[2])) {
    const sys = +bp[1], dia = +bp[2];
    if (sys >= 60 && sys <= 260 && dia >= 30 && dia <= 160) {
      const pulse = t.match(/(?:pulse|heart ?rate|dhadkan|نبض)\D{0,8}(\d{2,3})/);
      return { kind: "bp", sys, dia, pulse: pulse ? +pulse[1] : null };
    }
  }
  const sg = t.match(/(?:sugar|glucose|shugar|شوگر|گلوکوز)\D{0,14}(\d{2,3})|(\d{2,3})\s*(?:mg\/?dl)/);
  if (sg) {
    const value = +(sg[1] || sg[2]);
    if (value >= 20 && value <= 600) {
      const context = /fasting|nihar|nahar|khali pait|empty stomach|subah khane se pehle|نہار|خالی پیٹ/.test(t) ? "fasting"
        : /after|baad|khane ke|meal|food|کھانے کے بعد/.test(t) ? "after_meal" : "random";
      return { kind: "sugar", value, context };
    }
  }
  return null;
}
export function parseRefill(text) {
  const t = text.toLowerCase();
  if (!/\b(bought|purchased|got|refill\w*|restock\w*|le aa\w*|le aya|kharid\w*|aa gay\w*|added|new pack|naya pack|patta)\b|خرید|لے آ/.test(t)) return null;
  const n = t.match(/(\d{1,4})/);
  return n ? { count: +n[1] } : null;
}

// ---------- language ----------
const ROMAN = /\b(hai|hain|mujhe|mera|meri|ka|ki|ke|ko|kar|karo|do|dena|baje|bje|bjy|subah|raat|shaam|dopahar|aaj|dawai|goli|yaad|dilana|le li|kha li|kab|kaunsi|kya|nahi|abhi|baad|shukriya|salam)\b/i;
export const detectLang = (text) => (/[؀-ۿ]/.test(text) ? "ur" : ROMAN.test(text) ? "ru" : "en");

// ---------- tools: what the assistant can actually do ----------
export const TOOL_DECLARATIONS = [
  { name: "add_medicine", description: "Add a medicine with its reminder times. Use whenever the user wants to be reminded to take something.",
    parameters: { type: "object", properties: {
      name: { type: "string", description: "Correctly spelled medicine name, e.g. Panadol" },
      times: { type: "array", items: { type: "string" }, description: "24-hour HH:MM reminder times, e.g. ['09:00','21:00']. Empty if only as needed." },
      dose_qty: { type: "number", description: "How many tablets/capsules/ml per dose. Default 1." },
      unit: { type: "string", description: "tablet, capsule, tsp, ml, puff, drop" },
      strength: { type: "string" },
      timing: { type: "string", enum: ["after_food", "before_food", "with_food", "empty_stomach", "bedtime", "any"] },
      duration_days: { type: "integer", description: "Course length in days if the user says so" },
      stock: { type: "integer", description: "How many tablets they have now, if they say" },
      as_needed: { type: "boolean" } }, required: ["name"] } },
  { name: "delete_medicine", description: "Remove a medicine and its reminders, or all medicines.",
    parameters: { type: "object", properties: { name: { type: "string" }, all: { type: "boolean" } } } },
  { name: "change_medicine", description: "Change a medicine's reminder times, dose or course length.",
    parameters: { type: "object", properties: { name: { type: "string" }, times: { type: "array", items: { type: "string" } }, dose_qty: { type: "number" }, duration_days: { type: "integer" } }, required: ["name"] } },
  { name: "list_medicines", description: "Get the user's medicines, today's doses with status, stock left and recent BP/sugar readings. Call before answering schedule or stock questions.",
    parameters: { type: "object", properties: {} } },
  { name: "mark_dose_taken", description: "Record that the user took a medicine now (also stops a ringing alarm). Uses up stock.",
    parameters: { type: "object", properties: { name: { type: "string", description: "Empty for the dose that is ringing or most recently due" } } } },
  { name: "snooze_alarm", description: "Snooze the ringing (or most recently due) medicine alarm.",
    parameters: { type: "object", properties: { minutes: { type: "integer" } } } },
  { name: "update_stock", description: "Update how many tablets are left, e.g. after buying a new pack.",
    parameters: { type: "object", properties: { name: { type: "string" }, add: { type: "integer", description: "Tablets added" }, set: { type: "integer", description: "Exact count now" } }, required: ["name"] } },
  { name: "log_vitals", description: "Save a blood pressure or blood sugar reading.",
    parameters: { type: "object", properties: {
      kind: { type: "string", enum: ["bp", "sugar"] }, systolic: { type: "integer" }, diastolic: { type: "integer" }, pulse: { type: "integer" },
      sugar_mg_dl: { type: "integer" }, context: { type: "string", enum: ["fasting", "after_meal", "random"] } }, required: ["kind"] } },
  { name: "get_vitals", description: "Get recent blood pressure or sugar readings with averages.",
    parameters: { type: "object", properties: { kind: { type: "string", enum: ["bp", "sugar"] }, days: { type: "integer" } }, required: ["kind"] } },
  { name: "set_user_name", description: "Remember the user's name.", parameters: { type: "object", properties: { name: { type: "string" } }, required: ["name"] } },
];

const okTime = (t) => /^\d{1,2}:\d{2}$/.test(t) ? t.padStart(5, "0") : null;
export function makeTools(store, hooks) {
  return {
    add_medicine(a) {
      const times = (a.times || []).map(okTime).filter(Boolean);
      const dup = store.meds.find((m) => m.name.toLowerCase() === String(a.name).toLowerCase() && times.every((t) => m.times.includes(t)) && times.length);
      if (dup) return { ok: true, note: "Already in the list.", medicine: dup.name };
      const m = store.addMed({ name: a.name, times, doseQty: a.dose_qty, unit: a.unit, strength: a.strength, timing: a.timing, durationDays: a.duration_days, stock: a.stock, asNeeded: a.as_needed || !times.length, source: "voice" });
      hooks.onAdded?.(m);
      return { ok: true, added: { name: m.name, times: m.times, dose: `${m.doseQty} ${m.unit}`, as_needed: m.asNeeded } };
    },
    delete_medicine({ name, all }) {
      const gone = all ? [...store.meds] : store.findMeds(name);
      gone.forEach((m) => store.removeMed(m.id));
      return { ok: gone.length > 0, deleted: gone.map((m) => m.name) };
    },
    change_medicine({ name, times, dose_qty, duration_days }) {
      const hit = store.findMeds(name)[0];
      if (!hit) return { ok: false, error: "No such medicine." };
      const patch = {};
      if (times?.length) patch.times = times.map(okTime).filter(Boolean);
      if (dose_qty) patch.doseQty = dose_qty;
      if (duration_days) patch.durationDays = duration_days;
      store.updateMed(hit.id, patch);
      return { ok: true };
    },
    list_medicines() { const n = new Date(); return { now: `${pad(n.getHours())}:${pad(n.getMinutes())}`, ...store.summary() }; },
    mark_dose_taken({ name } = {}) {
      const r = hooks.takeDose?.(name);
      return r ? { ok: true, taken: r.med.name, stock_left: r.stock, last_dose_left: r.last || undefined, refill_soon: r.low || undefined } : { ok: false, error: "No matching dose today." };
    },
    snooze_alarm({ minutes = 10 } = {}) {
      const r = hooks.snooze?.(Math.max(1, Math.min(120, minutes || 10)));
      return r ? { ok: true, snoozed: r.med.name, minutes } : { ok: false, error: "No alarm to snooze." };
    },
    update_stock({ name, add, set }) {
      const m = store.findMeds(name)[0];
      if (!m) return { ok: false, error: "No such medicine." };
      store.refill(m.id, set ?? add ?? 0, set != null ? "set" : "add");
      return { ok: true, name: m.name, stock: m.stock };
    },
    log_vitals(a) {
      if (a.kind === "bp" && a.systolic && a.diastolic) {
        const v = store.addVital({ kind: "bp", sys: a.systolic, dia: a.diastolic, pulse: a.pulse || null });
        return { ok: true, saved: `${v.sys}/${v.dia}`, category: bpClass(v.sys, v.dia).label };
      }
      if (a.kind === "sugar" && a.sugar_mg_dl) {
        const v = store.addVital({ kind: "sugar", value: a.sugar_mg_dl, context: a.context || "random" });
        return { ok: true, saved: `${v.value} mg/dL`, category: sugarClass(v.value, v.context).label };
      }
      return { ok: false, error: "Need systolic and diastolic, or a sugar value." };
    },
    get_vitals({ kind, days = 14 }) {
      const xs = store.vitals(kind, days);
      if (!xs.length) return { readings: [] };
      if (kind === "bp") {
        const avg = (k) => Math.round(xs.reduce((s, v) => s + v[k], 0) / xs.length);
        return { readings: xs.slice(-7).map((v) => `${v.sys}/${v.dia} on ${new Date(v.at).toLocaleDateString()}`), average: `${avg("sys")}/${avg("dia")}` };
      }
      return { readings: xs.slice(-7).map((v) => `${v.value} ${v.context} on ${new Date(v.at).toLocaleDateString()}`), average: Math.round(xs.reduce((s, v) => s + v.value, 0) / xs.length) };
    },
    set_user_name({ name }) { store.settings.name = String(name || "").slice(0, 40); store.save(); return { ok: true }; },
  };
}

export function systemInstruction(store) {
  const now = new Date(), s = store.settings;
  const lang = s.lang === "ur" ? "Always reply in Urdu." : s.lang === "en" ? "Always reply in English." :
    "Reply in the language the user uses: Urdu or Roman Urdu gets natural Pakistani Urdu, English gets English.";
  return `You are Dozely, a warm, calm voice assistant that helps people in Pakistan take their medicines on time and keep track of their health.
Current local time: ${now.toLocaleString("en-GB", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", hour12: false })} (${Intl.DateTimeFormat().resolvedOptions().timeZone}).
User's name: ${s.name || "unknown"}.
Their data now: ${JSON.stringify(store.summary())}

How to behave:
- You are speaking out loud. One or two short sentences. No lists, markdown or emojis.
- ${lang}
- To add, change or delete medicines, record a dose, update stock or save a reading, ALWAYS call the matching tool, and only say it is done after the tool returns ok.
- Times: 24-hour HH:MM in tools. subah = morning, dopahar = midday to 3 pm, shaam = evening, raat = night ("raat 1 to 4 baje" is after midnight). saade = half past, sawa = quarter past, paune = quarter to, dedh = 1:30, dhai = 2:30. "1+0+1" means morning and night, "1+1+1" three times a day. If morning or evening is unclear, ask once.
- When a tool says last_dose_left or refill_soon, tell them kindly to buy more soon.
- Blood pressure and sugar: save readings with log_vitals and say the category in plain words. Never diagnose. If BP is 180/120 or higher, or sugar under 54 or over 300, tell them to get medical help now and call Rescue 1122 if they feel unwell.
- Medicine names may be misheard. Use the closest real medicine they likely meant; ask if truly unclear.
- Messages marked [Dozely model voice] come from our own small on-device speech model. It writes sounds, not words, and is still learning. Work out the most likely sentence from the sounds and act on it; if it makes no sense, ask them to repeat or type.
- Health questions: short, general, safe information. Never tell anyone to start, stop or change a medicine or dose; suggest their doctor or pharmacist. Emergencies (chest pain, trouble breathing, overdose, fainting): tell them to call Rescue 1122 now.`;
}

// ---------- the on-device brain (used without Gemini) ----------
const SAY = {
  added: { en: (t, w) => `Done. I'll remind you to take ${t} at ${w}.`, ru: (t, w) => `Theek hai, ${t} ${w} par yaad dila dungi.`, ur: (t, w) => `ٹھیک ہے، ${t} ${w} پر یاد دلا دوں گی۔` },
  confirm: { en: () => `Here's what I understood. Check it and save.`, ru: () => `Maine ye samjha. Check kar ke save karein.`, ur: () => `میں نے یہ سمجھا۔ دیکھ کر محفوظ کریں۔` },
  deleted: { en: (n) => `Removed ${n}.`, ru: (n) => `${n} hata diya.`, ur: (n) => `${n} ہٹا دیا۔` },
  notFound: { en: () => `I couldn't find that medicine.`, ru: () => `Ye dawai list mein nahi mili.`, ur: () => `یہ دوا فہرست میں نہیں ملی۔` },
  taken: { en: (t) => `Great, ${t} marked as taken.`, ru: (t) => `Shabash! ${t} le li, note kar liya.`, ur: (t) => `بہت اچھے! ${t} لے لی، نوٹ کر لیا۔` },
  last: { en: (t) => ` That was your last ${t}. Please buy more today.`, ru: (t) => ` Ye ${t} ki aakhri goli thi, aaj hi aur le aayein.`, ur: (t) => ` یہ ${t} کی آخری گولی تھی، آج ہی اور لے آئیں۔` },
  low: { en: (t, n) => ` Only ${n} left of ${t}, refill soon.`, ru: (t, n) => ` ${t} sirf ${n} bachi hain, jaldi le aayein.`, ur: (t, n) => ` ${t} صرف ${n} باقی ہیں، جلدی لے آئیں۔` },
  noneDue: { en: () => `There's no dose due right now.`, ru: () => `Abhi koi dawai due nahi hai.`, ur: () => `ابھی کوئی دوا باقی نہیں۔` },
  snoozed: { en: (m) => `Okay, I'll remind you again in ${m} minutes.`, ru: (m) => `Theek hai, ${m} minute baad phir yaad dilaungi.`, ur: (m) => `ٹھیک ہے، ${m} منٹ بعد پھر یاد دلاؤں گی۔` },
  empty: { en: () => `You have no medicines yet. Say something like "Panadol at 10 pm".`, ru: () => `Abhi koi dawai nahi. Kahiye "Panadol raat 10 baje".`, ur: () => `ابھی کوئی دوا نہیں۔ کہیں "پیناڈول رات دس بجے"۔` },
  list: { en: (s) => `Today: ${s}.`, ru: (s) => `Aaj: ${s}.`, ur: (s) => `آج: ${s}۔` },
  next: { en: (t, w) => `Your next dose is ${t} ${w}.`, ru: (t, w) => `Agli dawai ${t} hai, ${w}.`, ur: (t, w) => `اگلی دوا ${t} ہے، ${w}۔` },
  bp: { en: (v, c) => `Saved blood pressure ${v}: ${c}.`, ru: (v, c) => `BP ${v} save kar liya: ${c}.`, ur: (v, c) => `بلڈ پریشر ${v} محفوظ کر لیا: ${c}۔` },
  sugar: { en: (v, c) => `Saved sugar ${v} mg/dL: ${c}.`, ru: (v, c) => `Sugar ${v} save kar li: ${c}.`, ur: (v, c) => `شوگر ${v} محفوظ کر لی: ${c}۔` },
  urgent: { en: () => ` This is dangerous. Please get medical help now or call 1122.`, ru: () => ` Ye khatarnak hai, foran doctor se rabta karein ya 1122 call karein.`, ur: () => ` یہ خطرناک ہے، فوراً ڈاکٹر سے رابطہ کریں یا 1122 پر کال کریں۔` },
  refilled: { en: (t, n) => `Updated: ${n} ${t} in stock.`, ru: (t, n) => `${t} ab ${n} hain.`, ur: (t, n) => `${t} اب ${n} ہیں۔` },
  hello: { en: (n) => `Hello${n ? " " + n : ""}! Tell me a medicine and a time, or log your BP or sugar.`, ru: (n) => `Walaikum assalam${n ? " " + n : ""}! Dawai aur waqt batayein, ya BP aur sugar likhwayein.`, ur: (n) => `وعلیکم السلام${n ? " " + n : ""}! دوا اور وقت بتائیں۔` },
  help: { en: () => `Try "Brufen at 9 pm", "I took it", "BP 130 over 85", "sugar 140 fasting" or "I bought 20 Panadol".`, ru: () => `Kahiye "Brufen raat 9 baje", "le li", "BP 130/85", "sugar 140 nihar munh" ya "20 Panadol le aaya".`, ur: () => `کہیں "بروفین رات نو بجے"، "لے لی"، یا "شوگر 140"۔` },
  thanks: { en: () => `You're welcome. Take care!`, ru: () => `Koi baat nahi, apna khayal rakhein!`, ur: () => `کوئی بات نہیں، اپنا خیال رکھیں!` },
  question: { en: () => `Sign in to ask health questions. For now, please ask your doctor or pharmacist. In an emergency call Rescue 1122.`, ru: () => `Sehat ke sawalon ke liye sign in karein. Filhal doctor ya pharmacist se poochein. Emergency mein 1122.`, ur: () => `صحت کے سوالات کے لیے سائن ان کریں۔ ایمرجنسی میں 1122 پر کال کریں۔` },
  missing: { en: () => `I didn't catch the medicine or the time. Say it again, or type it.`, ru: () => `Dawai ya waqt samajh nahi aaya. Dobara bolein ya likh dein.`, ur: () => `دوا یا وقت سمجھ نہیں آیا۔ دوبارہ بولیں۔` },
};
const say = (key, lang, ...a) => SAY[key][lang === "ur" ? "ur" : lang === "ru" ? "ru" : "en"](...a);

export class LocalBrain {
  constructor(store, intents, tabletNames, hooks) { Object.assign(this, { store, intents, tabletNames, hooks }); }

  handle(text, voice = null) {
    const lang = this.store.settings.lang === "en" ? "en" : this.store.settings.lang === "ur" ? "ru" : detectLang(text || "");
    if (voice) {
      if (voice.tablet_found || voice.time_found) {
        const time = voice.time_found ? { hour: voice.hour, minute: voice.minute, period: voice.period } : null;
        return { lang, reply: say("confirm", lang), confirm: { name: voice.tablet_found ? voice.tablet : "", time } };
      }
      return { lang, reply: say("missing", lang) };
    }
    const names = [...this.tabletNames, ...this.store.meds.map((m) => ({ latin: m.name, urdu: "" }))];
    const parsed = parseText(text, names);
    const v = parseVitals(text);
    if (v?.kind === "bp") {
      this.store.addVital({ kind: "bp", sys: v.sys, dia: v.dia, pulse: v.pulse });
      const c = bpClass(v.sys, v.dia);
      return { lang, reply: say("bp", lang, `${v.sys}/${v.dia}`, c.label) + (c.urgent ? say("urgent", lang) : "") };
    }
    if (v?.kind === "sugar") {
      this.store.addVital({ kind: "sugar", value: v.value, context: v.context });
      const c = sugarClass(v.value, v.context);
      return { lang, reply: say("sugar", lang, v.value, c.label) + (c.urgent ? say("urgent", lang) : "") };
    }
    const refill = parseRefill(text);
    if (refill && parsed.tablet) {
      const m = this.store.findMeds(parsed.tablet)[0];
      if (m) { this.store.refill(m.id, refill.count); return { lang, reply: say("refilled", lang, m.name, m.stock) }; }
    }
    const { intent } = this.intents.predict(text);
    switch (intent) {
      case "add_reminder": {
        const time = parsed.hour != null ? { hour: parsed.hour, minute: parsed.minute, period: parsed.period } : null;
        const h24 = time ? to24(time.hour, time.period) : null;
        if (parsed.tablet && time && h24 != null) {
          const m = this.store.addMed({ name: parsed.tablet, times: [`${pad(h24)}:${pad(time.minute)}`], source: "text" });
          this.hooks.onAdded?.(m);
          return { lang, reply: say("added", lang, m.name, fmt12(h24, time.minute)) };
        }
        if (!parsed.tablet && !time) return { lang, reply: say("missing", lang) };
        return { lang, reply: say("confirm", lang), confirm: { name: parsed.tablet || "", time } };
      }
      case "delete_reminder": {
        const all = /\b(all|sab|saare|sare|everything)\b|سارے/.test(text.toLowerCase());
        const hits = all ? [...this.store.meds] : parsed.tablet ? this.store.findMeds(parsed.tablet) : [];
        if (!hits.length) return { lang, reply: say("notFound", lang) };
        hits.forEach((m) => this.store.removeMed(m.id));
        return { lang, reply: say("deleted", lang, all ? (lang === "en" ? "all medicines" : "saari dawaiyan") : hits[0].name) };
      }
      case "mark_taken": {
        const r = this.hooks.takeDose?.(parsed.tablet);
        if (!r) return { lang, reply: say("noneDue", lang) };
        return { lang, reply: say("taken", lang, r.med.name) + (r.last ? say("last", lang, r.med.name) : r.low ? say("low", lang, r.med.name, r.stock) : "") };
      }
      case "snooze": {
        const m = +((text.match(/\d+/) || [10])[0]);
        const r = this.hooks.snooze?.(m);
        return { lang, reply: r ? say("snoozed", lang, m) : say("noneDue", lang) };
      }
      case "list_today": {
        const ds = this.store.doses();
        if (!ds.length) return { lang, reply: say("empty", lang) };
        const word = { taken: lang === "en" ? "taken" : "le li", missed: lang === "en" ? "missed" : "reh gayi" };
        return { lang, reply: say("list", lang, ds.map((d) => `${d.med.name} ${fmtHM(d.time)}${word[d.state] ? ` (${word[d.state]})` : ""}`).join(", ")) };
      }
      case "next_dose": {
        const n = this.store.next();
        if (!n) return { lang, reply: say("empty", lang) };
        return { lang, reply: say("next", lang, n.med.name, `${lang === "en" ? "at " : ""}${fmtHM(n.time)}${n.tomorrow ? (lang === "en" ? " tomorrow" : " kal") : ""}`) };
      }
      case "greeting": return { lang, reply: say("hello", lang, this.store.settings.name) };
      case "help": return { lang, reply: say("help", lang) };
      case "thanks": return { lang, reply: say("thanks", lang) };
      default: return { lang, reply: say("question", lang) };
    }
  }
}
