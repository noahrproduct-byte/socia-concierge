import { describe, expect, it } from "vitest";
// ---- R1.6: a scan pattern says whether its evidence makes it a candidate or established -------------------------
import { scanPatterns as scanPatternsR16 } from "./fromScan";
import type { WatchedReel as WatchedR16 } from "@/lib/nicheScan/playbook";

describe("scan patterns carry their evidence status (R1.6)", () => {
  const now = new Date("2026-12-21T12:00:00Z");
  const ago = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
  const w = (i: number, over: Partial<WatchedR16> = {}): WatchedR16 => ({
    id: `R${i}`, url: `https://www.instagram.com/reel/Code${i}xyz/`, platform: "instagram", account: `Acct ${i % 4}`, handle: `acct${i % 4}`, thumb: null,
    caption: null, publishedAt: ago(10 + i * 5), views: 50_000, likes: 100, comments: 5, multiplier: 2.2, basis: "views", proven: true,
    format: "process", onScreenText: "Watch this", textSeen: true, hook: "Watch this", cta: { kind: "none", text: null }, textStyle: null, framing: null, read: "frames",
    ...over,
  } as WatchedR16);
  it("is a candidate from two accounts and says what established still needs", () => {
    const [p] = scanPatternsR16([w(0), w(1)], "pizza", now);
    expect(p.observed.status).toBe("candidate");
    expect(p.observed.missing).toContain("2 of 6 Reels");
  });
  it("is established from six Reels by four accounts over two weeks, read from inside the video", () => {
    const [p] = scanPatternsR16([0, 1, 2, 3, 4, 5].map((i) => w(i)), "pizza", now);
    expect(p.observed).toMatchObject({ status: "established", missing: [], measuredOnViews: 6, grounded: 6 });
  });
  it("stays a candidate when the format was only read from covers", () => {
    const [p] = scanPatternsR16([0, 1, 2, 3, 4, 5].map((i) => w(i, { read: "cover" })), "pizza", now);
    expect(p.observed.status).toBe("candidate");
  });
});
