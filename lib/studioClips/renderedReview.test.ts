import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/anthropic", () => ({ anthropic: { messages: { create: vi.fn() } }, effortFor: () => ({}), modelFor: () => "test-model" }));
import { fixAll, framePlan, MAX_FRAMES, parseRendered, soundEvidence } from "./renderedReviewPlan";
import { renderedMessage, renderedReviewOn } from "./renderedReview";
import { addClip, ensureLayer } from "./audioMix";
import type { Edl } from "./types";

const seg = (i: number, a: number, b: number) => ({ id: `s${i}`, clipId: "c1", in: a, out: b, role: "body" as const, note: "" });
const edl = (n: number, extra: Partial<Edl> = {}): Edl => ({ version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 5, max: 60 }, segments: Array.from({ length: n }, (_, i) => seg(i, 0, 2)), text: [], captions: null, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [], ...extra }) as Edl;

describe("review of the exported video: what is looked at", () => {
  it("frames are bounded, in time order, inside the video, with the hook, a motion sequence and the ending", () => {
    for (const n of [1, 3, 20]) {
      const e = edl(n, { text: [{ id: "t1", at: 1, end: 3, text: "Hot", role: "opening" }] });
      const plan = framePlan(e);
      const total = n * 2;
      expect(plan.length).toBeLessThanOrEqual(MAX_FRAMES);
      expect(plan.map((p) => p.t)).toEqual([...plan.map((p) => p.t)].sort((a, b) => a - b));
      expect(plan.every((p) => p.t >= 0 && p.t < total)).toBe(true);
      expect(plan.some((p) => /hook|first frame/.test(p.why))).toBe(true);
      expect(plan.some((p) => p.why === "the ending")).toBe(true);
      if (n > 1) expect(plan.filter((p) => p.why.startsWith("motion")).length).toBe(3);
    }
    expect(framePlan(edl(0))).toEqual([]);
  });

  it("the sound becomes plain numbers against what the cut plays", () => {
    const { mix: m0, layer } = ensureLayer(undefined, "sfx");
    const mix = addClip(m0, { layer: layer!.id, src: { kind: "sfx", id: "pop" }, at: 2 }, 4).mix;
    const sound = Array.from({ length: 40 }, (_, i) => ({ rmsDb: i >= 20 && i < 23 ? -10 : -30, peakDb: i >= 20 && i < 23 ? -3 : -20 }));
    const lines = soundEvidence(sound, edl(2, { audioMix: mix }), [{ start: 0, end: 1 }], 0.1);
    expect(lines[0]).toMatch(/^Loudness per second/);
    expect(lines.join("\n")).toMatch(/While someone talks: -30 dB/);
    expect(lines.join("\n")).toMatch(/Sound 1 \(pop\) at 2s: peak -3 dBFS, 27 dB over the second before/);
    expect(soundEvidence(null, edl(2), [], 0.1)).toEqual([]);
  });

  it("each frame goes to the model after its label, and nothing about sound is asked when none was measured", () => {
    const msg = renderedMessage({ asked: "", description: "1. Clip 1", sound: [], frames: [{ t: 0.3, why: "the hook", data: "AAAA" }] });
    expect(msg[0].type).toBe("text");
    expect((msg[0] as { text: string }).text).toMatch(/leave music, sfx and balance out/);
    expect(msg[1]).toEqual({ type: "text", text: "Frame at 0.3s: the hook" });
    expect(msg[2]).toMatchObject({ type: "image", source: { media_type: "image/jpeg", data: "AAAA" } });
  });
});

describe("review of the exported video: what is said", () => {
  it("keeps only known areas once, drops sound areas without measured sound, bounds times and strips dashes", () => {
    const raw = { areas: [
      { area: "hook", verdict: "issue", note: "The first frame is a blank counter — nothing to stop for.", at: 0.3, fix: "Open on the cheese pull." },
      { area: "hook", verdict: "good", note: "dup" },
      { area: "music", verdict: "good", note: "Fits." },
      { area: "pacing", verdict: "good", note: "Quick cuts.", at: 99, fix: "ignored" },
      { area: "made-up", verdict: "issue", note: "x" },
      { area: "payoff", verdict: "maybe", note: "Can't tell from the frames." },
    ] };
    const notes = parseRendered(raw, false, 10);
    expect(notes.map((n) => n.area)).toEqual(["hook", "pacing", "payoff"]);
    expect(notes[0].note).toBe("The first frame is a blank counter, nothing to stop for.");
    expect(notes[1]).toMatchObject({ at: null, fix: "" });
    expect(notes[2].verdict).toBe("unclear");
    expect(parseRendered(raw, true, 10).map((n) => n.area)).toContain("music");
    expect(fixAll(notes)).toBe("Open on the cheese pull");
  });

  it("is off unless switched on: every review is a paid call", () => {
    const was = process.env.STUDIO_RENDERED_REVIEW;
    delete process.env.STUDIO_RENDERED_REVIEW;
    expect(renderedReviewOn()).toBe(false);
    process.env.STUDIO_RENDERED_REVIEW = "1";
    expect(renderedReviewOn()).toBe(true);
    if (was == null) delete process.env.STUDIO_RENDERED_REVIEW; else process.env.STUDIO_RENDERED_REVIEW = was;
  });
});
