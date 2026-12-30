import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { competitions, matches } from "@/db/schema";
import { withLeonessaStaffLiveS2S } from "@/lib/s2s/auth";
import { jsonS2SOk, S2SError } from "@/lib/s2s/errors";
import { resolveActiveStaffActor, staffCanManageMatch } from "@/lib/s2s/staff-actors";

const bodySchema = z.object({
  leonessaStaffId: z.string().min(1),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ matchId: string }> },
) {
  const { matchId } = await context.params;
  return withLeonessaStaffLiveS2S(
    request,
    async (ctx) => {
      let parsed: z.infer<typeof bodySchema>;
      try {
        parsed = bodySchema.parse(JSON.parse(ctx.rawBody.toString("utf8") || "{}"));
      } catch {
        throw new S2SError("INVALID_PAYLOAD");
      }
      const user = await resolveActiveStaffActor(parsed.leonessaStaffId);
      const [row] = await getDb()
        .select({ match: matches, competition: competitions })
        .from(matches)
        .innerJoin(competitions, eq(matches.competitionId, competitions.id))
        .where(eq(matches.id, matchId))
        .limit(1);
      if (!row) throw new S2SError("MATCH_NOT_FOUND");
      if (!user || !staffCanManageMatch(user, row.competition.cityId)) {
        return jsonS2SOk({ authorized: false });
      }
      return jsonS2SOk({
        authorized: true,
        canReopen: user.role === "admin",
        matchId,
        competitionId: row.competition.id,
      });
    },
    { readOnly: true },
  );
}
