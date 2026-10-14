import { z } from "zod";
import { BIO_MAX_LENGTH } from "@/lib/constants";
import { nameSchema } from "./auth";

export const updateProfileSchema = z
  .object({
    name: nameSchema.optional(),
    bio: z.string().trim().max(BIO_MAX_LENGTH, `Bio must be at most ${BIO_MAX_LENGTH} characters`).optional(),
  })
  .refine((v) => v.name !== undefined || v.bio !== undefined, "Nothing to update");
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export const privacySettingsSchema = z
  .object({
    profileLocked: z.boolean().optional(),
    discoverable: z.boolean().optional(),
    allowMessagesFrom: z.enum(["everyone", "contacts"]).optional(),
    showOnlineStatus: z.boolean().optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), "Nothing to update");
export type PrivacySettingsInput = z.infer<typeof privacySettingsSchema>;

export const REPORT_REASONS = ["spam", "harassment", "inappropriate", "impersonation", "other"] as const;

export const reportSchema = z.object({
  reason: z.enum(REPORT_REASONS),
  details: z.string().trim().max(1000).optional(),
  messageId: z
    .string()
    .regex(/^[a-f\d]{24}$/i)
    .optional(),
});
export type ReportInput = z.infer<typeof reportSchema>;
