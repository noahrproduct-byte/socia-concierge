import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/anthropic", () => ({ anthropic: { messages: { create: vi.fn() } }, effortFor: () => ({}), modelFor: () => "test-model" }));
import { evidenceOf, fixAll, framePlan, MAX_FRAMES, parseRendered, soundEvidence, timelineEvents } from "./renderedReviewPlan";
import { applySafeFixes, isSafeOp, readQc } from "./autoQc";
import { opSchema } from "./instruct";
import { technicalFindings, repairCut } from "./finishedReview";
import { renderedMessage, renderedReviewOn } from "./renderedReview";
import { addClip, ensureLayer } from "./audioMix";
import type { Edl } from "./types";

const seg = (i: number, a: number, b: number) => ({ id: `s${i}`, clipId: "c1", in: a, out: b, role: "body" as const, note: "" });
const edl = (n: number, extra: Partial<Edl> = {}): Edl => ({ version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 5, max: 60 }, segments: Array.from({ length: n }, (_, i) => seg(i, 0, 2)), text: [], captions: null, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [], ...extra }) as Edl;

describe("review of the exported video: what is looked at", () => {
  it("frames are bounded, in time order, inside the video, with hook, join, text and payoff sequences", () => {
    for (const n of [1, 3, 20]) {
      const e = edl(n, { text: [{ id: "t1", at: 1, end: 3, text: "Hot", role: "opening" }] });
      const plan = framePlan(e);
      const total = n * 2;
      expect(plan.length).toBeLessThanOrEqual(MAX_FRAMES);
      expect(plan.map((p) => p.t)).toEqual([...plan.map((p) => p.t)].sort((a, b) => a - b));
      expect(plan.every((p) => p.t >= 0 && p.t < total)).toBe(true);
      expect(plan.filter((p) => p.seq === "the hook").length).toBe(3);
      expect(plan.filter((p) => p.seq?.startsWith("text line 1")).length).toBe(3);
      if (total > 4) expect(plan.filter((p) => p.seq === "the payoff").length).toBe(2);
      if (n > 1) expect(plan.filter((p) => p.seq === "the join into shot 2").length).toBe(3);
      else expect(plan.some((p) => p.seq === "the join into shot 2")).toBe(false);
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

  it("is off unless switched on, and on only for the listed test accounts in \"accounts\" mode", () => {
    const was = process.env.STUDIO_RENDERED_REVIEW, list = process.env.STUDIO_RENDERED_REVIEW_ACCOUNTS;
    delete process.env.STUDIO_RENDERED_REVIEW;
    expect(renderedReviewOn("u1")).toBe(false);
    process.env.STUDIO_RENDERED_REVIEW = "accounts";
    process.env.STUDIO_RENDERED_REVIEW_ACCOUNTS = "u1, u2";
    expect(renderedReviewOn("u1")).toBe(true);
    expect(renderedReviewOn("u3")).toBe(false);
    expect(renderedReviewOn()).toBe(false);
    process.env.STUDIO_RENDERED_REVIEW = "1";
    expect(renderedReviewOn("u3")).toBe(true);
    process.env.STUDIO_RENDERED_REVIEW = "true";
    expect(renderedReviewOn("u1")).toBe(false);
    if (was == null) delete process.env.STUDIO_RENDERED_REVIEW; else process.env.STUDIO_RENDERED_REVIEW = was;
    if (list == null) delete process.env.STUDIO_RENDERED_REVIEW_ACCOUNTS; else process.env.STUDIO_RENDERED_REVIEW_ACCOUNTS = list;
  });

  it("motion and music fit are judged only from evidence that can show them", () => {
    const raw = { areas: [
      { area: "animation", verdict: "good", note: "Clean." }, { area: "pacing", verdict: "good", note: "Quick." },
      { area: "music", verdict: "good", note: "Fits." }, { area: "balance", verdict: "good", note: "Clear." }, { area: "hook", verdict: "good", note: "Strong." },
    ] };
    const stills = evidenceOf([{ role: "still" }], true, false);
    expect(parseRendered(raw, stills, 10).map((n) => n.area)).toEqual(["balance", "hook"]);
    const full = evidenceOf([{ role: "sequence", seq: "the hook" }, { role: "sequence", seq: "the hook" }], true, true);
    expect(full.sequences).toBe(1);
    expect(parseRendered(raw, full, 10).map((n) => n.area)).toEqual(["animation", "pacing", "music", "balance", "hook"]);
  });

  it("the review is told the cut's real events: joins with their kind, lines in and out, sounds, the song as measured", () => {
    const e = edl(2, { text: [{ id: "t1", at: 0.5, end: 2, text: "Hot", role: "opening" }], segments: [seg(0, 0, 2), { ...seg(1, 0, 2), transition: "fade" }] } as unknown as Partial<Edl>);
    const ev = timelineEvents(e).join("\n");
    expect(ev).toMatch(/fade transition \(0\.3s\) into shot 2/);
    expect(ev).toMatch(/0\.5s to 2s: text line 1 "Hot"/);
  });
});

describe("SOCIA's automatic check: safe corrections only, once", () => {
  const op = (o: unknown) => opSchema.parse(o);
  const base = () => edl(3, { text: [{ id: "t1", at: 0.5, end: 2, text: "Hot", role: "opening" }] });

  it("moving a line, captions, a graphic's look, quieter sound are safe; new words, other shots, all graphics, remakes are held", () => {
    const e = base();
    for (const o of [{ op: "text_edit", index: 1, slot: "top" }, { op: "captions", on: false }, { op: "graphic_remove", index: 1 }, { op: "sfx_edit", index: 1, change: "quieter" }, { op: "music_fade", outSec: 1 }]) expect(isSafeOp(op(o), e)).toBe(true);
    for (const o of [{ op: "text_edit", index: 1, text: "Hotter" }, { op: "graphic_remove", index: "all" }, { op: "regenerate", directive: "shorter" }, { op: "sfx_edit", index: 1, change: "louder" }, { op: "music", on: false }]) expect(isSafeOp(op(o), e)).toBe(false);
  });

  it("applies at most the safe ones, holds the rest with a plain label, and checks the result once more", () => {
    const e = base();
    const r = applySafeFixes(e, [op({ op: "text_edit", index: 1, slot: "top" }), op({ op: "text_edit", index: 1, text: "Hotter" })], [{ id: "c1", position: 0, durationSec: 4, words: [] }], [{ id: "c1", position: 0, durationSec: 4, words: [] }]);
    expect(r.edl.text[0].slot).toBe("top");
    expect(r.edl.text[0].text).toBe("Hot");
    expect(r.held).toEqual([{ label: "reword text line 1" }]);
    expect(r.applied.length).toBeGreaterThan(0);
    expect(applySafeFixes(e, [op({ op: "regenerate", directive: "shorter" })], [], []).edl).toBe(e);
  });

  it("its record is read back bounded", () => {
    expect(readQc(null)).toBeNull();
    expect(readQc({ v: 1, at: "2026-12-12", looked: { frames: 999, sound: true }, applied: ["x"], held: [{ label: "a", ask: "A" }, { label: 1 }] })).toEqual({ v: 1, at: "2026-12-12", looked: { frames: 32, sound: true }, applied: ["x"], held: [{ label: "a", ask: "A" }] });
  });
});

describe("the free check of every finished cut", () => {
  it("moves SOCIA's own sound effect onto the join it nearly hit, and leaves the person's alone", () => {
    const { mix: m0, layer } = ensureLayer(undefined, "sfx");
    const a = addClip(m0, { layer: layer!.id, src: { kind: "sfx", id: "whoosh" }, at: 2.3, by: "socia" }, 6);
    const b = addClip(a.mix, { layer: layer!.id, src: { kind: "sfx", id: "pop" }, at: 4.3 }, 6);
    const e = edl(3, { audioMix: b.mix });
    expect(technicalFindings(e, []).map((f) => f.id)).toEqual([`sfx-off-event-${a.clip!.id}`]);
    const r = repairCut(e, []);
    expect(r.edl.audioMix!.clips.find((c) => c.id === a.clip!.id)!.at).toBe(2);
    expect(r.edl.audioMix!.clips.find((c) => c.id === b.clip!.id)!.at).toBe(4.3);
    expect(r.left).toEqual([]);
  });

  it("a line coming in during a soft transition waits until it settles", () => {
    const e = edl(2, { segments: [seg(0, 0, 2), { ...seg(1, 0, 2), transition: "fade" }], text: [{ id: "t1", at: 1.8, end: 3, text: "Now", role: "body" }] } as unknown as Partial<Edl>);
    const r = repairCut(e, []);
    expect(r.fixed.join(" ")).toMatch(/once the transition has settled/);
    expect(r.edl.text[0].at).toBe(2);
  });
});
