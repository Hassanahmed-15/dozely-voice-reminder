// Reads a photo of a prescription or a medicine box with Gemini, and double-checks it.
import { GoogleGenAI } from "@google/genai";
import { needUser, only } from "./_lib.js";

// The best model starts first; if it is slow or busy, fast fallbacks join in (hedged requests).
const MODELS = (process.env.VISION_MODEL || "gemini-4-hydrogen,gemini-3.5-flash-lite,gemini-3.1-flash-lite").split(",");
const STAGGER_MS = 12000;
export const config = { maxDuration: 120 };

const MED = {
  type: "object",
  properties: {
    name: { type: "string", description: "Brand name as written, corrected for obvious spelling, e.g. Augmentin" },
    generic: { type: "string", description: "Active ingredient(s), e.g. amoxicillin + clavulanic acid" },
    strength: { type: "string", description: "e.g. 625 mg" },
    form: { type: "string", enum: ["tablet", "capsule", "syrup", "drops", "injection", "inhaler", "cream", "sachet", "other"] },
    dose_qty: { type: "number", description: "Amount per dose in units of the form (tablets, capsules, ml...). 1 if unclear." },
    dose_unit: { type: "string", description: "tablet, capsule, ml, tsp, puff, drop..." },
    as_written: { type: "string", description: "The dosing exactly as written, e.g. 1+0+1, BD, 2 tsp TDS" },
    times: { type: "array", items: { type: "string" }, description: "Suggested 24-hour HH:MM times per day. Empty if only as needed (SOS/PRN)." },
    as_needed: { type: "boolean", description: "True for SOS / PRN / when needed" },
    timing: { type: "string", enum: ["after_food", "before_food", "with_food", "empty_stomach", "bedtime", "any"] },
    duration_days: { type: ["integer", "null"], description: "Course length in days, null if ongoing or not written" },
    for_what_en: { type: "string", description: "What it is usually for, in very simple English (one short sentence)" },
    for_what_ur: { type: "string", description: "Same in simple Urdu script" },
    how_en: { type: "string", description: "How to take it, one short plain-English sentence a patient understands" },
    how_ur: { type: "string", description: "Same in simple Urdu script" },
    confidence: { type: "number", description: "0 to 1: how sure you are this line was read correctly" },
    unclear: { type: "string", description: "What could not be read clearly, or empty" },
  },
  required: ["name", "generic", "form", "dose_qty", "dose_unit", "times", "as_needed", "timing", "for_what_en", "for_what_ur", "how_en", "how_ur", "confidence"],
};
const CHECK = {
  type: "object",
  properties: {
    level: { type: "string", enum: ["danger", "warning", "info"] },
    en: { type: "string", description: "Short plain-English message" },
    ur: { type: "string", description: "Same in simple Urdu script" },
  },
  required: ["level", "en", "ur"],
};
const SCHEMAS = {
  prescription: {
    type: "object",
    properties: {
      is_prescription: { type: "boolean" },
      doctor: { type: "string" }, clinic: { type: "string" }, patient: { type: "string" }, date: { type: "string" },
      diagnosis: { type: "string" },
      medicines: { type: "array", items: MED },
      advice: { type: "string", description: "Non-medicine advice written on it, in English" },
      checks: { type: "array", items: CHECK },
      summary_en: { type: "string", description: "2-3 short sentences for the patient" },
      summary_ur: { type: "string" },
    },
    required: ["is_prescription", "medicines", "checks", "summary_en", "summary_ur"],
  },
  box: {
    type: "object",
    properties: {
      is_medicine: { type: "boolean" },
      medicine: MED,
      pack_count: { type: ["integer", "null"], description: "Number of tablets/capsules in the pack, or null" },
      expiry: { type: "string" },
      manufacturer: { type: "string" },
      checks: { type: "array", items: CHECK },
    },
    required: ["is_medicine", "medicine", "checks"],
  },
};

const PROMPT = {
  prescription: `You are a careful clinical pharmacist in Pakistan helping a patient understand a photo of their prescription.
Read every medicine line. Pakistani notation: "1+0+1" or "1-0-1" = morning + afternoon + night counts; OD = once daily, BD = twice, TDS = three times, QID = four times, HS = at bedtime, SOS/PRN = only when needed, "x 5 days" = duration. Tab = tablet, Cap = capsule, Syp = syrup, tsp = 5 ml.
Suggest times: morning 09:00, afternoon 14:00, night 21:00; before breakfast 08:00; bedtime 22:00; TDS 09:00/15:00/21:00; QID 08:00/12:00/16:00/20:00.
Correct obvious misspellings of real brands sold in Pakistan, but never invent medicines. If a line is unreadable, say so in "unclear" and lower "confidence".
DOUBLE-CHECK and add "checks": same active ingredient prescribed twice (e.g. Panadol and Calpol are both paracetamol) and whether the combined daily amount could pass a safe maximum; well-known dangerous interactions; doses that look unusually high; missing duration for antibiotics; anything unreadable. Use "danger" only for real safety risks. Add an info check reminding them to confirm with their pharmacist.
Write Urdu in simple everyday Urdu script. Keep every sentence short.`,
  box: `You are a careful pharmacist in Pakistan. Read this photo of a medicine pack, strip or bottle.
Extract the brand, active ingredients, strength, form, pack count, expiry and the usual adult dosing printed on it. Suggest a sensible default schedule from the pack directions (times as 24-hour HH:MM), or as_needed true for painkillers taken only when needed.
Add checks for: expired or near-expiry packs, maximum daily dose printed on the pack, and anything unreadable. Write Urdu in simple everyday Urdu script.`,
};

export default async function handler(req, res) {
  if (!only(req, res, "POST")) return;
  if (!needUser(req, res)) return;
  const { kind = "prescription", image = "", mime = "image/jpeg", existing = [] } = req.body || {};
  if (!SCHEMAS[kind]) return res.status(400).json({ error: "kind must be prescription or box" });
  if (!image || image.length > 6_000_000) return res.status(400).json({ error: "Image missing or too large" });
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY, httpOptions: { apiVersion: "v1beta" } });
  const context = existing.length ? `\nThe patient already takes: ${existing.slice(0, 30).join(", ")}. Flag duplicates or interactions with these too.` : "";
  const attempt = async (model) => {
    const r = await ai.models.generateContent({
      model,
      contents: [{ role: "user", parts: [{ inlineData: { mimeType: mime, data: image } }, { text: PROMPT[kind] + context }] }],
      config: { responseMimeType: "application/json", responseJsonSchema: SCHEMAS[kind], temperature: 0.1, abortSignal: AbortSignal.timeout(70000) },
    });
    return { model, data: JSON.parse(r.text) };
  };
  try {
    const out = await new Promise((resolve, reject) => {
      let started = 0, failed = 0, done = false, timer;
      const errs = [];
      const launch = () => {
        clearTimeout(timer);
        if (done || started >= MODELS.length) return;
        const model = MODELS[started++];
        attempt(model).then((r) => { if (!done) { done = true; clearTimeout(timer); resolve(r); } }).catch((e) => {
          console.error("scan failed with", model, e.message);
          errs.push(`${model}: ${e.message.slice(0, 120)}`);
          if (++failed === MODELS.length) reject(new Error(errs.join(" | "))); else launch();
        });
        timer = setTimeout(launch, STAGGER_MS);
      };
      launch();
    });
    return res.status(200).json({ kind, ...out });
  } catch (e) {
    return res.status(502).json({ error: "Could not read the photo right now. Please try again in a minute." , detail: e.message });
  }
}
