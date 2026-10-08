import { z } from "zod";
import { MAX_ATTACHMENTS_PER_MESSAGE } from "@/lib/constants";
import { clientIdSchema, objectIdSchema } from "./common";

const BASE64URL = /^[A-Za-z0-9_-]+$/;
const keyIdSchema = z.string().length(22).regex(BASE64URL);

/** Ciphertext envelope. `maxCt` bounds the payload size the server will store. */
export const envelopeSchema = (maxCt: number) =>
  z.object({
    v: z.literal(1),
    iv: z.string().length(16).regex(BASE64URL),
    ct: z.string().min(22).max(maxCt).regex(BASE64URL),
    sk: keyIdSchema,
    rk: keyIdSchema,
  });

// Text (4000 chars, UTF-8 up to 4 bytes each) plus attachment metadata and keys.
const bodyEnvelope = envelopeSchema(64_000);
const previewEnvelope = envelopeSchema(2_000);

/** Every new message is end-to-end encrypted; the server only sees ciphertext. */
export const sendMessageSchema = z
  .object({
    conversationId: objectIdSchema,
    clientId: clientIdSchema,
    e2ee: bodyEnvelope,
    e2eePreview: previewEnvelope,
    /** Plain hint for listing (text / image / file); contents stay encrypted. */
    kind: z.enum(["text", "image", "file"]).default("text"),
    // Original files plus their encrypted thumbnails.
    attachmentIds: z.array(objectIdSchema).max(MAX_ATTACHMENTS_PER_MESSAGE * 2).default([]),
    replyToId: objectIdSchema.optional(),
  })
  .refine((v) => (v.kind === "text") === (v.attachmentIds.length === 0), "Message kind doesn't match its attachments")
  .refine((v) => v.e2ee.sk === v.e2eePreview.sk && v.e2ee.rk === v.e2eePreview.rk, "Envelope keys don't match");
export type SendMessageInput = z.infer<typeof sendMessageSchema>;

export const editMessageSchema = z.object({
  e2ee: bodyEnvelope,
  e2eePreview: previewEnvelope,
});

export const markDeliveredSchema = z.object({
  messageIds: z.array(objectIdSchema).min(1).max(200),
});

export const markReadSchema = z.object({
  conversationId: objectIdSchema,
});

export const typingSchema = z.object({
  conversationId: objectIdSchema,
});

export const presenceSubscribeSchema = z.object({
  userIds: z.array(objectIdSchema).max(200),
});

export const presenceSetSchema = z.object({
  status: z.enum(["online", "away"]),
});

export const createDirectConversationSchema = z
  .object({
    username: z.string().max(64).optional(),
    userId: objectIdSchema.optional(),
  })
  .refine((v) => Boolean(v.username) !== Boolean(v.userId), "Provide either username or userId");

export const chatRequestActionSchema = z.object({
  action: z.enum(["send", "accept", "decline", "cancel"]),
});
export type ChatRequestAction = z.infer<typeof chatRequestActionSchema>["action"];
