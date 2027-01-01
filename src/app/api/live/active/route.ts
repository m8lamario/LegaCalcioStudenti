import { NextResponse } from "next/server";
import { displayMinute } from "@/lib/live/clock";
import { getLiveActive } from "@/lib/live/snapshot";

const LIVE_CACHE = "public, s-maxage=4, stale-while-revalidate=8";
const IDLE_CACHE = "public, s-maxage=60, stale-while-revalidate=300";

export async function GET() {
  const matches = await getLiveActive();
  const serverNow = Date.now();
  const payload = matches.map((item) => ({
    ...item,
    serverNow,
    minute: displayMinute(item.clock, serverNow),
  }));
  const cache = payload.length === 0 ? IDLE_CACHE : LIVE_CACHE;
  return NextResponse.json(
    { matches: payload, serverNow },
    {
      headers: {
        "Cache-Control": cache,
        "CDN-Cache-Control": cache,
      },
    },
  );
}
