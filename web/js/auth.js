// Sign in, sign up, and keeping the account in sync with this device.
import { mergeData } from "./store.js";

async function call(path, method = "GET", body) {
  const r = await fetch(path, { method, headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined, credentials: "same-origin" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || `Request failed (${r.status})`), { status: r.status });
  return j;
}

export class Auth {
  constructor(store) {
    this.store = store;
    this.user = null;
    this.guest = localStorage.getItem("dozely.guest") === "1";
    this.timer = null;
    store.on(() => this.schedulePush());
    // Pick up changes made on other devices.
    setInterval(() => this.user && document.visibilityState === "visible" && this.sync(), 60000);
    document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && this.user && this.sync());
  }

  async check() {
    try { this.user = (await call("api/auth/me")).user; } catch { this.user = null; }
    if (this.user) await this.pull();
    return this.user;
  }
  async signup(name, email, password) { this.user = (await call("api/auth/signup", "POST", { name, email, password })).user; await this.afterSignIn(); }
  async login(email, password) { this.user = (await call("api/auth/login", "POST", { email, password })).user; await this.afterSignIn(); }
  async logout() { clearTimeout(this.timer); await this.sync(); await call("api/auth/logout", "POST").catch(() => {}); this.user = null; this.setGuest(false); this.store.reset(); }
  setGuest(on) { this.guest = on; try { on ? localStorage.setItem("dozely.guest", "1") : localStorage.removeItem("dozely.guest"); } catch {} }

  async afterSignIn() {
    this.setGuest(false);
    if (!this.store.settings.name && this.user?.name) { this.store.settings.name = this.user.name; }
    await this.pull();
  }

  // Combine the account copy with this device's copy item by item, then save the result to both.
  // A fresh, empty device never overwrites the account.
  async sync() {
    if (!this.user) return;
    if (this.syncing) { this.again = true; return; }
    this.syncing = true;
    try {
      const remote = await call("api/data");
      const remoteEmpty = !(remote.meds?.length || remote.vitals?.length || remote.rx?.length || Object.keys(remote.log || {}).length);
      let merged;
      if (remoteEmpty) merged = this.store.d;
      else if (this.store.empty) merged = remote;
      else merged = mergeData(this.store.d, remote);
      if (merged !== this.store.d) this.store.replace(merged, { quiet: true });
      if (!this.store.empty) await call("api/data", "PUT", this.store.d);
      this.synced = Date.now();
    } catch (e) { console.warn("sync", e.message); }
    finally { this.syncing = false; if (this.again) { this.again = false; this.sync(); } }
  }
  pull() { return this.sync(); }
  push() { return this.sync(); }
  schedulePush() {
    if (!this.user || this.store.applying) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.sync(), 1500);
  }
}
