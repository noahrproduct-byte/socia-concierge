import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/anthropic", () => ({ anthropic: { messages: { create: vi.fn() } }, effortFor: () => ({}), modelFor: () => "test-model" }));
import { evidenceOf, fixAll, framePlan, MAX_FRAMES, parseRendered, soundEvidence, timelineEvents } from "./renderedReviewPlan";
import { applySafeFixes, heldItem, isSafeOp, readQc } from "./autoQc";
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

  it("moving a line, a graphic's look, one sound quieter are safe; new words, other shots, captions off, all of anything, louder, remakes are held", () => {
    const { mix: m0, layer } = ensureLayer(undefined, "sfx");
    const mix = addClip(m0, { layer: layer!.id, src: { kind: "sfx", id: "pop" }, at: 1, volume: 0.45 }, 6).mix;
    const e = { ...base(), segments: base().segments.map((x, i) => (i === 0 ? { ...x, volume: 0.5 } : x)), audioMix: mix };
    for (const o of [{ op: "text_edit", index: 1, slot: "top" }, { op: "graphic_remove", index: 1 }, { op: "sfx_edit", index: 1, change: "quieter" }, { op: "sfx_edit", index: 1, volume: 0.3 }, { op: "volume", index: 1, level: 0.4 }, { op: "music_fade", outSec: 1 }]) expect(isSafeOp(op(o), e), JSON.stringify(o)).toBe(true);
    for (const o of [
      { op: "text_edit", index: 1, text: "Hotter" }, { op: "captions", on: false }, { op: "graphic_remove", index: "all" }, { op: "regenerate", directive: "shorter" },
      { op: "sfx_edit", index: 1, change: "louder" }, { op: "sfx_edit", index: 1, volume: 1 }, { op: "sfx_edit", index: "all", volume: 0.1 }, { op: "sfx_edit", index: 9, volume: 0.1 },
      { op: "volume", index: 1, level: 1.2 }, { op: "volume", index: "all", level: 0 }, { op: "volume", index: "silent", level: 0 }, { op: "music", on: false },
    ]) expect(isSafeOp(op(o), e), JSON.stringify(o)).toBe(false);
  });

  it("a held change asks Tell SOCIA for the whole change, in plain words", () => {
    expect(heldItem(op({ op: "text_edit", index: 1, text: "Hotter" }))).toEqual({ label: "reword text line 1", ask: 'Change text line 1 to "Hotter"' });
    expect(heldItem(op({ op: "swap_clip", index: 2, clip: 3 }))).toEqual({ label: "use clip 3 for cut 2", ask: "Use clip 3 for cut 2" });
    expect(heldItem(op({ op: "captions", on: false }))!.label).toBe("switch captions off");
    expect(heldItem(op({ op: "sfx_edit", index: 1, change: "louder" }))!.label).toBe("make sound 1 louder");
    expect(heldItem(op({ op: "sfx_edit", index: "all", change: "quieter" }))!.ask).toBe("Make every sound effect quieter");
    expect(heldItem(op({ op: "trim_cut", index: 2, startSec: 1, endSec: 2.5 }))!.ask).toBe("Trim cut 2 to play from 1s to 2.5s of its clip");
    // A change that can't be said in full is not offered as a button with nothing to ask.
    expect(heldItem(op({ op: "trim_cut", index: 2 }))).toBeNull();
    expect(heldItem(op({ op: "theme", id: "x" }))).not.toBeNull();
    expect(heldItem({ op: "zoom" } as never)).toBeNull();
    expect(heldItem({ op: "speed" } as never)).toBeNull();
  });

  it("applies at most the safe ones, holds the rest with a plain label, and checks the result once more", () => {
    const e = base();
    const r = applySafeFixes(e, [op({ op: "text_edit", index: 1, slot: "top" }), op({ op: "text_edit", index: 1, text: "Hotter" })], [{ id: "c1", position: 0, durationSec: 4, words: [] }], [{ id: "c1", position: 0, durationSec: 4, words: [] }]);
    expect(r.edl.text[0].slot).toBe("top");
    expect(r.edl.text[0].text).toBe("Hot");
    expect(r.held).toEqual([{ label: "reword text line 1", ask: 'Change text line 1 to "Hotter"' }]);
    expect(r.applied.length).toBeGreaterThan(0);
    expect(applySafeFixes(e, [op({ op: "regenerate", directive: "shorter" })], [], []).edl).toBe(e);
  });

  it("its record is read back bounded", () => {
    expect(readQc(null)).toBeNull();
    expect(readQc({ v: 1, at: "2026-12-12", looked: { frames: 999, sound: true }, safe: ["x"], held: [{ label: "a", ask: "A" }, { label: 1 }], pending: true })).toEqual({ v: 1, at: "2026-12-12", looked: { frames: 32, sound: true }, safe: ["x"], held: [{ label: "a", ask: "A" }], pending: true });
  });
});

describe("the free check of every finished cut", () => {
  it("moves SOCIA's own sound effect so it is heard on the join it nearly hit, and leaves the person's alone", () => {
    const { mix: m0, layer } = ensureLayer(undefined, "sfx");
    // A pop heard 0.3s late; a whoosh placed right (starts 0.2s early, its lead, so it is heard on the join at 4s).
    const a = addClip(m0, { layer: layer!.id, src: { kind: "sfx", id: "pop" }, at: 2.3, by: "socia" }, 6);
    const w = addClip(a.mix, { layer: layer!.id, src: { kind: "sfx", id: "whoosh" }, at: 3.8, by: "socia" }, 6);
    const b = addClip(w.mix, { layer: layer!.id, src: { kind: "sfx", id: "pop" }, at: 4.3 }, 6);
    const e = edl(3, { audioMix: b.mix });
    expect(technicalFindings(e, []).map((f) => f.id)).toEqual([`sfx-off-event-${a.clip!.id}`]);
    const r = repairCut(e, []);
    expect(r.edl.audioMix!.clips.find((c) => c.id === a.clip!.id)!.at).toBe(2);
    expect(r.edl.audioMix!.clips.find((c) => c.id === w.clip!.id)!.at).toBe(3.8);
    expect(r.edl.audioMix!.clips.find((c) => c.id === b.clip!.id)!.at).toBe(4.3);
    expect(r.left).toEqual([]);
  });

  it("a whoosh heard late is moved by its lead: it starts early so it is heard on the join", () => {
    const { mix: m0, layer } = ensureLayer(undefined, "sfx");
    const a = addClip(m0, { layer: layer!.id, src: { kind: "sfx", id: "whoosh" }, at: 2.1, by: "socia" }, 6);
    const r = repairCut(edl(3, { audioMix: a.mix }), []);
    expect(r.edl.audioMix!.clips[0].at).toBe(1.8);
  });

  it("a line coming in during a soft transition waits until it settles", () => {
    const e = edl(2, { segments: [seg(0, 0, 2), { ...seg(1, 0, 2), transition: "fade" }], text: [{ id: "t1", at: 1.8, end: 3, text: "Now", role: "body" }] } as unknown as Partial<Edl>);
    const r = repairCut(e, []);
    expect(r.fixed.join(" ")).toMatch(/once the transition has settled/);
    expect(r.edl.text[0].at).toBe(2);
  });

  it("a line is not moved onto another line in its place, or past the end", () => {
    const join = { segments: [seg(0, 0, 2), { ...seg(1, 0, 2), transition: "fade" }] };
    const clash = edl(2, { ...join, text: [{ id: "t1", at: 1.8, end: 3, text: "Now", role: "mid" }, { id: "t2", at: 2.5, end: 3.5, text: "Then", role: "mid" }] } as unknown as Partial<Edl>);
    expect(repairCut(clash, []).edl.text[0].at).toBe(1.8);
    const late = edl(2, { ...join, segments: [seg(0, 0, 2), { ...seg(1, 0, 0.9), transition: "fade" }], text: [{ id: "t1", at: 1.8, end: 2.4, text: "Now", role: "mid" }] } as unknown as Partial<Edl>);
    expect(repairCut(late, []).edl.text[0].at).toBe(1.8);
  });
});
