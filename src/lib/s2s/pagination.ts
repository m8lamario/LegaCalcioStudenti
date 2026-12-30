export const S2S_DEFAULT_LIMIT = 50;
export const S2S_MAX_LIMIT = 100;

export function parseS2SLimit(raw: string | null, fallback = S2S_DEFAULT_LIMIT) {
  if (!raw) return fallback;
  const n = Number.parseInt(raw, 10);
  if (!Number.isInteger(n) || n < 1) return fallback;
  return Math.min(n, S2S_MAX_LIMIT);
}

export function encodeS2SCursor(id: string) {
  return Buffer.from(JSON.stringify({ id }), "utf8").toString("base64url");
}

export function decodeS2SCursor(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as { id?: string };
    return parsed.id ?? null;
  } catch {
    return null;
  }
}
