import type { IncomingHttpHeaders } from "node:http";
import { getEnv } from "@/lib/config/env";

type HeaderSource = Headers | IncomingHttpHeaders;

function header(headers: HeaderSource, name: string): string | undefined {
  if (headers instanceof Headers) return headers.get(name) ?? undefined;
  const value = headers[name.toLowerCase()];
  return Array.isArray(value) ? value[0] : value;
}

/**
 * Client IP. X-Forwarded-For is only honoured when TRUST_PROXY=true —
 * otherwise anyone could spoof it to dodge rate limits.
 */
export function getClientIp(headers: HeaderSource, socketAddress?: string | null): string {
  if (getEnv().TRUST_PROXY) {
    const forwarded = header(headers, "x-forwarded-for");
    if (forwarded) return forwarded.split(",")[0]!.trim().slice(0, 64);
    const realIp = header(headers, "x-real-ip");
    if (realIp) return realIp.trim().slice(0, 64);
  }
  return (socketAddress ?? "unknown").replace(/^::ffff:/, "").slice(0, 64);
}

export function getUserAgent(headers: HeaderSource): string | null {
  return header(headers, "user-agent")?.slice(0, 512) ?? null;
}

/**
 * Origin allow-list check shared by REST (CSRF) and WebSocket handshakes
 * (cross-site WebSocket hijacking). Requests without an Origin header are not
 * from a browser context that carries ambient cookies cross-site.
 */
export function isAllowedOrigin(origin: string | undefined | null, host: string | undefined | null): boolean {
  if (!origin) return true;
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  const allowed = new Set<string>();
  const env = getEnv();
  allowed.add(new URL(env.NEXT_PUBLIC_APP_URL).origin);
  if (parsed.origin && allowed.has(parsed.origin)) return true;
  // Same host as the request (covers deployments reached via several hostnames).
  if (host && parsed.host === host) return true;
  return false;
}
