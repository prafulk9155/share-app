import { loadEnvConfig } from "@next/env";

/**
 * Must be the first import of server.ts: decides the runtime mode and loads
 * .env files before any other module reads process.env.
 *
 *  - `npm run dev`   → tsx server.ts           → development
 *  - `npm start`     → node dist/server.js     → production (APP_BUNDLED=1 is baked in at build time)
 */
export const isDev = process.env.APP_BUNDLED !== "1" && process.env.NODE_ENV !== "production";

if (!process.env.NODE_ENV) {
  Object.assign(process.env, { NODE_ENV: isDev ? "development" : "production" });
}

loadEnvConfig(process.cwd(), isDev);
