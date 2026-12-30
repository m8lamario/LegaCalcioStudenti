import { z } from "zod";
import { withLeonessaRosterS2S } from "@/lib/s2s/auth";
import { jsonS2SOk, S2SError } from "@/lib/s2s/errors";
import { lookupPlayersByExternalUserId } from "@/lib/s2s/roster";

const bodySchema = z.object({
  externalUserId: z.string().min(1),
});

export async function POST(request: Request) {
  return withLeonessaRosterS2S(
    request,
    async (ctx) => {
      let parsed: z.infer<typeof bodySchema>;
      try {
        parsed = bodySchema.parse(JSON.parse(ctx.rawBody.toString("utf8") || "{}"));
      } catch {
        throw new S2SError("INVALID_PAYLOAD");
      }
      const body = await lookupPlayersByExternalUserId(parsed.externalUserId);
      return jsonS2SOk(body);
    },
    { readOnly: true },
  );
}
