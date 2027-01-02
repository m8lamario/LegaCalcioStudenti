import { describe, expect, it } from "vitest";
import nextConfig from "../next.config";

const SOCIAL_PREVIEW_BOTS = [
  "facebookexternalhit/1.1",
  "Twitterbot/1.0",
  "WhatsApp",
  "LinkedInBot",
  "Slackbot",
  "Bingbot",
];

describe("htmlLimitedBots", () => {
  it("is a non-empty RegExp that does not match social preview bots", () => {
    const { htmlLimitedBots } = nextConfig;
    expect(htmlLimitedBots).toBeInstanceOf(RegExp);
    if (!(htmlLimitedBots instanceof RegExp)) {
      throw new Error("expected htmlLimitedBots to be a RegExp");
    }

    expect(htmlLimitedBots.source).not.toBe("");

    for (const userAgent of SOCIAL_PREVIEW_BOTS) {
      expect(htmlLimitedBots.test(userAgent), userAgent).toBe(false);
    }
  });
});
