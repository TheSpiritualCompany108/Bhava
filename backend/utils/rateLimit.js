import mongoose from "mongoose";
import RateLimit from "../models/RateLimit.js";

const memBuckets = new Map();

function memIncrement(bucketKey, resetAtMs) {
  const now = Date.now();
  if (memBuckets.size > 10000) {
    for (const [k, v] of memBuckets) {
      if (v.resetAtMs <= now) memBuckets.delete(k);
    }
  }
  const cur = memBuckets.get(bucketKey);
  if (!cur || cur.resetAtMs <= now) {
    const next = { count: 1, resetAtMs };
    memBuckets.set(bucketKey, next);
    return 1;
  }
  cur.count += 1;
  return cur.count;
}

export function clientIp(req) {
  return String(req.ip || req.socket?.remoteAddress || "unknown").slice(0, 128);
}

/**
 * Fixed-window rate limiter using MongoDB TTL buckets when connected (shared across
 * serverless instances), falling back safely to in-memory buckets if DB is unavailable.
 */
export function createRateLimiter({
  name,
  windowMs,
  max,
  message = "Too many requests. Please try again in a few minutes.",
  keyFn = clientIp,
  useDatabase = true,
}) {
  return async (req, res, next) => {
    try {
      const now = Date.now();
      const bucket = Math.floor(now / windowMs);
      const resetAtMs = (bucket + 1) * windowMs;
      const clientKey = String(keyFn(req) || "unknown").slice(0, 180);
      const bucketKey = `${name}:${bucket}:${clientKey}`;

      let count;
      if (useDatabase && mongoose.connection.readyState === 1) {
        try {
          const doc = await RateLimit.findOneAndUpdate(
            { key: bucketKey },
            { $inc: { count: 1 }, $setOnInsert: { resetAt: new Date(resetAtMs) } },
            { upsert: true, new: true },
          ).lean();
          count = doc?.count ?? 1;
        } catch {
          // Never block legitimate users if the rate-limit store hiccups
          count = memIncrement(bucketKey, resetAtMs);
        }
      } else {
        count = memIncrement(bucketKey, resetAtMs);
      }

      if (count > max) {
        const retryAfter = Math.max(1, Math.ceil((resetAtMs - now) / 1000));
        res.setHeader("Retry-After", String(retryAfter));
        return res.status(429).json({ success: false, retryAfter, message });
      }
      next();
    } catch {
      next();
    }
  };
}
