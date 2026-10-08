/** Constants shared by client and server. Keep free of server-only imports. */

export const APP_NAME = "Pulse";

export const MAX_MESSAGE_LENGTH = 4000;
export const MAX_ATTACHMENTS_PER_MESSAGE = 10;
/** Senders can edit a text message for this long after sending. */
export const MESSAGE_EDIT_WINDOW_MS = 24 * 60 * 60 * 1000;

export const MESSAGES_PAGE_SIZE = 40;
export const CONVERSATIONS_PAGE_SIZE = 30;
export const SEARCH_RESULTS_LIMIT = 8;

export const BIO_MAX_LENGTH = 160;
export const NAME_MAX_LENGTH = 60;

/** Client throttle for typing:start emissions and the remote expiry. */
export const TYPING_THROTTLE_MS = 2_500;
export const TYPING_IDLE_MS = 3_000;
export const TYPING_REMOTE_TTL_MS = 6_000;

/** Idle time before the client reports "away". */
export const AWAY_AFTER_MS = 5 * 60 * 1000;

export const SOCKET_PATH = "/socket.io";
