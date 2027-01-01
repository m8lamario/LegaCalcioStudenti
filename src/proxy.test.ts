import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth/constants";
import { PLAYER_SESSION_COOKIE } from "@/lib/player-auth/constants";
import { config, hasAdminSessionCookie, hasPlayerSessionCookie, proxy } from "@/proxy";

function request(path: string, cookies?: Record<string, string>) {
  const headers = new Headers();
  if (cookies) {
    headers.set(
      "cookie",
      Object.entries(cookies)
        .map(([name, value]) => `${name}=${value}`)
        .join("; "),
    );
  }
  return new NextRequest(new URL(path, "http://localhost"), { headers });
}

describe("proxy matcher", () => {
  it("does not intercept /partite/* and keeps admin and player area isolation", () => {
    expect(config.matcher).toEqual(["/admin/:path*", "/area-giocatore/:path*"]);
    expect(config.matcher).not.toContain("/partite/:path*");
  });
});

describe("proxy", () => {
  it("does not query the database for match pages", () => {
    const response = proxy(request("/partite/10"));
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
  });

  it("lets crawlers through unknown match URLs without a redirect", () => {
    const response = proxy(request("/partite/53"));
    expect(response.status).toBe(200);
  });

  it("redirects unauthenticated admin routes to login", () => {
    const response = proxy(request("/admin/partite"));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "http://localhost/admin/login?from=%2Fadmin%2Fpartite",
    );
  });

  it("lets admin login through without a session", () => {
    const response = proxy(request("/admin/login"));
    expect(response.status).toBe(200);
  });

  it("lets authenticated admin routes through", () => {
    const req = request("/admin/partite", { [SESSION_COOKIE]: "session-token" });
    expect(hasAdminSessionCookie(req)).toBe(true);
    expect(proxy(req).status).toBe(200);
  });

  it("redirects unauthenticated player area routes to login", () => {
    const response = proxy(request("/area-giocatore/profilo"));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "http://localhost/area-giocatore/login?from=%2Farea-giocatore%2Fprofilo",
    );
  });

  it("lets player login through without a session", () => {
    const response = proxy(request("/area-giocatore/login"));
    expect(response.status).toBe(200);
  });

  it("lets authenticated player area routes through", () => {
    const req = request("/area-giocatore/profilo", {
      [PLAYER_SESSION_COOKIE]: "player-session",
    });
    expect(hasPlayerSessionCookie(req)).toBe(true);
    expect(proxy(req).status).toBe(200);
  });
});
