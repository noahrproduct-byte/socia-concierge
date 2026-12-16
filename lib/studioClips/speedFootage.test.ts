// A sped-up shot plays its footage to its end: no black or silence before the cut (2026-12-16).
import { describe, expect, it } from "vitest";
import { Internals } from "remotion";
import { footageFrames, speedPieces } from "./motion";

describe("the footage a sped-up or slowed shot plays", () => {
  it("lasts as long as its place in the video, as Remotion counts it", () => {
    for (const rate of [0.5, 0.75, 1, 1.1, 1.25, 1.5, 2]) for (const rampSec of [0, 0.4]) {
      for (const p of speedPieces({ in: 19.9, out: 35.2, motion: { speed: { rate, rampSec } } as never })) {
        const at = 100, lasts = Internals.calculateMediaDuration({ trimBefore: at, trimAfter: at + footageFrames(p), mediaDurationInFrames: 1e6, playbackRate: p.rate });
        expect(lasts, `${rate}x`).toBeGreaterThanOrEqual(p.frames - 1e-9);
        expect(lasts, `${rate}x`).toBeLessThan(p.frames + 1 / p.rate);
      }
    }
  });
});
