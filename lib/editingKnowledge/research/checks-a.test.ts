// The two measured checks of research workstream A (./checks-a.ts), on fixture cuts: "met" only with the data the
// line is about, "not met" on a deliberately wrong cut, "not checkable" when the cut cannot settle it. The tools are
// a small stand-in with ../techniqueChecks.ts's rule for measured lines (shots that can be measured, and two shots
// for a line about joins); the integration step passes the real ones.

import { describe, expect, it } from "vitest";
import type { Edl, EdlSegment, BrollItem } from "@/lib/studioClips/types";
import type { CheckSpec, Cut, Result, Rule } from "../techniqueChecks";
import { researchChecksA } from "./checks-a";

const nope = (why: string): Result => ({ status: "not_checkable", why });
const measure = (spec: CheckSpec, rule: Rule): Rule => (c) => {
  if (!c.edl.segments.length) return nope("no shots");
  if (c.edl.segments.some((s) => !(s.out - s.in > 0))) return nope("a shot runs no time");
  if (spec.needs?.includes("joins") && c.edl.segments.length < 2) return nope("one shot");
  return rule(c);
};
const checks = researchChecksA({
  measure,
  nc: (why) => () => nope(why),
  nope,
  judge: (yes, why, measured, expected) => ({ status: yes ? "met" : "not_met", why, measured, expected }),
  PICTURE: () => nope("picture"),
  SOUND: () => nope("sound"),
});

const seg = (id: string, clipId: string, a: number, b: number, extra: Partial<EdlSegment> = {}): EdlSegment => ({ id, clipId, in: a, out: b, role: "body", note: "", ...extra });
const edl = (segments: EdlSegment[], broll: BrollItem[] = []): Edl => ({ version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 7, max: 60 }, segments, text: [], captions: null, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [], ...(broll.length ? { broll } : {}) });
const cut = (e: Edl): Cut => ({ edl: e, clips: null, beat: null, pacing: () => { throw new Error("not used"); }, check: () => { throw new Error("not used"); }, durationSec: () => e.segments.reduce((n, s) => n + s.out - s.in, 0) });

const ONCE = checks["duplicate-moments-play-once"]["No stretch of one clip's footage plays twice in the cut, as a shot or as B-roll"];
const VIEW = checks["cut-to-a-different-angle-or-size"]["Where two pieces of one clip meet, the framing changes or B-roll covers the join"];

describe("No stretch of one clip's footage plays twice", () => {
  it("is met when every stretch is different footage", () => {
    expect(ONCE(cut(edl([seg("1", "a", 0, 2), seg("2", "a", 2, 4), seg("3", "b", 0, 2)]))).status).toBe("met");
  });
  it("is not met when two shots play the same stretch", () => {
    const r = ONCE(cut(edl([seg("1", "a", 0, 2), seg("2", "b", 0, 2), seg("3", "a", 1, 3)])));
    expect(r.status).toBe("not_met");
    expect(r.why).toContain("shot 1 and shot 3");
  });
  it("is not met when B-roll replays a shot's footage", () => {
    const r = ONCE(cut(edl([seg("1", "a", 0, 3), seg("2", "b", 0, 3)], [{ id: "x", clipId: "a", in: 1, out: 2, at: 4 }])));
    expect(r.status).toBe("not_met");
    expect(r.why).toContain("B-roll 1");
  });
  it("lets stretches that only touch (a frame or less) pass", () => {
    expect(ONCE(cut(edl([seg("1", "a", 0, 2), seg("2", "a", 1.98, 4)]))).status).toBe("met");
  });
  it("is not checkable with one stretch, with no shots, or with a shot that runs no time", () => {
    expect(ONCE(cut(edl([seg("1", "a", 0, 2)]))).status).toBe("not_checkable");
    expect(ONCE(cut(edl([]))).status).toBe("not_checkable");
    expect(ONCE(cut(edl([seg("1", "a", 0, 2), seg("2", "a", 3, 3)]))).status).toBe("not_checkable");
  });
});

describe("Where two pieces of one clip meet, the framing changes or B-roll covers the join", () => {
  const closer = { frame: { zoom: 1.08, x: 0.5, y: 0.45 } };
  it("is met when the second piece is framed differently", () => {
    expect(VIEW(cut(edl([seg("1", "a", 0, 2), seg("2", "a", 3, 5, closer)]))).status).toBe("met");
  });
  it("is met when B-roll covers the join (the join is at 2 s on the cut)", () => {
    expect(VIEW(cut(edl([seg("1", "a", 0, 2), seg("2", "a", 3, 5)], [{ id: "x", clipId: "b", in: 0, out: 1, at: 1.5 }]))).status).toBe("met");
  });
  it("is not met when two pieces of one clip meet at the same framing with nothing over the join", () => {
    const r = VIEW(cut(edl([seg("1", "a", 0, 2), seg("2", "a", 3, 5)], [{ id: "x", clipId: "b", in: 0, out: 1, at: 3 }])));
    expect(r.status).toBe("not_met");
    expect(r.why).toContain("Shot 2 follows shot 1");
  });
  it("is not met when a dissolve tries to hide the jump", () => {
    expect(VIEW(cut(edl([seg("1", "a", 0, 2), seg("2", "a", 3, 5, { transition: "fade" })]))).status).toBe("not_met");
  });
  it("is not checkable when no two pieces of one clip meet, or with one shot", () => {
    expect(VIEW(cut(edl([seg("1", "a", 0, 2), seg("2", "b", 0, 2)]))).status).toBe("not_checkable");
    expect(VIEW(cut(edl([seg("1", "a", 0, 2)]))).status).toBe("not_checkable");
  });
});
