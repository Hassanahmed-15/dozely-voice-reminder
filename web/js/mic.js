// Microphone capture at 16 kHz mono, with a level meter. Used by both the Dozely model and Gemini Live.

const WORKLET = `
class Tap extends AudioWorkletProcessor {
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) this.port.postMessage(ch.slice(0));
    return true;
  }
}
registerProcessor("dozely-tap", Tap);`;

export class Mic {
  constructor({ onLevel = () => {}, onChunk = null } = {}) {
    this.onLevel = onLevel;
    this.onChunk = onChunk;   // receives Float32Array at 16 kHz while recording
    this.chunks = [];
  }

  async start() {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    try {
      this.ctx = new AudioContext({ sampleRate: 16000 });
      this.src = this.ctx.createMediaStreamSource(this.stream);
      this.ratio = 1;
    } catch {
      // Some browsers cannot mix sample rates; capture natively and downsample ourselves.
      this.ctx = new AudioContext();
      this.src = this.ctx.createMediaStreamSource(this.stream);
      this.ratio = this.ctx.sampleRate / 16000;
    }
    const url = URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" }));
    await this.ctx.audioWorklet.addModule(url);
    this.node = new AudioWorkletNode(this.ctx, "dozely-tap");
    this.chunks = [];
    this.carry = 0;
    this.node.port.onmessage = (e) => {
      const x = this.ratio === 1 ? e.data : this.downsample(e.data);
      this.chunks.push(x);
      let s = 0;
      for (let i = 0; i < x.length; i++) s += x[i] * x[i];
      this.onLevel(Math.min(1, Math.sqrt(s / x.length) * 6));
      if (this.onChunk) this.onChunk(x);
    };
    this.src.connect(this.node);
    this.started = performance.now();
  }

  downsample(x) {
    // Average groups of samples (a simple low-pass) and keep the fractional position between calls.
    const r = this.ratio, out = [];
    let pos = this.carry;
    while (pos + r <= x.length) {
      let s = 0, n = 0;
      for (let i = Math.floor(pos); i < Math.floor(pos + r); i++) { s += x[i]; n++; }
      out.push(n ? s / n : 0);
      pos += r;
    }
    this.carry = pos - x.length;
    return Float32Array.from(out);
  }

  /** Stops and returns everything recorded, as one Float32Array at 16 kHz. */
  async stop() {
    try { this.src?.disconnect(); this.node?.disconnect(); } catch {}
    this.stream?.getTracks().forEach((t) => t.stop());
    await this.ctx?.close().catch(() => {});
    const n = this.chunks.reduce((a, c) => a + c.length, 0);
    const all = new Float32Array(n);
    let o = 0;
    for (const c of this.chunks) { all.set(c, o); o += c.length; }
    this.chunks = [];
    return all;
  }
}

export function toPcm16Base64(f32) {
  const buf = new ArrayBuffer(f32.length * 2), v = new DataView(buf);
  for (let i = 0; i < f32.length; i++) v.setInt16(i * 2, Math.max(-1, Math.min(1, f32[i])) * 0x7fff, true);
  let bin = "";
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export function base64ToInt16(b64) {
  const bin = atob(b64), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Int16Array(bytes.buffer, 0, bytes.length >> 1);
}
