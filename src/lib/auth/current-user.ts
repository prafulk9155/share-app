import { cache } from "react";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { sessionCookieName } from "@/lib/auth/cookie";
import { connectDB } from "@/lib/db/mongoose";
import { authService } from "@/services/auth.service";
import { toCurrentUser } from "@/services/serializers";
import type { CurrentUser } from "@/types";

/**
 * Server-side session check for Server Components (the authoritative check;
 * proxy.ts only does an optimistic cookie-presence redirect). Deduplicated
 * per request with React cache().
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  // Session validity depends on the current time: always evaluate per request.
  await connection();
  const token = (await cookies()).get(sessionCookieName())?.value;
  if (!token) return null;
  await connectDB();
  const auth = await authService.validateSession(token);
  return auth ? toCurrentUser(auth.user) : null;
});
