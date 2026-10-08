export const queryKeys = {
  me: ["me"] as const,
  conversations: ["conversations"] as const,
  conversation: (id: string) => ["conversation", id] as const,
  messages: (conversationId: string) => ["messages", conversationId] as const,
  media: (conversationId: string, kind: "image" | "file") => ["media", conversationId, kind] as const,
  userSearch: (query: string) => ["user-search", query] as const,
  profile: (username: string) => ["profile", username] as const,
  notifications: ["notifications"] as const,
  sessions: ["sessions"] as const,
  blocked: ["blocked"] as const,
};
