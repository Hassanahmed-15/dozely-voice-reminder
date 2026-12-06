import { only, userKey, checkPassword, readJson, setSession } from "../_lib.js";

export default async function handler(req, res) {
  if (!only(req, res, "POST")) return;
  const { email = "", password = "" } = req.body || {};
  const user = await readJson(`users/${userKey(email)}.json`);
  if (!user || !checkPassword(password, user.salt, user.hash)) {
    await new Promise((r) => setTimeout(r, 600)); // slow down guessing
    return res.status(401).json({ error: "Wrong email or password." });
  }
  setSession(res, user);
  res.status(200).json({ user: { name: user.name, email: user.email } });
}
