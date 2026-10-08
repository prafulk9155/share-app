import { getEnv } from "@/lib/config/env";
import { singleton } from "@/lib/global";
import { logger } from "@/lib/logger";
import { getPresenceStore } from "@/lib/presence/store";
import { realtime, rooms } from "@/lib/socket/emitter";
import { userRepository, type UserRecord } from "@/repositories/user.repository";
import type { PresenceInfo, PresenceStatus } from "@/types";
import type { PresenceUpdate } from "@/types/socket";

/** Server heartbeat cadence and the lifetime of a socket's presence entry. */
export const PRESENCE_HEARTBEAT_MS = 25_000;
export const PRESENCE_SOCKET_TTL_MS = 70_000;

const offlineTimers = singleton("presenceOfflineTimers", () => new Map<string, NodeJS.Timeout>());

/**
 * Presence lifecycle:
 *  connect    → socket entry stored, "online" announced if it wasn't already
 *  disconnect → entry removed, but "offline" is only announced after a grace
 *               period, so a brief network blip or page reload is invisible
 *  heartbeat  → entries refreshed; entries of crashed instances expire
 */
export const presenceService = {
  async connect(userId: string, socketId: string): Promise<void> {
    const timer = offlineTimers.get(userId);
    if (timer) {
      clearTimeout(timer);
      offlineTimers.delete(userId);
    }
    await getPresenceStore().upsertSocket(userId, socketId, PRESENCE_SOCKET_TTL_MS, false);
    await this.announceIfChanged(userId);
  },

  async disconnect(userId: string, socketId: string): Promise<void> {
    await getPresenceStore().removeSocket(userId, socketId);
    const existing = offlineTimers.get(userId);
    if (existing) clearTimeout(existing);
    const grace = getEnv().PRESENCE_GRACE_MS;
    const timer = setTimeout(() => {
      offlineTimers.delete(userId);
      this.announceIfChanged(userId).catch((err) => logger.error({ err, userId }, "presence offline announce failed"));
    }, grace);
    timer.unref?.();
    offlineTimers.set(userId, timer);
  },

  async setAway(userId: string, socketId: string, away: boolean): Promise<void> {
    await getPresenceStore().setAway(userId, socketId, away, PRESENCE_SOCKET_TTL_MS);
    await this.announceIfChanged(userId);
  },

  async heartbeat(entries: { userId: string; socketId: string; away: boolean }[]): Promise<void> {
    const store = getPresenceStore();
    await Promise.all(entries.map((e) => store.upsertSocket(e.userId, e.socketId, PRESENCE_SOCKET_TTL_MS, e.away)));
  },

  /** Broadcasts the user's status to subscribers if it differs from the last announcement. */
  async announceIfChanged(userId: string): Promise<void> {
    const store = getPresenceStore();
    const [status, announced] = await Promise.all([store.getStatus(userId), store.getAnnounced(userId)]);
    if (status === (announced ?? "offline")) return;
    await store.setAnnounced(userId, status);

    const user = await userRepository.findById(userId);
    if (!user) return;
    let lastSeenAt: string | null = null;
    if (status === "offline") {
      const now = new Date();
      await userRepository.setLastSeen(userId, now);
      lastSeenAt = now.toISOString();
    }
    logger.debug({ userId, status }, "presence changed");
    if (user.privacy?.showOnlineStatus === false) return;
    this.broadcast({ userId, status, lastSeenAt });
  },

  broadcast(update: PresenceUpdate): void {
    realtime.toRoom(rooms.presence(update.userId), update.status === "offline" ? "user:offline" : "user:online", update);
  },

  /** Presence as other users may see it (respects the "show online status" setting). */
  async getPresenceInfo(users: UserRecord[]): Promise<Map<string, PresenceInfo>> {
    const result = new Map<string, PresenceInfo>();
    const visible = users.filter((u) => u.privacy?.showOnlineStatus !== false);
    const statuses = await getPresenceStore().getStatuses(visible.map((u) => u._id.toString()));
    for (const user of users) {
      const id = user._id.toString();
      if (user.privacy?.showOnlineStatus === false) {
        result.set(id, { status: "offline", lastSeenAt: null });
        continue;
      }
      const status: PresenceStatus = statuses.get(id) ?? "offline";
      result.set(id, {
        status,
        lastSeenAt: status === "offline" && user.lastSeenAt ? new Date(user.lastSeenAt).toISOString() : null,
      });
    }
    return result;
  },
};
