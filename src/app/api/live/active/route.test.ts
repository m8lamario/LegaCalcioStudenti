import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";
import { getLiveActive } from "@/lib/live/snapshot";
import type { LiveActiveItem } from "@/lib/live/types";

vi.mock("@/lib/live/snapshot", () => ({
  getLiveActive: vi.fn(),
}));

const liveMatch = {
  matchId: "match-1",
  competitionId: "cup-1",
  competitionSlug: "colosseo-cup",
  competitionName: "Colosseo Cup",
  homeName: "Casa",
  awayName: "Trasferta",
  homeScore: 1,
  awayScore: 0,
  clock: {
    period: "first",
    periodStartedAt: 1_000,
    elapsedSeconds: 0,
    halfMinutes: 25,
    extraHalfMinutes: 10,
    allowExtraTime: true,
    allowPenalties: true,
  },
  serverNow: 1_000,
  minute: { minute: 1, label: "1'", stoppage: 0 },
} satisfies LiveActiveItem;

describe("/api/live/active cache headers", () => {
  beforeEach(() => {
    vi.mocked(getLiveActive).mockReset();
  });

  it("uses a 60s CDN cache when there are no live matches", async () => {
    vi.mocked(getLiveActive).mockResolvedValue([]);
    const response = await GET();
    const idle = "public, s-maxage=60, stale-while-revalidate=300";
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe(idle);
    expect(response.headers.get("CDN-Cache-Control")).toBe(idle);
    await expect(response.json()).resolves.toMatchObject({ matches: [] });
  });

  it("uses a 4s CDN cache when there are live matches", async () => {
    vi.mocked(getLiveActive).mockResolvedValue([liveMatch]);
    const response = await GET();
    const live = "public, s-maxage=4, stale-while-revalidate=8";
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe(live);
    expect(response.headers.get("CDN-Cache-Control")).toBe(live);
    const body = await response.json();
    expect(body.matches).toHaveLength(1);
    expect(body.matches[0].matchId).toBe("match-1");
  });
});
