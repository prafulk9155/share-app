import pino, { type Logger } from "pino";
import { singleton } from "./global";

/**
 * Structured logger. Secrets and personal content are redacted at the source:
 * never log passwords, tokens, cookies, message bodies or signed URLs.
 */
function createLogger(): Logger {
  const level = process.env.LOG_LEVEL ?? (process.env.NODE_ENV === "test" ? "silent" : "info");
  const options: pino.LoggerOptions = {
    level,
    base: { service: "pulse" },
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: {
      paths: [
        "password",
        "*.password",
        "newPassword",
        "*.newPassword",
        "currentPassword",
        "passwordHash",
        "*.passwordHash",
        "token",
        "*.token",
        "tokenHash",
        "cookie",
        "*.cookie",
        "headers.cookie",
        "headers.authorization",
        "content",
        "*.content",
        "url",
        "signedUrl",
      ],
      censor: "[redacted]",
    },
  };

  if (process.env.NODE_ENV !== "production" && process.env.LOG_PRETTY !== "false") {
    try {
      // Optional dev dependency; falls back to JSON output when absent.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const pretty = require("pino-pretty") as (opts: Record<string, unknown>) => NodeJS.WritableStream;
      return pino(options, pretty({ colorize: true, translateTime: "HH:MM:ss", ignore: "pid,hostname,service" }));
    } catch {
      // ignore
    }
  }
  return pino(options);
}

export const logger: Logger = singleton("logger", createLogger);
