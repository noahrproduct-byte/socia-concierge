import { describe, it, expect } from "vitest";
import { biggestPlatform, platformLine, primaryPlatform, shortVideoName } from "./planPlatform";

describe("primaryPlatform", () => {
  it("follows what the person chose, in their order", () => {
    expect(primaryPlatform(["YouTube"], { instagramConnected: false })).toBe("YouTube");
    expect(primaryPlatform(["tiktok", "Instagram"], { instagramConnected: true })).toBe("TikTok");
  });
  it("is Instagram only when chosen, or connected with nothing else known", () => {
    expect(primaryPlatform(null, { instagramConnected: true })).toBe("Instagram");
    expect(primaryPlatform([], { instagramConnected: false, connected: ["youtube"] })).toBe("YouTube");
    expect(primaryPlatform(["Myspace"], { instagramConnected: false })).toBe("Instagram");
  });
  it("names short videos the way each platform does", () => {
    expect(shortVideoName("YouTube")).toBe("Short");
    expect(shortVideoName("Instagram")).toBe("Reel");
  });
});

describe("biggestPlatform", () => {
  const row = (platform: string, audience: number | null, connected = true) => ({ platform, connected, audience, audienceLabel: platform === "youtube" ? "subscribers" : "followers" });
  it("is the connected platform with the most followers, whatever the order (the real plan of 2026-12-20)", () => {
    const p = biggestPlatform([row("youtube", 364), row("tiktok", 3871), row("instagram", 12074)])!;
    expect(p).toEqual({ name: "Instagram", why: "biggest", audience: 12074, audienceLabel: "followers" });
    expect(platformLine(p)).toBe("For Instagram, your biggest connected audience (12,074 followers).");
    expect(platformLine(biggestPlatform([row("youtube", 900), row("instagram", 12)])!)).toBe("For YouTube, your biggest connected audience (900 subscribers).");
  });
  it("leaves out a platform that isn't connected", () => {
    expect(biggestPlatform([row("instagram", 9000, false), row("tiktok", 10), row("facebook", 5)])?.name).toBe("TikTok");
  });
  it("doesn't read an unknown count as zero, or guess between unknown counts", () => {
    expect(biggestPlatform([row("youtube", null), row("instagram", 0)])?.name).toBe("Instagram");
    expect(biggestPlatform([row("youtube", null), row("instagram", null)])).toBeNull();
    expect(biggestPlatform([])).toBeNull();
  });
  it("is the only connected platform, even with no count", () => {
    const p = biggestPlatform([row("youtube", null), row("instagram", null, false)])!;
    expect(p).toEqual({ name: "YouTube", why: "only", audience: null, audienceLabel: null });
    expect(platformLine(p)).toBe("For YouTube, the platform you have connected.");
  });
});
