import { withLeonessaS2S } from "@/lib/s2s/auth";
import { jsonS2SOk } from "@/lib/s2s/errors";
import { listCompetitionMatchdays } from "@/lib/s2s/queries";

export async function GET(
  request: Request,
  context: { params: Promise<{ competitionId: string }> },
) {
  const { competitionId } = await context.params;
  return withLeonessaS2S(request, async () => {
    const updatedSince = new URL(request.url).searchParams.get("updatedSince");
    const matchdays = await listCompetitionMatchdays(competitionId, updatedSince);
    return jsonS2SOk({ matchdays });
  });
}
