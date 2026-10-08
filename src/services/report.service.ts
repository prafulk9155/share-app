import { Types } from "mongoose";
import { BadRequestError, NotFoundError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { enforceRateLimit } from "@/lib/rate-limit";
import type { ReportInput } from "@/lib/validation/user";
import { buildParticipantKey } from "@/models/Conversation";
import { conversationRepository } from "@/repositories/conversation.repository";
import { messageRepository } from "@/repositories/message.repository";
import { reportRepository } from "@/repositories/report.repository";
import { userRepository } from "@/repositories/user.repository";

export const reportService = {
  async report(reporterId: string, reportedUserId: string, input: ReportInput): Promise<{ id: string }> {
    if (!Types.ObjectId.isValid(reportedUserId)) throw new NotFoundError("User not found", "USER_NOT_FOUND");
    if (reporterId === reportedUserId) throw new BadRequestError("You can't report yourself");
    await enforceRateLimit("report", reporterId, "You've sent too many reports. Try again later.");

    const reported = await userRepository.findById(reportedUserId);
    if (!reported) throw new NotFoundError("User not found", "USER_NOT_FOUND");

    const conversation = await conversationRepository.findByParticipantKey(buildParticipantKey(reporterId, reportedUserId));
    let messageId: Types.ObjectId | null = null;
    if (input.messageId) {
      const message = await messageRepository.findById(input.messageId);
      // Only messages from the reported user, in a conversation the reporter is part of.
      if (message && conversation && message.conversationId.equals(conversation._id) && message.senderId.equals(reported._id)) {
        messageId = message._id;
      }
    }

    const report = await reportRepository.create({
      reporterId: new Types.ObjectId(reporterId),
      reportedUserId: reported._id,
      conversationId: conversation?._id ?? null,
      messageId,
      reason: input.reason,
      details: input.details ?? null,
    });
    logger.info({ event: "user.reported", reportId: report._id.toString(), reason: input.reason }, "user reported");
    return { id: report._id.toString() };
  },
};
