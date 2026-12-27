import { withLeonessaS2S } from "@/lib/s2s/auth";
import { jsonS2SOk } from "@/lib/s2s/errors";
import { listPublishedCompetitions } from "@/lib/s2s/queries";

export async function GET(request: Request) {
  return withLeonessaS2S(request, async () => {
    const competitions = await listPublishedCompetitions();
    return jsonS2SOk({ competitions });
  });
}
