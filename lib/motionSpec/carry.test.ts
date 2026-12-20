import { describe, expect, it } from "vitest";
import type { EdlScene } from "@/lib/studioClips/scenes";
import type { Edl, EdlSegment } from "@/lib/studioClips/types";
import { carriedDesigns, keepDesigns, sameFootage } from "./carry";
import { asMakeSave, motionDue, runOf } from "./run";

const seg = (id: string, a: number, b: number, clipId = "a"): EdlSegment => ({ id, clipId, in: a, out: b, role: "body", note: "" });
const design = (id: string, atSec: number, dur = 2): EdlScene => ({ id, kind: "line", text: id, atSec, dur, motion: { v: 1, why: id } }) as unknown as EdlScene;
const cut = (segments: EdlSegment[], scenes: EdlScene[] = []): Edl => ({ version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 5, max: 30 }, segments, text: [], scenes, captions: null, enhance: [], audio: [], notes: [] }) as unknown as Edl;

describe("a paid-for design stays with its footage", () => {
  const was = cut([seg("s1", 0, 4), seg("s2", 10, 16)], [design("one", 1), design("two", 6)]);
  it("moves with it when an earlier shot gets shorter", () => {
    const now = cut([seg("s1", 0, 3.5), seg("s2", 10, 16)]);
    expect(carriedDesigns(was, now).map((s) => [s.id, Math.round(s.atSec! * 10) / 10])).toEqual([["one", 1], ["two", 5.5]]);
  });
  it("goes when its footage is gone, cut into or covered differently", () => {
    expect(carriedDesigns(was, cut([seg("s1", 0, 4)])).map((s) => s.id)).toEqual(["one"]);
    expect(carriedDesigns(was, cut([seg("s1", 0, 2), seg("s2", 10, 16)])).map((s) => s.id)).toEqual(["two"]);
    const covered = { ...was, covers: [{ id: "c", clipId: "a", start: 11, end: 15, why: "x" }] } as unknown as Edl;
    expect(sameFootage(was, 6, covered, 6, 2)).toBe(false);
  });
  it("is the stored design, never the one sent, and only where the cut still has it", () => {
    const now = cut([seg("s1", 0, 3.5), seg("s2", 10, 16)]), carried = carriedDesigns(was, now);
    const bare = (s: EdlScene): EdlScene => { const { motion: _m, ...r } = s; void _m; return r as EdlScene; };
    const sent = [{ ...design("two", 5.5), motion: { v: 1, why: "forged" } } as unknown as EdlScene];
    const r = keepDesigns(sent, sent.map(bare), carried)!;
    expect(r).toHaveLength(1);
    expect((r[0].motion as unknown as { why: string }).why).toBe("two");
    expect(keepDesigns([bare(sent[0])], [bare(sent[0])], carried)![0].motion).toBeUndefined();
    expect(keepDesigns([{ ...sent[0], atSec: 2 }], [bare({ ...sent[0], atSec: 2 })], carried)![0].motion).toBeUndefined();
  });
});

describe("a video made with no graphics", () => {
  const made = (state: "skipped" | "done") => ({ ...cut([seg("s1", 0, 4)]), motionRun: { state, at: new Date(0).toISOString() } }) as Edl;
  it("is not designed when it is opened", () => { expect(motionDue(asMakeSave(made("skipped")))).toBeNull(); expect(runOf(made("skipped"))?.state).toBe("skipped"); });
});
