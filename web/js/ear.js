// The Dozely ear: our own speech model (trained from scratch), running in the browser.
import { Features, trimSilence } from "./audio.js";
import { Understander } from "./decoder.js";

export class DozelyEar {
  async load() {
    this.assets = await (await fetch("assets.json")).json();
    this.features = new Features(this.assets);
    this.und = new Understander(this.assets);
    ort.env.wasm.wasmPaths = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/";
    ort.env.wasm.numThreads = 1;
    this.session = await ort.InferenceSession.create("model.onnx", { executionProviders: ["wasm"] });
    return this;
  }

  get tabletNames() { return this.assets.tablet_names; }

  /** 16 kHz mono Float32Array in; tablet, time, fits and the free phonetic reading out. */
  async understand(wav16k) {
    const t0 = performance.now();
    const trimmed = trimSilence(wav16k);
    const { data, frames } = this.features.compute(trimmed);
    const out = await this.session.run({ mel: new ort.Tensor("float32", data, [1, frames, this.assets.n_mels]) });
    const lp = out.log_probs;
    const u = this.und.understand(lp.data, lp.dims[1], lp.dims[2]);
    u.seconds = trimmed.length / this.assets.sr;
    u.ms = Math.round(performance.now() - t0);
    return u;
  }
}
