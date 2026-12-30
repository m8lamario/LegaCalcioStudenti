import { describe, expect, it } from "vitest";
import { SESSION_COOKIE } from "@/lib/auth/constants";
import { PLAYER_LOGIN_EMAIL_LIMIT, PLAYER_LOGIN_IP_LIMIT, PLAYER_SESSION_COOKIE } from "./constants";
import { adminCookieCannotUnlockPlayerArea, playerCookieCannotUnlockAdmin } from "./session";
import { GENERIC_PLAYER_LOGIN_OK } from "./constants";

describe("player auth isolation and rate limits", () => {
  it("uses a dedicated cookie distinct from admin sessions", () => {
    expect(PLAYER_SESSION_COOKIE).toBe("lcs_player_session");
    expect(PLAYER_SESSION_COOKIE).not.toBe(SESSION_COOKIE);
    expect(playerCookieCannotUnlockAdmin(PLAYER_SESSION_COOKIE)).toBe(true);
    expect(adminCookieCannotUnlockPlayerArea(SESSION_COOKIE)).toBe(true);
  });

  it("rate-limits both email and IP", () => {
    expect(PLAYER_LOGIN_EMAIL_LIMIT).toBeGreaterThan(0);
    expect(PLAYER_LOGIN_IP_LIMIT).toBeGreaterThan(PLAYER_LOGIN_EMAIL_LIMIT);
  });

  it("keeps a generic login message", () => {
    expect(GENERIC_PLAYER_LOGIN_OK.toLowerCase()).toContain("email");
    expect(GENERIC_PLAYER_LOGIN_OK.toLowerCase()).not.toContain("inesistente");
  });
});
