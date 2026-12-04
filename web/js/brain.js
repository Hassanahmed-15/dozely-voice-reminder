// The thinking part: our own intent model + parser (works offline), the tools the AI may call,
// and the instructions that make Gemini behave like Dozely.
import { parseText, to24 } from "./textparse.js";
import { pad, fmt12 } from "./store.js";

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

  static fnv(s) {
    let h = 2166136261;
    for (const ch of s) h = Math.imul(h ^ ch.codePointAt(0), 16777619) >>> 0;
    return h;
  }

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

// ---------- language ----------
const ROMAN_HINTS = /\b(hai|hain|mujhe|mera|meri|ka|ki|ke|ko|kar|karo|do|dena|baje|bje|bjy|subah|raat|shaam|dopahar|aaj|dawai|goli|yaad|dilana|le li|kha li|kab|kaunsi|kya|nahi|abhi|baad|shukriya|salam)\b/i;
export function detectLang(text) {
  if (/[؀-ۿ]/.test(text)) return "ur";
  return ROMAN_HINTS.test(text) ? "ru" : "en";
}

// ---------- tools: what the assistant can actually do ----------
export const TOOL_DECLARATIONS = [
  { name: "add_reminder", description: "Create a medicine reminder. Call this whenever the user wants to be reminded to take a medicine.",
    parameters: { type: "object", properties: {
      medicine: { type: "string", description: "Medicine name, correctly spelled, e.g. Panadol" },
      time: { type: "string", description: "24-hour time HH:MM, e.g. 22:00" },
      repeat: { type: "string", enum: ["daily", "once"], description: "daily unless the user says only once/today/tomorrow" },
      note: { type: "string", description: "Optional, e.g. after food" } }, required: ["medicine", "time"] } },
  { name: "delete_reminder", description: "Delete reminders for a medicine, or all reminders.",
    parameters: { type: "object", properties: { medicine: { type: "string" }, all: { type: "boolean" } } } },
  { name: "change_reminder_time", description: "Change the time of an existing reminder.",
    parameters: { type: "object", properties: { medicine: { type: "string" }, time: { type: "string", description: "new 24-hour HH:MM" } }, required: ["medicine", "time"] } },
  { name: "list_reminders", description: "Get all reminders with today's status (taken, missed, upcoming). Use before answering questions about the schedule.",
    parameters: { type: "object", properties: {} } },
  { name: "mark_dose_taken", description: "Record that the user has taken a medicine today (also stops a ringing alarm).",
    parameters: { type: "object", properties: { medicine: { type: "string", description: "Leave empty for the dose that is ringing or most recently due" } } } },
  { name: "snooze_alarm", description: "Snooze the ringing (or most recent) medicine alarm.",
    parameters: { type: "object", properties: { minutes: { type: "integer", description: "Default 10" } } } },
  { name: "set_user_name", description: "Remember the user's name.",
    parameters: { type: "object", properties: { name: { type: "string" } }, required: ["name"] } },
];

export function makeTools(store, hooks) {
  const parseHM = (s) => {
    const m = String(s || "").match(/^(\d{1,2}):(\d{2})/);
    return m && +m[1] < 24 && +m[2] < 60 ? [+m[1], +m[2]] : null;
  };
  return {
    add_reminder({ medicine, time, repeat = "daily", note = "" }) {
      const hm = parseHM(time);
      if (!medicine || !hm) return { ok: false, error: "Need a medicine name and a 24-hour time HH:MM." };
      const dup = store.reminders.find((r) => r.tablet.toLowerCase() === medicine.toLowerCase() && r.h === hm[0] && r.m === hm[1]);
      if (dup) return { ok: true, note: "That reminder already exists.", reminders: store.summary() };
      const r = store.add({ tablet: medicine, h: hm[0], m: hm[1], repeat, note });
      hooks.onAdded?.(r);
      return { ok: true, added: { medicine: r.tablet, time: `${pad(r.h)}:${pad(r.m)}`, repeat }, reminders: store.summary() };
    },
    delete_reminder({ medicine, all }) {
      const gone = all ? [...store.reminders] : store.find(medicine);
      gone.forEach((r) => store.remove(r.id));
      return { ok: gone.length > 0, deleted: gone.map((r) => `${r.tablet} ${pad(r.h)}:${pad(r.m)}`), reminders: store.summary() };
    },
    change_reminder_time({ medicine, time }) {
      const hm = parseHM(time), hits = store.find(medicine);
      if (!hm || !hits.length) return { ok: false, error: "No matching reminder or bad time." };
      hits.forEach((r) => { r.h = hm[0]; r.m = hm[1]; });
      store.saveReminders();
      return { ok: true, reminders: store.summary() };
    },
    list_reminders() {
      const now = new Date();
      return { now: `${pad(now.getHours())}:${pad(now.getMinutes())}`, reminders: store.summary(), next: store.next() ? { medicine: store.next().tablet, in_minutes: store.next().inMin } : null };
    },
    mark_dose_taken({ medicine } = {}) {
      const r = hooks.takeDose?.(medicine);
      return r ? { ok: true, taken: r.tablet } : { ok: false, error: "No matching dose found today." };
    },
    snooze_alarm({ minutes = 10 } = {}) {
      const r = hooks.snooze?.(Math.max(1, Math.min(120, minutes || 10)));
      return r ? { ok: true, snoozed: r.tablet, minutes } : { ok: false, error: "No alarm to snooze." };
    },
    set_user_name({ name }) {
      store.settings.name = String(name || "").slice(0, 40);
      store.saveSettings();
      return { ok: true };
    },
  };
}

export function systemInstruction(store) {
  const now = new Date();
  const s = store.settings;
  const lang = s.lang === "ur" ? "Always reply in Urdu." : s.lang === "en" ? "Always reply in English." :
    "Reply in the language the user uses: Urdu or Roman Urdu gets natural Pakistani Urdu, English gets English. Mixed is fine.";
  return `You are Dozely, a warm, calm voice assistant that helps people in Pakistan take their medicines on time.
Current local time: ${now.toLocaleString("en-GB", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", hour12: false })} (${Intl.DateTimeFormat().resolvedOptions().timeZone}).
User's name: ${s.name || "unknown (you may ask once, naturally)"}.
Current reminders: ${JSON.stringify(store.summary())}

How to behave:
- You are speaking out loud. Keep replies short and natural: one or two sentences. No lists, no markdown, no emojis.
- ${lang}
- To create, change or delete reminders, or record a dose, ALWAYS call the matching tool. Never say it is done unless the tool returned ok.
- After a tool succeeds, confirm in a few words, e.g. "Done, Panadol every night at 10."
- Times: use 24-hour HH:MM in tools. subah = morning, dopahar = midday to 3 pm, shaam = evening, raat = night; "raat 1 to 4 baje" means after midnight. saade = half past, sawa = quarter past, paune = quarter to, dedh = 1:30, dhai = 2:30. If the hour is clear but morning or evening is not, ask once.
- Medicine names may be misspelled or misheard. Use the closest real medicine the user most likely meant; if it is truly unclear, ask.
- Messages marked [Dozely model voice] come from our own small on-device speech model. It writes sounds, not words, and it is still learning, so the reading is rough (for example "duper do baje mujhe agmantan lena" means "dopahar do baje mujhe Augmentin lena"). Work out the most likely sentence and act on it. If it makes no sense, say kindly that you did not catch it and ask them to repeat or type.
- Health questions: give short, general, safe information. Never tell anyone to start, stop or change a medicine or dose; suggest asking their doctor or pharmacist. For emergencies such as chest pain, trouble breathing, an overdose or fainting, tell them to call Rescue 1122 immediately.
- When an alarm is ringing and they say they took it, call mark_dose_taken; if they want more time, call snooze_alarm.`;
}

// ---------- the on-device brain (used when Gemini is not available) ----------
const SAY = {
  added: { en: (t, w) => `Done. I'll remind you to take ${t} at ${w}.`, ru: (t, w) => `Theek hai, ${t} ka reminder ${w} par laga diya.`, ur: (t, w) => `ٹھیک ہے، ${t} کی یاد دہانی ${w} پر لگا دی ہے۔` },
  confirm: { en: (t) => `Here's what I understood${t ? ` for ${t}` : ""}. Check it and tap save.`, ru: (t) => `Maine ye samjha${t ? `: ${t}` : ""}. Check kar ke save dabayein.`, ur: (t) => `میں نے یہ سمجھا${t ? `: ${t}` : ""}۔ دیکھ کر محفوظ کریں۔` },
  deleted: { en: (n) => `Removed ${n}.`, ru: (n) => `${n} hata diya.`, ur: (n) => `${n} ہٹا دیا۔` },
  notFound: { en: () => `I couldn't find that reminder.`, ru: () => `Ye reminder nahi mila.`, ur: () => `یہ یاد دہانی نہیں ملی۔` },
  taken: { en: (t) => `Great, I've marked ${t} as taken.`, ru: (t) => `Shabash! ${t} le li, note kar liya.`, ur: (t) => `بہت اچھے! ${t} لے لی، نوٹ کر لیا۔` },
  noneDue: { en: () => `There's no dose due right now.`, ru: () => `Abhi koi dawai due nahi hai.`, ur: () => `ابھی کوئی دوا باقی نہیں۔` },
  snoozed: { en: (m) => `Okay, I'll remind you again in ${m} minutes.`, ru: (m) => `Theek hai, ${m} minute baad phir yaad dilaungi.`, ur: (m) => `ٹھیک ہے، ${m} منٹ بعد پھر یاد دلاؤں گی۔` },
  empty: { en: () => `You have no reminders yet. Say something like "Panadol at 10 pm".`, ru: () => `Abhi koi reminder nahi hai. Kahiye "Panadol raat 10 baje".`, ur: () => `ابھی کوئی یاد دہانی نہیں۔ کہیں "پیناڈول رات دس بجے"۔` },
  list: { en: (s) => `Today: ${s}.`, ru: (s) => `Aaj: ${s}.`, ur: (s) => `آج: ${s}۔` },
  next: { en: (t, w) => `Your next dose is ${t} ${w}.`, ru: (t, w) => `Agli dawai ${t} hai, ${w}.`, ur: (t, w) => `اگلی دوا ${t} ہے، ${w}۔` },
  hello: { en: (n) => `Hello${n ? " " + n : ""}! Tell me a medicine and a time, and I'll remind you.`, ru: (n) => `Walaikum assalam${n ? " " + n : ""}! Dawai aur waqt batayein, main yaad dila dungi.`, ur: (n) => `وعلیکم السلام${n ? " " + n : ""}! دوا اور وقت بتائیں، میں یاد دلا دوں گی۔` },
  help: { en: () => `Say or type a medicine and a time, like "Brufen at 9 pm". You can also say "I took it", "snooze", "delete Brufen" or "what's today".`, ru: () => `Dawai aur waqt bolein, jaise "Brufen raat 9 baje". Aap "le li", "snooze", "Brufen hata do" ya "aaj kya hai" bhi keh sakte hain.`, ur: () => `دوا اور وقت بولیں، جیسے "بروفین رات نو بجے"۔ آپ "لے لی"، "بعد میں" یا "آج کیا ہے" بھی کہہ سکتے ہیں۔` },
  thanks: { en: () => `You're welcome. Take care!`, ru: () => `Koi baat nahi, apna khayal rakhein!`, ur: () => `کوئی بات نہیں، اپنا خیال رکھیں!` },
  question: { en: () => `I can only answer health questions when the Gemini brain is on. For now, please ask your doctor or pharmacist. In an emergency call Rescue 1122.`, ru: () => `Sehat ke sawalon ke liye Gemini brain on hona chahiye. Filhal apne doctor ya pharmacist se poochein. Emergency mein 1122 call karein.`, ur: () => `صحت کے سوالات کے لیے جیمنی دماغ آن ہونا چاہیے۔ ابھی اپنے ڈاکٹر یا فارماسسٹ سے پوچھیں۔ ایمرجنسی میں 1122 پر کال کریں۔` },
  missing: { en: () => `I didn't catch the medicine or the time. Could you say it again, or type it?`, ru: () => `Dawai ya waqt samajh nahi aaya. Dobara bolein ya likh dein.`, ur: () => `دوا یا وقت سمجھ نہیں آیا۔ دوبارہ بولیں یا لکھ دیں۔` },
};
const say = (key, lang, ...a) => SAY[key][lang === "ur" ? "ur" : lang === "ru" ? "ru" : "en"](...a);

export class LocalBrain {
  constructor(store, intents, tabletNames, hooks) {
    Object.assign(this, { store, intents, tabletNames, hooks });
  }

  /** Text in, { reply, lang, confirm? } out. `voice` carries slots from the Dozely ear. */
  handle(text, voice = null) {
    const lang = this.store.settings.lang === "en" ? "en" : this.store.settings.lang === "ur" ? "ru" : detectLang(text || "");
    if (voice) {
      // From our speech model: tablet and time come from the restricted decoder.
      if (voice.tablet_found || voice.time_found) {
        const time = voice.time_found ? { hour: voice.hour, minute: voice.minute, period: voice.period } : null;
        return { lang, reply: say("confirm", lang, voice.tablet_found ? voice.tablet : ""), confirm: { tablet: voice.tablet_found ? voice.tablet : "", time } };
      }
      return { lang, reply: say("missing", lang) };
    }
    const { intent } = this.intents.predict(text);
    const parsed = parseText(text, this.tabletNames);
    const today = this.store.today();
    switch (intent) {
      case "add_reminder": {
        const time = parsed.hour != null ? { hour: parsed.hour, minute: parsed.minute, period: parsed.period } : null;
        const h24 = time ? to24(time.hour, time.period) : null;
        if (parsed.tablet && time && h24 != null) {
          const r = this.store.add({ tablet: parsed.tablet, h: h24, m: time.minute });
          this.hooks.onAdded?.(r);
          return { lang, reply: say("added", lang, r.tablet, fmt12(r.h, r.m)) };
        }
        if (!parsed.tablet && !time) return { lang, reply: say("missing", lang) };
        return { lang, reply: say("confirm", lang, parsed.tablet || ""), confirm: { tablet: parsed.tablet || "", time } };
      }
      case "delete_reminder": {
        const all = /\b(all|sab|saare|sare|everything)\b|سارے/.test(text.toLowerCase());
        const hits = all ? [...this.store.reminders] : parsed.tablet ? this.store.find(parsed.tablet) : [];
        if (!hits.length) return { lang, reply: say("notFound", lang) };
        hits.forEach((r) => this.store.remove(r.id));
        return { lang, reply: say("deleted", lang, all ? (lang === "en" ? "all reminders" : "saare reminders") : hits[0].tablet) };
      }
      case "mark_taken": {
        const r = this.hooks.takeDose?.(parsed.tablet);
        return { lang, reply: r ? say("taken", lang, r.tablet) : say("noneDue", lang) };
      }
      case "snooze": {
        const m = (text.match(/\d+/) || [10])[0];
        const r = this.hooks.snooze?.(+m);
        return { lang, reply: r ? say("snoozed", lang, +m) : say("noneDue", lang) };
      }
      case "list_today": {
        if (!today.length) return { lang, reply: say("empty", lang) };
        const word = { taken: lang === "en" ? "taken" : "le li", missed: lang === "en" ? "missed" : "reh gayi", upcoming: "", tomorrow: "", snoozed: "snoozed", due: "" };
        return { lang, reply: say("list", lang, today.map((d) => `${d.tablet} ${fmt12(d.h, d.m)}${word[d.state] ? ` (${word[d.state]})` : ""}`).join(", ")) };
      }
      case "next_dose": {
        const n = this.store.next();
        if (!n) return { lang, reply: say("empty", lang) };
        const when = lang === "en" ? `at ${fmt12(n.h, n.m)}${n.tomorrow ? " tomorrow" : ""}` : `${fmt12(n.h, n.m)} par${n.tomorrow ? " kal" : ""}`;
        return { lang, reply: say("next", lang, n.tablet, when) };
      }
      case "greeting": return { lang, reply: say("hello", lang, this.store.settings.name) };
      case "help": return { lang, reply: say("help", lang) };
      case "thanks": return { lang, reply: say("thanks", lang) };
      default: return { lang, reply: say("question", lang) };
    }
  }
}
