// Bundles the custom server (Next.js + Socket.IO) into dist/server.js.
// Dependencies stay external and are resolved from node_modules at runtime.
import { build } from "esbuild";

await build({
  entryPoints: ["server.ts"],
  outfile: "dist/server.js",
  bundle: true,
  platform: "node",
  target: "node20",
  format: "cjs",
  packages: "external",
  sourcemap: true,
  define: { "process.env.APP_BUNDLED": '"1"' },
  logLevel: "info",
});
