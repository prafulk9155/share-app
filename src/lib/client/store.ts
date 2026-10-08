"use client";

import { useSyncExternalStore } from "react";

/**
 * Minimal external store for high-frequency, ephemeral client state
 * (presence, typing, upload progress) that doesn't belong in the server cache.
 */
export function createStore<T>(initial: T) {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    set(updater: T | ((prev: T) => T)) {
      const next = typeof updater === "function" ? (updater as (prev: T) => T)(state) : updater;
      if (Object.is(next, state)) return;
      state = next;
      listeners.forEach((l) => l());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export type Store<T> = ReturnType<typeof createStore<T>>;

export function useStore<T, S>(store: Store<T>, selector: (state: T) => S, serverValue?: S): S {
  return useSyncExternalStore(
    store.subscribe,
    () => selector(store.get()),
    () => serverValue ?? selector(store.get()),
  );
}
