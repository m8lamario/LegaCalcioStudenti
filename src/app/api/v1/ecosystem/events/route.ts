import { withPiattaformaS2S } from "@/lib/s2s/auth";
import { handleEcosystemEventsRequest } from "@/lib/ecosystem/events";

export async function POST(request: Request) {
  return withPiattaformaS2S(request, async (ctx) => handleEcosystemEventsRequest(ctx.rawBody));
}
