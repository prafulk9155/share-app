import type {
  ConversationDTO,
  CurrentUser,
  MessageDTO,
  NotificationDTO,
  PresenceStatus,
} from "./index";

/** Event names, shared by the Socket.IO server and client. */
export const SocketEvents = {
  // Server → client
  MESSAGE_NEW: "message:new",
  MESSAGE_UPDATED: "message:updated",
  MESSAGE_DELETED: "message:deleted",
  CONVERSATION_UPDATED: "conversation:updated",
  USER_ONLINE: "user:online",
  USER_OFFLINE: "user:offline",
  USER_PRESENCE: "user:presence",
  NOTIFICATION_NEW: "notification:new",
  SESSION_REVOKED: "session:revoked",
  USER_UPDATED: "user:updated",
  POST_NEW: "post:new",
  POST_DELETED: "post:deleted",

  // Both directions (client reports, server relays)
  MESSAGE_DELIVERED: "message:delivered",
  MESSAGE_READ: "message:read",
  TYPING_START: "typing:start",
  TYPING_STOP: "typing:stop",

  // Client → server
  MESSAGE_SEND: "message:send",
  PRESENCE_SUBSCRIBE: "presence:subscribe",
  PRESENCE_UNSUBSCRIBE: "presence:unsubscribe",
  PRESENCE_SET: "presence:set",
  FEED_SUBSCRIBE: "feed:subscribe",
  FEED_UNSUBSCRIBE: "feed:unsubscribe",

  // Screen share (WebRTC signaling)
  SCREENSHARE_REQUEST: "screenshare:request",
  SCREENSHARE_INCOMING: "screenshare:incoming",
  SCREENSHARE_ACCEPT: "screenshare:accept",
  SCREENSHARE_REJECT: "screenshare:reject",
  SCREENSHARE_RESPONSE: "screenshare:response",
  SCREENSHARE_SIGNAL: "screenshare:signal",
  SCREENSHARE_STOP: "screenshare:stop",
} as const;

export type AckError = { code: string; message: string };
export type Ack<T> = { ok: true; data: T } | { ok: false; error: AckError };
export type AckCallback<T> = (response: Ack<T>) => void;

export interface PresenceUpdate {
  userId: string;
  status: PresenceStatus;
  lastSeenAt: string | null;
}

export interface DeliveredEvent {
  conversationId: string;
  messageIds: string[];
  deliveredAt: string;
}

export interface ReadEvent {
  conversationId: string;
  readerId: string;
  readAt: string;
  /** All of the reader's incoming messages created at or before this are read. */
  upTo: string;
}

export interface TypingEvent {
  conversationId: string;
  userId: string;
}

export interface MessageDeletedEvent {
  conversationId: string;
  messageId: string;
  deletedAt: string;
}

export interface SendMessagePayload {
  conversationId: string;
  clientId: string;
  content: string;
  attachmentIds?: string[];
  replyToId?: string;
}

export interface ScreenShareRequestPayload {
  conversationId: string;
}

export interface ScreenShareIncomingPayload {
  conversationId: string;
  fromUserId: string;
  fromName?: string;
}

export interface ScreenShareResponsePayload {
  conversationId: string;
  accepted: boolean;
}

export interface ScreenShareSignalPayload {
  conversationId: string;
  signal: {
    type: "offer" | "answer" | "candidate";
    sdp?: unknown;
    candidate?: unknown;
  };
}

export interface ScreenShareStopPayload {
  conversationId: string;
}

export interface ServerToClientEvents {
  "message:new": (payload: { message: MessageDTO }) => void;
  "message:updated": (payload: { message: MessageDTO }) => void;
  "message:deleted": (payload: MessageDeletedEvent) => void;
  "message:delivered": (payload: DeliveredEvent) => void;
  "message:read": (payload: ReadEvent) => void;
  "conversation:updated": (payload: { conversation: ConversationDTO }) => void;
  "typing:start": (payload: TypingEvent) => void;
  "typing:stop": (payload: TypingEvent) => void;
  "user:online": (payload: PresenceUpdate) => void;
  "user:offline": (payload: PresenceUpdate) => void;
  "user:presence": (payload: { presences: PresenceUpdate[] }) => void;
  "notification:new": (payload: { notification: NotificationDTO }) => void;
  "session:revoked": (payload: { reason: string }) => void;
  /** The signed-in user's own account changed (e.g. email verified on another device). */
  "user:updated": (payload: { user: CurrentUser }) => void;
  /** A post was published — clients fetch it so per-viewer rules (blocks) apply. */
  "post:new": (payload: { postId: string; authorId: string }) => void;
  "post:deleted": (payload: { postId: string }) => void;
  "screenshare:incoming": (payload: ScreenShareIncomingPayload) => void;
  "screenshare:response": (payload: ScreenShareResponsePayload) => void;
  "screenshare:signal": (payload: ScreenShareSignalPayload) => void;
  "screenshare:stop": (payload: ScreenShareStopPayload) => void;
}

export interface ClientToServerEvents {
  "message:send": (payload: SendMessagePayload, ack: AckCallback<{ message: MessageDTO }>) => void;
  "message:delivered": (payload: { messageIds: string[] }, ack?: AckCallback<{ updated: number }>) => void;
  "message:read": (payload: { conversationId: string }, ack?: AckCallback<{ updated: number }>) => void;
  "typing:start": (payload: { conversationId: string }) => void;
  "typing:stop": (payload: { conversationId: string }) => void;
  "presence:subscribe": (
    payload: { userIds: string[] },
    ack?: AckCallback<{ presences: PresenceUpdate[] }>,
  ) => void;
  "presence:unsubscribe": (payload: { userIds: string[] }) => void;
  "presence:set": (payload: { status: "online" | "away" }) => void;
  "feed:subscribe": () => void;
  "feed:unsubscribe": () => void;
  "screenshare:request": (payload: ScreenShareRequestPayload, ack?: AckCallback<{ status: "sent" }>) => void;
  "screenshare:accept": (payload: { conversationId: string }) => void;
  "screenshare:reject": (payload: { conversationId: string }) => void;
  "screenshare:signal": (payload: ScreenShareSignalPayload) => void;
  "screenshare:stop": (payload: ScreenShareStopPayload) => void;
}

export interface SocketData {
  userId: string;
  sessionId: string;
  /** conversationId → other participant id (direct conversations never change members). */
  conversationPeers: Map<string, string>;
  lastTypingAt: Map<string, number>;
  presenceSubscriptions: Set<string>;
  away: boolean;
}
