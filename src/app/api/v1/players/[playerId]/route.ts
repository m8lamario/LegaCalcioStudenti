import { withLeonessaRosterS2S } from "@/lib/s2s/auth";
import { jsonS2SOk } from "@/lib/s2s/errors";
import { getLeonessaPlayer } from "@/lib/s2s/roster";

export async function GET(
  request: Request,
  context: { params: Promise<{ playerId: string }> },
) {
  const { playerId } = await context.params;
  return withLeonessaRosterS2S(request, async () => {
    const body = await getLeonessaPlayer(playerId);
    return jsonS2SOk(body);
  });
}
