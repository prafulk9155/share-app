import { z } from "zod";

export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 30;
export const USERNAME_PATTERN = /^[a-z0-9_]+$/;

/** Usernames that would collide with routes, roles or impersonation targets. */
export const RESERVED_USERNAMES = new Set([
  "admin",
  "administrator",
  "api",
  "app",
  "auth",
  "chat",
  "help",
  "login",
  "logout",
  "me",
  "mod",
  "moderator",
  "null",
  "official",
  "profile",
  "pulse",
  "register",
  "root",
  "security",
  "settings",
  "signin",
  "signup",
  "staff",
  "support",
  "system",
  "team",
  "undefined",
]);

/** "@John_Doe " → "john_doe" */
export function normalizeUsername(raw: string): string {
  return raw.normalize("NFKC").trim().replace(/^@+/, "").toLowerCase();
}

export type UsernameProblem = "too_short" | "too_long" | "invalid_chars" | "reserved" | "no_alphanumeric";

export function validateUsername(normalized: string): UsernameProblem | null {
  if (normalized.length < USERNAME_MIN_LENGTH) return "too_short";
  if (normalized.length > USERNAME_MAX_LENGTH) return "too_long";
  if (!USERNAME_PATTERN.test(normalized)) return "invalid_chars";
  if (!/[a-z0-9]/.test(normalized)) return "no_alphanumeric";
  if (RESERVED_USERNAMES.has(normalized)) return "reserved";
  return null;
}

export const USERNAME_PROBLEM_MESSAGES: Record<UsernameProblem, string> = {
  too_short: `Username must be at least ${USERNAME_MIN_LENGTH} characters`,
  too_long: `Username must be at most ${USERNAME_MAX_LENGTH} characters`,
  invalid_chars: "Use only letters, numbers and underscores",
  no_alphanumeric: "Username must contain a letter or number",
  reserved: "This username is reserved",
};

export const usernameSchema = z
  .string()
  .max(64)
  .transform(normalizeUsername)
  .superRefine((value, ctx) => {
    const problem = validateUsername(value);
    if (problem) ctx.addIssue({ code: "custom", message: USERNAME_PROBLEM_MESSAGES[problem] });
  });

/** Search input: tolerant of a leading "@", but only username characters. */
export const usernameQuerySchema = z
  .string()
  .max(64)
  .transform(normalizeUsername)
  .pipe(z.string().min(1).max(USERNAME_MAX_LENGTH).regex(USERNAME_PATTERN));
