/** Client-side formatting helpers (no server imports). */

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** exp;
  return `${value >= 10 || exp === 0 ? Math.round(value) : value.toFixed(1)} ${units[exp]}`;
}

const timeFormatter = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const weekdayFormatter = new Intl.DateTimeFormat(undefined, { weekday: "short" });
const shortDateFormatter = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
const longDateFormatter = new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric" });
const fullDateFormatter = new Intl.DateTimeFormat(undefined, { year: "numeric", month: "long", day: "numeric" });

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

export function isSameDay(a: string | Date, b: string | Date): boolean {
  return startOfDay(new Date(a)) === startOfDay(new Date(b));
}

export function formatTime(value: string | Date): string {
  return timeFormatter.format(new Date(value));
}

/** Conversation list timestamp: time today, weekday this week, date otherwise. */
export function formatListTimestamp(value: string | Date): string {
  const date = new Date(value);
  const days = Math.round((startOfDay(new Date()) - startOfDay(date)) / 86_400_000);
  if (days <= 0) return formatTime(date);
  if (days === 1) return "Yesterday";
  if (days < 7) return weekdayFormatter.format(date);
  return shortDateFormatter.format(date);
}

export function formatDaySeparator(value: string | Date): string {
  const date = new Date(value);
  const days = Math.round((startOfDay(new Date()) - startOfDay(date)) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return longDateFormatter.format(date);
  return fullDateFormatter.format(date);
}

export function formatJoined(value: string | Date): string {
  return fullDateFormatter.format(new Date(value));
}

const relative = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });

/** "2 min ago", "3 hours ago", "yesterday", or a date. */
export function formatRelative(value: string | Date): string {
  const diff = (new Date(value).getTime() - Date.now()) / 1000;
  const abs = Math.abs(diff);
  if (abs < 45) return "just now";
  if (abs < 3600) return relative.format(Math.round(diff / 60), "minute").replace("minutes", "min").replace("minute", "min");
  if (abs < 86_400) return relative.format(Math.round(diff / 3600), "hour");
  if (abs < 86_400 * 7) return relative.format(Math.round(diff / 86_400), "day");
  return shortDateFormatter.format(new Date(value));
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0]![0] ?? "";
  const last = parts.length > 1 ? (parts.at(-1)![0] ?? "") : "";
  return (first + last).toUpperCase();
}

/** Deterministic hue for avatar fallbacks. */
export function hueFor(seed: string): number {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  return Math.abs(hash) % 360;
}

/** "a very long file name.pdf" → "a very lo…name.pdf" */
export function middleTruncate(value: string, max = 32): string {
  if (value.length <= max) return value;
  const dot = value.lastIndexOf(".");
  const ext = dot > 0 && value.length - dot <= 8 ? value.slice(dot) : "";
  const keep = max - ext.length - 1;
  const head = Math.ceil(keep * 0.6);
  const tail = keep - head;
  const base = value.slice(0, value.length - ext.length);
  return `${base.slice(0, head)}…${base.slice(base.length - tail)}${ext}`;
}

const EMOJI_ONLY = /^(?:\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic}|\p{Emoji_Modifier})*\s*){1,3}$/u;

export function isEmojiOnly(text: string): boolean {
  const trimmed = text.trim();
  return trimmed.length > 0 && trimmed.length <= 24 && EMOJI_ONLY.test(trimmed);
}
