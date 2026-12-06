// Tells the page whether the Gemini brain is available, without revealing anything secret.
export default function handler(req, res) {
  res.setHeader("cache-control", "no-store");
  res.status(200).json({
    ai: Boolean(process.env.GEMINI_API_KEY),
    model: process.env.LIVE_MODEL || "gemini-4-live",
    accounts: Boolean(process.env.AUTH_SECRET && process.env.BLOB_READ_WRITE_TOKEN),
  });
}
