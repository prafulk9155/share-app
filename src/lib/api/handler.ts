import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { sessionCookieName } from "@/lib/auth/cookie";
import { getEnv } from "@/lib/config/env";
import { connectDB } from "@/lib/db/mongoose";
import { AppError, ForbiddenError, PayloadTooLargeError, RateLimitError, toErrorBody, UnauthorizedError, ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import type { SessionDoc } from "@/models/Session";
import type { UserRecord } from "@/repositories/user.repository";
import { authService } from "@/services/auth.service";
import { getClientIp, getUserAgent, isAllowedOrigin } from "./request";

type Params = Record<string, string | string[] | undefined>;

interface CookieOp {
  kind: "set" | "clear";
  token?: string;
  expires?: Date;
}

export interface BaseContext<P extends Params> {
  req: NextRequest;
  params: P;
  ip: string;
  userAgent: string | null;
  requestId: string;
  /** Session cookie helpers (HttpOnly, Secure in production, SameSite=Lax). */
  session: {
    set(token: string, expires: Date): void;
    clear(): void;
    token(): string | null;
  };
}

export interface AuthedContext<P extends Params> extends BaseContext<P> {
  user: UserRecord;
  userId: string;
  sessionId: string;
  sessionDoc: SessionDoc;
}

type RouteContext = { params: Promise<Params> };
type RouteHandler = (req: NextRequest, ctx: RouteContext) => Promise<Response>;

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** CSRF defence: state-changing requests must come from our own origin. */
function assertSameOrigin(req: NextRequest) {
  if (!MUTATING.has(req.method)) return;
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!isAllowedOrigin(origin, host)) throw new ForbiddenError("Cross-site request blocked", "CSRF_FAILED");
  if (!origin && req.headers.get("sec-fetch-site") === "cross-site") {
    throw new ForbiddenError("Cross-site request blocked", "CSRF_FAILED");
  }
}

function applyCookies(response: Response, ops: CookieOp[]): Response {
  if (ops.length === 0) return response;
  const res = response instanceof NextResponse ? response : new NextResponse(response.body, response);
  const secure = getEnv().NODE_ENV === "production";
  for (const op of ops) {
    if (op.kind === "set") {
      res.cookies.set(sessionCookieName(), op.token!, {
        httpOnly: true,
        secure,
        sameSite: "lax",
        path: "/",
        expires: op.expires,
      });
    } else {
      res.cookies.set(sessionCookieName(), "", { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: 0 });
    }
  }
  return res;
}

export function ok<T>(data: T, init?: ResponseInit): NextResponse {
  return NextResponse.json({ success: true, data }, init);
}

function errorResponse(err: unknown, requestId: string): NextResponse {
  const { status, error } = toErrorBody(err);
  const res = NextResponse.json({ success: false, error }, { status });
  res.headers.set("x-request-id", requestId);
  if (err instanceof RateLimitError) res.headers.set("Retry-After", String(err.retryAfterSeconds));
  return res;
}

function createRoute<P extends Params>(
  requireAuth: boolean,
  handler: (ctx: AuthedContext<P> & BaseContext<P>) => Promise<unknown>,
): RouteHandler {
  return async (req, routeCtx) => {
    const started = Date.now();
    const requestId = req.headers.get("x-request-id")?.slice(0, 64) || randomUUID();
    const cookieOps: CookieOp[] = [];
    let userId: string | undefined;
    let response: Response;

    try {
      assertSameOrigin(req);
      await connectDB();
      const params = ((await routeCtx?.params) ?? {}) as P;
      const ip = getClientIp(req.headers, null);
      const token = req.cookies.get(sessionCookieName())?.value ?? null;

      const base: BaseContext<P> = {
        req,
        params,
        ip,
        userAgent: getUserAgent(req.headers),
        requestId,
        session: {
          set: (t, expires) => void cookieOps.push({ kind: "set", token: t, expires }),
          clear: () => void cookieOps.push({ kind: "clear" }),
          token: () => token,
        },
      };
      // Auth fields are filled in below; protected handlers only run once they are set.
      const ctx = base as AuthedContext<P>;

      const auth = token ? await authService.validateSession(token) : null;
      if (auth) {
        ctx.user = auth.user;
        ctx.userId = auth.user._id.toString();
        ctx.sessionId = auth.session._id.toString();
        ctx.sessionDoc = auth.session;
        userId = ctx.userId;
        if (auth.renewedExpiresAt) cookieOps.push({ kind: "set", token: token!, expires: auth.renewedExpiresAt });
      } else if (requireAuth) {
        if (token) cookieOps.push({ kind: "clear" });
        throw new UnauthorizedError();
      }

      const result = await handler(ctx);
      response = result instanceof Response ? result : ok(result ?? null);
    } catch (err) {
      if (!(err instanceof AppError) || err.status >= 500) {
        logger.error({ err, requestId, method: req.method, path: req.nextUrl.pathname, userId }, "request failed");
      }
      response = errorResponse(err, requestId);
    }

    response = applyCookies(response, cookieOps);
    response.headers.set("x-request-id", requestId);
    if (!response.headers.has("Cache-Control")) response.headers.set("Cache-Control", "no-store");

    logger.info(
      {
        event: "http.request",
        method: req.method,
        path: req.nextUrl.pathname,
        status: response.status,
        ms: Date.now() - started,
        userId,
        requestId,
      },
      "request",
    );
    return response;
  };
}

/** Route that works with or without a session (ctx.user may be undefined). */
export function publicRoute<P extends Params = Params>(
  handler: (ctx: BaseContext<P> & Partial<Pick<AuthedContext<P>, "user" | "userId" | "sessionId">>) => Promise<unknown>,
): RouteHandler {
  return createRoute<P>(false, handler);
}

/** Route that requires a valid session; responds 401 otherwise. */
export function protectedRoute<P extends Params = Params>(handler: (ctx: AuthedContext<P>) => Promise<unknown>): RouteHandler {
  return createRoute<P>(true, handler);
}

const MAX_JSON_BYTES = 64 * 1024;

function validationDetails(error: z.ZodError) {
  return { fieldErrors: z.flattenError(error).fieldErrors, formErrors: z.flattenError(error).formErrors };
}

/** Parses and validates a JSON body. Throws 422 with field errors when invalid. */
export async function parseJson<T extends z.ZodType>(req: NextRequest, schema: T): Promise<z.infer<T>> {
  const length = Number(req.headers.get("content-length") ?? 0);
  if (length > MAX_JSON_BYTES) throw new PayloadTooLargeError();
  let body: unknown;
  try {
    const text = await req.text();
    if (text.length > MAX_JSON_BYTES) throw new PayloadTooLargeError();
    body = text ? JSON.parse(text) : {};
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new ValidationError("Request body must be valid JSON");
  }
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new ValidationError(result.error.issues[0]?.message ?? "Invalid input", validationDetails(result.error));
  }
  return result.data;
}

export function parseQuery<T extends z.ZodType>(req: NextRequest, schema: T): z.infer<T> {
  const result = schema.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!result.success) {
    throw new ValidationError(result.error.issues[0]?.message ?? "Invalid query", validationDetails(result.error));
  }
  return result.data;
}

/** 302 to a short-lived signed storage URL; the redirect itself is privately cacheable. */
export function signedRedirect(url: string, maxAgeSeconds = 300): NextResponse {
  // Relative Location for same-origin (local storage) URLs keeps working behind proxies.
  return new NextResponse(null, {
    status: 302,
    headers: { Location: url, "Cache-Control": `private, max-age=${maxAgeSeconds}` },
  });
}
