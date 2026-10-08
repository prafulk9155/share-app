import type { Redis } from "ioredis";
import { getEnv } from "@/lib/config/env";
import { RateLimitError } from "@/lib/errors";
import { singleton } from "@/lib/global";
import { getRedis } from "@/lib/redis";

export interface RateLimitRule {
  limit: number;
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterMs: number;
}

export interface RateLimiter {
  consume(key: string, rule: RateLimitRule): Promise<RateLimitResult>;
  reset(key: string): Promise<void>;
}

/** Fixed-window counter kept in process memory (single instance / tests). */
export class MemoryRateLimiter implements RateLimiter {
  private buckets = new Map<string, { count: number; resetAt: number }>();
  private lastSweep = Date.now();

  async consume(key: string, rule: RateLimitRule): Promise<RateLimitResult> {
    const now = Date.now();
    this.sweep(now);
    let bucket = this.buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + rule.windowMs };
      this.buckets.set(key, bucket);
    }
    bucket.count += 1;
    const allowed = bucket.count <= rule.limit;
    return {
      allowed,
      limit: rule.limit,
      remaining: Math.max(0, rule.limit - bucket.count),
      retryAfterMs: allowed ? 0 : bucket.resetAt - now,
    };
  }

  async reset(key: string): Promise<void> {
    this.buckets.delete(key);
  }

  private sweep(now: number) {
    if (now - this.lastSweep < 60_000) return;
    this.lastSweep = now;
    for (const [key, bucket] of this.buckets) {
      if (bucket.resetAt <= now) this.buckets.delete(key);
    }
  }
}

const CONSUME_SCRIPT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
local ttl = redis.call('PTTL', KEYS[1])
return { count, ttl }
`;

/** Fixed-window counter shared by every instance through Redis. */
export class RedisRateLimiter implements RateLimiter {
  constructor(private readonly redis: Redis) {}

  async consume(key: string, rule: RateLimitRule): Promise<RateLimitResult> {
    const [count, ttl] = (await this.redis.eval(CONSUME_SCRIPT, 1, `rl:${key}`, String(rule.windowMs))) as [
      number,
      number,
    ];
    const allowed = count <= rule.limit;
    return {
      allowed,
      limit: rule.limit,
      remaining: Math.max(0, rule.limit - count),
      retryAfterMs: allowed ? 0 : Math.max(ttl, 0),
    };
  }

  async reset(key: string): Promise<void> {
    await this.redis.del(`rl:${key}`);
  }
}

export function getRateLimiter(): RateLimiter {
  return singleton<RateLimiter>("rateLimiter", () => {
    const redis = getRedis();
    return redis ? new RedisRateLimiter(redis) : new MemoryRateLimiter();
  });
}

export type RateLimitName = "login" | "loginIp" | "register" | "search" | "message" | "upload" | "passwordReset" | "report" | "typing" | "chatRequest" | "verifyEmail" | "post";

export function getRateLimitRule(name: RateLimitName): RateLimitRule {
  const env = getEnv();
  switch (name) {
    case "login":
      return env.RATE_LIMIT_LOGIN;
    case "loginIp":
      // A single IP may try several accounts, but not unboundedly.
      return { limit: env.RATE_LIMIT_LOGIN.limit * 6, windowMs: env.RATE_LIMIT_LOGIN.windowMs };
    case "register":
      return env.RATE_LIMIT_REGISTER;
    case "search":
      return env.RATE_LIMIT_SEARCH;
    case "message":
      return env.RATE_LIMIT_MESSAGE;
    case "upload":
      return env.RATE_LIMIT_UPLOAD;
    case "passwordReset":
      return env.RATE_LIMIT_PASSWORD_RESET;
    case "report":
      return env.RATE_LIMIT_REPORT;
    case "typing":
      return { limit: 40, windowMs: 10_000 };
    case "chatRequest":
      return { limit: 30, windowMs: 60 * 60 * 1000 };
    case "verifyEmail":
      return { limit: 5, windowMs: 60 * 60 * 1000 };
    case "post":
      return { limit: 20, windowMs: 60 * 60 * 1000 };
  }
}

/** Consumes one token and throws RateLimitError (429) when exhausted. */
export async function enforceRateLimit(name: RateLimitName, identifier: string, message?: string): Promise<void> {
  const result = await getRateLimiter().consume(`${name}:${identifier}`, getRateLimitRule(name));
  if (!result.allowed) throw new RateLimitError(result.retryAfterMs, message);
}

export async function resetRateLimit(name: RateLimitName, identifier: string): Promise<void> {
  await getRateLimiter().reset(`${name}:${identifier}`);
}
