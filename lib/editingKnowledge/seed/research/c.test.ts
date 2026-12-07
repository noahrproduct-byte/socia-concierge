// Research workstream C's entries (./c.ts) and checks (../../research/checks-c.ts): every entry is valid against the
// technique schema, staged, sourced and no stronger than the capability map allows; its links and combinations hold
// against the seed; every evaluation line has a check or a reason; each measured check is "met" only with the data
// and "not met" on a deliberately wrong cut.

import { describe, expect, it } from "vitest";
import type { ClipForEdl } from "@/lib/studioClips/edl";
import type { Edl, EdlSegment, EdlText } from "@/lib/studioClips/types";
import { minReadSec } from "@/lib/studioClips/pacing";
import { TECHNIQUE_CATEGORIES, techniqueInput } from "../../types";
import { combinationIssues } from "../../combinations";
import { deriveSupport, isCapabilityId, supportClaimIssue } from "../../capabilities";
import type { CheckSpec, Cut, Result, Rule } from "../../techniqueChecks";
import { SEED_TECHNIQUES } from "../techniques";
import { HELD_BACK } from "../heldBack";
import { BOOK, RESEARCH_C, REVIEWED_RESEARCH_C } from "./c";
import { researchCChecks, type CheckTools } from "../../research/checks-c";

const mine = RESEARCH_C.map((s) => s.technique);
const seed = SEED_TECHNIQUES.map((s) => s.technique);
const held = HELD_BACK.map((s) => s.technique);
const ids = new Set(mine.map((t) => t.id));
const seedIds = new Set(seed.map((t) => t.id));
const T = (id: string) => mine.find((t) => t.id === id)!;

describe("research C entries", () => {
  it("every entry parses against the technique input schema", () => {
    for (const t of mine) {
      const r = techniqueInput.safeParse(t);
      expect(r.success ? "" : `${t.id}: ${r.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`).toBe("");
    }
  });

  it("ids are unique and collide with nothing in the seed or the held-back list", () => {
    expect(ids.size).toBe(mine.length);
    for (const t of [...seed, ...held]) expect(ids.has(t.id), t.id).toBe(false);
  });

  it("every technique is staged with a seed version of 1; a combination carries no reach of its own", () => {
    for (const s of RESEARCH_C) {
      expect(s.seedVersion).toBe(1);
      expect(s.technique.reviewedAt).toBe(REVIEWED_RESEARCH_C);
      expect(s.technique.reach, s.technique.id).toBe(s.technique.combination ? undefined : "staged");
    }
  });

  it("counts by category: 52 techniques and 7 combinations", () => {
    const by = (list: typeof mine) => list.reduce<Record<string, number>>((a, t) => ({ ...a, [t.category]: (a[t.category] ?? 0) + 1 }), {});
    expect(by(mine.filter((t) => !t.combination))).toEqual({ animation: 13, transitions: 3, timeline: 3, fundamentals: 4, typography: 8, captions: 11, composition: 9 });
    expect(by(mine.filter((t) => t.combination))).toEqual({ animation: 2, transitions: 1, typography: 2, captions: 1, composition: 1 });
  });

  it("categories are valid", () => {
    for (const t of mine) expect(TECHNIQUE_CATEGORIES).toContain(t.category);
  });

  it("every source of a technique has an address or is a marked book; a combination cites the research's synthesis", () => {
    for (const t of mine) {
      for (const e of t.evidence) {
        expect(e.ref?.trim(), `${t.id}: ${e.source}`).toBeTruthy();
        if (t.combination) {
          expect(e.source).toBe("SOCIA's synthesis of its sourced members");
          expect(e.ref).toMatch(/^docs\/plans\/phase-4-research\/research-C2?\.md section \d, combination \d$/);
        } else if (e.url) {
          expect(e.url).toMatch(/^https:\/\//);
          expect(e.ref).toBe(e.url);
        } else {
          expect(e.source, `${t.id}: a source without an address must be a marked book`).toBe(BOOK);
        }
      }
      expect(t.isSynthetic ?? false).toBe(false);
    }
  });

  it("names only capabilities in the map, and no stated support exceeds deriveSupport", () => {
    for (const t of mine) {
      for (const c of t.capabilities ?? []) expect(isCapabilityId(c), `${t.id}: ${c}`).toBe(true);
      if (!t.combination) expect(t.support, t.id).toBeTruthy();
      if (t.support) expect(supportClaimIssue(t, t.support.level), t.id).toBeNull();
    }
    // Where the map would allow more than the research found, the entry states less (examples).
    expect([deriveSupport(T("one-thing-moves-at-a-time")).level, T("one-thing-moves-at-a-time").support!.level]).toEqual(["fully_executable", "partially_executable"]);
    expect([deriveSupport(T("anchor-overlays-to-their-shot")).level, T("anchor-overlays-to-their-shot").support!.level]).toEqual(["not_supported", "not_supported"]);
  });

  it("is situational: every entry says when not to use it, and has one basis per evaluation line", () => {
    for (const t of mine) {
      expect(t.useCases.length, t.id).toBeGreaterThan(0);
      expect(t.avoidCases.length, t.id).toBeGreaterThan(0);
      expect(t.evaluation?.length, t.id).toBeGreaterThan(0);
      expect(t.evaluationBasis?.length, t.id).toBe(t.evaluation?.length);
    }
  });

  it("related and conflicting ids exist in the seed or this file; conflicts stay inside this file and are mutual", () => {
    for (const t of mine) {
      for (const r of [...(t.related ?? []), ...(t.conflicts ?? [])]) {
        expect(ids.has(r) || seedIds.has(r), `${t.id} -> ${r}`).toBe(true);
        expect(r).not.toBe(t.id);
      }
      for (const c of t.conflicts ?? []) {
        // A seed entry cannot list one of these back without editing the seed, so a conflict names only an entry here.
        expect(ids.has(c), `${t.id} conflicts with ${c}, which is not in this file`).toBe(true);
        expect(T(c).conflicts ?? [], `${c} should list ${t.id}`).toContain(t.id);
      }
    }
  });

  it("combinationIssues over the seed and these entries reports nothing", () => {
    expect(combinationIssues([...seed, ...mine])).toEqual([]);
    // Every member of a combination here is in the seed (not an editor rule, which retrieval never makes eligible) or here.
    for (const t of mine.filter((x) => x.combination)) {
      for (const m of t.combination!.members) {
        const member = mine.find((x) => x.id === m.id) ?? seed.find((x) => x.id === m.id);
        expect(member, `${t.id}: ${m.id}`).toBeTruthy();
        expect(member!.reach, `${t.id}: ${m.id}`).not.toBe("editor_rule");
      }
    }
  });

  it("records the editor's reading time as standing, and the arithmetic behind the contested figure holds", () => {
    const r = T("reading-rate-budget");
    expect(r.description).toContain("The editor's own rule stands");
    expect(r.related).toContain("text-time-to-read");
    // With the 0.8 s base, the editor's floor gives at least characters / 20 s up to 80 characters (Netflix's adult
    // ceiling of 20 characters a second); above 80 only the 4 s cap is faster.
    for (let c = 1; c <= 80; c++) expect(minReadSec("x".repeat(c)), String(c)).toBeGreaterThanOrEqual(c / 20 - 1e-9);
    for (const c of [81, 100, 160]) expect(minReadSec("x".repeat(c))).toBeLessThan(c / 20);
  });
});

// ---------------------------------------------------------------------------
// The checks
// ---------------------------------------------------------------------------

/** Stand-ins for ../../techniqueChecks.ts's tools, with the same gate: a measured rule first needs measurable shots
 * and what its spec needs, or it is not checkable. The integration step passes the real ones. */
const FIXED = new WeakSet<Rule>();
const nope = (why: string): Result => ({ status: "not_checkable", why });
const tools: CheckTools = {
  measure: (spec: CheckSpec, rule: Rule): Rule => (c) => {
    if (!c.edl.segments.length || c.edl.segments.some((s) => !(s.out > s.in))) return nope("shots");
    for (const n of spec.needs ?? []) {
      if (n === "joins" && c.edl.segments.length < 2) return nope("joins");
      if (n === "text" && !c.edl.text.some((x) => x.text.trim())) return nope("text");
      if (n === "clips" && (!c.clips?.length || c.edl.segments.some((s) => !c.clips!.some((x) => x.id === s.clipId)))) return nope("clips");
    }
    return rule(c);
  },
  nc: (why) => { const r: Rule = () => nope(why); FIXED.add(r); return r; },
  nope,
  met: (why, measured, expected) => ({ status: "met", why, measured, expected }),
  notMet: (why, measured, expected) => ({ status: "not_met", why, measured, expected }),
  judge: (yes, why, measured, expected) => ({ status: yes ? "met" : "not_met", why, measured, expected }),
  PICTURE: (() => { const r: Rule = () => nope("picture"); FIXED.add(r); return r; })(),
  SOUND: (() => { const r: Rule = () => nope("sound"); FIXED.add(r); return r; })(),
  MEANING: (() => { const r: Rule = () => nope("meaning"); FIXED.add(r); return r; })(),
  NOT_A_CUT: (() => { const r: Rule = () => nope("not a cut"); FIXED.add(r); return r; })(),
};
const CHECKS = researchCChecks(tools);

const seg = (id: string, a: number, b: number, extra: Partial<EdlSegment> = {}): EdlSegment => ({ id, clipId: "a", in: a, out: b, role: "body", note: "", ...extra });
const line = (id: string, text: string, at: number, end: number, extra: Partial<EdlText> = {}): EdlText => ({ id, text, at, end, role: "mid", ...extra });
const edl = (segments: EdlSegment[], text: EdlText[] = [], extra: Partial<Edl> = {}): Edl => ({ version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 7, max: 60 }, segments, text, captions: null, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [], ...extra });
const cut = (e: Edl, clips: ClipForEdl[] | null = null): Cut => ({ edl: e, clips, beat: null, pacing: () => { throw new Error("not used"); }, check: () => { throw new Error("not used"); }, durationSec: () => 0 });
const clip = (words: { text: string; startMs: number; endMs: number; confidence: number }[] | null): ClipForEdl => ({ id: "a", position: 0, durationSec: 60, words, silences: null, medianLuma: 0.5, warmth: 0, brightness: "ok", contrastLevel: "ok", rmsDb: -20, audioLevel: "ok", hasSpeech: Boolean(words?.length) });
const run = (id: string, l: string, c: Cut) => CHECKS[id][l](c).status;
/** n shots of `len` s, hard cuts, each from its own place in clip "a". */
const shots = (n: number, len: number, extra: (i: number) => Partial<EdlSegment> = () => ({})) => Array.from({ length: n }, (_, i) => seg(`s${i + 1}`, i * 5, i * 5 + len, extra(i)));

describe("research C checks", () => {
  it("every evaluation line of every entry has a check or a reason, and nothing else is keyed", () => {
    for (const t of mine) {
      const keyed = CHECKS[t.id];
      expect(keyed, t.id).toBeTruthy();
      expect(Object.keys(keyed).sort(), t.id).toEqual([...(t.evaluation ?? [])].sort());
    }
    for (const id of Object.keys(CHECKS)) expect(ids.has(id), id).toBe(true);
  });

  it("a line marked software is the only kind that can be measured; audiovisual and human lines are fixed reasons", () => {
    for (const t of mine) (t.evaluation ?? []).forEach((l, i) => {
      if (t.evaluationBasis![i] !== "software") expect(FIXED.has(CHECKS[t.id][l]), `${t.id}: ${l}`).toBe(true);
    });
  });

  it("no slow zoom is linear: met only with a moving zoom that eases", () => {
    const L = "No slow zoom on a shot moves at a constant speed";
    const z = (ease: "inOut" | "linear" | "out") => ({ motion: { zoom: { from: 1, to: 1.2, x: 0.5, y: 0.5, ease } } });
    expect(run("ease-never-linear", L, cut(edl(shots(2, 2, () => z("out")))))).toBe("met");
    expect(run("ease-never-linear", L, cut(edl(shots(2, 2, (i) => z(i ? "linear" : "inOut")))))).toBe("not_met");
    expect(run("ease-never-linear", L, cut(edl(shots(2, 2))))).toBe("not_checkable");
    // A zoom that does not change scale is not a move.
    expect(run("ease-never-linear", L, cut(edl(shots(1, 2, () => ({ motion: { zoom: { from: 1.1, to: 1.1, x: 0.5, y: 0.5, ease: "linear" } } })))))).toBe("not_checkable");
  });

  it("speed changes ramp: met only with a ramp over 0 s", () => {
    const L = "Every speed change on a shot ramps in and out over more than 0 s";
    expect(run("speed-ramp-eased-not-stepped", L, cut(edl(shots(2, 2, () => ({ motion: { speed: { rate: 0.5, rampSec: 0.3 } } })))))).toBe("met");
    expect(run("speed-ramp-eased-not-stepped", L, cut(edl(shots(2, 2, (i) => ({ motion: { speed: { rate: 0.5, rampSec: i ? 0 : 0.3 } } })))))).toBe("not_met");
    expect(run("speed-ramp-eased-not-stepped", L, cut(edl(shots(2, 2))))).toBe("not_checkable");
  });

  it("sustained motion: met only when every moving shot is 5 s or less", () => {
    const L = "No shot carries a slow zoom or handheld shake for more than 5 s";
    const zoom = { motion: { zoom: { from: 1, to: 1.1, x: 0.5, y: 0.5, ease: "inOut" as const } } };
    expect(run("limit-large-and-sustained-motion", L, cut(edl(shots(2, 4, () => zoom))))).toBe("met");
    expect(run("limit-large-and-sustained-motion", L, cut(edl([seg("s1", 0, 7, zoom)])))).toBe("not_met");
    expect(run("limit-large-and-sustained-motion", L, cut(edl([seg("s1", 0, 7, { motion: { shake: 0.4 } })])))).toBe("not_met");
    expect(run("limit-large-and-sustained-motion", L, cut(edl([seg("s1", 0, 7)])))).toBe("not_checkable");
    expect(run("motion-that-settles", L, cut(edl([seg("s1", 0, 7, zoom)])))).toBe("not_met");
  });

  it("flash rate: met at three flashes in a second, not met at four, not checkable with none", () => {
    const L = "No more than three flash joins fall within any one second";
    const flashes = (n: number, len: number) => edl(shots(n + 1, len, (i) => (i ? { transition: "flash" as const } : {})));
    expect(run("flash-rate-limit", L, cut(flashes(3, 0.3)))).toBe("met");
    expect(run("flash-rate-limit", L, cut(flashes(4, 0.25)))).toBe("not_met");
    expect(run("flash-rate-limit", L, cut(flashes(6, 0.5)))).toBe("met");
    expect(run("flash-rate-limit", L, cut(edl(shots(4, 0.25))))).toBe("not_checkable");
    expect(run("join-with-meaning", L, cut(flashes(4, 0.25)))).toBe("not_met");
  });

  it("transition kinds: met at two kinds besides the cut, not met at three, not checkable with only cuts", () => {
    const L = "The video uses at most two kinds of transition besides the cut";
    const kinds = ["fade", "whip", "slide"] as const;
    expect(run("transition-chosen-for-meaning", L, cut(edl(shots(4, 2, (i) => (i ? { transition: kinds[(i - 1) % 2] } : {})))))).toBe("met");
    expect(run("transition-chosen-for-meaning", L, cut(edl(shots(4, 2, (i) => (i ? { transition: kinds[i - 1] } : {})))))).toBe("not_met");
    expect(run("transition-chosen-for-meaning", L, cut(edl(shots(4, 2))))).toBe("not_checkable");
  });

  it("text lines on screen together: different presets and slots, or not met; not checkable when none overlap", () => {
    const P = "Two text lines on screen at the same time use different presets";
    const S = "No two text lines on screen at the same time sit in the same slot";
    const good = [line("t1", "Big line", 0, 3, { presetId: "hook_title", slot: "top" }), line("t2", "small detail", 1, 3, { presetId: "lower_third", slot: "bottom" })];
    const bad = [line("t1", "Big line", 0, 3, { presetId: "lower_third", slot: "top" }), line("t2", "small detail", 1, 3, { presetId: "lower_third", slot: "top" })];
    const apart = [line("t1", "One", 0, 1), line("t2", "Two", 2, 3)];
    expect(run("two-level-text-hierarchy", P, cut(edl(shots(2, 2), good)))).toBe("met");
    expect(run("two-level-text-hierarchy", P, cut(edl(shots(2, 2), bad)))).toBe("not_met");
    expect(run("two-level-text-hierarchy", P, cut(edl(shots(2, 2), apart)))).toBe("not_checkable");
    expect(run("one-focal-point-per-moment", S, cut(edl(shots(2, 2), good)))).toBe("met");
    expect(run("one-focal-point-per-moment", S, cut(edl(shots(2, 2), bad)))).toBe("not_met");
    expect(run("one-focal-point-per-moment", S, cut(edl(shots(2, 2), apart)))).toBe("not_checkable");
    expect(run("readable-text-stack", S, cut(edl(shots(2, 2), bad)))).toBe("not_met");
  });

  it("line length: met at 80 characters, not met above, not checkable with no text", () => {
    const L = "No text line is longer than 80 characters";
    expect(run("open-leading-and-no-justification", L, cut(edl(shots(1, 3), [line("t1", "x".repeat(80), 0, 3)])))).toBe("met");
    expect(run("open-leading-and-no-justification", L, cut(edl(shots(1, 3), [line("t1", "x".repeat(81), 0, 3)])))).toBe("not_met");
    expect(run("open-leading-and-no-justification", L, cut(edl(shots(1, 3))))).toBe("not_checkable");
  });

  it("captions on where someone is heard: met with captions, not met without, not checkable with no speech, no clips or captions switched off", () => {
    const L = "In a cut where someone is heard, captions are on";
    const spoken = [clip([{ text: "hello", startMs: 500, endMs: 900, confidence: 1 }])];
    const on = { captions: { source: "transcript" as const } };
    expect(run("captions-present-in-sync-and-complete", L, cut(edl(shots(1, 3), [], on), spoken))).toBe("met");
    expect(run("captions-present-in-sync-and-complete", L, cut(edl(shots(1, 3)), spoken))).toBe("not_met");
    expect(run("captions-present-in-sync-and-complete", L, cut(edl(shots(1, 3)), [clip([])]))).toBe("not_checkable");
    expect(run("captions-present-in-sync-and-complete", L, cut(edl(shots(1, 3))))).toBe("not_checkable");
    expect(run("captions-present-in-sync-and-complete", L, cut(edl(shots(1, 3), [], { captionsOff: true }), spoken))).toBe("not_checkable");
    expect(run("sound-off-caption-stack", L, cut(edl(shots(1, 3)), spoken))).toBe("not_met");
  });

  it("no measured line is met on an empty cut", () => {
    for (const t of mine) for (const l of t.evaluation ?? []) expect(CHECKS[t.id][l](cut(edl([]))).status, `${t.id}: ${l}`).not.toBe("met");
  });
});
