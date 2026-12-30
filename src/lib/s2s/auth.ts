import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { s2sInbox, s2sNonces } from "@/db/schema";
import { consumeRateLimit } from "@/lib/auth/rate-limit";
import {
  inboundS2SSecrets,
  isLeonessaFantasyS2SEnabled,
  isLeonessaLiveCommandsEnabled,
  isLeonessaS2SEnabled,
  isLeonessaStaffLiveS2SEnabled,
  isLeonessaRosterS2SEnabled,
  isLeonessaWebhooksEnabled,
  isPiattaformaLcsEventsEnabled,
} from "@/lib/integrations/flags";
import {
  buildSigningString,
  HMAC_BODY_MAX_BYTES,
  HMAC_NONCE_TTL_SECONDS,
  isKnownS2SServiceId,
  isTimestampFresh,
  LEONESSA_SERVICE_ID,
  parseUnixTimestamp,
  PIATTAFORMA_LCS_SERVICE_ID,
  sha256Hex,
  verifyHmacSha256,
  type S2SServiceId,
} from "./hmac";
import { jsonS2SError, S2SError } from "./errors";

export type S2SContext = {
  serviceId: S2SServiceId;
  rawBody: Buffer;
  requestHash: string;
  idempotencyKey: string | null;
  pathWithQuery: string;
};

export type AuthenticateS2SOptions = {
  allowedServices: S2SServiceId[];
  readOnly?: boolean;
};

type WithS2SOptions = {
  allowWhenDisabled?: boolean;
  readOnly?: boolean;
};

const RATE_LIMIT_PER_MINUTE = 60;

export function assertServiceAllowed(
  serviceId: string,
  allowedServices: readonly S2SServiceId[],
): asserts serviceId is S2SServiceId {
  if (!isKnownS2SServiceId(serviceId)) {
    throw new S2SError("UNAUTHENTICATED");
  }
  if (!allowedServices.includes(serviceId)) {
    throw new S2SError("FORBIDDEN");
  }
}

export async function authenticateS2S(
  request: Request,
  options: AuthenticateS2SOptions,
): Promise<S2SContext> {
  const contentLength = request.headers.get("content-length");
  if (contentLength && Number.parseInt(contentLength, 10) > HMAC_BODY_MAX_BYTES) {
    throw new S2SError("INVALID_PAYLOAD");
  }

  const rawBody = Buffer.from(await request.arrayBuffer());
  if (rawBody.byteLength > HMAC_BODY_MAX_BYTES) {
    throw new S2SError("INVALID_PAYLOAD");
  }

  const serviceId = request.headers.get("x-lcs-service-id");
  const timestampRaw = request.headers.get("x-lcs-timestamp");
  const nonce = request.headers.get("x-lcs-nonce");
  const signature = request.headers.get("x-lcs-signature");
  if (!serviceId || !timestampRaw || !nonce || !signature) {
    throw new S2SError("UNAUTHENTICATED");
  }
  if (!isKnownS2SServiceId(serviceId)) {
    throw new S2SError("UNAUTHENTICATED");
  }

  const secretsMap = inboundS2SSecrets();
  if (!secretsMap) {
    throw new S2SError("INTEGRATION_MISCONFIGURED");
  }
  const serviceSecrets = secretsMap[serviceId];
  if (!serviceSecrets) {
    throw new S2SError("UNAUTHENTICATED");
  }

  const timestamp = parseUnixTimestamp(timestampRaw);
  if (timestamp === null || !isTimestampFresh(timestamp)) {
    throw new S2SError("STALE_TIMESTAMP");
  }

  const url = new URL(request.url);
  const pathWithQuery = url.pathname + url.search;
  const signingString = buildSigningString({
    timestamp: timestampRaw,
    nonce,
    method: request.method.toUpperCase(),
    pathWithQuery,
    rawBody,
  });
  const candidates = [serviceSecrets.current, serviceSecrets.previous].filter(
    (value): value is string => Boolean(value),
  );
  if (!verifyHmacSha256(candidates, signingString, signature)) {
    throw new S2SError("BAD_SIGNATURE");
  }

  assertServiceAllowed(serviceId, options.allowedServices);

  if (!consumeRateLimit(`s2s:${serviceId}:${url.pathname}`, RATE_LIMIT_PER_MINUTE, 60_000)) {
    throw new S2SError("RATE_LIMITED", undefined, 60);
  }

  const db = getDb();
  try {
    await db.insert(s2sNonces).values({
      nonce: `${serviceId}:${nonce}`,
      serviceId,
      expiresAt: new Date(Date.now() + HMAC_NONCE_TTL_SECONDS * 1000),
    });
  } catch (error) {
    const code = typeof error === "object" && error && "code" in error ? String(error.code) : "";
    if (code === "23505") {
      throw new S2SError("REPLAY_NONCE");
    }
    throw error;
  }

  const method = request.method.toUpperCase();
  const idempotencyKey = request.headers.get("idempotency-key");
  if (method !== "GET" && method !== "HEAD" && !idempotencyKey && !options.readOnly) {
    throw new S2SError("INVALID_PAYLOAD");
  }

  return {
    serviceId,
    rawBody,
    requestHash: sha256Hex(rawBody),
    idempotencyKey,
    pathWithQuery,
  };
}

export async function replayInbox(ctx: S2SContext): Promise<Response | null> {
  if (!ctx.idempotencyKey) return null;
  const [row] = await getDb()
    .select()
    .from(s2sInbox)
    .where(
      and(eq(s2sInbox.serviceId, ctx.serviceId), eq(s2sInbox.idempotencyKey, ctx.idempotencyKey)),
    )
    .limit(1);
  if (!row) return null;
  if (row.requestHash !== ctx.requestHash) {
    throw new S2SError("IDEMPOTENCY_CONFLICT");
  }
  return new Response(JSON.stringify(row.responseBody), {
    status: row.responseCode,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

export async function saveInbox(ctx: S2SContext, response: Response): Promise<void> {
  if (!ctx.idempotencyKey) return;
  if (response.status >= 500) return;
  const clone = response.clone();
  const body = (await clone.json()) as Record<string, unknown>;
  try {
    await getDb().insert(s2sInbox).values({
      serviceId: ctx.serviceId,
      idempotencyKey: ctx.idempotencyKey,
      requestHash: ctx.requestHash,
      responseCode: response.status,
      responseBody: body,
    });
  } catch {
    // unique race: the replay path handles subsequent requests
  }
}

async function withS2S(
  request: Request,
  allowedServices: S2SServiceId[],
  enabled: boolean,
  handler: (ctx: S2SContext) => Promise<Response>,
  options?: WithS2SOptions,
): Promise<Response> {
  const authOptions: AuthenticateS2SOptions = {
    allowedServices,
    readOnly: options?.readOnly,
  };
  try {
    if (!enabled && !options?.allowWhenDisabled) {
      try {
        await authenticateS2S(request, authOptions);
      } catch (error) {
        if (error instanceof S2SError && error.code !== "INTEGRATION_MISCONFIGURED") {
          return jsonS2SError(error);
        }
      }
      return jsonS2SError(new S2SError("INTEGRATION_DISABLED"));
    }
    const ctx = await authenticateS2S(request, authOptions);
    if (!options?.readOnly) {
      const replayed = await replayInbox(ctx);
      if (replayed) return replayed;
    }
    const response = await handler(ctx);
    if (!options?.readOnly) {
      await saveInbox(ctx, response);
    }
    return response;
  } catch (error) {
    if (error instanceof S2SError) {
      return jsonS2SError(error);
    }
    throw error;
  }
}

export async function withLeonessaS2S(
  request: Request,
  handler: (ctx: S2SContext) => Promise<Response>,
  options?: WithS2SOptions,
): Promise<Response> {
  return withS2S(request, [LEONESSA_SERVICE_ID], isLeonessaS2SEnabled(), handler, options);
}

export async function withPiattaformaS2S(
  request: Request,
  handler: (ctx: S2SContext) => Promise<Response>,
  options?: { allowWhenDisabled?: boolean },
): Promise<Response> {
  return withS2S(
    request,
    [PIATTAFORMA_LCS_SERVICE_ID],
    isPiattaformaLcsEventsEnabled(),
    handler,
    options,
  );
}

export async function withLeonessaRosterS2S(
  request: Request,
  handler: (ctx: S2SContext) => Promise<Response>,
  options?: { readOnly?: boolean },
): Promise<Response> {
  return withS2S(
    request,
    [LEONESSA_SERVICE_ID],
    isLeonessaRosterS2SEnabled() && isLeonessaWebhooksEnabled(),
    handler,
    options,
  );
}

export async function withLeonessaStaffLiveS2S(
  request: Request,
  handler: (ctx: S2SContext) => Promise<Response>,
  options?: { readOnly?: boolean },
): Promise<Response> {
  return withS2S(
    request,
    [LEONESSA_SERVICE_ID],
    isLeonessaStaffLiveS2SEnabled(),
    handler,
    options,
  );
}

export async function withLeonessaFantasyS2S(
  request: Request,
  handler: (ctx: S2SContext) => Promise<Response>,
): Promise<Response> {
  return withS2S(request, [LEONESSA_SERVICE_ID], isLeonessaFantasyS2SEnabled(), handler);
}

export async function withLeonessaLiveCommandsS2S(
  request: Request,
  handler: (ctx: S2SContext) => Promise<Response>,
): Promise<Response> {
  return withS2S(request, [LEONESSA_SERVICE_ID], isLeonessaLiveCommandsEnabled(), handler);
}
