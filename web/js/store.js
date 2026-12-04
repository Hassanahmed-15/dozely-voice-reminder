// Reminders, today's doses, settings and a small audio cache. Everything stays on this device.

const KEY = { rem: "dozely.v2.reminders", log: "dozely.v2.log", set: "dozely.v2.settings" };
const read = (k, fallback) => { try { return JSON.parse(localStorage.getItem(k)) ?? fallback; } catch { return fallback; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

export const pad = (n) => String(n).padStart(2, "0");
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fmt12 = (h, m) => `${(h % 12) || 12}:${pad(m)} ${h < 12 ? "AM" : "PM"}`;
export const uid = () => Math.random().toString(36).slice(2, 8);

const DEFAULTS = { name: "", ear: "dozely", lang: "auto", voice: "Kore", alarmLang: "both", accessCode: "" };

export class Store {
  constructor() {
    this.listeners = new Set();
    this.settings = { ...DEFAULTS, ...read(KEY.set, {}) };
    this.reminders = read(KEY.rem, null);
    if (!this.reminders) {
      // Bring over reminders saved by the first version of the page.
      const old = read("dozely.reminders", []);
      this.reminders = old.map((r) => ({ id: uid(), tablet: r.tablet, h: r.h, m: r.m, repeat: "daily", created: Date.now() }));
      this.saveReminders();
    }
    this.log = read(KEY.log, {});
  }

  on(fn) { this.listeners.add(fn); }
  emit() { this.listeners.forEach((fn) => fn()); }
  saveReminders() { write(KEY.rem, this.reminders); this.emit(); }
  saveLog() { write(KEY.log, this.log); this.emit(); }
  saveSettings() { write(KEY.set, this.settings); this.emit(); }

  add({ tablet, h, m, repeat = "daily", note = "" }) {
    const r = { id: uid(), tablet: tablet.trim(), h, m, repeat, note, created: Date.now(), day: repeat === "once" ? this.onceDay(h, m) : null };
    this.reminders.push(r);
    this.saveReminders();
    return r;
  }

  // A one-time reminder for a time already passed today means tomorrow.
  onceDay(h, m) {
    const d = new Date();
    if (h * 60 + m <= d.getHours() * 60 + d.getMinutes()) d.setDate(d.getDate() + 1);
    return dayKey(d);
  }

  remove(id) { this.reminders = this.reminders.filter((r) => r.id !== id); this.saveReminders(); }
  find(name) {
    const n = (name || "").toLowerCase().trim();
    if (!n) return [];
    return this.reminders.filter((r) => r.tablet.toLowerCase().includes(n) || n.includes(r.tablet.toLowerCase()));
  }

  status(id, day = dayKey()) { return this.log[day]?.[id]; }
  setStatus(id, value, day = dayKey()) {
    this.log[day] = { ...(this.log[day] || {}), [id]: value };
    // keep two weeks of history
    const keys = Object.keys(this.log).sort();
    while (keys.length > 14) delete this.log[keys.shift()];
    this.saveLog();
  }

  /** Today's doses in time order, each with its status. */
  today(now = new Date()) {
    const key = dayKey(now), mins = now.getHours() * 60 + now.getMinutes();
    return this.reminders
      .filter((r) => r.repeat !== "once" || r.day === key)
      .map((r) => {
        const s = this.status(r.id, key);
        const at = r.h * 60 + r.m;
        const createdToday = dayKey(new Date(r.created)) === key && new Date(r.created).getHours() * 60 + new Date(r.created).getMinutes() > at;
        let state = s?.state || (at > mins ? "upcoming" : createdToday ? "tomorrow" : "missed");
        if (s?.state === "snoozed" && s.until < Date.now()) state = "due";
        return { ...r, state, takenAt: s?.at, until: s?.until };
      })
      .sort((a, b) => a.h * 60 + a.m - (b.h * 60 + b.m));
  }

  next(now = new Date()) {
    const mins = now.getHours() * 60 + now.getMinutes();
    const todayNext = this.today(now).find((d) => d.state === "upcoming" || d.state === "snoozed");
    if (todayNext) return { ...todayNext, inMin: todayNext.state === "snoozed" ? Math.max(0, Math.round((todayNext.until - Date.now()) / 60000)) : todayNext.h * 60 + todayNext.m - mins };
    const daily = this.reminders.filter((r) => r.repeat !== "once").sort((a, b) => a.h * 60 + a.m - (b.h * 60 + b.m))[0];
    return daily ? { ...daily, inMin: 24 * 60 - mins + daily.h * 60 + daily.m, tomorrow: true } : null;
  }

  summary() {
    return this.reminders.map((r) => {
      const st = this.status(r.id)?.state;
      return { id: r.id, medicine: r.tablet, time: `${pad(r.h)}:${pad(r.m)}`, repeat: r.repeat, today: st || "not yet" };
    });
  }
}

// ---------- audio cache (IndexedDB) ----------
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
