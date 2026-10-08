/**
 * Session cookie naming. Edge/proxy-safe (no Node imports).
 *
 * In production the `__Host-` prefix forces Secure, Path=/ and no Domain, so
 * the cookie can't be set or overridden by subdomains.
 */
export const SESSION_COOKIE_DEV = "pulse_session";
export const SESSION_COOKIE_PROD = "__Host-pulse_session";

export function sessionCookieName(): string {
  return process.env.NODE_ENV === "production" ? SESSION_COOKIE_PROD : SESSION_COOKIE_DEV;
}

/** Reads the session token from a raw Cookie header (used by Socket.IO handshakes). */
export function readSessionCookie(cookieHeader: string | undefined | null): string | null {
  if (!cookieHeader) return null;
  const name = sessionCookieName();
  for (const part of cookieHeader.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    const key = part.slice(0, index).trim();
    if (key === name) {
      const value = part.slice(index + 1).trim();
      try {
        return decodeURIComponent(value);
      } catch {
        return null;
      }
    }
  }
  return null;
}
