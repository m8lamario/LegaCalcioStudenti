import { ZodError } from "zod";
import { MatchdayPayloadError } from "@/lib/matchdays/payload";

export const MATCHDAY_ADMIN_PATH = "/admin/giornate";
export const MATCHDAY_ERROR_QUERY = "errore";

const MAX_ERROR_CHARS = 280;
const FALLBACK = "Operazione non riuscita. Controlla i dati e riprova.";

function looksLikeStack(text: string) {
  return text.includes("\n") || /\bat\s+\S+\s+\(/.test(text);
}

function clip(text: string) {
  if (text.length <= MAX_ERROR_CHARS) return text;
  return `${text.slice(0, MAX_ERROR_CHARS - 1)}…`;
}

function pgCode(error: unknown): string {
  if (typeof error === "object" && error && "code" in error) return String(error.code);
  return "";
}

export function userFacingMatchdayError(error: unknown): string {
  if (error instanceof ZodError) {
    return "Dati non validi. Controlla i campi e riprova.";
  }
  if (pgCode(error) === "23505") {
    return "Esiste già una giornata con questo numero in questa fase.";
  }
  if (error instanceof MatchdayPayloadError) {
    return clip(error.message.trim() || FALLBACK);
  }
  if (error instanceof Error) {
    const text = error.message.trim();
    if (!text || looksLikeStack(text)) return FALLBACK;
    return clip(text);
  }
  return FALLBACK;
}

export function matchdayErrorRedirectPath(error: unknown): string {
  return `${MATCHDAY_ADMIN_PATH}?${MATCHDAY_ERROR_QUERY}=${encodeURIComponent(userFacingMatchdayError(error))}`;
}

export function matchdayErrorFromQuery(value: string | string[] | undefined): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw) return null;
  const text = raw.trim();
  if (!text) return null;
  if (looksLikeStack(text)) return FALLBACK;
  return clip(text);
}
