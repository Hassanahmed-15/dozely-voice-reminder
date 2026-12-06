// Shared server helpers: sessions (signed cookies), password hashing, private Blob storage.
// Files starting with "_" are not exposed as endpoints by Vercel.
import crypto from "node:crypto";
import { put, get } from "@vercel/blob";

const COOKIE = "dz_session";
const DAY = 86400;

export const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");
export const userKey = (email) => sha(String(email).trim().toLowerCase()).slice(0, 40);

function secret() {
  const s = process.env.AUTH_SECRET;
  if (!s) throw new Error("AUTH_SECRET is not set");
  return s;
}

export function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.scryptSync(String(password), salt, 64, { N: 16384, r: 8, p: 1 }).toString("hex");
  return { salt, hash };
}
export function checkPassword(password, salt, hash) {
  const a = Buffer.from(hashPassword(password, salt).hash, "hex"), b = Buffer.from(hash, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const mac = crypto.createHmac("sha256", secret()).update(body).digest("base64url");
  return `${body}.${mac}`;
}
function verify(token) {
  const [body, mac] = String(token || "").split(".");
  if (!body || !mac) return null;
  const want = crypto.createHmac("sha256", secret()).update(body).digest("base64url");
  if (want.length !== mac.length || !crypto.timingSafeEqual(Buffer.from(want), Buffer.from(mac))) return null;
  const p = JSON.parse(Buffer.from(body, "base64url").toString());
  return p.exp > Date.now() / 1000 ? p : null;
}

export function setSession(res, user) {
  const token = sign({ uid: user.uid, name: user.name, email: user.email, exp: Math.floor(Date.now() / 1000) + 30 * DAY });
  res.setHeader("set-cookie", `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${30 * DAY}`);
}
export function clearSession(res) {
  res.setHeader("set-cookie", `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`);
}
export function session(req) {
  const m = (req.headers.cookie || "").match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  try { return m ? verify(m[1]) : null; } catch { return null; }
}

export async function readJson(pathname) {
  const r = await get(pathname, { access: "private", useCache: false });
  if (!r || r.statusCode !== 200) return null;
  return JSON.parse(await new Response(r.stream).text());
}
export async function writeJson(pathname, value) {
  await put(pathname, JSON.stringify(value), { access: "private", allowOverwrite: true, addRandomSuffix: false, contentType: "application/json" });
}

export function only(req, res, method) {
  if (req.method !== method) { res.status(405).json({ error: `${method} only` }); return false; }
  return true;
}
export function needUser(req, res) {
  const s = session(req);
  if (!s) res.status(401).json({ error: "Please sign in to use this feature." });
  return s;
}
