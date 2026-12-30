import { withLeonessaFantasyS2S } from "@/lib/s2s/auth";
import { jsonS2SOk } from "@/lib/s2s/errors";
import { getFantasyCompetitionRoster } from "@/lib/s2s/roster";

export async function GET(
  request: Request,
  context: { params: Promise<{ competitionId: string }> },
) {
  const { competitionId } = await context.params;
  const url = new URL(request.url);
  return withLeonessaFantasyS2S(request, async () => {
    const body = await getFantasyCompetitionRoster(competitionId, {
      teamId: url.searchParams.get("teamId"),
      cursor: url.searchParams.get("cursor"),
      limit: url.searchParams.get("limit"),
    });
    return jsonS2SOk(body);
  });
}
