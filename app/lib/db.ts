import mongoose from "mongoose";

const MONGODB_URI = process.env.MONGODB_URI;

// Use globalThis (survives across serverless hot-reloads in dev,
// and across requests in long-lived Node processes).
const g = globalThis as unknown as {
  _mongooseCache?: { conn: typeof mongoose | null; promise: Promise<typeof mongoose> | null };
};

if (!g._mongooseCache) {
  g._mongooseCache = { conn: null, promise: null };
}
const cached = g._mongooseCache;

export async function connectDB() {
  if (cached.conn) return cached.conn;

  if (!MONGODB_URI) {
    throw new Error("MONGODB_URI is not defined in environment variables");
  }

  if (!cached.promise) {
    cached.promise = mongoose.connect(MONGODB_URI, {
      bufferCommands: false,
      // Atlas M0 free tier allows max 500 connections total.
      // Keep pool small for serverless (many instances share the cluster).
      maxPoolSize: 5,
      minPoolSize: 1,
      serverSelectionTimeoutMS: 5000,
      socketTimeoutMS: 45000,
    });
  }

  try {
    cached.conn = await cached.promise;
  } catch (e) {
    cached.promise = null;
    throw e;
  }

  return cached.conn;
}
