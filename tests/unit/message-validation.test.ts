import { describe, expect, it } from "vitest";
import { sendMessageSchema } from "@/lib/validation/message";

const KEY_A = "A".repeat(22);
const KEY_B = "B".repeat(22);
const envelope = (sk = KEY_A, rk = KEY_B) => ({ v: 1, iv: "x".repeat(16), ct: "y".repeat(40), sk, rk });

const base = {
  conversationId: "a".repeat(24),
  clientId: "client-123456",
  e2ee: envelope(),
  e2eePreview: envelope(),
};

describe("sendMessageSchema", () => {
  it("accepts an encrypted text message", () => {
    expect(sendMessageSchema.safeParse(base).success).toBe(true);
  });

  it("never keeps plaintext content", () => {
    const parsed = sendMessageSchema.parse({ ...base, content: "hello" });
    expect(parsed).not.toHaveProperty("content");
  });

  it("rejects messages without an envelope", () => {
    expect(sendMessageSchema.safeParse({ ...base, e2ee: undefined }).success).toBe(false);
  });

  it("rejects body and preview encrypted to different keys", () => {
    expect(sendMessageSchema.safeParse({ ...base, e2eePreview: envelope(KEY_B, KEY_A) }).success).toBe(false);
  });

  it("requires attachments to match the kind", () => {
    expect(sendMessageSchema.safeParse({ ...base, kind: "image" }).success).toBe(false);
    expect(sendMessageSchema.safeParse({ ...base, kind: "image", attachmentIds: ["b".repeat(24)] }).success).toBe(true);
  });
});
