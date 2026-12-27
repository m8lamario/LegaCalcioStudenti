import { LCS_SERVICE_ID, signOutgoingRequest, s2sHeaders } from "@/lib/s2s/hmac";
import { leonessaWebhookSecret, leonessaWebhookUrl } from "./flags";
import type { DeliveryResult } from "./lcs-pass";

function parseErrorCode(body: string): string | undefined {
  try {
    const parsed = JSON.parse(body) as { error?: { code?: string } };
    return parsed.error?.code;
  } catch {
    return undefined;
  }
}

export async function postLeonessaWebhook(params: {
  rawBody: string;
  idempotencyKey: string;
  timeoutMs?: number;
}): Promise<DeliveryResult> {
  const url = leonessaWebhookUrl();
  const secret = leonessaWebhookSecret();
  if (!url || !secret) {
    return { ok: false, status: 503, code: "INTEGRATION_MISCONFIGURED" };
  }
  const parsed = new URL(url);
  const pathWithQuery = parsed.pathname + parsed.search;
  const signed = signOutgoingRequest({
    secret,
    method: "POST",
    pathWithQuery,
    rawBody: params.rawBody,
  });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs ?? 4000);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: s2sHeaders({
        serviceId: LCS_SERVICE_ID,
        timestamp: signed.timestamp,
        nonce: signed.nonce,
        signature: signed.signature,
        idempotencyKey: params.idempotencyKey,
      }),
      body: params.rawBody,
      signal: controller.signal,
    });
    const text = await response.text();
    return {
      ok: response.status >= 200 && response.status < 300,
      status: response.status,
      code: parseErrorCode(text),
    };
  } catch {
    return { ok: false, status: 0, networkError: true };
  } finally {
    clearTimeout(timer);
  }
}
