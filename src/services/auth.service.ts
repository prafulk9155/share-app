import type { Types } from "mongoose";
import { hashPassword, verifyDummyPassword, verifyPassword } from "@/lib/auth/password";
import { generateToken, hashToken } from "@/lib/auth/tokens";
import { getEnv } from "@/lib/config/env";
import { BadRequestError, ConflictError, isDuplicateKeyError, NotFoundError, RateLimitError, UnauthorizedError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { getMailer } from "@/lib/mail";
import { enforceRateLimit, resetRateLimit } from "@/lib/rate-limit";
import { realtime } from "@/lib/socket/emitter";
import type { LoginInput, RegisterInput } from "@/lib/validation/auth";
import { normalizeUsername } from "@/lib/validation/username";
import type { SessionDoc } from "@/models/Session";
import { sessionRepository } from "@/repositories/session.repository";
import { userRepository, type UserRecord } from "@/repositories/user.repository";
import type { CurrentUser, SessionDTO } from "@/types";
import { toCurrentUser } from "./serializers";

export interface RequestMeta {
  ip: string;
  userAgent: string | null;
}

export interface IssuedSession {
  token: string;
  expiresAt: Date;
  sessionId: string;
}

export interface ValidatedSession {
  user: UserRecord;
  session: SessionDoc;
  /** Set when the sliding expiry was extended and the cookie should be re-issued. */
  renewedExpiresAt: Date | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** Sessions are "touched" (and their expiry slid forward) at most this often. */
const SESSION_TOUCH_INTERVAL_MS = 15 * 60 * 1000;
const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;
const EMAIL_VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;

function stripSecrets(user: UserRecord & { passwordHash?: string }): UserRecord {
  const {
    passwordHash: _passwordHash,
    failedLoginAttempts: _attempts,
    lockUntil: _lock,
    passwordChangedAt: _changed,
    passwordReset: _reset,
    ...rest
  } = user as UserRecord & Record<string, unknown>;
  return rest as UserRecord;
}

function normalizeIdentifier(identifier: string): string {
  const trimmed = identifier.trim();
  return trimmed.includes("@") && !trimmed.startsWith("@") ? trimmed.toLowerCase() : normalizeUsername(trimmed);
}

export const authService = {
  async register(input: RegisterInput, meta: RequestMeta): Promise<{ user: CurrentUser } & IssuedSession> {
    await enforceRateLimit("register", meta.ip, "Too many sign-ups from this network. Try again later.");

    const [usernameTaken, emailTaken] = await Promise.all([
      userRepository.exists({ username: input.username }),
      userRepository.exists({ email: input.email }),
    ]);
    if (usernameTaken) throw new ConflictError("That username is already taken", "USERNAME_TAKEN");
    if (emailTaken) throw new ConflictError("An account with this email already exists", "EMAIL_TAKEN");

    const passwordHash = await hashPassword(input.password);
    let user: UserRecord;
    try {
      user = await userRepository.create({ name: input.name, username: input.username, email: input.email, passwordHash });
    } catch (err) {
      // The unique indexes are the source of truth when two sign-ups race.
      if (isDuplicateKeyError(err)) {
        if (err.keyPattern?.email) throw new ConflictError("An account with this email already exists", "EMAIL_TAKEN");
        throw new ConflictError("That username is already taken", "USERNAME_TAKEN");
      }
      throw err;
    }

    const session = await this.createSession(user._id, meta);
    logger.info({ userId: user._id.toString(), event: "auth.register" }, "user registered");
    this.sendEmailVerification(user._id.toString(), { skipRateLimit: true }).catch((err) =>
      logger.error({ err, event: "auth.verification_email_failed" }, "verification email failed"),
    );
    return { user: toCurrentUser(user), ...session };
  },

  async login(input: LoginInput, meta: RequestMeta): Promise<{ user: CurrentUser } & IssuedSession> {
    const env = getEnv();
    const identifier = normalizeIdentifier(input.identifier);
    const attemptKey = `${meta.ip}:${identifier}`;
    await enforceRateLimit("loginIp", meta.ip, "Too many login attempts. Try again later.");
    await enforceRateLimit("login", attemptKey, "Too many login attempts. Try again later.");

    const user = await userRepository.findForLogin(identifier);
    if (!user) {
      await verifyDummyPassword(input.password);
      logger.warn({ event: "auth.login_failed", reason: "unknown_user", ip: meta.ip }, "login failed");
      throw new UnauthorizedError("Incorrect username/email or password", "INVALID_CREDENTIALS");
    }

    if (user.lockUntil && new Date(user.lockUntil).getTime() > Date.now()) {
      logger.warn({ event: "auth.login_locked", userId: user._id.toString(), ip: meta.ip }, "login attempt on locked account");
      throw new RateLimitError(
        new Date(user.lockUntil).getTime() - Date.now(),
        "Too many failed attempts. Your account is temporarily locked.",
        "ACCOUNT_LOCKED",
      );
    }

    const valid = await verifyPassword(user.passwordHash, input.password);
    if (!valid) {
      const { locked } = await userRepository.recordFailedLogin(
        user._id,
        env.LOGIN_MAX_FAILED_ATTEMPTS,
        env.LOGIN_LOCK_MINUTES * 60 * 1000,
      );
      logger.warn({ event: "auth.login_failed", reason: "bad_password", userId: user._id.toString(), ip: meta.ip, locked }, "login failed");
      if (locked) {
        throw new RateLimitError(
          env.LOGIN_LOCK_MINUTES * 60 * 1000,
          "Too many failed attempts. Your account is temporarily locked.",
          "ACCOUNT_LOCKED",
        );
      }
      throw new UnauthorizedError("Incorrect username/email or password", "INVALID_CREDENTIALS");
    }

    if (user.failedLoginAttempts > 0 || user.lockUntil) await userRepository.resetFailedLogins(user._id);
    await resetRateLimit("login", attemptKey);

    const session = await this.createSession(user._id, meta);
    logger.info({ event: "auth.login", userId: user._id.toString(), ip: meta.ip }, "user logged in");
    return { user: toCurrentUser(stripSecrets(user)), ...session };
  },

  async createSession(userId: Types.ObjectId, meta: RequestMeta): Promise<IssuedSession> {
    const env = getEnv();
    const token = generateToken();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + env.SESSION_TTL_DAYS * DAY_MS);
    const absoluteExpiresAt = new Date(now.getTime() + env.SESSION_ABSOLUTE_TTL_DAYS * DAY_MS);
    const session = await sessionRepository.create({
      userId,
      tokenHash: hashToken(token),
      expiresAt: expiresAt < absoluteExpiresAt ? expiresAt : absoluteExpiresAt,
      absoluteExpiresAt,
      lastUsedAt: now,
      userAgent: meta.userAgent,
      ip: meta.ip,
    });
    return { token, expiresAt: session.expiresAt, sessionId: session._id.toString() };
  },

  /**
   * Resolves a session token. Activity slides the expiry forward (bounded by
   * the absolute lifetime) — the "refresh" half of the session strategy.
   */
  async validateSession(token: string | null | undefined): Promise<ValidatedSession | null> {
    if (!token || token.length > 200) return null;
    const session = await sessionRepository.findValidByTokenHash(hashToken(token));
    if (!session) return null;
    const user = await userRepository.findById(session.userId);
    if (!user) {
      await sessionRepository.deleteById(session._id);
      return null;
    }

    let renewedExpiresAt: Date | null = null;
    const now = Date.now();
    if (now - new Date(session.lastUsedAt).getTime() > SESSION_TOUCH_INTERVAL_MS) {
      const sliding = now + getEnv().SESSION_TTL_DAYS * DAY_MS;
      const next = new Date(Math.min(sliding, new Date(session.absoluteExpiresAt).getTime()));
      await sessionRepository.touch(session._id, new Date(now), next);
      renewedExpiresAt = next;
    }
    return { user, session, renewedExpiresAt };
  },

  async logout(token: string | null | undefined): Promise<void> {
    if (!token) return;
    const session = await sessionRepository.findValidByTokenHash(hashToken(token));
    if (!session) return;
    await sessionRepository.deleteById(session._id);
    realtime.disconnectSession(session._id.toString(), "logged_out");
    logger.info({ event: "auth.logout", userId: session.userId.toString() }, "user logged out");
  },

  async requestPasswordReset(email: string, meta: RequestMeta): Promise<void> {
    await enforceRateLimit("passwordReset", meta.ip, "Too many reset requests. Try again later.");
    await enforceRateLimit("passwordReset", `email:${email}`, "Too many reset requests. Try again later.");

    const user = await userRepository.findByEmail(email);
    // Same response whether or not the account exists (no account enumeration).
    if (!user) {
      logger.info({ event: "auth.reset_requested", known: false }, "password reset requested");
      return;
    }
    const token = generateToken();
    await userRepository.setPasswordReset(user._id, hashToken(token, "password-reset"), new Date(Date.now() + PASSWORD_RESET_TTL_MS));
    const link = `${getEnv().NEXT_PUBLIC_APP_URL}/reset-password?token=${encodeURIComponent(token)}`;
    await getMailer().send({
      to: user.email,
      subject: "Reset your Pulse password",
      text: `Hi ${user.name},\n\nUse the link below to choose a new password. It expires in 30 minutes.\n\n${link}\n\nIf you didn't request this, you can ignore this email.`,
    });
    logger.info({ event: "auth.reset_requested", userId: user._id.toString() }, "password reset requested");
  },

  /**
   * Emails a one-time verification link (24 h). In development with the
   * console mailer the link is also returned, so it can be opened without
   * a mail server.
   */
  async sendEmailVerification(userId: string, options: { skipRateLimit?: boolean } = {}): Promise<{ alreadyVerified: boolean; devUrl?: string }> {
    const user = await userRepository.findById(userId);
    if (!user) throw new NotFoundError("User not found", "USER_NOT_FOUND");
    if (user.emailVerifiedAt) return { alreadyVerified: true };
    if (!options.skipRateLimit) await enforceRateLimit("verifyEmail", userId, "Too many verification emails. Try again later.");

    const token = generateToken();
    await userRepository.setEmailVerification(user._id, hashToken(token, "email-verification"), new Date(Date.now() + EMAIL_VERIFICATION_TTL_MS));
    const env = getEnv();
    const link = `${env.NEXT_PUBLIC_APP_URL}/verify-email?token=${encodeURIComponent(token)}`;
    await getMailer().send({
      to: user.email,
      subject: "Verify your Pulse email",
      text: `Hi ${user.name},\n\nConfirm your email address to start posting on Pulse:\n\n${link}\n\nThe link expires in 24 hours.`,
    });
    logger.info({ event: "auth.verification_sent", userId }, "verification email sent");
    const devUrl = env.NODE_ENV !== "production" && env.MAIL_PROVIDER === "console" ? link : undefined;
    return { alreadyVerified: false, devUrl };
  },

  async verifyEmail(token: string): Promise<UserRecord> {
    const user = await userRepository.findByVerificationTokenHash(hashToken(token, "email-verification"));
    if (!user) throw new BadRequestError("This verification link is invalid or has expired", "INVALID_TOKEN");
    const updated = await userRepository.markEmailVerified(user._id);
    if (!updated) throw new NotFoundError("User not found", "USER_NOT_FOUND");
    realtime.toUser(updated._id.toString(), "user:updated", { user: toCurrentUser(updated) });
    logger.info({ event: "auth.email_verified", userId: updated._id.toString() }, "email verified");
    return updated;
  },

  async resetPassword(token: string, password: string): Promise<void> {
    const user = await userRepository.findByResetTokenHash(hashToken(token, "password-reset"));
    if (!user) throw new BadRequestError("This reset link is invalid or has expired", "INVALID_TOKEN");
    await userRepository.updatePassword(user._id, await hashPassword(password));
    const revoked = await sessionRepository.deleteAllForUser(user._id);
    revoked.forEach((id) => realtime.disconnectSession(id, "password_reset"));
    logger.info({ event: "auth.password_reset", userId: user._id.toString(), revokedSessions: revoked.length }, "password reset");
  },

  async changePassword(userId: string, currentSessionId: string, currentPassword: string, newPassword: string): Promise<void> {
    const user = await userRepository.findByIdWithPassword(userId);
    if (!user) throw new NotFoundError("User not found", "USER_NOT_FOUND");
    if (!(await verifyPassword(user.passwordHash, currentPassword))) {
      throw new BadRequestError("Your current password is incorrect", "INVALID_CREDENTIALS");
    }
    await userRepository.updatePassword(user._id, await hashPassword(newPassword));
    const revoked = await sessionRepository.deleteAllForUser(userId, currentSessionId);
    revoked.forEach((id) => realtime.disconnectSession(id, "password_changed"));
    logger.info({ event: "auth.password_changed", userId, revokedSessions: revoked.length }, "password changed");
  },

  async listSessions(userId: string, currentSessionId: string): Promise<SessionDTO[]> {
    const sessions = await sessionRepository.listForUser(userId);
    return sessions.map((s) => ({
      id: s._id.toString(),
      userAgent: s.userAgent ?? null,
      ip: s.ip ?? null,
      createdAt: new Date(s.createdAt).toISOString(),
      lastUsedAt: new Date(s.lastUsedAt).toISOString(),
      expiresAt: new Date(s.expiresAt).toISOString(),
      current: s._id.toString() === currentSessionId,
    }));
  },

  async revokeSession(userId: string, sessionId: string): Promise<void> {
    const deleted = await sessionRepository.deleteForUser(userId, sessionId);
    if (!deleted) throw new NotFoundError("Session not found", "SESSION_NOT_FOUND");
    realtime.disconnectSession(sessionId);
    logger.info({ event: "auth.session_revoked", userId }, "session revoked");
  },

  async revokeOtherSessions(userId: string, currentSessionId: string): Promise<number> {
    const revoked = await sessionRepository.deleteAllForUser(userId, currentSessionId);
    revoked.forEach((id) => realtime.disconnectSession(id));
    return revoked.length;
  },
};
