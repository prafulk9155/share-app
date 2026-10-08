/**
 * Pulse application server: Next.js (pages + API) and Socket.IO on one port.
 *
 *   npm run dev     development (tsx, Turbopack HMR)
 *   npm run build   next build + bundle this file to dist/server.js
 *   npm start       production
 */
import { isDev } from "./src/lib/server/bootstrap";
import { createServer } from "node:http";
import next from "next";
import { getEnv } from "@/lib/config/env";
import { connectDB, disconnectDB } from "@/lib/db/mongoose";
import { logger } from "@/lib/logger";
import { createSocketServer } from "@/lib/socket/server";
import { ensureIndexes } from "@/models";
import { fileService } from "@/services/file.service";

const ORPHAN_SWEEP_INTERVAL_MS = 60 * 60 * 1000;

async function main() {
  const env = getEnv();
  const httpServer = createServer();
  const app = next({ dev: isDev, httpServer, port: env.PORT });
  const handle = app.getRequestHandler();

  await app.prepare();
  await connectDB();
  await ensureIndexes();

  httpServer.on("request", (req, res) => {
    handle(req, res).catch((err) => {
      logger.error({ err, url: req.url }, "unhandled request error");
      if (!res.headersSent) {
        res.statusCode = 500;
        res.end("Internal Server Error");
      }
    });
  });

  const io = await createSocketServer(httpServer);

  const sweep = setInterval(() => {
    fileService.cleanupOrphans().catch((err) => logger.error({ err }, "orphan sweep failed"));
  }, ORPHAN_SWEEP_INTERVAL_MS);
  sweep.unref();

  httpServer.listen(env.PORT, () => {
    logger.info({ port: env.PORT, mode: isDev ? "development" : "production" }, `Pulse ready on http://localhost:${env.PORT}`);
  });

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, "shutting down");
    clearInterval(sweep);
    const force = setTimeout(() => process.exit(1), 10_000);
    force.unref();
    try {
      await new Promise<void>((resolve) => io.close(() => resolve()));
      await app.close();
      await disconnectDB();
    } catch (err) {
      logger.error({ err }, "error during shutdown");
    }
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

process.on("unhandledRejection", (reason) => logger.error({ err: reason }, "unhandled promise rejection"));
process.on("uncaughtException", (err) => {
  logger.fatal({ err }, "uncaught exception");
  process.exit(1);
});

main().catch((err) => {
  logger.fatal({ err }, "failed to start server");
  process.exit(1);
});
