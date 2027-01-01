import { describe, expect, it, vi } from "vitest";
import type { EdlScene } from "./scenes";

// The model's answer, as it came back for "a number from 1 to 6 on each clip": one 3 s counter every 2 s.
vi.mock("./visualsModel", async (orig) => ({
  ...(await orig<typeof import("./visualsModel")>()),
  picturesFor: vi.fn(async (): Promise<EdlScene[]> => [0, 2, 4, 6, 8, 10].map((at, i) => ({ id: `p${i}`, kind: "counter", key: "", atSec: at, dur: 3, text: String(i + 1) }))),
}));

describe("graphics asked for back to back (2026-12-11)", () => {
  it("six numbers on six 2 s shots all stay, each ending where the next starts", async () => {
    const { askedGraphics } = await import("./askedGraphics");
    const { validateEdl } = await import("./edl");
    const clips = [0, 1, 2, 3, 4, 5].map((i) => ({ id: `c${i}`, durationSec: 5, position: i }));
    const edl = validateEdl({ segments: clips.map((c) => ({ clipId: c.id, in: 0, out: 2 })) } as never, clips as never).edl;
    const got = await askedGraphics(edl, {}, "a number from 1 to 6 on each clip", "a number from 1 to 6 on each clip", "owner", {});
    expect(got.on).toHaveLength(6);
    expect(got.scenes.map((s) => [s.text, s.atSec, s.dur])).toEqual([["1", 0, 2], ["2", 2, 2], ["3", 4, 2], ["4", 6, 2], ["5", 8, 2], ["6", 10, 3]]);
  });
});
