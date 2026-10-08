import { describe, expect, it } from "vitest";
import {
  screenshareRequestSchema,
  screenshareResponseSchema,
  screenshareSignalSchema,
  screenshareStopSchema,
} from "@/lib/validation/screenshare";

describe("Screen Share Validation Schemas", () => {
  const validId = "507f1f77bcf86cd799439011";

  it("validates screen share request", () => {
    const valid = screenshareRequestSchema.safeParse({ conversationId: validId });
    expect(valid.success).toBe(true);

    const invalid = screenshareRequestSchema.safeParse({ conversationId: "not-an-id" });
    expect(invalid.success).toBe(false);
  });

  it("validates screen share response", () => {
    const valid = screenshareResponseSchema.safeParse({ conversationId: validId, accepted: true });
    expect(valid.success).toBe(true);

    const invalid = screenshareResponseSchema.safeParse({ conversationId: validId, accepted: "yes" });
    expect(invalid.success).toBe(false);
  });

  it("validates screen share signal", () => {
    const validOffer = screenshareSignalSchema.safeParse({
      conversationId: validId,
      signal: {
        type: "offer",
        sdp: { type: "offer", sdp: "dummy-sdp-content" },
      },
    });
    expect(validOffer.success).toBe(true);

    const validCandidate = screenshareSignalSchema.safeParse({
      conversationId: validId,
      signal: {
        type: "candidate",
        candidate: { candidate: "candidate:1 1 UDP 1 192.168.1.1 5000 typ host", sdpMid: "0" },
      },
    });
    expect(validCandidate.success).toBe(true);

    const invalidType = screenshareSignalSchema.safeParse({
      conversationId: validId,
      signal: {
        type: "unknown-type",
      },
    });
    expect(invalidType.success).toBe(false);
  });

  it("validates screen share stop", () => {
    const valid = screenshareStopSchema.safeParse({ conversationId: validId });
    expect(valid.success).toBe(true);
  });
});
