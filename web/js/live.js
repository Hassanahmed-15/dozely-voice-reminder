// Gemini Live: the cloud brain and voice. Text or audio in, spoken audio out, tools for reminders.
import { GoogleGenAI, Modality } from "../vendor/genai.mjs";
import { Mic, toPcm16Base64, base64ToInt16 } from "./mic.js";

export async function fetchToken(accessCode) {
  const r = await fetch("api/live-token", { method: "POST", headers: { "content-type": "application/json", "x-access-code": accessCode || "" }, body: "{}" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || `token request failed (${r.status})`), { status: r.status });
  return j; // { token, model }
}

/** Plays 24 kHz PCM chunks back to back and reports the output level. */
export class Player {
  constructor(onLevel = () => {}) { this.onLevel = onLevel; this.sources = new Set(); this.quietUntil = 0; }
  ensure() {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 512;
      this.analyser.connect(this.ctx.destination);
      this.head = 0;
      const buf = new Float32Array(512);
      const tick = () => {
        this.analyser.getFloatTimeDomainData(buf);
        let s = 0;
        for (const x of buf) s += x * x;
        if (this.sources.size) this.onLevel(Math.min(1, Math.sqrt(s / buf.length) * 5));
        requestAnimationFrame(tick);
      };
      tick();
    }
    if (this.ctx.state === "suspended") this.ctx.resume();
    return this.ctx;
  }
  play(int16, rate = 24000) {
    const ctx = this.ensure();
    const f = new Float32Array(int16.length);
    for (let i = 0; i < int16.length; i++) f[i] = int16[i] / 32768;
    const b = ctx.createBuffer(1, f.length, rate);
    b.copyToChannel(f, 0);
    const src = ctx.createBufferSource();
    src.buffer = b;
    src.connect(this.analyser);
    this.head = Math.max(this.head, ctx.currentTime + 0.03);
    src.start(this.head);
    this.head += b.duration;
    this.sources.add(src);
    src.onended = () => { this.sources.delete(src); if (!this.sources.size) { this.quietUntil = performance.now() + 450; this.onIdle?.(); } };
  }
  // True while speaking and for a moment after, so the mic does not pick up our own voice.
  get busy() { return this.sources.size > 0 || performance.now() < this.quietUntil; }
  stop() { for (const s of this.sources) { try { s.stop(); } catch {} } this.sources.clear(); this.head = 0; this.quietUntil = performance.now() + 250; }
}

export class LiveBrain {
  constructor({ getAccessCode, instruction, tools, onTool, onUserText, onBotText, onState, onLevel, onClose, getVoice, getVocabulary }) {
    Object.assign(this, { getAccessCode, instruction, tools, onTool, onUserText, onBotText, onState, onLevel, onClose, getVoice, getVocabulary });
    this.player = new Player((v) => this.onLevel?.(v));
    this.player.onIdle = () => { if (!this.listening) this.onState?.("idle"); };
    this.session = null;
    this.listening = false;
  }

  get open() { return !!this.session; }

  async connect({ listen = false } = {}) {
    if (this.session) return;
    this.onState?.("thinking");
    const { token, model } = await fetchToken(this.getAccessCode());
    const ai = new GoogleGenAI({ apiKey: token, httpOptions: { apiVersion: "v1beta" } });
    let ready;
    const setupDone = new Promise((r) => (ready = r));
    this.session = await ai.live.connect({
      model,
      config: {
        responseModalities: [Modality.AUDIO],
        systemInstruction: { parts: [{ text: this.instruction() }] },
        tools: [{ functionDeclarations: this.tools }],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: this.getVoice() } } },
        outputAudioTranscription: {},
        // Urdu first, so speech is written in Urdu script (not Hindi); medicine names as vocabulary.
        inputAudioTranscription: { languageCodes: ["ur-PK", "en-US"], customVocabulary: (this.getVocabulary?.() || []).slice(0, 100) },
      },
      callbacks: {
        onopen: () => {},
        onmessage: (m) => { if (m.setupComplete) ready(); this.message(m); },
        onerror: (e) => console.warn("live error", e?.message || e),
        onclose: (e) => { this.session = null; this.listening = false; this.mic?.stop(); this.onClose?.(e?.reason || ""); },
      },
    });
    await Promise.race([setupDone, new Promise((r) => setTimeout(r, 4000))]);
    this.touch();
    if (listen) await this.startListening();
  }

  touch() {
    clearTimeout(this.idleTimer);
    // Close a quiet text session after two minutes so it does not run up cost.
    this.idleTimer = setTimeout(() => { if (!this.listening && !this.player.busy) this.close(); }, 120000);
  }

  async message(m) {
    const sc = m.serverContent;
    if (sc) {
      if (sc.interrupted) this.player.stop();
      for (const p of sc.modelTurn?.parts || []) {
        if (p.inlineData?.data) { this.onState?.("speaking"); this.player.play(base64ToInt16(p.inlineData.data)); }
      }
      if (sc.inputTranscription?.text) this.onUserText?.(sc.inputTranscription.text);
      if (sc.outputTranscription?.text) this.onBotText?.(sc.outputTranscription.text);
      if (sc.turnComplete) { this.onBotText?.(null); if (!this.player.busy) this.onState?.(this.listening ? "listening" : "idle"); }
    }
    if (m.toolCall?.functionCalls?.length) {
      this.onState?.("thinking");
      const functionResponses = [];
      for (const fc of m.toolCall.functionCalls) {
        let result;
        try { result = await this.onTool(fc.name, fc.args || {}); } catch (e) { result = { ok: false, error: String(e.message || e) }; }
        functionResponses.push({ id: fc.id, name: fc.name, response: { result } });
      }
      this.session?.sendToolResponse({ functionResponses });
    }
    this.touch();
  }

  async sendText(text) {
    await this.connect();
    this.player.stop();
    this.onState?.("thinking");
    this.session.sendClientContent({ turns: [{ role: "user", parts: [{ text }] }], turnComplete: true });
    this.touch();
  }

  async startListening() {
    this.player.ensure(); // inside the tap, so phones allow sound
    await this.connect();
    this.listening = true;
    let pending = [];
    let n = 0;
    this.mic = new Mic({
      onLevel: (v) => { if (!this.player.busy) this.onLevel?.(v); },
      onChunk: (x) => {
        // Half duplex: while Dozely speaks, the speakers leak into the mic and Gemini would hear itself.
        if (this.player.busy) { pending = []; n = 0; return; }
        pending.push(x); n += x.length;
        if (n >= 1600) { // every 0.1 s
          const all = new Float32Array(n); let o = 0;
          for (const c of pending) { all.set(c, o); o += c.length; }
          pending = []; n = 0;
          this.session?.sendRealtimeInput({ audio: { data: toPcm16Base64(all), mimeType: "audio/pcm;rate=16000" } });
        }
      },
    });
    await this.mic.start();
    this.onState?.("listening");
  }

  async stopListening() {
    this.listening = false;
    if (this.mic) { await this.mic.stop(); this.mic = null; }
    try { this.session?.sendRealtimeInput({ audioStreamEnd: true }); } catch {}
    this.onState?.(this.player.busy ? "speaking" : "idle");
    this.touch();
  }

  close() {
    clearTimeout(this.idleTimer);
    try { this.session?.close(); } catch {}
    this.session = null;
  }
}

/** Ask Gemini to read one sentence aloud and return the audio (24 kHz Int16), for alarms. */
export async function speakExactly(text, { voice, accessCode, timeoutMs = 20000 }) {
  const { token, model } = await fetchToken(accessCode);
  const ai = new GoogleGenAI({ apiKey: token, httpOptions: { apiVersion: "v1beta" } });
  const parts = [];
  let done;
  const finished = new Promise((r) => (done = r));
  const session = await ai.live.connect({
    model,
    config: {
      responseModalities: [Modality.AUDIO],
      systemInstruction: { parts: [{ text: "You are a voice. Read the user's message aloud exactly as written, in a warm, caring, unhurried voice. Do not add, translate or explain anything." }] },
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
    },
    callbacks: {
      onmessage: (m) => {
        for (const p of m.serverContent?.modelTurn?.parts || []) if (p.inlineData?.data) parts.push(base64ToInt16(p.inlineData.data));
        if (m.serverContent?.turnComplete) done();
      },
      onerror: () => done(), onclose: () => done(),
    },
  });
  session.sendClientContent({ turns: [{ role: "user", parts: [{ text }] }], turnComplete: true });
  await Promise.race([finished, new Promise((r) => setTimeout(r, timeoutMs))]);
  try { session.close(); } catch {}
  const n = parts.reduce((a, p) => a + p.length, 0);
  if (!n) throw new Error("no audio returned");
  const out = new Int16Array(n);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
