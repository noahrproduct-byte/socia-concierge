// D2's software checks: each says "met" only with the data the line is about, measured, and "not met" on a cut that is
// deliberately wrong. The tools are stand-ins with ../techniqueChecks.ts's rules for what a measured line needs (shots
// that can be measured; the clips given, where it reads speech; text times that are numbers); the integration step
// registers d2Checks with the real ones.

import { describe, expect, it } from "vitest";
import { timeline } from "@/lib/studioClips/timeline";
import type { ClipForEdl } from "@/lib/studioClips/edl";
import type { Edl, EdlSegment, EdlText } from "@/lib/studioClips/types";
import type { CheckSpec, Cut, Result, Rule } from "../techniqueChecks";
import { d2Checks, type D2Tools } from "./checks-d2";

const nope = (why: string): Result => ({ status: "not_checkable", why });
const measure = (spec: CheckSpec, rule: Rule): Rule => (c) => {
  if (!c.edl.segments.length || c.edl.segments.some((s) => !(s.out - s.in > 0))) return nope("shots");
  if (spec.needs?.includes("clips")) {
    if (!c.clips?.length) return nope("clips");
    const ids = new Set(c.clips.map((x) => x.id));
    if (c.edl.segments.some((s) => !ids.has(s.clipId))) return nope("clips");
  }
  if (spec.needs?.includes("textValid") && c.edl.text.some((t) => !Number.isFinite(t.at) || !Number.isFinite(t.end))) return nope("text");
  return rule(c);
};
const fixed: Rule = () => nope("fixed");
const tools: D2Tools = {
  measure, nc: () => fixed, nope,
  met: (why, measured, expected) => ({ status: "met", why, measured, expected }),
  notMet: (why, measured, expected) => ({ status: "not_met", why, measured, expected }),
  judge: (yes, why, measured, expected) => ({ status: yes ? "met" : "not_met", why, measured, expected }),
  PICTURE: fixed, SOUND: fixed, MEANING: fixed, NOT_A_CUT: fixed,
};
const CHECKS = d2Checks(tools);

const clip = (over: Partial<ClipForEdl> & { id: string; position: number }): ClipForEdl => ({ durationSec: 600, words: null, silences: null, medianLuma: 0.5, warmth: 0, brightness: "ok", contrastLevel: "ok", rmsDb: -20, audioLevel: "ok", hasSpeech: false, ...over });
const seg = (id: string, clipId: string, a: number, b: number, extra: Partial<EdlSegment> = {}): EdlSegment => ({ id, clipId, in: a, out: b, role: "body", note: "", ...extra });
const line = (id: string, text: string, at: number, end: number, extra: Partial<EdlText> = {}): EdlText => ({ id, text, at, end, role: "mid", ...extra });
const edl = (segments: EdlSegment[], text: EdlText[] = [], extra: Partial<Edl> = {}): Edl => ({ version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 7, max: 60 }, segments, text, captions: null, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [], ...extra });
const shots = (n: number, len: number, extra: (i: number) => Partial<EdlSegment> = () => ({})) => Array.from({ length: n }, (_, i) => seg(`s${i + 1}`, "a", i * len, i * len + len, extra(i)));
const cut = (e: Edl, clips: ClipForEdl[] | null = null): Cut => ({ edl: e, clips, beat: null, pacing: () => { throw new Error("not used"); }, check: () => { throw new Error("not used"); }, durationSec: () => timeline(e).durationSec });
const run = (id: string, l: string, c: Cut) => { const r = CHECKS[id]?.[l]; if (!r) throw new Error(`no check: ${id} / ${l}`); return r(c); };

/** A clip in which someone says ten words in its first 5 s. */
const talking = clip({ id: "a", position: 0, hasSpeech: true, words: Array.from({ length: 10 }, (_, i) => ({ text: `w${i}`, startMs: i * 400, endMs: i * 400 + 300, confidence: 1 })) });
const silent = clip({ id: "a", position: 0, hasSpeech: false, words: [] });
const track = (over: object = {}) => ({ trackId: "t", name: "Track", path: "p", musicVolume: 0.3, originalVolume: 1, ...over });

describe("D2 checks: length ceiling", () => {
  const L = "The cut runs 3 minutes (180 s) or less, the ceiling Instagram Reels and YouTube Shorts both state";
  it("met on a 50 s cut, not met on a 200 s cut, not checkable with no shots", () => {
    expect(run("length-targets-by-platform", L, cut(edl(shots(10, 5))))).toMatchObject({ status: "met", measured: "50.0 s" });
    expect(run("length-targets-by-platform", L, cut(edl(shots(40, 5))))).toMatchObject({ status: "not_met", measured: "200.0 s" });
    expect(run("length-targets-by-platform", L, cut(edl([]))).status).toBe("not_checkable");
  });
});

describe("D2 checks: canvas", () => {
  const L = "The canvas is vertical 9:16 and at least 720 px wide";
  it("met at 1080 by 1920 and 720 by 1280; not met horizontal or under 720 px wide", () => {
    expect(run("aspect-and-resolution-floor", L, cut(edl(shots(2, 3)))).status).toBe("met");
    expect(run("aspect-and-resolution-floor", L, cut(edl(shots(2, 3), [], { width: 720, height: 1280 }))).status).toBe("met");
    expect(run("aspect-and-resolution-floor", L, cut(edl(shots(2, 3), [], { width: 1920, height: 1080 }))).status).toBe("not_met");
    expect(run("aspect-and-resolution-floor", L, cut(edl(shots(2, 3), [], { width: 540, height: 960 }))).status).toBe("not_met");
    expect(run("aspect-and-resolution-floor", L, cut(edl(shots(2, 3), [], { width: 0, height: 1920 }))).status).toBe("not_checkable");
  });
});

describe("D2 checks: sound on and sound off", () => {
  const CAP = "In a cut where someone is heard, captions are on";
  const MUS = "With music under someone talking, ducking is on or the music is set below the clips' own level";
  const talk = (extra: Partial<Edl> = {}) => edl([seg("s1", "a", 0, 6)], [], extra);
  it("captions: met when on with speech, not met when off, not checkable without speech or without the clips", () => {
    expect(run("native-sound-and-captions", CAP, cut(talk({ captions: { source: "transcript" } }), [talking])).status).toBe("met");
    expect(run("native-sound-and-captions", CAP, cut(talk({ captions: { source: "transcript" }, captionsOff: true }), [talking])).status).toBe("not_met");
    expect(run("native-sound-and-captions", CAP, cut(talk(), [talking])).status).toBe("not_met");
    expect(run("native-sound-and-captions", CAP, cut(talk(), [silent])).status).toBe("not_checkable");
    expect(run("native-sound-and-captions", CAP, cut(talk({ captions: { source: "transcript" } }), null)).status).toBe("not_checkable");
  });
  it("music: met with ducking or the music below the clips, not met above them, not checkable with no music or no speech", () => {
    expect(run("native-sound-and-captions", MUS, cut(talk({ soundtrack: track({ duck: true, musicVolume: 1 }) }), [talking])).status).toBe("met");
    expect(run("native-sound-and-captions", MUS, cut(talk({ soundtrack: track() }), [talking])).status).toBe("met");
    expect(run("native-sound-and-captions", MUS, cut(talk({ soundtrack: track({ musicVolume: 0.9, originalVolume: 0.4 }) }), [talking])).status).toBe("not_met");
    expect(run("native-sound-and-captions", MUS, cut(talk(), [talking])).status).toBe("not_checkable");
    expect(run("native-sound-and-captions", MUS, cut(talk({ soundtrack: track() }), [silent])).status).toBe("not_checkable");
  });
});

describe("D2 checks: the ask", () => {
  const ONE = "At most one ask is on screen: one text line marked as the ask, or the end card's ask";
  const AFTER = "No text line marked as the ask comes in before the payoff shot starts";
  const ask = (at: number) => line(`c${at}`, "Book a table", at, at + 2, { role: "cta" });
  const withPayoff = (text: EdlText[]) => edl(shots(3, 5, (i) => (i === 2 ? { purpose: "payoff" } : {})), text);
  it("one ask: met with one, not met with a line and a card ask, not checkable with none (an address is not an ask)", () => {
    expect(run("offer-and-link-handoff", ONE, cut(edl(shots(2, 4), [ask(5)]))).status).toBe("met");
    expect(run("offer-and-link-handoff", ONE, cut(edl(shots(2, 4), [ask(5)], { endCard: { location: "", cta: "Order now", site: "" } }))).status).toBe("not_met");
    expect(run("offer-and-link-handoff", ONE, cut(edl(shots(2, 4), [ask(1), ask(5)]))).status).toBe("not_met");
    expect(run("offer-and-link-handoff", ONE, cut(edl(shots(2, 4), [line("x", "12 High Street", 1, 3, { role: "cta" })]))).status).toBe("not_checkable");
  });
  it("after the payoff: met when the ask comes in as the payoff starts or later, not met before it, not checkable without a payoff or an ask", () => {
    expect(run("dont-interrupt-the-payoff", AFTER, cut(withPayoff([ask(10)])))).toMatchObject({ status: "met" });
    expect(run("dont-interrupt-the-payoff", AFTER, cut(withPayoff([ask(12)]))).status).toBe("met");
    expect(run("dont-interrupt-the-payoff", AFTER, cut(withPayoff([ask(3)])))).toMatchObject({ status: "not_met", measured: "3.0 s" });
    expect(run("dont-interrupt-the-payoff", AFTER, cut(edl(shots(3, 5), [ask(3)]))).status).toBe("not_checkable");
    expect(run("dont-interrupt-the-payoff", AFTER, cut(withPayoff([]))).status).toBe("not_checkable");
  });
});
