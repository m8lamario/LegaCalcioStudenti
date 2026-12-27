import { describe, expect, it } from "vitest";
import { z } from "zod";
import { MatchdayPayloadError } from "@/lib/matchdays/payload";
import {
  MATCHDAY_ADMIN_PATH,
  matchdayErrorFromQuery,
  matchdayErrorRedirectPath,
  userFacingMatchdayError,
} from "./matchday-errors";

describe("errori azioni giornate", () => {
  it("keeps Italian validation messages in the query without a stack", () => {
    const path = matchdayErrorRedirectPath(new Error("L'apertura varchi deve precedere la chiusura."));
    expect(path.startsWith(`${MATCHDAY_ADMIN_PATH}?errore=`)).toBe(true);
    expect(path).not.toMatch(/\bat\s+\S+\s+\(/);
    const encoded = new URL(path, "https://example.test").searchParams.get("errore");
    expect(matchdayErrorFromQuery(encoded ?? undefined)).toBe(
      "L'apertura varchi deve precedere la chiusura.",
    );
  });

  it("does not surface Zod or stack traces", () => {
    const parsed = z.string().safeParse(1);
    expect(parsed.success).toBe(false);
    if (parsed.success) return;
    expect(userFacingMatchdayError(parsed.error)).toBe("Dati non validi. Controlla i campi e riprova.");
    expect(
      userFacingMatchdayError(new Error("Boom\n    at run (matchday-actions.ts:1:1)")),
    ).toBe("Operazione non riuscita. Controlla i dati e riprova.");
    expect(matchdayErrorFromQuery("Error: x\n    at fn (file.ts:1:1)")).toBe(
      "Operazione non riuscita. Controlla i dati e riprova.",
    );
  });

  it("maps payload and unique-constraint errors to Italian copy", () => {
    expect(userFacingMatchdayError(new MatchdayPayloadError("editionId è obbligatorio per l'invio a lcs-pass."))).toBe(
      "editionId è obbligatorio per l'invio a lcs-pass.",
    );
    expect(userFacingMatchdayError({ code: "23505" })).toBe(
      "Esiste già una giornata con questo numero in questa fase.",
    );
  });
});
