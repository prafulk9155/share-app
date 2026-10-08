import mongoose from "mongoose";
import { getEnv } from "@/lib/config/env";
import { singleton } from "@/lib/global";
import { logger } from "@/lib/logger";

interface MongoState {
  promise: Promise<typeof mongoose> | null;
}

const state = singleton<MongoState>("mongo", () => ({ promise: null }));

/**
 * Connects once per process and reuses the connection across hot reloads,
 * route handlers and the Socket.IO server.
 */
export async function connectDB(): Promise<typeof mongoose> {
  if (mongoose.connection.readyState === 1) return mongoose;
  if (!state.promise) {
    const env = getEnv();
    // Unknown filter keys are dropped instead of being passed to MongoDB.
    mongoose.set("strictQuery", true);
    state.promise = mongoose
      .connect(env.MONGODB_URI, {
        dbName: env.DATABASE_NAME,
        maxPoolSize: 20,
        serverSelectionTimeoutMS: 10_000,
        autoIndex: true,
      })
      .then((m) => {
        logger.info({ db: env.DATABASE_NAME }, "mongodb connected");
        return m;
      })
      .catch((err) => {
        state.promise = null;
        logger.error({ err }, "mongodb connection failed");
        throw err;
      });
  }
  return state.promise;
}

export async function disconnectDB(): Promise<void> {
  state.promise = null;
  await mongoose.disconnect();
}
