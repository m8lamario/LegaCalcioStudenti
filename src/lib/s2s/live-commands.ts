import { jsonS2SError, S2SError } from "./errors";
import { authenticateS2S } from "./auth";

export async function handleLeonessaLiveCommands(request: Request): Promise<Response> {
  try {
    await authenticateS2S(request);
  } catch (error) {
    if (error instanceof S2SError) {
      if (error.code === "INTEGRATION_MISCONFIGURED") {
        return jsonS2SError(new S2SError("INTEGRATION_DISABLED"));
      }
      return jsonS2SError(error);
    }
    throw error;
  }
  return jsonS2SError(new S2SError("INTEGRATION_DISABLED"));
}
