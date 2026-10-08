/**
 * Dev-only E2EE peer for manual testing: acts as a demo user from the command line,
 * using the same crypto as the browser.
 *
 *   tsx scripts/e2ee-peer.ts setup <username> <peer-username>
 *   tsx scripts/e2ee-peer.ts send  <username> <peer-username> "<text>"
 *   tsx scripts/e2ee-peer.ts read  <username> <peer-username>
 *
 * The test private key is kept in storage/dev-e2ee-<username>.json (git-ignored).
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  base64url,
  deriveConversationKey,
  exportPrivateKey,
  exportPublicKey,
  generateIdentityKeyPair,
  generateRecoveryCode,
  importPrivateKey,
  importPublicKey,
  kekFromRecoveryCode,
  messageAAD,
  openJSON,
  randomBytes,
  sealJSON,
  wrapPrivateKey,
} from "../src/lib/e2ee/crypto";
import type { ConversationDTO, MessageDTO, Paginated } from "../src/types";
import type { E2EEEnvelope, E2EEPayload, OwnKeysDTO } from "../src/types/e2ee";

const BASE = process.env.APP_URL ?? "http://localhost:3000";
const PASSWORD = process.env.DEMO_PASSWORD ?? "PulseDemo2026";
const [mode, username, peerUsername, text] = process.argv.slice(2);
if (!mode || !username || !peerUsername)
  throw new Error(
    "usage: e2ee-peer.ts setup|send|read <username> <peer-username> [text]",
  );
const keyFile = path.join(
  process.cwd(),
  "storage",
  `dev-e2ee-${username}.json`,
);

let cookie = "";
async function call<T>(
  route: string,
  options: { method?: string; body?: unknown } = {},
): Promise<T> {
  const res = await fetch(`${BASE}${route}`, {
    method: options.method ?? (options.body ? "POST" : "GET"),
    headers: {
      Origin: BASE,
      Cookie: cookie,
      ...(options.body ? { "Content-Type": "application/json" } : {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  if (!cookie) cookie = res.headers.get("set-cookie")?.split(";")[0] ?? "";
  const json = (await res.json()) as {
    success: boolean;
    data: T;
    error?: { code: string; message: string };
  };
  if (!json.success)
    throw new Error(
      `${route} → ${res.status} ${json.error?.code}: ${json.error?.message}`,
    );
  return json.data;
}

async function main() {
  const { user: me } = await call<{ user: { id: string } }>("/api/auth/login", {
    body: { identifier: username, password: PASSWORD },
  });
  const { items } = await call<Paginated<ConversationDTO>>(
    "/api/conversations?limit=50",
  );
  const conversation = items.find(
    (c) => c.participant.username === peerUsername,
  );
  if (!conversation) throw new Error(`No conversation with @${peerUsername}`);

  if (mode === "setup") {
    const { keys } = await call<{ keys: OwnKeysDTO | null }>("/api/e2ee/keys");
    if (keys) {
      console.log(`@${username} already has keys (${keys.keyId})`);
      process.exit(0);
    }
    const pair = await generateIdentityKeyPair();
    const pkcs8 = await exportPrivateKey(pair.privateKey);
    const recoveryCode = generateRecoveryCode();
    const salt = base64url.encode(randomBytes(16));
    const wrapped = await wrapPrivateKey(
      pkcs8,
      await kekFromRecoveryCode(recoveryCode, salt, 600_000),
    );
    const created = await call<{ keys: OwnKeysDTO }>("/api/e2ee/keys", {
      body: {
        publicKey: await exportPublicKey(pair.publicKey),
        wrappedKeys: [
          {
            type: "recovery",
            label: "Recovery code",
            salt,
            iterations: 600_000,
            ...wrapped,
          },
        ],
      },
    });
    await mkdir(path.dirname(keyFile), { recursive: true });
    await writeFile(
      keyFile,
      JSON.stringify({
        keyId: created.keys.keyId,
        pkcs8: base64url.encode(pkcs8),
      }),
    );
    console.log(`@${username} keys created: ${created.keys.keyId}`);
    process.exit(0);
  }

  const stored = JSON.parse(await readFile(keyFile, "utf8")) as {
    keyId: string;
    pkcs8: string;
  };
  const privateKey = await importPrivateKey(base64url.decode(stored.pkcs8));

  async function keyFor(
    myKeyId: string,
    peerKeyId: string,
    peerPublicKey: string,
  ) {
    return deriveConversationKey({
      myPrivateKey: privateKey,
      theirPublicKey: await importPublicKey(peerPublicKey),
      conversationId: conversation!.id,
      keyIds: [myKeyId, peerKeyId],
    });
  }

  if (mode === "send") {
    const { participantKeyId, participantPublicKey } = conversation.e2ee;
    if (!participantKeyId || !participantPublicKey)
      throw new Error(`@${peerUsername} has no keys yet`);
    const key = await keyFor(
      stored.keyId,
      participantKeyId,
      participantPublicKey,
    );
    const payload: E2EEPayload = {
      text: text ?? "Hello from the CLI 🔒",
      attachments: [],
    };
    const ids = { sk: stored.keyId, rk: participantKeyId };
    const body = await sealJSON(
      key,
      payload,
      messageAAD(conversation.id, me.id, "body"),
    );
    const preview = await sealJSON(
      key,
      { text: payload.text },
      messageAAD(conversation.id, me.id, "preview"),
    );
    const { message } = await call<{ message: MessageDTO }>("/api/messages", {
      body: {
        conversationId: conversation.id,
        clientId: `cli${Date.now()}`,
        kind: "text",
        e2ee: { v: 1, ...body, ...ids },
        e2eePreview: { v: 1, ...preview, ...ids },
      },
    });
    console.log(
      `sent ${message.id}; server stored content=${JSON.stringify(message.content)}`,
    );
    process.exit(0);
  }

  if (mode === "read") {
    const history = await call<{
      keys: { keyId: string; publicKey: string }[];
    }>(`/api/e2ee/public-keys/${conversation.participant.id}`);
    const page = await call<Paginated<MessageDTO>>(
      `/api/conversations/${conversation.id}/messages?limit=10`,
    );
    for (const message of page.items.slice(-10)) {
      const envelope = message.e2ee as E2EEEnvelope | null;
      if (!envelope) {
        console.log(`[plain] ${message.content}`);
        continue;
      }
      const mine = message.senderId === me.id;
      const peerKeyId = mine ? envelope.rk : envelope.sk;
      const peerKey = history.keys.find((k) => k.keyId === peerKeyId);
      try {
        if (!peerKey || (mine ? envelope.sk : envelope.rk) !== stored.keyId)
          throw new Error("other key");
        const key = await keyFor(stored.keyId, peerKeyId, peerKey.publicKey);
        const payload = await openJSON<E2EEPayload>(
          key,
          envelope,
          messageAAD(conversation.id, message.senderId, "body"),
        );
        const files = payload.attachments
          .map((a) => `${a.kind}:${a.name}`)
          .join(", ");
        console.log(
          `[e2ee ${mine ? "me" : "peer"}] ${payload.text}${files ? ` (${files})` : ""} | server content=${JSON.stringify(message.content)}`,
        );
      } catch (err) {
        console.log(`[e2ee] can't decrypt: ${(err as Error).message}`);
      }
    }
    process.exit(0);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
