# Pulse

[![CI](https://github.com/prafulk9155/share-app/actions/workflows/ci.yml/badge.svg)](https://github.com/prafulk9155/share-app/actions/workflows/ci.yml)

Real-time 1-to-1 messaging with a posts feed, built with Next.js 16 (App Router), TypeScript, MongoDB, Socket.IO and Aceternity UI.

- **Chat:** text, emoji, images and documents. Reply, edit, delete and copy messages. Sent ✓, delivered ✓✓ and read ✓✓ receipts, typing indicators, online/away/offline presence.
- **People:** globally unique `@usernames` with username search. First contact goes through a **chat request** that the recipient accepts or declines. Users can block, report, and control who can find or message them.
- **Feed:** users with a verified email can publish posts (text plus a photo). New and deleted posts appear live.
- **Accounts:**
  - Argon2id password hashing and HttpOnly session cookies with sliding expiry.
  - Account lockout and rate limits.
  - Password reset, email verification, and an active-sessions list.
- **Files:** stored in Cloudflare R2 (or any S3-compatible store, or local disk in development) and served only through short-lived signed URLs after an access check.
- **Live updates:** messages, unread counts, receipts, presence, typing, requests, notifications and posts all update over WebSockets. Nothing polls.

## Preview

![A chat with read receipts, a typing indicator and online status](docs/images/chat.png)

| Posts feed | Phone, dark theme |
| --- | --- |
| <img src="docs/images/feed.png" width="560" alt="Feed with a text post and a photo post"> | <img src="docs/images/mobile-dark.png" width="230" alt="The same chat on a phone in dark theme"> |

Demo accounts from `npm run db:seed`.

## Architecture

```
Browser ── HTTPS ──► Next.js (pages + /api route handlers) ─┐
   │                                                        ├─► services ─► repositories ─► MongoDB
   └──── WebSocket ─► Socket.IO (same Node process) ────────┘                     │
                                                                                  └─► FileStorageService ─► R2 / S3 / local
Redis (optional): Socket.IO adapter + shared presence + shared rate limits for multiple instances
```

- `server.ts` is a custom Node server that hosts Next.js and Socket.IO on one port.
- Route handlers (`src/app/api/**`) are thin controllers. Business logic lives in `src/services`, database access in `src/repositories`, and schemas in `src/models`.
- Services publish realtime events through `src/lib/socket/emitter.ts`. When `REDIS_URL` is set, the Redis adapter fans events out across instances.

## Requirements

- Node.js 20.19+ (or 22+)
- MongoDB 6+ (local or MongoDB Atlas)
- Optional: Redis 7+ (required when running more than one instance)
- Optional: a Cloudflare R2 bucket (or any S3-compatible bucket)

## Local development

```bash
npm install
cp .env.example .env.local
```

Fill in `.env.local`:

- `MONGODB_URI`
- `AUTH_SECRET`, which needs at least 32 random characters. Generate one with `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`.
- Optionally the `R2_*` values. Set `STORAGE_PROVIDER=local` to keep uploads on disk instead.

Then start the dev server (http://localhost:3000):

```bash
npm run dev
```

Optional: create two demo accounts (`@ananya`, `@rahul`; the password is in `scripts/seed-dev.ts`):

```bash
npm run db:seed
```

In development, emails such as password resets and verification links are printed to the server log, because `MAIL_PROVIDER=console`.

### Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Next.js + Socket.IO dev server |
| `npm run build` | `next build` + bundle `server.ts` to `dist/server.js` |
| `npm start` | Production server |
| `npm run lint` / `npm run typecheck` | ESLint / TypeScript |
| `npm run db:indexes` | Create/sync MongoDB indexes |
| `npm run db:seed` | Demo users (development only) |
| `npm run storage:check` | End-to-end check of the configured object storage |
| `npm run storage:copy-local` | Copy local uploads into R2/S3 (non-destructive) |

## Configuration

Every variable is documented in [`.env.example`](.env.example). Never commit real values: `.env*` files are git-ignored, except the example.

| Variable | Notes |
| --- | --- |
| `MONGODB_URI`, `DATABASE_NAME` | MongoDB connection |
| `AUTH_SECRET` | ≥ 32 chars; signs tokens and hashes session IDs |
| `NEXT_PUBLIC_APP_URL` | Public URL, used for CSRF/origin checks and email links |
| `STORAGE_PROVIDER` | `r2` (production), `local` (development), or `s3` |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_ENDPOINT` | Cloudflare R2. Keep the bucket private. |
| `REDIS_URL` | Enables multi-instance mode |
| `MAIL_PROVIDER`, `SMTP_URL`, `MAIL_FROM` | Use `smtp` in production |
| `RATE_LIMIT_*`, `LOGIN_*` | Rate limits and account lockout |

## Deployment

Pulse needs a **long-running Node.js process**, because the Socket.IO server keeps WebSocket connections open.

### Render (blueprint)

The repository includes [`render.yaml`](render.yaml).

1. **MongoDB Atlas**
   - Create a free cluster and a database user.
   - Under *Network Access*, allow `0.0.0.0/0` (Render's free instances have no fixed IP).
   - Copy the connection string.
2. **Cloudflare R2**
   - Create an API token scoped to your bucket with *Object Read & Write*.
   - Keep the bucket private.
3. **Deploy**
   - In Render, choose **New → Blueprint** and select this repository.
   - When prompted, fill in `MONGODB_URI` and the `R2_*` values. `AUTH_SECRET` is generated automatically.
4. **Email** (needed for verification and password-reset emails)
   - Set `MAIL_PROVIDER=smtp`, `SMTP_URL` and `MAIL_FROM` (for example Brevo, Resend or Mailgun SMTP).
   - Until then, no emails are sent in production, so nobody can verify an email or post.
5. **Check:** open `https://<your-service>.onrender.com/api/health`, which should report `"status":"ok"`.

The free plan sleeps after inactivity. The first request then takes about a minute, and open chats reconnect automatically.

### Any other Node host (Railway, Fly.io, a VM)

```bash
npm ci
npm run build
npm start
```

Don't set `NODE_ENV=production` during install or build, because the build needs dev dependencies; `npm start` runs in production mode on its own. Behind a reverse proxy, set `TRUST_PROXY=true`.

Production checklist:

- MongoDB Atlas (or another reachable MongoDB) set in `MONGODB_URI`
- `STORAGE_PROVIDER=r2` with the R2 credentials, and the bucket left private
- `MAIL_PROVIDER=smtp` with `SMTP_URL`, so verification and reset emails are delivered
- `NEXT_PUBLIC_APP_URL` set to your public HTTPS URL (on Render it defaults to the service URL)
- `TRUST_PROXY=true` behind a proxy or load balancer
- When running more than one instance: `REDIS_URL`, plus sticky sessions on the load balancer (only needed if WebSocket upgrades can fail over to HTTP long-polling)
- Health check: `GET /api/health`

### A note on Vercel

Vercel runs Next.js as serverless functions, which cannot keep WebSocket connections open, and it limits request bodies to 4.5 MB. The pages and REST API work there, but realtime delivery (Socket.IO) and large uploads need either:

- a host that runs the Node server above, or
- splitting Socket.IO into its own service, connected through Redis.

## License

MIT
