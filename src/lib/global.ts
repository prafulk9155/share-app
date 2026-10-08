/**
 * Process-wide singletons.
 *
 * The custom server (server.ts) and the Next.js route-handler bundles are
 * compiled separately, so a plain module-level variable can exist twice in the
 * same process. Anything stateful (DB connection, Socket.IO instance, presence
 * store, rate limiter…) is therefore stored on globalThis under a symbol key.
 */
export function singleton<T>(key: string, factory: () => T): T {
  const store = globalThis as unknown as Record<symbol, unknown>;
  const sym = Symbol.for(`pulse.${key}`);
  if (!(sym in store)) {
    store[sym] = factory();
  }
  return store[sym] as T;
}

export function setSingleton<T>(key: string, value: T): void {
  const store = globalThis as unknown as Record<symbol, unknown>;
  store[Symbol.for(`pulse.${key}`)] = value;
}

export function getSingleton<T>(key: string): T | undefined {
  const store = globalThis as unknown as Record<symbol, unknown>;
  return store[Symbol.for(`pulse.${key}`)] as T | undefined;
}
