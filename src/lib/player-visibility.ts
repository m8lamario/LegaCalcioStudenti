import { isPiattaformaLcsEventsEnabled } from "@/lib/integrations/flags";

export type MajorityState = "minor" | "majority_review_pending" | "adult" | string | null;

export type PlayerPrefsInput = {
  showPublicProfile?: boolean | null;
  showStats?: boolean | null;
  showPhoto?: boolean | null;
};

export type PlayerVisibilityInput = {
  id: string;
  name?: string | null;
  number?: number | null;
  firstName?: string | null;
  lastName?: string | null;
  displayName?: string | null;
  importedAt?: Date | string | null;
  registrationId?: string | null;
  erasedAt?: Date | string | null;
  revokedAt?: Date | string | null;
  visibilityHold?: boolean | null;
  registrationStatus?: string | null;
  userLifecycle?: string | null;
  majorityState?: MajorityState;
  consentFullSurname?: boolean | null;
  consentPhoto?: boolean | null;
  consentPublicProfile?: boolean | null;
  consentStats?: boolean | null;
  consentChannels?: boolean | null;
  photoBlobUrl?: string | null;
  version?: number | null;
};

export type PublicPlayerView = {
  playerId: string;
  isLegacy: boolean;
  visibleInRoster: boolean;
  profileAllowed: boolean;
  statsAllowed: boolean;
  photoAllowed: boolean;
  displayLabel: string;
  matchLabel: string;
  fullName: string | null;
  photoUrl: string | null;
  version: number;
};

export const DEFAULT_PLAYER_PREFS = {
  showPublicProfile: false,
  showStats: false,
  showPhoto: false,
} as const;

const SENSITIVE_PUBLIC_KEYS = [
  "externalUserId",
  "external_user_id",
  "registrationId",
  "registration_id",
  "eslMemberId",
  "esl_member_id",
  "email",
  "firstName",
  "lastName",
  "displayName",
  "consentFullSurname",
  "consentPhoto",
  "consentPublicProfile",
  "consentStats",
  "consentChannels",
  "publicationConsent",
] as const;

function present(value: Date | string | null | undefined): boolean {
  return value != null && value !== "";
}

export function isLegacyPlayer(player: Pick<PlayerVisibilityInput, "importedAt" | "registrationId">) {
  return !present(player.importedAt) && !present(player.registrationId);
}

function flag(value: boolean | null | undefined): boolean {
  return value === true;
}

function firstToken(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  const token = trimmed.split(/\s+/)[0];
  return token || null;
}

function lastSignificantToken(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  const parts = trimmed.split(/\s+/).filter(Boolean);
  if (parts.length < 2) return null;
  return parts[parts.length - 1] ?? null;
}

function initialFromToken(token: string | null): string | null {
  if (!token) return null;
  const letter = token.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ]/g, "").charAt(0);
  if (!letter) return null;
  return `${letter.toUpperCase()}.`;
}

export function extractInitials(player: {
  firstName?: string | null;
  displayName?: string | null;
  name?: string | null;
}): string | null {
  const first =
    initialFromToken(firstToken(player.firstName)) ??
    initialFromToken(firstToken(player.displayName)) ??
    initialFromToken(firstToken(player.name));
  const last =
    initialFromToken(lastSignificantToken(player.displayName)) ??
    initialFromToken(lastSignificantToken(player.name));
  if (first && last && first !== last) return `${first} ${last}`;
  if (first) return first;
  if (last) return last;
  return null;
}

export function maskedJerseyLabel(number: number | null | undefined, initials?: string | null) {
  if (number != null && initials) return `#${number} ${initials}`;
  if (number != null) return `#${number}`;
  return "Giocatore";
}

function jerseyOrPlayer(number: number | null | undefined) {
  return number != null ? `#${number}` : "Giocatore";
}

function prefsOrDefault(prefs: PlayerPrefsInput | null | undefined) {
  return {
    showPublicProfile: flag(prefs?.showPublicProfile),
    showStats: flag(prefs?.showStats),
    showPhoto: flag(prefs?.showPhoto),
  };
}

export function resolvePublicPlayerView(
  player: PlayerVisibilityInput,
  prefs: PlayerPrefsInput | null | undefined = null,
  options?: { eventsEnabled?: boolean },
): PublicPlayerView {
  const version = player.version ?? 1;
  const playerId = player.id;
  const number = player.number ?? null;
  const initials = extractInitials(player);
  const maskedWithInitials = maskedJerseyLabel(number, initials);
  const hiddenMatchLabel = jerseyOrPlayer(number);

  if (isLegacyPlayer(player)) {
    return {
      playerId,
      isLegacy: true,
      visibleInRoster: true,
      profileAllowed: false,
      statsAllowed: true,
      photoAllowed: false,
      displayLabel: maskedWithInitials,
      matchLabel: maskedWithInitials,
      fullName: null,
      photoUrl: null,
      version,
    };
  }

  const hidden =
    present(player.erasedAt) ||
    present(player.revokedAt) ||
    player.visibilityHold === true ||
    player.registrationStatus !== "APPROVED" ||
    player.userLifecycle !== "ACTIVE";

  const eventsEnabled = options?.eventsEnabled ?? isPiattaformaLcsEventsEnabled();
  const majorityPending = player.majorityState === "majority_review_pending";
  const consents = {
    publicProfile: majorityPending ? false : flag(player.consentPublicProfile),
    fullSurname: majorityPending ? false : flag(player.consentFullSurname),
    photo: majorityPending ? false : flag(player.consentPhoto),
    stats: majorityPending ? false : flag(player.consentStats),
    channels: majorityPending ? false : flag(player.consentChannels),
  };
  const resolvedPrefs = prefsOrDefault(prefs);

  let profileAllowed = consents.publicProfile && resolvedPrefs.showPublicProfile;
  let statsAllowed = consents.stats && resolvedPrefs.showStats;
  let photoAllowed =
    profileAllowed && consents.photo && consents.channels && resolvedPrefs.showPhoto;

  if (!eventsEnabled) {
    profileAllowed = false;
    statsAllowed = false;
    photoAllowed = false;
  }
  if (hidden) {
    profileAllowed = false;
    statsAllowed = false;
    photoAllowed = false;
  }

  const lastName = player.lastName?.trim() || null;
  const displayName = player.displayName?.trim() || null;
  const firstName = player.firstName?.trim() || null;
  const composedFullName =
    firstName && lastName ? `${firstName} ${lastName}` : lastName || firstName || null;

  let displayLabel = hidden ? hiddenMatchLabel : maskedWithInitials;
  let fullName: string | null = null;
  if (profileAllowed) {
    if (consents.fullSurname && lastName && composedFullName) {
      displayLabel = composedFullName;
      fullName = composedFullName;
    } else if (displayName) {
      displayLabel = displayName;
    }
  }

  return {
    playerId,
    isLegacy: false,
    visibleInRoster: !hidden,
    profileAllowed,
    statsAllowed,
    photoAllowed,
    displayLabel,
    matchLabel: hidden ? hiddenMatchLabel : profileAllowed && statsAllowed ? displayLabel : maskedWithInitials,
    fullName,
    photoUrl: photoAllowed ? player.photoBlobUrl ?? null : null,
    version,
  };
}

export function resolveOperationalDisplayName(player: {
  firstName?: string | null;
  lastName?: string | null;
  displayName?: string | null;
  name?: string | null;
  consentFullSurname?: boolean | null;
  majorityState?: MajorityState;
}): string {
  const pending = player.majorityState === "majority_review_pending";
  const fullSurname = !pending && flag(player.consentFullSurname);
  const firstName = player.firstName?.trim() || null;
  const lastName = player.lastName?.trim() || null;
  if (fullSurname && firstName && lastName) {
    return `${firstName} ${lastName}`;
  }
  const displayName = player.displayName?.trim() || null;
  if (displayName) return displayName;
  if (firstName && lastName) {
    return `${firstName} ${lastName.charAt(0).toUpperCase()}.`;
  }
  if (firstName) return firstName;
  return "Giocatore";
}

export function publicPlayerDto(view: PublicPlayerView) {
  return {
    playerId: view.playerId,
    displayLabel: view.displayLabel,
    matchLabel: view.matchLabel,
    fullName: view.fullName,
    photoUrl: view.photoUrl,
    profileAllowed: view.profileAllowed,
    statsAllowed: view.statsAllowed,
    photoAllowed: view.photoAllowed,
    visibleInRoster: view.visibleInRoster,
    version: view.version,
  };
}

export function assertNoSensitivePlayerPii(value: unknown, path = "$"): string[] {
  const hits: string[] = [];
  if (Array.isArray(value)) {
    value.forEach((item, index) => {
      hits.push(...assertNoSensitivePlayerPii(item, `${path}[${index}]`));
    });
    return hits;
  }
  if (!value || typeof value !== "object") return hits;
  for (const [key, nested] of Object.entries(value)) {
    if ((SENSITIVE_PUBLIC_KEYS as readonly string[]).includes(key)) {
      hits.push(`${path}.${key}`);
    }
    hits.push(...assertNoSensitivePlayerPii(nested, `${path}.${key}`));
  }
  return hits;
}
