import { withLeonessaS2S } from "@/lib/s2s/auth";
import { jsonS2SOk } from "@/lib/s2s/errors";
import { getS2SStandings } from "@/lib/s2s/queries";

export async function GET(
  request: Request,
  context: { params: Promise<{ competitionId: string }> },
) {
  const { competitionId } = await context.params;
  return withLeonessaS2S(request, async () => {
    const standings = await getS2SStandings(competitionId);
    return jsonS2SOk({ standings });
  });
}
