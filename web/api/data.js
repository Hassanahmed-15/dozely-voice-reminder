// The signed-in user's medicines, reminders, logs and settings, kept in private storage.
import { needUser, readJson, writeJson } from "./_lib.js";

export default async function handler(req, res) {
  const s = needUser(req, res);
  if (!s) return;
  res.setHeader("cache-control", "no-store");
  const path = `data/${s.uid}.json`;
  if (req.method === "GET") return res.status(200).json((await readJson(path)) || { updated: 0 });
  if (req.method === "PUT") {
    const body = req.body;
    if (!body || typeof body !== "object") return res.status(400).json({ error: "JSON body required" });
    if (JSON.stringify(body).length > 900_000) return res.status(413).json({ error: "Data too large" });
    await writeJson(path, { ...body, updated: body.updated || Date.now() });
    return res.status(200).json({ ok: true });
  }
  res.status(405).json({ error: "GET or PUT" });
}
