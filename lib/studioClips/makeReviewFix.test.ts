// SOCIA's corrections to its own video never put a line, a graphic or a sound on other words.
import { describe, expect, it } from "vitest";
import { inOrder } from "./makeReview";
import { applyOwnFixes } from "./makeReviewFix";
import { cutEvents } from "./audioOps";
import type { EditOp, InstructClip } from "./instruct";
import type { Edl } from "./types";

// Three talking shots of nine seconds, a word a second, each its own clip. Line 1 is on "b3 b4" (12 to 14 s).
const clip = (id: string, position: number): InstructClip => ({ id, position, durationSec: 9, moments: [], shows: null, words: Array.from({ length: 9 }, (_, i) => ({ text: `${id}${i}`, startMs: i * 1000 + 100, endMs: i * 1000 + 800, timestampMs: null, confidence: 1 })) } as unknown as InstructClip);
const clips = [clip("a", 0), clip("b", 1), clip("c", 2)];
const cut = () => ({ version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 5, max: 60 },
  segments: clips.map((c, i) => ({ id: `s${i + 1}`, clipId: c.id, in: 0, out: 9, role: ["opener", "body", "ending"][i], note: "" })),
  text: [{ id: "t1", at: 12, end: 14, text: "On b three", role: "mid" }], scenes: [{ id: "g1", kind: "line", key: "", atSec: 12, dur: 2, text: "25%" }],
  audioMix: { layers: [{ id: "l1", name: "Sounds", kind: "sfx" }], clips: [{ id: "x1", layer: "l1", src: { kind: "sfx", id: "whoosh" }, at: 12, from: 0, dur: 0.5, volume: 1 }] },
  captions: null, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [] }) as unknown as Edl;
const saidAt = (edl: Edl, t: number) => cutEvents(edl, clips).spoken!.find((w) => w.end > t)?.text;
const fix = (ops: EditOp[]) => applyOwnFixes(cut(), inOrder(ops), clips).edl;

describe("a correction that changes a cut", () => {
  const was = saidAt(cut(), 12);
  for (const [name, ops] of Object.entries({
    "a removed shot": [{ op: "remove_cut", index: 1 }], "a shorter shot": [{ op: "trim_cut", index: 1, startSec: 0, endSec: 5 }],
    "a faster shot": [{ op: "speed", index: 1, rate: 1.25 }], "a trim and a removal": [{ op: "trim_cut", index: 1, startSec: 0, endSec: 5 }, { op: "remove_cut", index: 3 }],
  } as Record<string, EditOp[]>)) {
    it(`${name} before it: the line, the graphic and the sound stay on their words`, () => {
      const e = fix(ops);
      expect(was).toBe("b3");
      expect(e.text[0].at).toBeLessThan(12);
      for (const t of [e.text[0].at, e.scenes![0].atSec!, e.audioMix!.clips[0].at]) expect(saidAt(e, t)).toBe(was);
    });
  }
  it("a line re-timed in the same answer lands on the words it was given, counted in the video as it was", () => {
    const e = fix([{ op: "trim_cut", index: 1, startSec: 0, endSec: 5 }, { op: "text_edit", index: 1, atSec: 15, endSec: 17 }]);
    expect(saidAt(e, e.text[0].at)).toBe("b6");
    expect(e.text[0].end - e.text[0].at).toBeCloseTo(2, 1);
  });
  it("leaves times alone when no cut changes", () => {
    const e = fix([{ op: "caption_style", position: "top" }]);
    expect([e.text[0].at, e.scenes![0].atSec, e.audioMix!.clips[0].at]).toEqual([12, 12, 12]);
  });
  it("what was only on a last shot that is gone goes with it, and the closing line stays to the end", () => {
    const c = cut(); c.text = [{ id: "t1", at: 20, end: 22, text: "On c two", role: "mid" }, { id: "t2", at: 24, end: 26, text: "Comment SOCIA", role: "cta" }] as never; c.scenes![0].atSec = 21;
    const e = applyOwnFixes(c, [{ op: "remove_cut", index: 3 }], clips).edl;
    expect(e.text.map((t) => t.text)).toEqual(["Comment SOCIA"]);
    expect(e.text[0].end).toBeCloseTo(18, 1);
    expect(e.scenes).toEqual([]);
  });
  it("never takes out most of the video, however it is listed", () => {
    const r = applyOwnFixes(cut(), inOrder([{ op: "remove_cut", index: 1 }, { op: "remove_cut", index: 2 }, { op: "caption_style", size: "l" }]), clips);
    expect(r.edl.segments).toHaveLength(3);
    expect(r.done.some((d) => d.startsWith("removed"))).toBe(false);
  });
  it("a shortened ending keeps the line and the graphic on it, up to the new end", () => {
    const c = cut(); c.text = [{ id: "t1", at: 24.5, end: 27, text: "Come and see us", role: "mid" }] as never; c.scenes![0].atSec = 25;
    const e = applyOwnFixes(c, [{ op: "trim_cut", index: 3, startSec: 0, endSec: 5 }], clips).edl;
    expect(e.text).toMatchObject([{ text: "Come and see us", at: 20.5, end: 23 }]);
    expect(e.scenes![0].atSec).toBe(21);
  });
  it("says when a line went with its shot, and keeps it when the shots had to stay", () => {
    const c = cut(); c.text[0] = { ...c.text[0], at: 20, end: 22 };
    expect(applyOwnFixes(c, [{ op: "remove_cut", index: 3 }], clips).done).toContain('took off "On b three" with its cut');
    const r = applyOwnFixes(c, inOrder([{ op: "remove_cut", index: 2 }, { op: "remove_cut", index: 3 }, { op: "text_remove", index: 1 }]), clips);
    expect([r.edl.segments.length, r.edl.text.length, r.done.length]).toEqual([3, 1, 0]);
  });
  it("two lines in a row on a shortened ending stay in a row", () => {
    const c = cut(); c.text = [{ id: "t1", at: 23, end: 24.5, text: "Come by", role: "mid" }, { id: "t2", at: 24.5, end: 27, text: "We open at noon", role: "mid" }] as never;
    const e = applyOwnFixes(c, [{ op: "trim_cut", index: 3, startSec: 0, endSec: 4 }], clips).edl;
    expect(e.text.map((t) => [t.at, t.end])).toEqual([[18, 19.5], [19.5, 22]]);
  });
  it("a line past the new end and the one after it stay in order, inside the video, not over each other", () => {
    for (let to = 2; to < 9; to += 0.25) {
      const c = cut(); c.text = [{ id: "t1", at: 21, end: 24, text: "Come by", role: "mid" }, { id: "t2", at: 24, end: 27, text: "We open at noon", role: "mid" }] as never;
      const [a, b] = applyOwnFixes(c, [{ op: "trim_cut", index: 3, startSec: 0, endSec: to }], clips).edl.text;
      expect(a.end, `to ${to}`).toBeLessThanOrEqual(b.at + 0.01);
      expect(b.end).toBeLessThanOrEqual(18 + to + 0.04); // a video ends on a whole frame
      expect(Math.min(a.end - a.at, b.end - b.at)).toBeGreaterThanOrEqual(0.99);
    }
  });
  it("a shot moved first takes its own line with it and leaves the others on theirs", () => {
    const c = cut(); c.text = [{ id: "t1", at: 2, end: 5, text: "Dough rests", role: "mid" }, { id: "t2", at: 11, end: 14, text: "Into the oven", role: "mid" }, { id: "t3", at: 20, end: 23, text: "Ready", role: "mid" }] as never;
    const e = applyOwnFixes(c, [{ op: "move_cut", index: 3, to: 1 }], clips).edl;
    expect(e.text.map((t) => [t.text, Math.round(t.at), Math.round(t.end)])).toEqual([["Dough rests", 11, 14], ["Into the oven", 20, 23], ["Ready", 2, 5]]);
  });
});
