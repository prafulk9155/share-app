/**
 * Application error model. Every error that reaches an API boundary or a
 * socket acknowledgement is converted to `{ code, message }`. Raw backend
 * errors are never exposed to clients.
 */
export type ErrorCode =
  | "BAD_REQUEST"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "VALIDATION_ERROR"
  | "RATE_LIMITED"
  | "INTERNAL_ERROR"
  | "CSRF_FAILED"
  | "PAYLOAD_TOO_LARGE"
  | "INVALID_CREDENTIALS"
  | "ACCOUNT_LOCKED"
  | "INVALID_TOKEN"
  | "USER_NOT_FOUND"
  | "USERNAME_TAKEN"
  | "EMAIL_TAKEN"
  | "CANNOT_MESSAGE_SELF"
  | "CONVERSATION_NOT_FOUND"
  | "NOT_A_PARTICIPANT"
  | "BLOCKED"
  | "MESSAGING_RESTRICTED"
  | "MESSAGE_NOT_FOUND"
  | "EDIT_NOT_ALLOWED"
  | "DELETE_NOT_ALLOWED"
  | "FILE_NOT_FOUND"
  | "FILE_TOO_LARGE"
  | "UNSUPPORTED_FILE_TYPE"
  | "SESSION_NOT_FOUND"
  | "REQUEST_NOT_ACCEPTED"
  | "REQUEST_DECLINED"
  | "INVALID_REQUEST_STATE"
  | "EMAIL_NOT_VERIFIED"
  | "E2EE_REQUIRED"
  | "E2EE_NOT_SET_UP"
  | "E2EE_RECIPIENT_NOT_READY"
  | "E2EE_KEY_CHANGED"
  | "POST_NOT_FOUND"
  | "R2_UPLOAD_FAILED"
  | "R2_DOWNLOAD_FAILED"
  | "R2_DELETE_FAILED"
  | "R2_SIGNING_FAILED"
  | "S3_UPLOAD_FAILED"
  | "S3_DOWNLOAD_FAILED"
  | "S3_DELETE_FAILED"
  | "S3_SIGNING_FAILED";

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details?: unknown;
  readonly expose: boolean;

  constructor(code: ErrorCode, message: string, status = 400, details?: unknown) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.status = status;
    this.details = details;
    this.expose = status < 500;
  }
}

export class BadRequestError extends AppError {
  constructor(message = "Bad request", code: ErrorCode = "BAD_REQUEST", details?: unknown) {
    super(code, message, 400, details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Authentication required", code: ErrorCode = "UNAUTHORIZED") {
    super(code, message, 401);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "You don't have permission to do that", code: ErrorCode = "FORBIDDEN") {
    super(code, message, 403);
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Not found", code: ErrorCode = "NOT_FOUND") {
    super(code, message, 404);
  }
}

export class ConflictError extends AppError {
  constructor(message = "Conflict", code: ErrorCode = "CONFLICT", details?: unknown) {
    super(code, message, 409, details);
  }
}

export class ValidationError extends AppError {
  constructor(message = "Invalid input", details?: unknown, code: ErrorCode = "VALIDATION_ERROR") {
    super(code, message, 422, details);
  }
}

export class PayloadTooLargeError extends AppError {
  constructor(message = "Payload too large", code: ErrorCode = "PAYLOAD_TOO_LARGE") {
    super(code, message, 413);
  }
}

export class RateLimitError extends AppError {
  readonly retryAfterSeconds: number;
  constructor(retryAfterMs: number, message = "Too many requests. Please slow down.", code: ErrorCode = "RATE_LIMITED") {
    super(code, message, 429, { retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)) });
    this.retryAfterSeconds = Math.max(1, Math.ceil(retryAfterMs / 1000));
  }
}

export interface ErrorBody {
  code: ErrorCode;
  message: string;
  details?: unknown;
}

/** Converts any thrown value into a safe, client-facing error body. */
export function toErrorBody(err: unknown): { status: number; error: ErrorBody } {
  if (err instanceof AppError) {
    return {
      status: err.status,
      error: {
        code: err.code,
        message: err.expose ? err.message : "Something went wrong",
        ...(err.details !== undefined && err.expose ? { details: err.details } : {}),
      },
    };
  }
  return { status: 500, error: { code: "INTERNAL_ERROR", message: "Something went wrong" } };
}

/** MongoDB duplicate key error (E11000). */
export function isDuplicateKeyError(err: unknown): err is { code: number; keyPattern?: Record<string, number> } {
  return typeof err === "object" && err !== null && (err as { code?: number }).code === 11000;
}
