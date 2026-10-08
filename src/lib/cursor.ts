import { Types } from "mongoose";
import { BadRequestError } from "@/lib/errors";

/**
 * Opaque pagination cursor over (date, _id). The _id tiebreaker keeps
 * ordering stable when several documents share a timestamp.
 */
export interface Cursor {
  at: Date;
  id: Types.ObjectId;
}

export function encodeCursor(at: Date, id: Types.ObjectId | string): string {
  return Buffer.from(`${at.getTime()}:${id.toString()}`).toString("base64url");
}

export function decodeCursor(raw: string | null | undefined): Cursor | null {
  if (!raw) return null;
  const decoded = Buffer.from(raw, "base64url").toString("utf8");
  const match = /^(\d{1,15}):([a-f\d]{24})$/i.exec(decoded);
  if (!match) throw new BadRequestError("Invalid cursor");
  return { at: new Date(Number(match[1])), id: new Types.ObjectId(match[2]) };
}

/** Filter for "strictly older than the cursor" in a (field desc, _id desc) sort. */
export function olderThan(field: string, cursor: Cursor): Record<string, unknown> {
  return {
    $or: [{ [field]: { $lt: cursor.at } }, { [field]: cursor.at, _id: { $lt: cursor.id } }],
  };
}
