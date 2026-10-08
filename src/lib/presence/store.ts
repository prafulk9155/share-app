import type { Redis } from "ioredis";
import { singleton } from "@/lib/global";
import { getRedis } from "@/lib/redis";
import type { PresenceStatus } from "@/types";

/**
 * Tracks which sockets each user has open. Every socket entry carries an
 * expiry that the server heartbeat keeps pushing forward, so sockets owned by
 * a crashed instance age out on their own instead of pinning users "online".
 */
export interface PresenceStore {
  upsertSocket(userId: string, socketId: string, ttlMs: number, away?: boolean): Promise<void>;
  setAway(userId: string, socketId: string, away: boolean, ttlMs: number): Promise<void>;
  removeSocket(userId: string, socketId: string): Promise<void>;
  getStatus(userId: string): Promise<PresenceStatus>;
  getStatuses(userIds: string[]): Promise<Map<string, PresenceStatus>>;
  /** Last status broadcast to other users (used to avoid duplicate announcements). */
  getAnnounced(userId: string): Promise<PresenceStatus | null>;
  setAnnounced(userId: string, status: PresenceStatus): Promise<void>;
}

interface SocketEntry {
  exp: number;
  away: boolean;
}

export function computeStatus(entries: Iterable<SocketEntry>, now = Date.now()): PresenceStatus {
  let live = false;
  for (const entry of entries) {
    if (entry.exp <= now) continue;
    if (!entry.away) return "online";
    live = true;
  }
  return live ? "away" : "offline";
}

export class MemoryPresenceStore implements PresenceStore {
  private sockets = new Map<string, Map<string, SocketEntry>>();
  private announced = new Map<string, PresenceStatus>();

  async upsertSocket(userId: string, socketId: string, ttlMs: number, away?: boolean): Promise<void> {
    let entries = this.sockets.get(userId);
    if (!entries) {
      entries = new Map();
      this.sockets.set(userId, entries);
    }
    const previous = entries.get(socketId);
    entries.set(socketId, { exp: Date.now() + ttlMs, away: away ?? previous?.away ?? false });
  }

  async setAway(userId: string, socketId: string, away: boolean, ttlMs: number): Promise<void> {
    await this.upsertSocket(userId, socketId, ttlMs, away);
  }

  async removeSocket(userId: string, socketId: string): Promise<void> {
    const entries = this.sockets.get(userId);
    if (!entries) return;
    entries.delete(socketId);
    if (entries.size === 0) this.sockets.delete(userId);
  }

  async getStatus(userId: string): Promise<PresenceStatus> {
    const entries = this.sockets.get(userId);
    if (!entries) return "offline";
    const now = Date.now();
    for (const [id, entry] of entries) if (entry.exp <= now) entries.delete(id);
    return computeStatus(entries.values(), now);
  }

  async getStatuses(userIds: string[]): Promise<Map<string, PresenceStatus>> {
    const result = new Map<string, PresenceStatus>();
    for (const id of userIds) result.set(id, await this.getStatus(id));
    return result;
  }

  async getAnnounced(userId: string): Promise<PresenceStatus | null> {
    return this.announced.get(userId) ?? null;
  }

  async setAnnounced(userId: string, status: PresenceStatus): Promise<void> {
    if (status === "offline") this.announced.delete(userId);
    else this.announced.set(userId, status);
  }
}

export class RedisPresenceStore implements PresenceStore {
  constructor(private readonly redis: Redis) {}

  private key(userId: string) {
    return `presence:u:${userId}`;
  }

  private parse(raw: Record<string, string>): Map<string, SocketEntry> {
    const entries = new Map<string, SocketEntry>();
    for (const [socketId, value] of Object.entries(raw)) {
      const [exp, away] = value.split(":");
      entries.set(socketId, { exp: Number(exp), away: away === "1" });
    }
    return entries;
  }

  async upsertSocket(userId: string, socketId: string, ttlMs: number, away?: boolean): Promise<void> {
    const key = this.key(userId);
    let awayFlag = away;
    if (awayFlag === undefined) {
      const current = await this.redis.hget(key, socketId);
      awayFlag = current?.endsWith(":1") ?? false;
    }
    await this.redis
      .multi()
      .hset(key, socketId, `${Date.now() + ttlMs}:${awayFlag ? 1 : 0}`)
      .pexpire(key, ttlMs * 2)
      .exec();
  }

  async setAway(userId: string, socketId: string, away: boolean, ttlMs: number): Promise<void> {
    await this.upsertSocket(userId, socketId, ttlMs, away);
  }

  async removeSocket(userId: string, socketId: string): Promise<void> {
    await this.redis.hdel(this.key(userId), socketId);
  }

  async getStatus(userId: string): Promise<PresenceStatus> {
    return (await this.getStatuses([userId])).get(userId) ?? "offline";
  }

  async getStatuses(userIds: string[]): Promise<Map<string, PresenceStatus>> {
    const result = new Map<string, PresenceStatus>();
    if (userIds.length === 0) return result;
    const pipeline = this.redis.pipeline();
    for (const id of userIds) pipeline.hgetall(this.key(id));
    const replies = (await pipeline.exec()) ?? [];
    const now = Date.now();
    const stale = this.redis.pipeline();
    let hasStale = false;
    userIds.forEach((id, index) => {
      const raw = (replies[index]?.[1] as Record<string, string> | null) ?? {};
      const entries = this.parse(raw);
      for (const [socketId, entry] of entries) {
        if (entry.exp <= now) {
          stale.hdel(this.key(id), socketId);
          hasStale = true;
        }
      }
      result.set(id, computeStatus(entries.values(), now));
    });
    if (hasStale) void stale.exec();
    return result;
  }

  async getAnnounced(userId: string): Promise<PresenceStatus | null> {
    return ((await this.redis.get(`presence:a:${userId}`)) as PresenceStatus | null) ?? null;
  }

  async setAnnounced(userId: string, status: PresenceStatus): Promise<void> {
    if (status === "offline") await this.redis.del(`presence:a:${userId}`);
    else await this.redis.set(`presence:a:${userId}`, status, "EX", 60 * 60 * 24);
  }
}

export function getPresenceStore(): PresenceStore {
  return singleton<PresenceStore>("presenceStore", () => {
    const redis = getRedis();
    return redis ? new RedisPresenceStore(redis) : new MemoryPresenceStore();
  });
}
