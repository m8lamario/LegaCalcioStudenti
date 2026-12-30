function flag(name: string): boolean {
  return process.env[name] === "true";
}

function envText(name: string): string | null {
  const value = process.env[name]?.trim();
  return value || null;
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

export function isPiattaformaLcsEventsEnabled(): boolean {
  return flag("PIATTAFORMA_LCS_EVENTS_ENABLED");
}

export function isPiattaformaLcsImportEnabled(): boolean {
  return flag("PIATTAFORMA_LCS_IMPORT_ENABLED");
}

export function isPlayerAccountsEnabled(): boolean {
  return flag("PLAYER_ACCOUNTS_ENABLED");
}

export function isPlayerProfilesEnabled(): boolean {
  return flag("PLAYER_PROFILES_ENABLED");
}

export function isLeonessaRosterS2SEnabled(): boolean {
  return flag("LEONESSA_ROSTER_S2S_ENABLED");
}

export function isLeonessaLiveCommandsEnabled(): boolean {
  return flag("LEONESSA_LIVE_COMMANDS_ENABLED");
}

export function isLeonessaStaffLiveS2SEnabled(): boolean {
  return flag("LEONESSA_STAFF_LIVE_S2S_ENABLED");
}

export function isLeonessaFantasyS2SEnabled(): boolean {
  return flag("LEONESSA_FANTASY_S2S_ENABLED");
}

export function isOutboxRetryCronEnabled(): boolean {
  return flag("OUTBOX_RETRY_CRON_ENABLED");
}

export function isLeonessaPrivacyWebhooksEnabled(): boolean {
  return isLeonessaRosterS2SEnabled() && isLeonessaWebhooksEnabled();
}

export function piattaformaLcsBaseUrl(): string | null {
  return envText("PIATTAFORMA_LCS_BASE_URL");
}

export function piattaformaLcsHmacSecret(): string | null {
  return envText("PIATTAFORMA_LCS_HMAC_SECRET");
}

export function piattaformaLcsS2SSecret(): string | null {
  return envText("PIATTAFORMA_LCS_S2S_SECRET") ?? piattaformaLcsHmacSecret();
}

export function piattaformaLcsS2SKeyId(): string | null {
  return envText("PIATTAFORMA_LCS_S2S_KEY_ID");
}

export function isRosterImportUnblocked(): boolean {
  return isPiattaformaLcsEventsEnabled() && isPiattaformaLcsImportEnabled();
}

export function isPublicPlayerProfilesUnblocked(): boolean {
  return isPlayerProfilesEnabled() && isPiattaformaLcsEventsEnabled();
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
    piattaformaLcsEvents: isPiattaformaLcsEventsEnabled(),
    piattaformaLcsImport: isPiattaformaLcsImportEnabled(),
    playerAccounts: isPlayerAccountsEnabled(),
    playerProfiles: isPlayerProfilesEnabled(),
    leonessaRosterS2S: isLeonessaRosterS2SEnabled(),
    leonessaLiveCommands: isLeonessaLiveCommandsEnabled(),
    leonessaStaffLiveS2S: isLeonessaStaffLiveS2SEnabled(),
    leonessaFantasyS2S: isLeonessaFantasyS2SEnabled(),
    outboxRetryCron: isOutboxRetryCronEnabled(),
    lcsPassBaseUrlConfigured: Boolean(lcsPassBaseUrl()),
    lcsPassSecretConfigured: Boolean(lcsPassHmacSecret()),
    inboundSecretsConfigured: Boolean(inboundS2SSecrets()),
    leonessaWebhookUrlConfigured: Boolean(leonessaWebhookUrl()),
    leonessaWebhookSecretConfigured: Boolean(leonessaWebhookSecret()),
    piattaformaLcsBaseUrlConfigured: Boolean(piattaformaLcsBaseUrl()),
    piattaformaLcsSecretConfigured: Boolean(piattaformaLcsS2SSecret()),
    piattaformaLcsKeyIdConfigured: Boolean(piattaformaLcsS2SKeyId()),
  };
}
