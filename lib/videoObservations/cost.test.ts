// What looking at a video's frames is expected to cost (lib/videoObservations/cost.ts). Pure.

import { describe, expect, it } from "vitest";
import { TRANSCRIBE_USD_PER_HOUR, claudeMicros, transcriptionMicros } from "@/lib/aiSpend";
import { FRAME_SIZE, IMAGE_RULE, TEXT_RULE, countedChars, estimateLook, estimateStudy, estimateText, estimateTranscript, imageTokens } from "./cost";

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

describe("the estimate for hearing a video, before any call is made", () => {
  it("a transcript is the recogniser's price for the seconds sent: 60 s, 30 s, the 300 s most; nothing for nothing, never negative", () => {
    expect(TRANSCRIBE_USD_PER_HOUR).toBe(0.21);
    expect(estimateTranscript(60)).toEqual({ seconds: 60, micros: 3500, usd: 0.0035 });
    expect(estimateTranscript(30).micros).toBe(1750);
    expect(estimateTranscript(300).usd).toBeCloseTo(0.0175, 6);
    expect(estimateTranscript(37.3).micros).toBe(transcriptionMicros(37.3));
    for (const bad of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) expect([bad, estimateTranscript(bad)]).toEqual([bad, { seconds: 0, micros: 0, usd: 0 }]);
    // The per-video ceiling the plan sets ($0.02) holds every video the reader can hear (300 s at most).
    expect(estimateTranscript(300).usd).toBeLessThan(0.02);
  });

  it("text that is not plain Latin is counted at one token for each of its bytes; plain Latin text at its length", () => {
    expect(countedChars("")).toBe(0);
    expect(countedChars("Three words here.")).toBe(17);
    // Three bytes each in UTF-8: nine tokens by the rule, one for each byte.
    expect(countedChars("\u65e5\u672c\u8a9e") / TEXT_RULE.charsPerToken).toBe(9);
    // Two bytes (an accented letter), four bytes (an emoji, one character though two units long in a string).
    expect(countedChars("\u00e9") / TEXT_RULE.charsPerToken).toBe(2);
    expect(countedChars("\u{1F600}") / TEXT_RULE.charsPerToken).toBe(4);
    expect(countedChars("ok \u65e5")).toBe(3 + 3 * TEXT_RULE.charsPerToken);
    // Never fewer tokens than the bytes of the part that is not plain Latin.
    const mixed = "caf\u00e9 \u3053\u3093\u306b\u3061\u306f";
    expect(Math.ceil(countedChars(mixed) / TEXT_RULE.charsPerToken)).toBeGreaterThanOrEqual(new TextEncoder().encode(mixed.replace(/[\x00-\x7f]/g, "")).length);
  });

  it("text alone is the prompt, the text at one token for 3 characters, a few tokens a segment, and the whole of the answer's ceiling", () => {
    expect(TEXT_RULE).toEqual({ charsPerToken: 3, tokensPerSegment: 4 });
    const e = estimateText({ model: "claude-sonnet-5-5", promptTokens: 900, chars: 1000, segments: 20, outputTokens: 700 });
    expect(e).toMatchObject({ inputTokens: 900 + 334 + 80, outputTokens: 700 });
    expect(e.micros).toBe(claudeMicros("claude-sonnet-5-5", { input_tokens: 1314, output_tokens: 700 }));
    expect(e.usd).toBeCloseTo(1314 * 2e-6 + 700 * 10e-6, 6);
    // The plan's worst story call (about 1,400 in, 700 out on the faster model) is under its $0.02 ceiling.
    expect(estimateText({ model: "claude-sonnet-5-5", promptTokens: 1400, chars: 0, segments: 0, outputTokens: 700 }).usd).toBeCloseTo(0.0098, 6);
    // A model nobody priced is never free; nothing sent and nothing asked costs nothing; nothing is negative.
    expect(estimateText({ model: "something-new", promptTokens: 900, chars: 1000, segments: 20, outputTokens: 700 }).micros).toBeGreaterThan(e.micros);
    expect(estimateText({ model: "claude-sonnet-5-5", promptTokens: 0, chars: 0, segments: 0, outputTokens: 0 })).toEqual({ inputTokens: 0, outputTokens: 0, micros: 0, usd: 0 });
    expect(estimateText({ model: "claude-sonnet-5-5", promptTokens: -5, chars: -10, segments: -2, outputTokens: Number.NaN })).toEqual({ inputTokens: 0, outputTokens: 0, micros: 0, usd: 0 });
  });
});
