import { z } from "zod";
import { objectIdSchema } from "./common";

export const screenshareRequestSchema = z.object({
  conversationId: objectIdSchema,
});

export const screenshareResponseSchema = z.object({
  conversationId: objectIdSchema,
  accepted: z.boolean(),
});

export const screenshareSignalSchema = z.object({
  conversationId: objectIdSchema,
  signal: z.object({
    type: z.enum(["offer", "answer", "candidate"]),
    sdp: z.unknown().optional(),
    candidate: z.unknown().optional(),
  }),
});

export const screenshareStopSchema = z.object({
  conversationId: objectIdSchema,
});
