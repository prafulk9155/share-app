import path from "node:path";
import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

function originOf(value: string | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

/**
 * Content-Security-Policy. User uploads are served from our own origin (local
 * storage) or from the configured object-storage origin via short-lived signed
 * URLs, so that origin must be allowed for images/media.
 */
function buildCsp(): string {
  // Signed R2 URLs are served from the account's S3 endpoint (path-style).
  const r2Endpoint =
    process.env.R2_ENDPOINT ||
    (process.env.R2_ACCOUNT_ID ? `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com` : undefined);
  const storageOrigin =
    originOf(process.env.STORAGE_PUBLIC_ORIGIN) ??
    (process.env.STORAGE_PROVIDER === "r2" ? originOf(r2Endpoint) : null);
  const socketOrigin = originOf(process.env.NEXT_PUBLIC_SOCKET_URL);
  const socketWs = socketOrigin?.replace(/^http/, "ws");

  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": ["'self'", "'unsafe-inline'", ...(isDev ? ["'unsafe-eval'"] : [])],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "blob:", "data:", ...(storageOrigin ? [storageOrigin] : [])],
    "media-src": ["'self'", "blob:", ...(storageOrigin ? [storageOrigin] : [])],
    "font-src": ["'self'", "data:"],
    "connect-src": [
      "'self'",
      ...(isDev ? ["ws:", "wss:"] : []),
      ...(socketOrigin ? [socketOrigin] : []),
      ...(socketWs ? [socketWs] : []),
    ],
    "frame-ancestors": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "object-src": ["'none'"],
  };

  return Object.entries(directives)
    .map(([key, values]) => `${key} ${values.join(" ")}`)
    .join("; ");
}

const securityHeaders = [
  { key: "Content-Security-Policy", value: buildCsp() },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ...(isDev
    ? []
    : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }]),
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  // Dev only: lets the app be opened at 127.0.0.1 as well as localhost.
  allowedDevOrigins: ["127.0.0.1"],
  reactStrictMode: true,
  // Native / Node-only packages must not be bundled into server chunks.
  serverExternalPackages: [
    "mongoose",
    "sharp",
    "@node-rs/argon2",
    "pino",
    "pino-pretty",
    "ioredis",
    "nodemailer",
    "@aws-sdk/client-s3",
    "@aws-sdk/s3-request-presigner",
  ],
  turbopack: {
    // Pin the workspace root (a stray lockfile in a parent folder would otherwise be picked).
    root: path.join(__dirname),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
