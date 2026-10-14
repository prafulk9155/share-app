/**
 * Public data shapes exchanged between server and client (REST + sockets).
 * Internal fields (password hashes, storage keys, session tokens…) never
 * appear here.
 */

export type PresenceStatus = "online" | "away" | "offline";

export interface PresenceInfo {
  status: PresenceStatus;
  /** ISO date; null when hidden by the user's privacy settings. */
  lastSeenAt: string | null;
}

export interface PublicUser {
  id: string;
  name: string;
  username: string;
  avatarUrl: string | null;
  bio: string | null;
  joinedAt: string | null;
  presence: PresenceInfo | null;
  /** True when profile details are hidden because of a block. */
  restricted: boolean;
  /** True when the user has locked their profile. */
  profileLocked?: boolean;
}

export type AllowMessagesFrom = "everyone" | "contacts";

export interface PrivacySettings {
  profileLocked: boolean;
  discoverable: boolean;
  allowMessagesFrom: AllowMessagesFrom;
  showOnlineStatus: boolean;
}

export interface CurrentUser {
  id: string;
  name: string;
  username: string;
  email: string;
  emailVerified: boolean;
  avatarUrl: string | null;
  bio: string | null;
  joinedAt: string;
  privacy: PrivacySettings;
}

export type AttachmentKind = "image" | "file";

export interface AttachmentDTO {
  fileId: string;
  originalName: string;
  mimeType: string;
  size: number;
  kind: AttachmentKind;
  url: string;
  thumbnailUrl: string | null;
  width: number | null;
  height: number | null;
}

export type MessageType = "text" | "image" | "file" | "system";

/** pending/failed exist only client-side for optimistic messages. */
export type MessageStatus = "pending" | "failed" | "sent" | "delivered" | "read";

export interface ReplyPreviewDTO {
  messageId: string;
  senderId: string;
  type: MessageType;
  content: string;
  deleted: boolean;
}

export interface MessageDTO {
  id: string;
  clientId: string | null;
  conversationId: string;
  senderId: string;
  type: MessageType;
  content: string;
  attachments: AttachmentDTO[];
  replyTo: ReplyPreviewDTO | null;
  status: MessageStatus;
  deliveredAt: string | null;
  readAt: string | null;
  editedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LastMessageDTO {
  id: string;
  senderId: string;
  type: MessageType;
  preview: string;
  status: MessageStatus;
  deleted: boolean;
  createdAt: string;
}

export type ConversationRestriction =
  | "blocked_by_me"
  | "unavailable"
  | "restricted"
  /** No request yet — the viewer can send one. */
  | "request_required"
  /** The viewer sent a request that is waiting for an answer. */
  | "request_pending"
  /** The other person sent the viewer a request. */
  | "request_received"
  /** The other person declined the viewer's request. */
  | "request_declined"
  /** The viewer declined the other person's request (they can still accept). */
  | "request_declined_by_me"
  | null;

export type ChatRequestStatus = "none" | "pending" | "accepted" | "declined";

export interface ChatRequestDTO {
  status: ChatRequestStatus;
  requestedByMe: boolean;
  requestedAt: string | null;
  respondedAt: string | null;
}

export interface ConversationDTO {
  id: string;
  type: "direct";
  participant: PublicUser;
  lastMessage: LastMessageDTO | null;
  lastActivityAt: string;
  unreadCount: number;
  isBlockedByMe: boolean;
  request: ChatRequestDTO;
  canMessage: boolean;
  restriction: ConversationRestriction;
  createdAt: string;
}

export interface NotificationDTO {
  id: string;
  type: "message" | "request" | "request_accepted";
  actor: PublicUser;
  conversationId: string;
  messageId: string | null;
  preview: string;
  count: number;
  read: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FileDTO extends AttachmentDTO {
  conversationId: string;
  createdAt: string;
}

/** An attachment as listed in the "shared media / files" panel. */
export interface MediaItemDTO extends AttachmentDTO {
  messageId: string;
  senderId: string;
  createdAt: string;
}

export interface PostImageDTO {
  url: string;
  thumbnailUrl: string;
  width: number | null;
  height: number | null;
  size: number;
}

export interface PostDTO {
  id: string;
  author: PublicUser;
  content: string;
  image: PostImageDTO | null;
  createdAt: string;
  canDelete: boolean;
}

export interface SessionDTO {
  id: string;
  userAgent: string | null;
  ip: string | null;
  createdAt: string;
  lastUsedAt: string;
  expiresAt: string;
  current: boolean;
}

export interface BlockedUserDTO {
  user: PublicUser;
  blockedAt: string;
}

export interface Paginated<T> {
  items: T[];
  nextCursor: string | null;
}

export interface ApiSuccess<T> {
  success: true;
  data: T;
}

export interface ApiFailure {
  success: false;
  error: { code: string; message: string; details?: unknown };
}

export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;
