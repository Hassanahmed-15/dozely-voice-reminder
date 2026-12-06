// The alarm: a ringtone made in the browser, plus the spoken reminder on a loop.

export class Ringer {
  constructor() { this.timer = null; this.speaking = null; }

  unlock() {
    if (!this.ctx) { try { this.ctx = new AudioContext(); } catch { return false; } }
    if (this.ctx.state === "suspended") this.ctx.resume();
    return this.ctx.state !== "suspended";
  }

  // A soft marimba-like phrase: rising arpeggio, then a resolving pair.
  chime(at = 0) {
    const ctx = this.ctx;
    if (!ctx) return 0;
    const t0 = ctx.currentTime + at;
    const notes = [[659.25, 0], [783.99, 0.16], [987.77, 0.32], [1318.5, 0.48], [987.77, 0.9], [1318.5, 1.06]];
    for (const [f, dt] of notes) {
      for (const [mult, gain] of [[1, 0.42], [3.98, 0.06]]) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = "sine";
        o.frequency.value = f * mult;
        g.gain.setValueAtTime(0.0001, t0 + dt);
        g.gain.exponentialRampToValueAtTime(gain, t0 + dt + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dt + 0.7);
        o.connect(g).connect(ctx.destination);
        o.start(t0 + dt);
        o.stop(t0 + dt + 0.75);
      }
    }
    navigator.vibrate?.([250, 120, 250, 120, 400]);
    return 1.9;
  }

  playPcm(int16, rate = 24000) {
    const ctx = this.ctx;
    const f = new Float32Array(int16.length);
    for (let i = 0; i < int16.length; i++) f[i] = int16[i] / 32768;
    const b = ctx.createBuffer(1, f.length, rate);
    b.copyToChannel(f, 0);
    const s = ctx.createBufferSource();
    s.buffer = b;
    s.connect(ctx.destination);
    s.start();
    this.speaking = s;
    return b.duration;
  }

  speakFallback(text, lang) {
    if (!("speechSynthesis" in window)) return 0;
    const voices = speechSynthesis.getVoices();
    const want = lang === "ur" ? ["ur", "hi"] : ["en"];
    const v = voices.find((x) => want.some((w) => x.lang.toLowerCase().startsWith(w)));
    if (lang === "ur" && !v) return 0;
    const u = new SpeechSynthesisUtterance(text);
    if (v) u.voice = v;
    u.lang = v?.lang || (lang === "ur" ? "ur-PK" : "en-US");
    u.rate = 0.95;
    speechSynthesis.speak(u);
    return Math.min(8, 1 + text.length / 12);
  }

  /** clips: [{ pcm?: Int16Array, text, lang }]. Loops chime → voice → pause until stop(). */
  start(clips) {
    this.stop();
    this.unlock();
    let i = 0;
    const loop = () => {
      const chimeDur = this.chime();
      this.timer = setTimeout(() => {
        const c = clips[i++ % Math.max(1, clips.length)];
        let dur = 0;
        if (c?.pcm && this.ctx) dur = this.playPcm(c.pcm);
        else if (c) dur = this.speakFallback(c.text, c.lang);
        this.timer = setTimeout(loop, (dur + 1.4) * 1000);
      }, chimeDur * 1000);
    };
    loop();
  }

  stop() {
    clearTimeout(this.timer);
    this.timer = null;
    try { this.speaking?.stop(); } catch {}
    if ("speechSynthesis" in window) speechSynthesis.cancel();
  }
}

export function alarmLines(tablet, name, mode, { last = false } = {}) {
  const ur = `${name ? name + "، " : ""}آپ کی ${tablet} لینے کا وقت ہو گیا ہے۔ آپ کا ٹائم ہو چکا ہے، دوا لے لیں۔${last ? " یہ آخری خوراک ہے، آج ہی اور دوا لے آئیں۔" : ""}`;
  const en = `${name ? name + ", " : ""}it's time to take your ${tablet}. Your medicine time is now.${last ? " This is your last dose, please buy more today." : ""}`;
  if (mode === "ur") return [{ text: ur, lang: "ur" }];
  if (mode === "en") return [{ text: en, lang: "en" }];
  return [{ text: ur, lang: "ur" }, { text: en, lang: "en" }];
}
