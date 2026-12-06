// What looking at a video's frames is expected to cost (lib/videoObservations/cost.ts). Pure.

import { describe, expect, it } from "vitest";
import { claudeMicros } from "@/lib/aiSpend";
import { FRAME_SIZE, IMAGE_RULE, estimateLook, estimateStudy, imageTokens } from "./cost";

describe("an image is counted by the documented rule", () => {
  it("one token for each 28 by 28 patch, rounded up each way", () => {
    // The page's own worked example: 1000 x 1000 is 36 x 36 = 1,296.
    expect(imageTokens(1000, 1000)).toBe(1296);
    expect(imageTokens(28, 28)).toBe(1);
    expect(imageTokens(29, 28)).toBe(2);
    expect(imageTokens(FRAME_SIZE.width, FRAME_SIZE.height)).toBe(Math.ceil(720 / 28) * Math.ceil(1280 / 28));
    expect(imageTokens(720, 1280)).toBe(26 * 46);
    expect([imageTokens(0, 100), imageTokens(-1, 5), imageTokens(Number.NaN, 5)]).toEqual([0, 0, 0]);
  });

  it("a frame SOCIA sends is under both tiers' limits, so the limits (which were read from a summary) do not enter its count", () => {
    for (const tier of ["standard", "high"] as const) {
      expect(Math.max(FRAME_SIZE.width, FRAME_SIZE.height)).toBeLessThanOrEqual(IMAGE_RULE[tier].maxLongEdgePx);
      expect(imageTokens(FRAME_SIZE.width, FRAME_SIZE.height, tier)).toBeLessThanOrEqual(IMAGE_RULE[tier].maxTokens);
      expect(imageTokens(FRAME_SIZE.width, FRAME_SIZE.height, tier)).toBe(1196);
    }
    // A larger image is scaled to its tier's longest edge first, and never counted over the tier's most.
    expect(imageTokens(3840, 2160, "standard")).toBeLessThanOrEqual(1568);
    expect(imageTokens(3840, 2160, "high")).toBeLessThanOrEqual(4784);
    expect(imageTokens(3840, 2160, "high")).toBeGreaterThan(imageTokens(3840, 2160, "standard"));
  });
});

describe("the estimate for a look, before any call is made", () => {
  it("is the frames, the words and the answer's ceiling at the app's own prices for that model", () => {
    const e = estimateLook({ frames: 12, model: "claude-sonnet-5-5", promptTokens: 1500, outputTokens: 2000 });
    expect(e).toMatchObject({ frames: 12, tokensPerFrame: 1196, inputTokens: 12 * 1196 + 1500, outputTokens: 2000 });
    expect(e.micros).toBe(claudeMicros("claude-sonnet-5-5", { input_tokens: 12 * 1196 + 1500, output_tokens: 2000 }));
    // At $2 and $10 a million tokens: 15,852 in and 2,000 out.
    expect(e.usd).toBeCloseTo(0.0517, 4);
    // The dearer model costs more for the same look, and an unknown one is never priced as free.
    expect(estimateLook({ frames: 12, model: "claude-opus-5-5", promptTokens: 1500, outputTokens: 2000 }).usd).toBeCloseTo(0.1034, 4);
    expect(estimateLook({ frames: 12, model: "something-new", promptTokens: 1500, outputTokens: 2000 }).micros).toBeGreaterThanOrEqual(e.micros);
    expect(estimateLook({ frames: 0, model: "claude-sonnet-5-5", promptTokens: 0, outputTokens: 0 })).toMatchObject({ micros: 0, usd: 0, inputTokens: 0 });
  });

  it("a study's estimate is the sum over its videos, each with its own number of frames, with the dearest one named", () => {
    const per = { model: "claude-sonnet-5-5", promptTokens: 1500, outputTokens: 2000 };
    const s = estimateStudy([{ frames: 5 }, { frames: 16 }, { frames: 9 }], per);
    const each = [5, 16, 9].map((frames) => estimateLook({ ...per, frames }));
    expect(s).toMatchObject({ videos: 3, frames: 30, micros: each.reduce((n, e) => n + e.micros, 0), dearestUsd: each[1].usd });
    expect(estimateStudy([], per)).toMatchObject({ videos: 0, frames: 0, micros: 0, usd: 0, dearestUsd: 0 });
    // Sixty videos at the frame ceiling of sixteen, on the faster model: the most one whole study could cost.
    expect(estimateStudy(Array.from({ length: 60 }, () => ({ frames: 16 })), per).usd).toBeCloseTo(60 * (16 * 1196 + 1500) * 2e-6 + 60 * 2000 * 10e-6, 3);
  });
});
