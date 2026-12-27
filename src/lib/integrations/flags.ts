function flag(name: string): boolean {
  return process.env[name] === "true";
}

export function isLcsPassSyncEnabled(): boolean {
  return flag("LCS_PASS_SYNC_ENABLED");
}

export function isLeonessaS2SEnabled(): boolean {
  return flag("LEONESSA_S2S_ENABLED");
}

export function isLeonessaWebhooksEnabled(): boolean {
  return flag("LEONESSA_WEBHOOKS_ENABLED");
}

export function lcsPassBaseUrl(): string | null {
  const value = process.env.LCS_PASS_BASE_URL?.trim();
  return value || null;
}

export function lcsPassHmacSecret(): string | null {
  const value = process.env.LCS_PASS_HMAC_SECRET?.trim();
  return value || null;
}

export type HmacServiceSecrets = {
  current: string;
  previous?: string;
};

export function inboundS2SSecrets(): Record<string, HmacServiceSecrets> | null {
  const raw = process.env.LCS_S2S_HMAC_SECRETS_JSON?.trim();
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, { current?: string; previous?: string }>;
    const out: Record<string, HmacServiceSecrets> = {};
    for (const [serviceId, value] of Object.entries(parsed)) {
      if (!value?.current) continue;
      out[serviceId] = { current: value.current, previous: value.previous };
    }
    return Object.keys(out).length > 0 ? out : null;
  } catch {
    return null;
  }
}

export function leonessaWebhookUrl(): string | null {
  const value = process.env.LEONESSA_WEBHOOK_URL?.trim();
  return value || null;
}

export function leonessaWebhookSecret(): string | null {
  const value = process.env.LEONESSA_WEBHOOK_HMAC_SECRET?.trim();
  return value || null;
}

export function integrationFlagSnapshot() {
  return {
    lcsPassSync: isLcsPassSyncEnabled(),
    leonessaS2S: isLeonessaS2SEnabled(),
    leonessaWebhooks: isLeonessaWebhooksEnabled(),
    lcsPassBaseUrlConfigured: Boolean(lcsPassBaseUrl()),
    lcsPassSecretConfigured: Boolean(lcsPassHmacSecret()),
    inboundSecretsConfigured: Boolean(inboundS2SSecrets()),
    leonessaWebhookUrlConfigured: Boolean(leonessaWebhookUrl()),
    leonessaWebhookSecretConfigured: Boolean(leonessaWebhookSecret()),
  };
}
