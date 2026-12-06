import { session } from "../_lib.js";
export default function handler(req, res) {
  res.setHeader("cache-control", "no-store");
  const s = session(req);
  return s ? res.status(200).json({ user: { name: s.name, email: s.email } }) : res.status(401).json({ user: null });
}
