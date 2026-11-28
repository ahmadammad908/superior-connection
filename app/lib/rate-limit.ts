/**
 * Rate limiter backed by MongoDB (works on serverless, no extra service needed).
 *
 * Stores a single counter document per (userId + action) with a TTL index.
 * The TTL index auto-deletes expired windows so the collection stays tiny.
 *
 * WHY MongoDB instead of Upstash Redis:
 *  - You are already on Atlas M0 (free), so no new service, no new secret,
 *    no new billing, no extra latency to a Redis endpoint. The collection
 *    will never hold more than ~1 000 small documents at peak (1 per user
 *    per action window). That is negligible on M0.
 */

import mongoose, { Schema, models, model } from "mongoose";
import { connectDB } from "./db";

/* ------------------------------------------------------------------ */
/*  Schema – auto-created on first use                                */
/* ------------------------------------------------------------------ */

interface IRateLimit {
  key: string; // `${action}:${userId}`
  count: number;
  expiresAt: Date;
}

const RateLimitSchema = new Schema<IRateLimit>({
  key: { type: String, required: true, unique: true },
  count: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true, index: { expires: 0 } }, // TTL index
});

// Prevent model recompilation in dev HMR
if (models.RateLimit) {
  delete models.RateLimit;
}
const RateLimit = model<IRateLimit>("RateLimit", RateLimitSchema);

/* ------------------------------------------------------------------ */
/*  Public API                                                        */
/* ------------------------------------------------------------------ */

/**
 * Check + increment a rate-limit counter.
 *
 * @returns `{ allowed: true }` or `{ allowed: false, retryAfterSeconds }`
 */
export async function checkRateLimit(
  userId: string,
  action: string,
  maxRequests: number,
  windowSeconds: number
): Promise<{ allowed: boolean; retryAfterSeconds?: number }> {
  await connectDB();

  const key = `${action}:${userId}`;
  const now = new Date();

  // Atomically find-or-create the counter and increment it.
  const doc = await RateLimit.findOneAndUpdate(
    { key, expiresAt: { $gt: now } }, // only match a live window
    { $inc: { count: 1 } },
    { new: true, upsert: false }
  );

  if (!doc) {
    // No live window → start a new one
    try {
      await RateLimit.findOneAndUpdate(
        { key },
        { count: 1, expiresAt: new Date(now.getTime() + windowSeconds * 1000) },
        { upsert: true, new: true }
      );
    } catch {
      // race condition: another request created it first – just increment
      const raced = await RateLimit.findOneAndUpdate(
        { key, expiresAt: { $gt: now } },
        { $inc: { count: 1 } },
        { new: true }
      );
      if (raced && raced.count > maxRequests) {
        const retryAfter = Math.ceil(
          (raced.expiresAt.getTime() - now.getTime()) / 1000
        );
        return { allowed: false, retryAfterSeconds: Math.max(1, retryAfter) };
      }
    }
    return { allowed: true };
  }

  if (doc.count > maxRequests) {
    const retryAfter = Math.ceil(
      (doc.expiresAt.getTime() - now.getTime()) / 1000
    );
    return { allowed: false, retryAfterSeconds: Math.max(1, retryAfter) };
  }

  return { allowed: true };
}
