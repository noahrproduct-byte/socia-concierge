// Research D1's checks (./checks-d1.ts): every evaluation line of every D1 entry has a rule; a line marked software
// is measured, the others are fixed with a reason; and each measured rule says "met" only with the data and "not met"
// on a deliberately wrong cut. The tools below copy the contract of ../techniqueChecks.ts's own (shots measurable
// first, then each need), which is what the integration step passes in.

import { describe, expect, it } from "vitest";
import { timeline } from "@/lib/studioClips/timeline";
import type { Edl, EdlSegment, EdlText } from "@/lib/studioClips/types";
import type { CheckSpec, Cut, Result, Rule } from "../techniqueChecks";
import { RESEARCH_D1 } from "../seed/research/d1";
import { d1Checks, type D1Tools } from "./checks-d1";

const FIXED = new Set<Rule>();
const MEASURED = new Map<Rule, CheckSpec>();
const ok = (n: number) => typeof n === "number" && Number.isFinite(n);
const nope = (why: string): Result => ({ status: "not_checkable", why });
const met = (why: string, measured?: string, expected?: string): Result => ({ status: "met", why, ...(measured ? { measured } : {}), ...(expected ? { expected } : {}) });
const notMet = (why: string, measured?: string, expected?: string): Result => ({ status: "not_met", why, ...(measured ? { measured } : {}), ...(expected ? { expected } : {}) });
const nc = (why: string): Rule => { const r: Rule = () => nope(why); FIXED.add(r); return r; };
const measure = (spec: CheckSpec, rule: Rule): Rule => {
  const r: Rule = (c) => {
    if (!c.edl.segments?.length) return nope("no shots");
    if (c.edl.segments.some((s) => !ok(s.in) || !ok(s.out) || s.out - s.in <= 0)) return nope("unmeasurable shots");
    for (const n of spec.needs ?? []) {
      const lines = c.edl.text.filter((t) => t.text.trim());
      if (n === "text" && !lines.length) return nope("no text");
      if ((n === "text" || n === "textValid") && lines.some((t) => !ok(t.at) || !ok(t.end) || t.end - t.at <= 0)) return nope("bad text");
      if (n === "joins" && c.edl.segments.length < 2) return nope("one shot");
    }
    return rule(c);
  };
  MEASURED.set(r, spec);
  return r;
};
const tools: D1Tools = {
  measure, nc, nope, met, notMet,
  judge: (yes, why, measured, expected) => (yes ? met(why, measured, expected) : notMet(why, measured, expected)),
  PICTURE: nc("picture"), SOUND: nc("sound"), MEANING: nc("meaning"),
};
const CHECKS = d1Checks(tools);

const seg = (id: string, clipId: string, a: number, b: number, extra: Partial<EdlSegment> = {}): EdlSegment => ({ id, clipId, in: a, out: b, role: "body", note: "", ...extra });
const line = (text: string, at: number, end: number): EdlText => ({ id: `t${at}`, text, at, end, role: "opening" });
const edl = (segments: EdlSegment[], text: EdlText[] = [], extra: Partial<Edl> = {}): Edl => ({ version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 7, max: 60 }, segments, text, captions: null, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [], ...extra });
/** Shots of the given lengths, each from its own clip, hard cuts; `payoff` marks one by index. */
const shots = (lens: number[], payoff?: number, extra: (i: number) => Partial<EdlSegment> = () => ({})) =>
  lens.map((l, i) => seg(`s${i + 1}`, `c${i + 1}`, 0, l, { ...(i === payoff ? { purpose: "payoff" as const } : {}), ...extra(i) }));
const cutOf = (e: Edl): Cut => ({ edl: e, clips: null, beat: null, pacing: () => { throw new Error("not used"); }, check: () => { throw new Error("not used"); }, durationSec: () => timeline(e).durationSec });
const run = (id: string, l: string, e: Edl) => {
  const r = CHECKS[id]?.[l];
  if (!r) throw new Error(`no rule for ${id}: ${l}`);
  return r(cutOf(e)).status;
};

describe("research D1 checks cover the entries exactly", () => {
  const entries = RESEARCH_D1.map((s) => s.technique);

  it("every evaluation line has a rule, and nothing else is keyed", () => {
    for (const t of entries) for (const l of t.evaluation ?? []) expect(CHECKS[t.id]?.[l], `${t.id}: "${l}"`).toBeTruthy();
    for (const [id, lines] of Object.entries(CHECKS)) {
      const t = entries.find((x) => x.id === id);
      expect(t, id).toBeTruthy();
      for (const l of Object.keys(lines)) expect(t!.evaluation, `${id}: "${l}"`).toContain(l);
    }
  });

  it("a line marked software is measured; one marked audiovisual or human is fixed with a reason", () => {
    for (const t of entries) {
      (t.evaluation ?? []).forEach((l, i) => {
        const rule = CHECKS[t.id][l];
        if (t.evaluationBasis![i] === "software") expect(MEASURED.has(rule), `${t.id}: "${l}"`).toBe(true);
        else {
          expect(FIXED.has(rule), `${t.id}: "${l}"`).toBe(true);
          expect(rule({} as Cut).status).toBe("not_checkable");
        }
      });
    }
  });
});

describe("each measured rule: met only with the data, not met on a wrong cut", () => {
  it("the payoff in the last two shots", () => {
    const L = "The shot marked as the payoff is one of the last two shots";
    expect(run("setup-and-payoff-shape", L, edl(shots([2, 2, 2, 3], 3)))).toBe("met");
    expect(run("setup-and-payoff-shape", L, edl(shots([2, 2, 2, 3], 0)))).toBe("not_met");
    expect(run("setup-and-payoff-shape", L, edl(shots([2, 2, 2, 3])))).toBe("not_checkable");
    expect(run("setup-and-payoff-shape", L, edl(shots([3], 0)))).toBe("not_checkable");
  });

  it("the payoff not among the first two shots", () => {
    const L = "The shot marked as the payoff is not among the first two shots";
    expect(run("delayed-reveal-with-clues", L, edl(shots([2, 2, 2, 3], 3)))).toBe("met");
    expect(run("delayed-reveal-with-clues", L, edl(shots([2, 2, 2, 3], 1)))).toBe("not_met");
    expect(run("delayed-reveal-with-clues", L, edl(shots([2, 2, 2, 3])))).toBe("not_checkable");
  });

  it("the payoff in the last third", () => {
    const L = "The shot marked as the payoff starts in the last third of the cut";
    expect(run("payoff-placement", L, edl(shots([2, 2, 2, 2, 2, 2], 4)))).toBe("met");
    expect(run("payoff-placement", L, edl(shots([2, 2, 2, 2, 2, 2], 2)))).toBe("not_met");
    expect(run("payoff-placement", L, edl(shots([2, 2, 2, 2, 2, 2])))).toBe("not_checkable");
  });

  it("the run-up shorter than the opening, and the payoff held", () => {
    const A = "The two shots before the shot marked as the payoff are shorter on average than the first two shots";
    const B = "The shot marked as the payoff runs longer than the shot just before it";
    expect(run("speed-up-toward-the-climax", A, edl(shots([3, 3, 2, 1, 1, 4], 5)))).toBe("met");
    expect(run("speed-up-toward-the-climax", A, edl(shots([1, 1, 2, 3, 3, 4], 5)))).toBe("not_met");
    expect(run("speed-up-toward-the-climax", A, edl(shots([3, 1, 4], 2)))).toBe("not_checkable");
    expect(run("speed-up-toward-the-climax", B, edl(shots([3, 1, 4], 2)))).toBe("met");
    expect(run("speed-up-toward-the-climax", B, edl(shots([3, 4, 1], 2)))).toBe("not_met");
    expect(run("speed-up-toward-the-climax", B, edl(shots([3, 4, 1], 0)))).toBe("not_checkable");
    expect(run("fast-then-hold", A, edl(shots([3, 3, 2, 1, 1, 4], 5)))).toBe("met");
  });

  it("an L-cut", () => {
    const L = "At least one shot's voice runs on over the start of the next shot (an L-cut)";
    expect(run("l-cut-for-a-spoken-line", L, edl(shots([3, 3], undefined, (i) => (i === 0 ? { voiceTail: 0.6 } : {}))))).toBe("met");
    expect(run("l-cut-for-a-spoken-line", L, edl(shots([3, 3])))).toBe("not_met");
    // A tail on the last shot carries over nothing.
    expect(run("l-cut-carries-feeling-over", L, edl(shots([3, 3], undefined, (i) => (i === 1 ? { voiceTail: 0.6 } : {}))))).toBe("not_met");
    expect(run("l-cut-carries-feeling-over", L, edl(shots([3])))).toBe("not_checkable");
  });

  it("hard cuts around the payoff", () => {
    const L = "The joins into and out of the shot marked as the payoff are hard cuts";
    expect(run("restrained-transitions-for-feeling", L, edl(shots([2, 4, 2], 1)))).toBe("met");
    expect(run("restrained-transitions-for-feeling", L, edl(shots([2, 4, 2], 1, (i) => (i === 2 ? { transition: "whip" } : {}))))).toBe("not_met");
    expect(run("restrained-transitions-for-feeling", L, edl(shots([2, 4, 2])))).toBe("not_checkable");
  });

  it("a text line within 3 s, and gone before the payoff", () => {
    const A = "A text line is on screen within the first 3 s";
    const B = "The first text line is gone before the shot marked as the payoff starts";
    expect(run("text-states-the-proposition", A, edl(shots([3, 3, 3], 2), [line("What you get", 0.2, 2.5)]))).toBe("met");
    expect(run("text-states-the-proposition", A, edl(shots([3, 3, 3], 2), [line("What you get", 4, 6)]))).toBe("not_met");
    expect(run("hook-opening-promise-and-proof", A, edl(shots([3, 3, 3])))).toBe("not_checkable");
    expect(run("text-states-the-proposition", B, edl(shots([3, 3, 3], 2), [line("What you get", 0.2, 2.5)]))).toBe("met");
    expect(run("text-states-the-proposition", B, edl(shots([3, 3, 3], 2), [line("What you get", 0.2, 8)]))).toBe("not_met");
    expect(run("text-states-the-proposition", B, edl(shots([3, 3, 3]), [line("What you get", 0.2, 2.5)]))).toBe("not_checkable");
  });

  it("shot lengths not all the same", () => {
    const L = "Shot lengths are not all the same";
    expect(run("vary-shot-length", L, edl(shots([1, 3, 2])))).toBe("met");
    expect(run("vary-shot-length", L, edl(shots([2, 2, 2])))).toBe("not_met");
    expect(run("vary-shot-length", L, edl(shots([2, 3])))).toBe("not_checkable");
  });

  it("jump cuts covered by B-roll or a change of framing", () => {
    const L = "Each jump cut (two pieces of one clip joined by a hard cut) is covered by B-roll over the join or a change of framing";
    const take = [seg("s1", "a", 0, 3), seg("s2", "a", 5, 8)];
    expect(run("cover-a-jump-with-a-cutaway", L, edl(take, [], { broll: [{ id: "b1", clipId: "x", in: 0, out: 2, at: 2 }] }))).toBe("met");
    expect(run("cover-a-jump-with-a-cutaway", L, edl([take[0], { ...take[1], frame: { zoom: 1.08, x: 0.5, y: 0.45 } }]))).toBe("met");
    expect(run("cover-a-jump-with-a-cutaway", L, edl(take))).toBe("not_met");
    expect(run("cover-a-jump-with-a-cutaway", L, edl(take, [], { broll: [{ id: "b1", clipId: "x", in: 0, out: 1, at: 5 }] }))).toBe("not_met");
    expect(run("talking-head-covered", L, edl(shots([3, 3])))).toBe("not_checkable");
  });
});
