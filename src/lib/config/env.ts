import { z } from "zod";

/** "<max>/<windowSeconds>" → { limit, windowMs } */
const rateRule = (fallback: string) =>
  z
    .string()
    .default(fallback)
    .transform((value, ctx) => {
      const match = /^(\d+)\s*\/\s*(\d+)$/.exec(value.trim());
      if (!match) {
        ctx.addIssue({ code: "custom", message: `Invalid rate limit "${value}" (expected "<max>/<seconds>")` });
        return z.NEVER;
      }
      return { limit: Number(match[1]), windowMs: Number(match[2]) * 1000 };
    });

const bool = (fallback: boolean) =>
  z
    .string()
    .optional()
    .transform((v) => (v === undefined || v === "" ? fallback : ["1", "true", "yes", "on"].includes(v.toLowerCase())));

const optionalString = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() !== "" ? v.trim() : undefined));

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(3000),
  // Falls back to the URL Render assigns the service, then to localhost.
  NEXT_PUBLIC_APP_URL: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.url().default(process.env.RENDER_EXTERNAL_URL || "http://localhost:3000"),
  ),
  NEXT_PUBLIC_SOCKET_URL: optionalString,
  TRUST_PROXY: bool(false),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),

  MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),
  DATABASE_NAME: z.string().min(1).default("pulse"),

  AUTH_SECRET: z.string().min(32, "AUTH_SECRET must be at least 32 characters"),
  SESSION_TTL_DAYS: z.coerce.number().positive().default(30),
  SESSION_ABSOLUTE_TTL_DAYS: z.coerce.number().positive().default(90),

  REDIS_URL: optionalString,

  STORAGE_PROVIDER: z.enum(["local", "r2", "s3"]).default("local"),
  LOCAL_STORAGE_DIR: z.string().default("./storage"),
  // Cloudflare R2 (server-only — never prefix these with NEXT_PUBLIC_)
  R2_ACCOUNT_ID: optionalString,
  R2_ACCESS_KEY_ID: optionalString,
  R2_SECRET_ACCESS_KEY: optionalString,
  R2_BUCKET: optionalString,
  R2_ENDPOINT: optionalString,
  S3_BUCKET: optionalString,
  S3_REGION: z.string().default("auto"),
  S3_ACCESS_KEY: optionalString,
  S3_SECRET_KEY: optionalString,
  S3_ENDPOINT: optionalString,
  S3_FORCE_PATH_STYLE: bool(false),
  MAX_FILE_SIZE: z.coerce.number().int().positive().default(25 * 1024 * 1024),

  PRESENCE_GRACE_MS: z.coerce.number().int().nonnegative().default(10_000),

  RATE_LIMIT_LOGIN: rateRule("5/900"),
  RATE_LIMIT_REGISTER: rateRule("5/3600"),
  RATE_LIMIT_SEARCH: rateRule("60/60"),
  RATE_LIMIT_MESSAGE: rateRule("60/60"),
  RATE_LIMIT_UPLOAD: rateRule("40/600"),
  RATE_LIMIT_PASSWORD_RESET: rateRule("5/3600"),
  RATE_LIMIT_REPORT: rateRule("10/3600"),

  LOGIN_MAX_FAILED_ATTEMPTS: z.coerce.number().int().positive().default(5),
  LOGIN_LOCK_MINUTES: z.coerce.number().positive().default(15),

  MAIL_PROVIDER: z.enum(["console", "smtp"]).default("console"),
  SMTP_URL: optionalString,
  MAIL_FROM: z.string().default("Pulse <no-reply@example.com>"),
});

export type Env = z.infer<typeof envSchema>;

let cached: Env | null = null;

/**
 * Validated server environment. Parsed lazily so tests can configure
 * process.env before first use. Server-side only — never import from a client
 * component.
 */
export function getEnv(): Env {
  if (cached) return cached;
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Invalid environment configuration:\n${details}`);
  }
  const env = parsed.data;
  if (env.STORAGE_PROVIDER === "r2") {
    const missing: string[] = (["R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET"] as const).filter((key) => !env[key]);
    if (!env.R2_ENDPOINT && !env.R2_ACCOUNT_ID) missing.push("R2_ACCOUNT_ID or R2_ENDPOINT");
    if (missing.length > 0) {
      throw new Error(`R2_CONFIGURATION_ERROR: STORAGE_PROVIDER=r2 requires ${missing.join(", ")}`);
    }
  }
  if (env.STORAGE_PROVIDER === "s3" && (!env.S3_BUCKET || !env.S3_ACCESS_KEY || !env.S3_SECRET_KEY)) {
    throw new Error("STORAGE_PROVIDER=s3 requires S3_BUCKET, S3_ACCESS_KEY and S3_SECRET_KEY");
  }
  if (env.MAIL_PROVIDER === "smtp" && !env.SMTP_URL) {
    throw new Error("MAIL_PROVIDER=smtp requires SMTP_URL");
  }
  cached = env;
  return env;
}

/** For tests only. */
export function resetEnvCache(): void {
  cached = null;
}

export const isProduction = () => getEnv().NODE_ENV === "production";

/** R2 S3-API endpoint: R2_ENDPOINT, or https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com */
export function getR2Endpoint(env: Pick<Env, "R2_ENDPOINT" | "R2_ACCOUNT_ID">): string {
  return env.R2_ENDPOINT ?? `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`;
}
