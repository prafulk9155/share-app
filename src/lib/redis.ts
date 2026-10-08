import { Redis } from "ioredis";
import { getEnv } from "@/lib/config/env";
import { getSingleton, setSingleton } from "@/lib/global";
import { logger } from "@/lib/logger";

/**
 * Shared Redis client, or null when REDIS_URL is not configured (single
 * instance development mode). Everything that needs cross-instance state
 * (Socket.IO adapter, presence, rate limits) checks this and falls back to an
 * in-memory implementation.
 */
export function getRedis(): Redis | null {
  const url = getEnv().REDIS_URL;
  if (!url) return null;
  let client = getSingleton<Redis>("redis");
  if (!client) {
    client = createRedisClient("main");
    setSingleton("redis", client);
  }
  return client;
}

export function createRedisClient(name: string): Redis {
  const url = getEnv().REDIS_URL;
  if (!url) throw new Error("REDIS_URL is not configured");
  const client = new Redis(url, {
    maxRetriesPerRequest: 3,
    enableAutoPipelining: true,
    connectionName: `pulse:${name}`,
  });
  client.on("error", (err) => logger.error({ err, client: name }, "redis error"));
  return client;
}
