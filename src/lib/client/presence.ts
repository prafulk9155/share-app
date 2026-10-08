"use client";

import { getSocket } from "./socket";
import { setPresence } from "./stores";

/**
 * Reference-counted presence subscriptions. Components that show a user's
 * status retain that user; the server only pushes presence for retained users
 * (Socket.IO room `presence:<userId>`).
 */
const refCounts = new Map<string, number>();
const toSubscribe = new Set<string>();
const toUnsubscribe = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;

function schedule() {
  if (timer) return;
  timer = setTimeout(flush, 60);
}

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

function flush() {
  timer = null;
  const socket = getSocket();
  if (!socket.connected) return; // resubscribeAll() runs on (re)connect
  if (toUnsubscribe.size > 0) {
    const ids = [...toUnsubscribe];
    toUnsubscribe.clear();
    for (const chunk of chunks(ids, 200)) socket.emit("presence:unsubscribe", { userIds: chunk });
  }
  if (toSubscribe.size > 0) {
    const ids = [...toSubscribe];
    toSubscribe.clear();
    for (const chunk of chunks(ids, 200)) {
      socket.emit("presence:subscribe", { userIds: chunk }, (ack) => {
        if (ack.ok) ack.data.presences.forEach((p) => setPresence(p.userId, { status: p.status, lastSeenAt: p.lastSeenAt }));
      });
    }
  }
}

export function retainPresence(userId: string) {
  const count = refCounts.get(userId) ?? 0;
  refCounts.set(userId, count + 1);
  if (count === 0) {
    toUnsubscribe.delete(userId);
    toSubscribe.add(userId);
    schedule();
  }
}

export function releasePresence(userId: string) {
  const count = refCounts.get(userId) ?? 0;
  if (count <= 1) {
    refCounts.delete(userId);
    toSubscribe.delete(userId);
    toUnsubscribe.add(userId);
    schedule();
  } else {
    refCounts.set(userId, count - 1);
  }
}

/** After a (re)connect the server has no subscriptions for this socket. */
export function resubscribeAll() {
  toUnsubscribe.clear();
  refCounts.forEach((_, id) => toSubscribe.add(id));
  schedule();
}
