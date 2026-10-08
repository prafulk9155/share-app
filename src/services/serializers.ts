import type { Types } from "mongoose";
import { isRequestAccepted } from "@/models/Conversation";
import type { NotificationDoc } from "@/models/Notification";
import type { MessageAttachment } from "@/models/Message";
import type { BlockRelation } from "@/repositories/block.repository";
import type { ConversationRecord } from "@/repositories/conversation.repository";
import type { FileRecord } from "@/repositories/file.repository";
import type { MessageRecord } from "@/repositories/message.repository";
import type { UserRecord } from "@/repositories/user.repository";
import type { E2EEEnvelope } from "@/types/e2ee";
import type {
  AttachmentDTO,
  ChatRequestDTO,
  ConversationDTO,
  CurrentUser,
  FileDTO,
  LastMessageDTO,
  MessageDTO,
  MessageType,
  NotificationDTO,
  PresenceInfo,
  PublicUser,
} from "@/types";

const iso = (d: Date | null | undefined): string | null => (d ? new Date(d).toISOString() : null);

/** Copies only the envelope fields (lean subdocuments may carry extras). */
export function toEnvelope(envelope: E2EEEnvelope | null | undefined): E2EEEnvelope | null {
  if (!envelope) return null;
  return { v: 1, iv: envelope.iv, ct: envelope.ct, sk: envelope.sk, rk: envelope.rk };
}

export function avatarUrl(user: Pick<UserRecord, "_id" | "avatar">): string | null {
  return user.avatar ? `/api/users/${user._id.toString()}/avatar?v=${user.avatar.version}` : null;
}

export function toPublicUser(user: UserRecord, options: { presence?: PresenceInfo | null; restricted?: boolean } = {}): PublicUser {
  if (options.restricted) {
    return {
      id: user._id.toString(),
      name: user.name,
      username: user.username,
      avatarUrl: null,
      bio: null,
      joinedAt: null,
      presence: null,
      restricted: true,
    };
  }
  return {
    id: user._id.toString(),
    name: user.name,
    username: user.username,
    avatarUrl: avatarUrl(user),
    bio: user.bio ?? null,
    joinedAt: iso(user.createdAt),
    presence: options.presence ?? null,
    restricted: false,
  };
}

export function toCurrentUser(user: UserRecord): CurrentUser {
  return {
    id: user._id.toString(),
    name: user.name,
    username: user.username,
    email: user.email,
    emailVerified: Boolean(user.emailVerifiedAt),
    e2ee: user.e2ee ? { keyId: user.e2ee.keyId, publicKey: user.e2ee.publicKey } : null,
    avatarUrl: avatarUrl(user),
    bio: user.bio ?? null,
    joinedAt: new Date(user.createdAt).toISOString(),
    privacy: {
      discoverable: user.privacy?.discoverable ?? true,
      allowMessagesFrom: user.privacy?.allowMessagesFrom ?? "everyone",
      showOnlineStatus: user.privacy?.showOnlineStatus ?? true,
    },
  };
}

export function fileUrl(fileId: Types.ObjectId | string, variant?: "thumb"): string {
  return `/api/files/${fileId.toString()}${variant ? `?variant=${variant}` : ""}`;
}

export function toAttachmentDTO(attachment: MessageAttachment): AttachmentDTO {
  return {
    fileId: attachment.fileId.toString(),
    originalName: attachment.originalName,
    mimeType: attachment.mimeType,
    size: attachment.size,
    kind: attachment.kind,
    url: fileUrl(attachment.fileId),
    thumbnailUrl: attachment.hasThumbnail ? fileUrl(attachment.fileId, "thumb") : null,
    width: attachment.width ?? null,
    height: attachment.height ?? null,
    encrypted: Boolean(attachment.encrypted),
  };
}

export function toFileDTO(file: FileRecord): FileDTO {
  return {
    fileId: file._id.toString(),
    originalName: file.originalName,
    mimeType: file.mimeType,
    size: file.size,
    kind: file.kind,
    url: fileUrl(file._id),
    thumbnailUrl: file.thumbnailKey ? fileUrl(file._id, "thumb") : null,
    width: file.width ?? null,
    height: file.height ?? null,
    encrypted: Boolean(file.encrypted),
    conversationId: file.conversationId.toString(),
    createdAt: new Date(file.createdAt).toISOString(),
  };
}

export function toMessageDTO(message: MessageRecord): MessageDTO {
  const deleted = Boolean(message.deletedAt);
  return {
    id: message._id.toString(),
    clientId: message.clientId ?? null,
    conversationId: message.conversationId.toString(),
    senderId: message.senderId.toString(),
    type: message.type,
    content: deleted ? "" : message.content,
    e2ee: deleted ? null : toEnvelope(message.e2ee),
    attachments: deleted ? [] : (message.attachments ?? []).map(toAttachmentDTO),
    replyTo:
      message.replyTo && message.replyPreview
        ? {
            messageId: message.replyTo.toString(),
            senderId: message.replyPreview.senderId.toString(),
            type: message.replyPreview.type,
            content: message.replyPreview.content,
            deleted: false,
          }
        : null,
    status: message.status,
    deliveredAt: iso(message.deliveredAt),
    readAt: iso(message.readAt),
    editedAt: iso(message.editedAt),
    deletedAt: iso(message.deletedAt),
    createdAt: new Date(message.createdAt).toISOString(),
    updatedAt: new Date(message.updatedAt).toISOString(),
  };
}

/** Short, plain-text description of a message for lists and notifications. */
export function previewForMessage(type: MessageType, content: string, attachments: { kind: string; originalName: string }[]): string {
  const text = content.replace(/\s+/g, " ").trim();
  if (attachments.length > 0) {
    const images = attachments.filter((a) => a.kind === "image").length;
    let label: string;
    if (images === attachments.length) label = images === 1 ? "📷 Photo" : `📷 ${images} photos`;
    else if (attachments.length === 1) label = `📄 ${attachments[0]!.originalName}`;
    else label = `📎 ${attachments.length} files`;
    return text ? `${label} · ${truncate(text, 80)}` : label;
  }
  if (type === "system") return truncate(text, 100);
  return truncate(text, 100);
}

function truncate(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

export function toLastMessageDTO(conversation: ConversationRecord, viewerId: string, otherId: string): LastMessageDTO | null {
  const last = conversation.lastMessage;
  if (!last) return null;
  const createdAt = new Date(last.createdAt);
  let status: LastMessageDTO["status"] = "sent";
  if (last.senderId.toString() === viewerId) {
    const readAt = conversation.lastReadAt?.[otherId];
    const deliveredAt = conversation.lastDeliveredAt?.[otherId];
    if (readAt && new Date(readAt) >= createdAt) status = "read";
    else if (deliveredAt && new Date(deliveredAt) >= createdAt) status = "delivered";
  } else {
    status = (conversation.unread?.[viewerId] ?? 0) > 0 ? "delivered" : "read";
  }
  return {
    id: last.messageId.toString(),
    senderId: last.senderId.toString(),
    type: last.type,
    preview: last.deleted ? "Message deleted" : last.preview,
    status,
    deleted: last.deleted,
    e2ee: last.deleted ? null : toEnvelope(last.e2ee),
    createdAt: createdAt.toISOString(),
  };
}

/** The chat request as seen by `viewerId`. */
export function toChatRequestDTO(conversation: ConversationRecord, viewerId: string): ChatRequestDTO {
  const request = conversation.request;
  if (!request) {
    return {
      status: isRequestAccepted(conversation) ? "accepted" : "none",
      requestedByMe: false,
      requestedAt: null,
      respondedAt: null,
    };
  }
  return {
    status: request.status,
    requestedByMe: request.requestedBy.toString() === viewerId,
    requestedAt: iso(request.requestedAt),
    respondedAt: iso(request.respondedAt),
  };
}

export function toConversationDTO(params: {
  conversation: ConversationRecord;
  viewerId: string;
  participant: UserRecord;
  participantPresence: PresenceInfo | null;
  relation: BlockRelation;
}): ConversationDTO {
  const { conversation, viewerId, participant, participantPresence, relation } = params;
  const otherId = participant._id.toString();

  const request = toChatRequestDTO(conversation, viewerId);
  let restriction: ConversationDTO["restriction"] = null;
  if (relation.blockedByMe) restriction = "blocked_by_me";
  else if (relation.blockedMe) restriction = "unavailable";
  else if (request.status === "pending") restriction = request.requestedByMe ? "request_pending" : "request_received";
  else if (request.status === "declined") restriction = request.requestedByMe ? "request_declined" : "request_declined_by_me";
  else if (request.status === "none") {
    // The viewer would be the one asking; contacts-only users don't take requests from strangers.
    restriction = participant.privacy?.allowMessagesFrom === "contacts" ? "restricted" : "request_required";
  } else if (!participant.e2ee) {
    // Messages are end-to-end encrypted: there's no key to encrypt to yet.
    restriction = "encryption_pending";
  }

  return {
    id: conversation._id.toString(),
    type: "direct",
    participant: toPublicUser(participant, {
      presence: relation.blockedMe || relation.blockedByMe ? null : participantPresence,
      restricted: relation.blockedMe,
    }),
    lastMessage: toLastMessageDTO(conversation, viewerId, otherId),
    lastActivityAt: new Date(conversation.lastActivityAt).toISOString(),
    unreadCount: conversation.unread?.[viewerId] ?? 0,
    isBlockedByMe: relation.blockedByMe,
    request,
    e2ee: {
      participantKeyId: participant.e2ee?.keyId ?? null,
      participantPublicKey: participant.e2ee?.publicKey ?? null,
    },
    canMessage: restriction === null,
    restriction,
    createdAt: new Date(conversation.createdAt).toISOString(),
  };
}

export function toNotificationDTO(notification: NotificationDoc, actor: PublicUser): NotificationDTO {
  return {
    id: notification._id.toString(),
    type: notification.type,
    actor,
    conversationId: notification.conversationId.toString(),
    messageId: notification.messageId?.toString() ?? null,
    preview: notification.preview,
    e2ee: toEnvelope(notification.e2ee),
    count: notification.count,
    read: notification.read,
    createdAt: new Date(notification.createdAt).toISOString(),
    updatedAt: new Date(notification.updatedAt).toISOString(),
  };
}
