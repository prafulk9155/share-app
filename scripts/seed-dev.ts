/**
 * Development seed: creates two demo accounts for trying the realtime flow.
 *
 *   npm run db:seed
 *
 * Refuses to run in production. Both accounts share the password below
 * (development only — change or delete these users in any shared database).
 */
import "../src/lib/server/bootstrap";
import { hashPassword } from "@/lib/auth/password";
import { getEnv } from "@/lib/config/env";
import { connectDB, disconnectDB } from "@/lib/db/mongoose";
import { ensureIndexes } from "@/models";
import { UserModel } from "@/models/User";

export const DEMO_PASSWORD = "PulseDemo2026";

const DEMO_USERS = [
  { name: "Ananya Iyer", username: "ananya", email: "ananya@example.test", bio: "Design, dogs and dark mode." },
  { name: "Rahul Sharma", username: "rahul", email: "rahul@example.test", bio: "Coffee, code and cricket." },
];

async function main() {
  if (getEnv().NODE_ENV === "production") throw new Error("Refusing to seed demo users in production");
  await connectDB();
  await ensureIndexes();
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  for (const user of DEMO_USERS) {
    const result = await UserModel.updateOne(
      { username: user.username },
      { $setOnInsert: { ...user, passwordHash, emailVerifiedAt: new Date() } },
      { upsert: true },
    );
    console.log(`${result.upsertedCount ? "created" : "exists "} @${user.username}`);
  }
  console.log(`Demo password: ${DEMO_PASSWORD}`);
  await disconnectDB();
}

main().catch(async (err) => {
  console.error(err);
  await disconnectDB();
  process.exit(1);
});
