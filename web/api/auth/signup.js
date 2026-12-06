import { only, userKey, hashPassword, readJson, writeJson, setSession, sha } from "../_lib.js";

export default async function handler(req, res) {
  if (!only(req, res, "POST")) return;
  const { name = "", email = "", password = "" } = req.body || {};
  const e = String(email).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return res.status(400).json({ error: "Please enter a valid email." });
  if (String(password).length < 8) return res.status(400).json({ error: "Password must be at least 8 characters." });
  const key = userKey(e);
  if (await readJson(`users/${key}.json`)) return res.status(409).json({ error: "An account with this email already exists. Sign in instead." });
  const { salt, hash } = hashPassword(password);
  const user = { uid: sha(key + salt).slice(0, 24), name: String(name).trim().slice(0, 60) || e.split("@")[0], email: e, salt, hash, created: Date.now() };
  await writeJson(`users/${key}.json`, user);
  setSession(res, user);
  res.status(200).json({ user: { name: user.name, email: user.email } });
}
