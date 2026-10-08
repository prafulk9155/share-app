import mongoose from "mongoose";
import { connection } from "next/server";
import { connectDB } from "@/lib/db/mongoose";
import { getRedis } from "@/lib/redis";
import { getIO } from "@/lib/socket/emitter";

/** Liveness/readiness probe for load balancers. Exposes no internals beyond up/down. */
export async function GET(): Promise<Response> {
  await connection(); // always evaluated at request time, never prerendered
  const checks: Record<string, "ok" | "down" | "disabled"> = {};
  try {
    await connectDB();
    await mongoose.connection.db?.admin().ping();
    checks.mongo = "ok";
  } catch {
    checks.mongo = "down";
  }
  const redis = getRedis();
  if (!redis) checks.redis = "disabled";
  else {
    try {
      await redis.ping();
      checks.redis = "ok";
    } catch {
      checks.redis = "down";
    }
  }
  checks.realtime = getIO() ? "ok" : "down";

  const healthy = checks.mongo === "ok" && checks.redis !== "down";
  return Response.json(
    { status: healthy ? "ok" : "degraded", checks },
    { status: healthy ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
