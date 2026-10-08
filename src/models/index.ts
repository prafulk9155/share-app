import { BlockModel } from "./Block";
import { ConversationModel } from "./Conversation";
import { FileModel } from "./File";
import { MessageModel } from "./Message";
import { NotificationModel } from "./Notification";
import { PostModel } from "./Post";
import { ReportModel } from "./Report";
import { SessionModel } from "./Session";
import { UserModel } from "./User";

export { BlockModel, ConversationModel, FileModel, MessageModel, NotificationModel, PostModel, ReportModel, SessionModel, UserModel };

export const allModels = [
  UserModel,
  SessionModel,
  ConversationModel,
  MessageModel,
  FileModel,
  BlockModel,
  ReportModel,
  NotificationModel,
  PostModel,
];

/** Builds every declared index (idempotent). Called at server start and by `npm run db:indexes`. */
export async function ensureIndexes(): Promise<void> {
  await Promise.all(allModels.map((model) => model.init()));
}

/** Drops indexes that are no longer declared and builds missing ones. */
export async function syncIndexes(): Promise<Record<string, string[]>> {
  const result: Record<string, string[]> = {};
  for (const model of allModels) {
    result[model.modelName] = await model.syncIndexes();
  }
  return result;
}
