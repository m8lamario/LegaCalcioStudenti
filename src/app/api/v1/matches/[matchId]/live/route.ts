import { withLeonessaS2S } from "@/lib/s2s/auth";
import { jsonS2SOk } from "@/lib/s2s/errors";
import { getS2SLive } from "@/lib/s2s/queries";

export async function GET(
  request: Request,
  context: { params: Promise<{ matchId: string }> },
) {
  const { matchId } = await context.params;
  return withLeonessaS2S(request, async () => {
    const live = await getS2SLive(matchId);
    return jsonS2SOk(live);
  });
}
