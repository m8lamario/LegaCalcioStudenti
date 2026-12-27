import { handleLeonessaLiveCommands } from "@/lib/s2s/live-commands";

export async function POST(request: Request) {
  return handleLeonessaLiveCommands(request);
}
