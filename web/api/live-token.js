// Gives the browser a short-lived, single-use Gemini Live token. The real API key stays on the server.
import { GoogleGenAI } from "@google/genai";

export const LIVE_MODEL = process.env.LIVE_MODEL || "gemini-4-live";

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  const key = process.env.GEMINI_API_KEY;
  if (!key) return res.status(503).json({ error: "Gemini is not configured on this site." });
  const code = process.env.ACCESS_CODE;
  if (code && req.headers["x-access-code"] !== code) return res.status(401).json({ error: "Wrong or missing access code (Settings)." });
  try {
    const client = new GoogleGenAI({ apiKey: key, httpOptions: { apiVersion: "v1beta" } });
    const now = Date.now();
    const token = await client.authTokens.create({
      config: {
        uses: 1,
        expireTime: new Date(now + 30 * 60 * 1000).toISOString(),
        newSessionExpireTime: new Date(now + 60 * 1000).toISOString(),
        // No liveConnectConstraints: setting them locks the whole session config to the token's,
        // which silently drops the page's system instruction, tools and voice.
      },
    });
    res.setHeader("cache-control", "no-store");
    return res.status(200).json({ token: token.name, model: LIVE_MODEL });
  } catch (e) {
    console.error("token error", e);
    return res.status(502).json({ error: "Could not get a Gemini token: " + (e.message || e) });
  }
}
