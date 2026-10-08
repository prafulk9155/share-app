import { z } from "zod";
import { MAX_ATTACHMENTS_PER_MESSAGE, MAX_MESSAGE_LENGTH } from "@/lib/constants";
import { clientIdSchema, objectIdSchema } from "./common";

export const sendMessageSchema = z
  .object({
    conversationId: objectIdSchema,
    clientId: clientIdSchema,
    content: z.string().max(MAX_MESSAGE_LENGTH, `Messages are limited to ${MAX_MESSAGE_LENGTH} characters`).default(""),
    attachmentIds: z.array(objectIdSchema).max(MAX_ATTACHMENTS_PER_MESSAGE).default([]),
    replyToId: objectIdSchema.optional(),
  })
  .refine((v) => v.content.trim().length > 0 || v.attachmentIds.length > 0, "Message is empty");
export type SendMessageInput = z.infer<typeof sendMessageSchema>;

export const editMessageSchema = z.object({
  content: z
    .string()
    .max(MAX_MESSAGE_LENGTH)
    .refine((v) => v.trim().length > 0, "Message is empty"),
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
