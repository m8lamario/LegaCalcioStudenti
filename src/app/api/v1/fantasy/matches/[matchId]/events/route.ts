import { withLeonessaFantasyS2S } from "@/lib/s2s/auth";
import { jsonS2SOk } from "@/lib/s2s/errors";
import { getFantasyMatchEvents } from "@/lib/s2s/roster";

export async function GET(
  request: Request,
  context: { params: Promise<{ matchId: string }> },
) {
  const { matchId } = await context.params;
  return withLeonessaFantasyS2S(request, async () => {
    const body = await getFantasyMatchEvents(matchId);
    return jsonS2SOk(body);
  });
}
