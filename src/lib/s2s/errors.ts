export type S2SErrorCode =
  | "INVALID_PAYLOAD"
  | "UNAUTHENTICATED"
  | "BAD_SIGNATURE"
  | "STALE_TIMESTAMP"
  | "REPLAY_NONCE"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "MATCH_NOT_FOUND"
  | "IDEMPOTENCY_CONFLICT"
  | "VERSION_CONFLICT"
  | "MATCH_LOCKED"
  | "SOURCE_VERSION_STALE"
  | "RATE_LIMITED"
  | "INTEGRATION_DISABLED"
  | "INTEGRATION_MISCONFIGURED"
  | "METHOD_NOT_ALLOWED";

const STATUS: Record<S2SErrorCode, number> = {
  INVALID_PAYLOAD: 400,
  UNAUTHENTICATED: 401,
  BAD_SIGNATURE: 401,
  STALE_TIMESTAMP: 401,
  REPLAY_NONCE: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  MATCH_NOT_FOUND: 404,
  IDEMPOTENCY_CONFLICT: 409,
  VERSION_CONFLICT: 409,
  MATCH_LOCKED: 409,
  SOURCE_VERSION_STALE: 409,
  RATE_LIMITED: 429,
  INTEGRATION_DISABLED: 503,
  INTEGRATION_MISCONFIGURED: 503,
  METHOD_NOT_ALLOWED: 405,
};

export class S2SError extends Error {
  readonly code: S2SErrorCode;
  readonly status: number;
  readonly retryAfter?: number;

  constructor(code: S2SErrorCode, message?: string, retryAfter?: number) {
    super(message ?? code);
    this.name = "S2SError";
    this.code = code;
    this.status = STATUS[code];
    this.retryAfter = retryAfter;
  }
}

export function jsonS2SError(error: S2SError): Response {
  const headers = new Headers({
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
  });
  if (error.retryAfter !== undefined) {
    headers.set("Retry-After", String(error.retryAfter));
  }
  return new Response(JSON.stringify({ error: { code: error.code } }), {
    status: error.status,
    headers,
  });
}

export function jsonS2SServerError(code = "INTERNAL_ERROR"): Response {
  return new Response(JSON.stringify({ error: { code } }), {
    status: 500,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

export function jsonS2SOk(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}
