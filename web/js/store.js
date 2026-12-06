// All of Dozely's data: medicines, doses, stock, vitals, prescriptions, settings.
// Saved on this device, and synced to the account when signed in.
import { pad } from "./ui.js";

const KEY = "dozely.v3";
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const uid = () => Math.random().toString(36).slice(2, 9);
const hm = (h, m) => `${pad(h)}:${pad(m)}`;
const toMin = (t) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
const addDays = (key, n) => { const [y, mo, d] = key.split("-").map(Number); return dayKey(new Date(y, mo - 1, d + n)); };

const DEFAULT_SETTINGS = { name: "", ear: "dozely", lang: "auto", voice: "Kore", alarmLang: "both", theme: "auto", refillDays: 3 };

export class Store {
  constructor() {
    this.listeners = new Set();
    let d = null;
    try { d = JSON.parse(localStorage.getItem(KEY)); } catch {}
    this.d = d || { meds: [], log: {}, vitals: [], rx: [], settings: {}, deleted: {}, updated: 0 };
    this.d.deleted ||= {};
    this.d.settings = { ...DEFAULT_SETTINGS, ...this.d.settings };
    if (!d) this.migrate();
  }

  // Bring over reminders from the previous version of the site.
  migrate() {
    let old = [];
    try { old = JSON.parse(localStorage.getItem("dozely.v2.reminders")) || []; } catch {}
    for (const r of old) this.addMed({ name: r.tablet, times: [hm(r.h, r.m)] }, { silent: true });
    try { Object.assign(this.d.settings, JSON.parse(localStorage.getItem("dozely.v2.settings")) || {}); } catch {}
    // A fresh device must not look "newer" than the account, or it would overwrite it with nothing.
    this.save({ touch: old.length > 0 });
  }

  get settings() { return this.d.settings; }
  get meds() { return this.d.meds.filter((m) => !m.archived); }
  get vitalsAll() { return this.d.vitals; }
  get rx() { return this.d.rx; }

  on(fn) { this.listeners.add(fn); }
  save({ touch = true } = {}) {
    if (touch) this.d.updated = Date.now();
    try { localStorage.setItem(KEY, JSON.stringify(this.d)); } catch {}
    this.listeners.forEach((fn) => fn());
  }
  get empty() { return !this.d.meds.length && !this.d.vitals.length && !this.d.rx.length && !Object.keys(this.d.log).length && !Object.keys(this.d.deleted || {}).length && !this.d.wiped; }
  /** Delete everything, in a way that also deletes it on other devices after syncing. */
  wipe() {
    for (const x of [...this.d.meds, ...this.d.vitals, ...this.d.rx]) this.d.deleted[x.id] = Date.now();
    Object.assign(this.d, { meds: [], vitals: [], rx: [], log: {}, wiped: Date.now() });
    this.save();
  }
  /** Forget this device's copy (after signing out). */
  reset() {
    const theme = this.d.settings.theme;
    this.d = { meds: [], log: {}, vitals: [], rx: [], deleted: {}, settings: { ...DEFAULT_SETTINGS, theme }, updated: 0 };
    this.applying = true; this.save({ touch: false }); this.applying = false;
  }
  replace(data, { quiet = false } = {}) {
    this.d = { meds: [], log: {}, vitals: [], rx: [], deleted: {}, ...data };
    this.d.settings = { ...DEFAULT_SETTINGS, ...data.settings };
    this.applying = quiet;
    this.save({ touch: false });
    this.applying = false;
  }

  // ---------- medicines ----------
  addMed(p, { silent = false } = {}) {
    const m = {
      id: uid(), name: (p.name || "").trim(), generic: p.generic || "", strength: p.strength || "", form: p.form || "tablet",
      doseQty: Number(p.doseQty) || 1, unit: p.unit || (p.form === "syrup" ? "tsp" : p.form || "tablet"),
      times: [...new Set((p.times || []).filter((t) => /^\d{2}:\d{2}$/.test(t)))].sort(),
      asNeeded: !!p.asNeeded, timing: p.timing || "any", durationDays: p.durationDays ? Number(p.durationDays) : null,
      startDay: p.startDay || dayKey(), stock: p.stock === "" || p.stock == null ? null : Number(p.stock),
      forWhat: p.forWhat || null, how: p.how || null, notes: p.notes || "", source: p.source || "manual", rxId: p.rxId || null,
      created: Date.now(),
    };
    if (!m.name) throw new Error("Medicine name is required");
    if (!m.times.length && !m.asNeeded) m.asNeeded = true;
    this.d.meds.push(m);
    if (!silent) this.save();
    return m;
  }
  updateMed(id, patch) {
    const m = this.d.meds.find((x) => x.id === id);
    if (!m) return null;
    Object.assign(m, patch, { edited: Date.now() });
    if (patch.times) m.times = [...new Set(patch.times)].sort();
    this.save();
    return m;
  }
  removeMed(id) { this.d.meds = this.d.meds.filter((m) => m.id !== id); this.d.deleted[id] = Date.now(); this.save(); }
  med(id) { return this.d.meds.find((m) => m.id === id); }
  findMeds(name) {
    const n = (name || "").toLowerCase().trim();
    if (!n) return [];
    return this.meds.filter((m) => m.name.toLowerCase().includes(n) || n.includes(m.name.toLowerCase()) || (m.generic && m.generic.toLowerCase().includes(n)));
  }
  activeOn(m, key) {
    if (key < m.startDay) return false;
    if (m.durationDays && key >= addDays(m.startDay, m.durationDays)) return false;
    return true;
  }
  courseDay(m, key = dayKey()) {
    if (!m.durationDays) return null;
    const [a, b] = [m.startDay, key].map((k) => new Date(k + "T00:00").getTime());
    return { day: Math.floor((b - a) / 86400000) + 1, of: m.durationDays };
  }

  // ---------- schedule ----------
  status(key, day = dayKey()) { return this.d.log[day]?.[key]; }
  setStatus(key, value, day = dayKey()) {
    this.d.log[day] = { ...(this.d.log[day] || {}), [key]: { ...value, t: Date.now() } };
    const days = Object.keys(this.d.log).sort();
    while (days.length > 60) delete this.d.log[days.shift()];
    this.save();
  }

  /** Doses for a day, in time order, each with its state. */
  doses(date = new Date()) {
    const key = dayKey(date), now = new Date(), isToday = key === dayKey(now);
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const out = [];
    for (const m of this.meds) {
      if (m.asNeeded || !this.activeOn(m, key)) continue;
      for (const t of m.times) {
        const k = `${m.id}@${t}`, s = this.status(k, key), at = toMin(t);
        const createdLate = dayKey(new Date(m.created)) === key && new Date(m.created).getHours() * 60 + new Date(m.created).getMinutes() > at;
        let state = (s?.state !== "undone" && s?.state) || (!isToday ? (key < dayKey(now) ? "missed" : "upcoming") : at > nowMin ? "upcoming" : createdLate ? "later" : at > nowMin - 30 ? "due" : "missed");
        if (s?.state === "snoozed" && s.until <= Date.now()) state = "due";
        out.push({ key: k, med: m, time: t, h: Math.floor(at / 60), m: at % 60, state, at: s?.at, until: s?.until });
      }
    }
    return out.sort((a, b) => a.time.localeCompare(b.time));
  }

  next(now = new Date()) {
    const today = this.doses(now).find((d) => d.state === "upcoming" || d.state === "snoozed");
    const nowMin = now.getHours() * 60 + now.getMinutes();
    if (today) return { ...today, inMin: today.state === "snoozed" ? Math.max(0, Math.round((today.until - Date.now()) / 60000)) : today.h * 60 + today.m - nowMin };
    const tomorrow = this.doses(new Date(now.getTime() + 86400000))[0];
    return tomorrow ? { ...tomorrow, inMin: 24 * 60 - nowMin + tomorrow.h * 60 + tomorrow.m, tomorrow: true } : null;
  }

  /** Mark a dose taken and use up stock. Returns { dose, med, last, stock } or null. */
  take(key) {
    const [id, time] = key.split("@");
    const m = this.med(id);
    if (!m) return null;
    this.setStatus(key, { state: "taken", at: Date.now() });
    return { med: m, time, ...this.useStock(m) };
  }
  takeAsNeeded(id) {
    const m = this.med(id);
    if (!m) return null;
    this.setStatus(`${id}@prn-${Date.now()}`, { state: "taken", at: Date.now() });
    return { med: m, ...this.useStock(m) };
  }
  useStock(m) {
    if (m.stock == null) return { stock: null, last: false };
    m.stock = Math.max(0, +(m.stock - m.doseQty).toFixed(2));
    m.edited = Date.now();
    this.save();
    return { stock: m.stock, last: m.stock < m.doseQty, low: this.stockInfo(m).low };
  }
  untake(key) {
    const [id] = key.split("@");
    const m = this.med(id);
    if (m && m.stock != null && this.status(key)?.state === "taken") { m.stock = +(m.stock + m.doseQty).toFixed(2); m.edited = Date.now(); }
    const day = this.d.log[dayKey()];
    if (day) day[key] = { state: "undone", t: Date.now() };
    this.save();
  }
  takenAsNeededToday(id) {
    return Object.entries(this.d.log[dayKey()] || {}).filter(([k, v]) => k.startsWith(`${id}@prn-`) && v.state === "taken").length;
  }

  // ---------- stock ----------
  stockInfo(m) {
    if (m.stock == null) return { known: false };
    const perDay = m.asNeeded ? null : m.doseQty * Math.max(1, m.times.length);
    const daysLeft = perDay ? m.stock / perDay : null;
    const out = m.stock <= 0, last = !out && m.stock < m.doseQty * 2;
    const low = out || last || (daysLeft != null && daysLeft <= this.settings.refillDays);
    return { known: true, stock: m.stock, daysLeft, perDay, low, last, out };
  }
  lowStock() { return this.meds.map((m) => ({ med: m, ...this.stockInfo(m) })).filter((x) => x.known && x.low); }
  refill(id, n, mode = "add") {
    const m = this.med(id);
    if (!m) return null;
    m.stock = mode === "set" ? Math.max(0, n) : (m.stock || 0) + n;
    m.edited = Date.now();
    this.save();
    return m;
  }

  // ---------- vitals ----------
  addVital(v) { const x = { id: uid(), at: Date.now(), ...v }; this.d.vitals.push(x); this.save(); return x; }
  removeVital(id) { this.d.vitals = this.d.vitals.filter((v) => v.id !== id); this.d.deleted[id] = Date.now(); this.save(); }
  vitals(kind, days = 30) {
    const since = Date.now() - days * 86400000;
    return this.d.vitals.filter((v) => v.kind === kind && v.at >= since).sort((a, b) => a.at - b.at);
  }

  // ---------- prescriptions ----------
  addRx(rx) { const x = { id: uid(), at: Date.now(), ...rx }; this.d.rx.unshift(x); this.d.rx = this.d.rx.slice(0, 30); this.save(); return x; }

  // ---------- for the AI ----------
  summary() {
    const doses = this.doses();
    return {
      medicines: this.meds.map((m) => {
        const s = this.stockInfo(m), c = this.courseDay(m);
        return {
          name: m.name, strength: m.strength, dose: `${m.doseQty} ${m.unit}`, times: m.asNeeded ? "as needed" : m.times, timing: m.timing,
          course: c ? `day ${c.day} of ${c.of}` : "ongoing", stock_left: s.known ? s.stock : "not tracked",
          days_left: s.daysLeft != null ? Math.floor(s.daysLeft) : undefined, refill_soon: s.low || undefined,
          today: m.asNeeded ? `${this.takenAsNeededToday(m.id)} taken` : doses.filter((d) => d.med.id === m.id).map((d) => `${d.time} ${d.state}`).join(", "),
        };
      }),
      last_bp: this.vitals("bp", 60).slice(-3).map((v) => `${v.sys}/${v.dia}${v.pulse ? ` pulse ${v.pulse}` : ""} (${new Date(v.at).toLocaleDateString()})`),
      last_sugar: this.vitals("sugar", 60).slice(-3).map((v) => `${v.value} mg/dL ${v.context} (${new Date(v.at).toLocaleDateString()})`),
    };
  }
}

// ---------- sync: combine two copies without losing anything ----------
export function mergeData(a, b) {
  const deleted = { ...(b.deleted || {}), ...(a.deleted || {}) };
  const stamp = (x) => x.edited || x.created || x.at || 0;
  const byId = (xa = [], xb = []) => {
    const m = new Map();
    for (const x of [...xb, ...xa]) { const p = m.get(x.id); if (!p || stamp(x) >= stamp(p)) m.set(x.id, x); }
    return [...m.values()].filter((x) => !deleted[x.id]);
  };
  const wiped = Math.max(a.wiped || 0, b.wiped || 0);
  const log = {};
  for (const day of new Set([...Object.keys(a.log || {}), ...Object.keys(b.log || {})])) {
    const la = a.log?.[day] || {}, lb = b.log?.[day] || {};
    log[day] = {};
    for (const k of new Set([...Object.keys(la), ...Object.keys(lb)])) {
      const x = la[k], y = lb[k];
      const pick = !x ? y : !y ? x : (x.t || x.at || 0) >= (y.t || y.at || 0) ? x : y;
      if ((pick.t || pick.at || 0) >= wiped) log[day][k] = pick;
    }
  }
  const newer = (a.updated || 0) >= (b.updated || 0) ? a : b;
  return {
    meds: byId(a.meds, b.meds).filter((x) => stamp(x) >= wiped), vitals: byId(a.vitals, b.vitals).filter((x) => stamp(x) >= wiped),
    rx: byId(a.rx, b.rx).filter((x) => stamp(x) >= wiped).sort((x, y) => y.at - x.at).slice(0, 30), wiped,
    log, deleted, settings: { ...(newer === a ? b : a).settings, ...newer.settings },
    updated: Math.max(a.updated || 0, b.updated || 0),
  };
}

// ---------- medical ranges ----------
export function bpClass(sys, dia) {
  if (sys >= 180 || dia >= 120) return { label: "Very high – get help now", tone: "bad", urgent: true };
  if (sys < 90 || dia < 60) return { label: "Low", tone: "warn" };
  if (sys >= 140 || dia >= 90) return { label: "High (stage 2)", tone: "bad" };
  if (sys >= 130 || dia >= 80) return { label: "High (stage 1)", tone: "warn" };
  if (sys >= 120) return { label: "Elevated", tone: "warn" };
  return { label: "Normal", tone: "ok" };
}
export function sugarClass(v, context = "random") {
  if (v < 54) return { label: "Very low – eat sugar now", tone: "bad", urgent: true };
  if (v < 70) return { label: "Low", tone: "bad" };
  if (v > 300) return { label: "Very high – get help", tone: "bad", urgent: true };
  if (context === "fasting") return v < 100 ? { label: "Normal", tone: "ok" } : v < 126 ? { label: "Above normal", tone: "warn" } : { label: "High", tone: "bad" };
  if (context === "after_meal") return v < 140 ? { label: "Normal", tone: "ok" } : v < 200 ? { label: "Above normal", tone: "warn" } : { label: "High", tone: "bad" };
  return v < 140 ? { label: "Normal", tone: "ok" } : v < 200 ? { label: "Above normal", tone: "warn" } : { label: "High", tone: "bad" };
}

// ---------- audio cache (IndexedDB) for the alarm voice ----------
let dbp = null;
function db() {
  if (!dbp) dbp = new Promise((res, rej) => {
    const r = indexedDB.open("dozely-audio", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("clips");
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
export async function cacheGet(key) {
  try { const d = await db(); return await new Promise((res) => { const q = d.transaction("clips").objectStore("clips").get(key); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); }); } catch { return null; }
}
export async function cacheSet(key, value) {
  try { const d = await db(); await new Promise((res) => { const t = d.transaction("clips", "readwrite"); t.objectStore("clips").put(value, key); t.oncomplete = res; t.onerror = res; }); } catch {}
}
