// Roadmap item 4b: each technique's measurable evaluation lines checked in software on a finished cut. Fixture
// cuts for met, not met and not checkable; every evaluation line of the seed and of the held-back rules has a check
// or a reason; nothing is guessed.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { ClipForEdl } from "@/lib/studioClips/edl";
import type { Edl, EdlSegment, EdlText } from "@/lib/studioClips/types";
import { SEED_TECHNIQUES } from "./seed/techniques";
import { HELD_BACK } from "./seed/heldBack";
import { MET_BY_ABSENCE, TECHNIQUE_CHECKS, checkSpec, checkTechnique, checkability, type CutData } from "./techniqueChecks";

const seed = SEED_TECHNIQUES.map((s) => s.technique);
const held = HELD_BACK.map((s) => s.technique);
const T = (id: string) => [...seed, ...held].find((t) => t.id === id)!;

const clip = (over: Partial<ClipForEdl> & { id: string; position: number }): ClipForEdl => ({ durationSec: 60, words: null, silences: null, medianLuma: 0.5, warmth: 0, brightness: "ok", contrastLevel: "ok", rmsDb: -20, audioLevel: "ok", hasSpeech: false, ...over });
const w = (text: string, startMs: number, endMs: number) => ({ text, startMs, endMs, confidence: 1 });
const seg = (id: string, clipId: string, a: number, b: number, extra: Partial<EdlSegment> = {}): EdlSegment => ({ id, clipId, in: a, out: b, role: "body", note: "", ...extra });
const line = (id: string, text: string, at: number, end: number, extra: Partial<EdlText> = {}): EdlText => ({ id, text, at, end, role: "mid", ...extra });
const edl = (segments: EdlSegment[], text: EdlText[] = [], extra: Partial<Edl> = {}): Edl => ({ version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 7, max: 60 }, segments, text, captions: null, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [], ...extra });
/** n shots of `len` seconds, each from its own place in clip "a", hard cuts. */
const shots = (n: number, len: number, extra: (i: number) => Partial<EdlSegment> = () => ({})) => Array.from({ length: n }, (_, i) => seg(`s${i + 1}`, "a", i * 5, i * 5 + len, extra(i)));
const lineOf = (r: ReturnType<typeof checkTechnique>, l: string) => r.lines.find((x) => x.line === l)!;

describe("the checks cover the library exactly", () => {
  it("every evaluation line of every seed and held-back technique has a check or a reason, and nothing else is keyed", () => {
    const all = [...seed, ...held];
    expect(checkability(all).missing).toEqual([]);
    for (const [id, lines] of Object.entries(TECHNIQUE_CHECKS)) {
      const t = all.find((x) => x.id === id);
      expect(t, `checks for an unknown technique ${id}`).toBeTruthy();
      for (const l of Object.keys(lines)) expect(t!.evaluation, `${id}: "${l}" is not one of its evaluation lines`).toContain(l);
    }
  });

  it("says which lines a cut can settle: the counts of 2026-12-07", () => {
    const s = checkability(seed), h = checkability(held);
    // Seed, 481 lines: 110 measured (can come back met); 2 measured, not judged (they read the cut and never come back
    // met); 369 not checkable on any cut. Held back, 13 lines: 4 measured, 9 not checkable. Of the seed's, the Phase 4
    // research entries (integration step, 2026-12-07) hold 351: 50 measured, 301 not checkable. (Before the integration
    // step: seed 60, 2, 68. Before Phase 4,
    // 2026-12-07: seed 51, 2, 61; held back 1, 0, 0. Before branch ws-rules moved 18 editor rules from the held-back
    // list into the seed: seed 23, 2, 53; held back 29, 0, 8.)
    const n = (x: ReturnType<typeof checkability>) => [x.measured.length, x.notJudged.length, x.fixed.length];
    expect({ seed: n(s), held: n(h) }).toEqual({ seed: [110, 2, 369], held: [4, 0, 9] });
    expect(s.notJudged.map((x) => [x.id, x.line])).toEqual([
      ["sentence-whole-picture-over-voice", "Every sentence in the cut is heard from its first word to its last"],
      ["burst-then-hold", "Shot lengths vary"],
    ]);
    for (const x of s.notJudged) expect(x.why).toMatch(/never/);
    // The README quotes these numbers; it must say what the code counts.
    const doc = readFileSync(join(process.cwd(), "docs", "editing-knowledge", "README.md"), "utf8").replace(/\s+/g, " ");
    expect(doc).toContain(`Of the seed's ${s.measured.length + s.notJudged.length + s.fixed.length} evaluation lines, ${s.measured.length} can be met on a cut, ${s.notJudged.length} are measured but never judged`);
    expect(doc).toContain(`and ${s.fixed.length} cannot be checked on any cut. Of the ${h.measured.length + h.fixed.length} held-back line${h.measured.length + h.fixed.length === 1 ? "" : "s"}, ${h.measured.length} can be met and ${h.fixed.length} cannot be checked.`);
    expect(Object.values(MET_BY_ABSENCE).reduce((n, x) => n + Object.keys(x).length, 0)).toBe(11);
    expect(doc).toContain("Only the eleven lines in `MET_BY_ABSENCE` can be met by an absence");
    // Every reason a line is never checkable is written out, and none of them is a number.
    for (const f of [...s.fixed, ...h.fixed]) expect(f.why.length, `${f.id}: ${f.line}`).toBeGreaterThan(30);
  });

  it("a line whose words are not keyed is not checkable, and says so", () => {
    const r = checkTechnique({ id: "one-take-skit", evaluation: ["The cut is one segment, more or less"] }, edl(shots(1, 10)));
    expect(r).toMatchObject({ status: "not_checkable", lines: [{ status: "not_checkable", why: "No check is written for this line's words." }] });
  });
});

describe("met, not met and not checkable on fixture cuts", () => {
  it("one-take skit: one 10 s segment meets both measurable lines; the payoff line is not checkable", () => {
    const r = checkTechnique(T("one-take-skit"), edl(shots(1, 10)));
    expect(r.status).toBe("met");
    expect(lineOf(r, "The cut is one segment")).toMatchObject({ status: "met", measured: "1", expected: "1" });
    expect(lineOf(r, "It runs 7 to 12 s")).toMatchObject({ status: "met", measured: "10.0 s", expected: "7 to 12 s" });
    expect(lineOf(r, "Nothing happens for the first 40 to 60 percent of the runtime, then the payoff").status).toBe("not_checkable");
    expect(r.why).toMatch(/^2 of 3 lines measured and met\. Not checkable on this cut: "Nothing happens/);
  });

  it("one-take skit: three cuts and 15 s are not met, with what was measured", () => {
    const r = checkTechnique(T("one-take-skit"), edl(shots(3, 5)));
    expect(r.status).toBe("not_met");
    expect(lineOf(r, "The cut is one segment")).toMatchObject({ status: "not_met", measured: "3" });
    expect(lineOf(r, "It runs 7 to 12 s")).toMatchObject({ status: "not_met", measured: "15.0 s" });
    expect(r).toMatchObject({ measured: "3", expected: "1" });
  });

  it("a technique whose lines are all about the picture is not checkable, never met", () => {
    const r = checkTechnique(T("hero-shot-first"), edl(shots(2, 2)));
    expect(r.status).toBe("not_checkable");
    expect(r.lines.every((l) => l.status === "not_checkable" && /picture/.test(l.why))).toBe(true);
  });

  it("talking head: one clip picked up where it left off, short lines, is met; a jump to another clip is not", () => {
    const take = [seg("s1", "a", 0, 20), seg("s2", "a", 20, 42)];
    const ok = checkTechnique(T("talking-head-one-take"), edl(take, [line("t1", "Three things matter", 0, 3), line("t2", "Number one", 5, 7)]));
    expect(ok.lines.map((l) => l.status)).toEqual(["met", "met", "met"]);
    const jump = checkTechnique(T("talking-head-one-take"), edl([seg("s1", "a", 0, 20), seg("s2", "b", 3, 25)]));
    expect(lineOf(jump, "No jump cuts: one segment, or segments of one clip that pick up exactly where the last left off")).toMatchObject({ status: "not_met", why: "Shot 2 does not pick up where shot 1 left off." });
    const wordy = checkTechnique(T("talking-head-one-take"), edl(take, [line("t1", "This is far too long a line", 0, 3)]));
    expect(lineOf(wordy, "At most three text lines, each 2 to 4 words").status).toBe("not_met");
  });

  it("two-act story: 9 shots in 20 s, one light leak, a 3-word line in the middle each side of it, no captions", () => {
    const segs = Array.from({ length: 9 }, (_, i) => seg(`s${i + 1}`, "a", i * 5, i * 5 + (i < 2 ? 2.4 : 2.2), i === 4 ? { transition: "leak" } : {}));
    const lines = [line("t1", "We make it", 0.5, 3, { slot: "middle" }), line("t2", "You enjoy it", 12, 15, { slot: "middle" })];
    const r = checkTechnique(T("two-act-story"), edl(segs, lines));
    expect(r.lines.map((l) => [l.status, l.measured])).toEqual([
      ["met", "20.2 s, 9 segments"], ["met", "cut, cut, cut, leak, cut, cut, cut, cut"], ["met", "0.5 s, 12.0 s"],
    ]);
    // A second soft join and the captions on: not met.
    const off = checkTechnique(T("two-act-story"), edl(segs.map((s, i) => (i === 2 ? { ...s, transition: "fade" as const } : s)), lines, { captions: { source: "transcript" } }));
    expect(off.lines.slice(1).map((l) => l.status)).toEqual(["not_met", "not_met"]);
    expect(lineOf(off, "One 3-word chapter line per act, in the middle of the frame, and no captions").why).toMatch(/captions are on/);
  });

  it("food reel length: out of its band with no brief is not met; with a brief, whose length is the person's, not checkable", () => {
    const long = edl(shots(10, 2));
    const L = "It runs 7 to 14 s unless the brief asks for a full tour";
    expect(lineOf(checkTechnique(T("food-reel-two-second-beat"), long), L)).toMatchObject({ status: "not_met", measured: "20.0 s" });
    const briefed = { ...long, brief: { prompt: "a full tour of the place", reference: null, referenceName: null } } as Edl;
    expect(lineOf(checkTechnique(T("food-reel-two-second-beat"), briefed), L)).toMatchObject({ status: "not_checkable", measured: "20.0 s" });
    // 5 shots of 2.6 s = 13 s and 4 cuts: 3.1 cuts every 10 s, under the genre's 3.4.
    const r = checkTechnique(T("food-reel-two-second-beat"), edl(shots(5, 2.6)));
    expect(lineOf(r, L).status).toBe("met");
    expect(lineOf(r, "It cuts 3.4 to 3.9 times every 10 s")).toMatchObject({ status: "not_met", measured: "3.1 every 10 s" });
  });

  it("screen demo: zooms and fades are met, a hard cut is not; a one-shot demo has no join to be about", () => {
    const L = "Every join is a zoom or a fade, none a hard cut";
    expect(lineOf(checkTechnique(T("screen-demo-zoom-fade"), edl(shots(3, 15, (i) => (i ? { transition: i === 1 ? "zoom" : "fade" } : {})))), L).status).toBe("met");
    expect(lineOf(checkTechnique(T("screen-demo-zoom-fade"), edl(shots(3, 15, (i) => (i === 1 ? { transition: "zoom" } : {})))), L)).toMatchObject({ status: "not_met", why: "Shot 3 comes in on a cut." });
    expect(lineOf(checkTechnique(T("screen-demo-zoom-fade"), edl(shots(1, 50))), L).status).toBe("not_checkable");
  });

  it("matched before and after: the after held as long as the before is met, a shorter one is not", () => {
    const L = "The after is held at least as long as the before";
    expect(lineOf(checkTechnique(T("matched-before-after"), edl([seg("s1", "a", 0, 3), seg("s2", "b", 0, 5)])), L).status).toBe("met");
    expect(lineOf(checkTechnique(T("matched-before-after"), edl([seg("s1", "a", 0, 5), seg("s2", "b", 0, 3)])), L)).toMatchObject({ status: "not_met", measured: "3.0 s", expected: "at least 5.0 s" });
    expect(lineOf(checkTechnique(T("matched-before-after"), edl([seg("s1", "a", 0, 5)])), L).status).toBe("not_checkable");
  });

  it("hard cuts by default: most joins hard cuts; a one-shot cut has no joins to count", () => {
    const L = "Most joins are hard cuts";
    expect(lineOf(checkTechnique(T("hard-cuts-by-default"), edl(shots(4, 2, (i) => (i === 1 ? { transition: "fade" } : {})))), L)).toMatchObject({ status: "met", measured: "2 of 3" });
    expect(lineOf(checkTechnique(T("hard-cuts-by-default"), edl(shots(3, 2, (i) => (i ? { transition: "whip" } : {})))), L).status).toBe("not_met");
    expect(lineOf(checkTechnique(T("hard-cuts-by-default"), edl(shots(1, 2))), L).status).toBe("not_checkable");
  });

  it("burst then hold: the variation is measured but, with no threshold in any source, not judged", () => {
    const r = lineOf(checkTechnique(T("burst-then-hold"), edl([seg("s1", "a", 0, 0.5), seg("s2", "a", 5, 5.5), seg("s3", "a", 10, 14)])), "Shot lengths vary");
    expect(r.status).toBe("not_checkable");
    expect(r.measured).toMatch(/^variation 0\.99 /);
  });

  it("POV line: readable and gone before the shot marked payoff; with no payoff marked, not checkable", () => {
    const pov = line("t1", "POV: You order from Salvos Pizza", 0, 3, { role: "opening" });
    const marked = [seg("s1", "a", 0, 3, { purpose: "hook" }), seg("s2", "a", 5, 9, { purpose: "payoff" })];
    const r = checkTechnique(T("pov-premise-line"), edl(marked, [pov]));
    expect(lineOf(r, "The line is readable in the time it is up").status).toBe("met");
    expect(lineOf(r, "It ends before the payoff").status).toBe("met");
    expect(lineOf(r, "It is not the brand name").status).toBe("not_checkable");
    const late = checkTechnique(T("pov-premise-line"), edl(marked, [{ ...pov, end: 5 }]));
    expect(lineOf(late, "It ends before the payoff")).toMatchObject({ status: "not_met", expected: "by 3.0 s" });
    expect(lineOf(checkTechnique(T("pov-premise-line"), edl(shots(2, 3), [pov])), "It ends before the payoff").status).toBe("not_checkable");
  });

  it("sentence whole: the cut check finding a sentence cut off is not met; finding none cannot say every sentence starts whole", () => {
    const talk = clip({ id: "a", position: 0, hasSpeech: true, words: [w("We", 0, 300), w("open", 350, 700), w("at", 750, 900), w("five.", 950, 1400), w("Come", 1500, 1800), w("early.", 1850, 2300)] });
    const L = "Every sentence in the cut is heard from its first word to its last";
    const cutOff = checkTechnique(T("sentence-whole-picture-over-voice"), edl([seg("s1", "a", 0, 0.8), seg("s2", "a", 3, 6)]), { clips: [talk] });
    expect(lineOf(cutOff, L).status).toBe("not_met");
    const whole = checkTechnique(T("sentence-whole-picture-over-voice"), edl([seg("s1", "a", 0, 2.4)]), { clips: [talk] });
    expect(lineOf(whole, L)).toMatchObject({ status: "not_checkable", measured: "no shot ends mid-sentence" });
    // Without the clips there is no transcript to read.
    expect(lineOf(checkTechnique(T("sentence-whole-picture-over-voice"), edl([seg("s1", "a", 0, 0.8)])), L).status).toBe("not_checkable");
  });
});

describe("the held-back rules are checkable too (ready for when they enter the seed)", () => {
  it("clean cut: a repeat and a short shot are found without the clips; a stutter needs them", () => {
    const r = checkTechnique(T("clean-cut-no-glitches"), edl([seg("s1", "a", 0, 3), seg("s2", "b", 0, 0.4), seg("s3", "a", 1, 4)]));
    expect(lineOf(r, "The same moment never plays twice").status).toBe("not_met");
    expect(lineOf(r, "Every shot runs at least 0.5 s").status).toBe("not_met");
    expect(lineOf(r, "No shot stutters or skips inside one moving take").status).toBe("not_checkable");
    expect(lineOf(r, "No measured frame inside a shot is black").status).toBe("not_checkable");
    const clean = checkTechnique(T("clean-cut-no-glitches"), edl([seg("s1", "a", 0, 3), seg("s2", "b", 0, 2)]), { clips: [clip({ id: "a", position: 0, lumaSamples: [{ t: 1, luma: 0.4 }] }), clip({ id: "b", position: 1 })] });
    expect(clean.lines.map((l) => l.status)).toEqual(["met", "met", "met", "met"]);
  });

  it("opener and drag read the clips' sound: without them not checkable, with them met or not", () => {
    const silent = clip({ id: "a", position: 0 });
    const L = "The first shot starts on its sound and runs 1 to 5 s, longer only when speech carries it or the genre holds it";
    expect(lineOf(checkTechnique(T("opener-on-the-action"), edl(shots(2, 3))), L).status).toBe("not_checkable");
    expect(lineOf(checkTechnique(T("opener-on-the-action"), edl(shots(2, 3)), { clips: [silent] }), L).status).toBe("met");
    expect(lineOf(checkTechnique(T("opener-on-the-action"), edl([seg("s1", "a", 0, 7), seg("s2", "a", 10, 12)]), { clips: [silent] }), L).status).toBe("not_met");
  });

  it("on the beat: no tempo, not checkable; cuts on a 120 BPM grid met; off it not met", () => {
    const L = "Every cut lands within 0.1 s, or a quarter of a beat, of the music's beat";
    const onGrid = edl([seg("s1", "a", 0, 2), seg("s2", "a", 5, 7)]);
    expect(lineOf(checkTechnique(T("cuts-on-the-beat"), onGrid), L).status).toBe("not_checkable");
    expect(lineOf(checkTechnique(T("cuts-on-the-beat"), onGrid, { beat: { bpm: 120, offsetSec: 0 } }), L).status).toBe("met");
    expect(lineOf(checkTechnique(T("cuts-on-the-beat"), edl([seg("s1", "a", 0, 2.25), seg("s2", "a", 5, 7)]), { beat: { bpm: 120, offsetSec: 0 } }), L).status).toBe("not_met");
  });

  it("the ask: a line marked as the ask is not met; an address may stay", () => {
    const L = "No text line on screen is an ask; an address or a date as a label is fine";
    expect(lineOf(checkTechnique(T("ask-in-post-caption"), edl(shots(2, 3), [line("t1", "Follow for more", 4, 6, { role: "cta" })])), L).status).toBe("not_met");
    expect(lineOf(checkTechnique(T("ask-in-post-caption"), edl(shots(2, 3), [line("t1", "12 Main Street", 4, 6, { role: "cta" })])), L).status).toBe("met");
  });

  it("calm and premium: long shots, one line and a 2.5 s ending are met; a busy cut is not", () => {
    expect(checkTechnique(T("calm-premium-long-shots"), edl(shots(3, 4), [line("t1", "Slow mornings", 0, 3)])).lines.map((l) => l.status)).toEqual(["met", "met", "met"]);
    expect(checkTechnique(T("calm-premium-long-shots"), edl(shots(6, 1), [line("t1", "One", 0, 1), line("t2", "Two", 2, 3)])).lines.map((l) => l.status)).toEqual(["not_met", "not_met", "not_met"]);
  });
});

// ---------------------------------------------------------------------------
// "Met" only for what is in the cut and was measured (review of c82d82a0)
// ---------------------------------------------------------------------------

describe("met only when the thing a line is about is in the cut and was measured", () => {
  const untranscribed = [clip({ id: "a", position: 0, hasSpeech: true, words: null }), clip({ id: "b", position: 1, hasSpeech: true, words: null })];

  it("a dissolve between clips that were never transcribed, or with no clips, is not checkable for speech", () => {
    const L = "No dissolve runs over someone talking";
    const cut = edl([seg("s1", "a", 0, 3), seg("s2", "b", 0, 3, { transition: "fade" })]);
    for (const data of [{ clips: untranscribed }, { clips: [] }, {}] as CutData[]) {
      expect(lineOf(checkTechnique(T("dissolve-only-without-speech"), cut, data), L).status).toBe("not_checkable");
    }
    // Transcribed, and the words run across the dissolve: not met.
    const talk = [clip({ id: "a", position: 0, hasSpeech: true, words: [w("hello", 2600, 3000)] }), clip({ id: "b", position: 1 })];
    expect(lineOf(checkTechnique(T("dissolve-only-without-speech"), cut, { clips: talk }), L).status).toBe("not_met");
    // No soft join at all: the prohibition is kept, on MET_BY_ABSENCE.
    expect(lineOf(checkTechnique(T("dissolve-only-without-speech"), edl(shots(2, 3))), L).status).toBe("met");
  });

  it("stutters and the opener need clips that were given and transcribed", () => {
    const cut = edl(shots(2, 3));
    for (const data of [{ clips: [] }, { clips: [untranscribed[0]] }, {}] as CutData[]) {
      expect(lineOf(checkTechnique(T("clean-cut-no-glitches"), cut, data), "No shot stutters or skips inside one moving take").status).toBe("not_checkable");
      expect(checkTechnique(T("opener-on-the-action"), cut, data).status).toBe("not_checkable");
    }
  });

  it("a shot of no length or with times that are not numbers is not checkable, never met or not met", () => {
    const L = "The last shot runs at least the editing style's ending minimum (1.5 s by default)";
    expect(lineOf(checkTechnique(T("ending-room-to-land"), edl([seg("s1", "a", 3, 3)])), L)).toMatchObject({ status: "not_checkable", why: expect.stringMatching(/runs no time/) });
    expect(lineOf(checkTechnique(T("ending-room-to-land"), edl([seg("s1", "a", NaN, 2)])), L)).toMatchObject({ status: "not_checkable", why: expect.stringMatching(/not a number/) });
    // Measured here, not copied from pacingReport (which passes every one-shot cut): a 1 s single shot is not met.
    expect(lineOf(checkTechnique(T("ending-room-to-land"), edl([seg("s1", "a", 0, 1)])), L).status).toBe("not_met");
    expect(lineOf(checkTechnique(T("one-take-skit"), edl([seg("s1", "a", 0, NaN)])), "The cut is one segment").status).toBe("not_checkable");
  });

  it("a cut with no opening line or no text says so, not met", () => {
    const r = checkTechnique(T("text-time-to-read"), edl(shots(2, 3)));
    expect(r.status).toBe("not_checkable");
    expect(lineOf(r, "An opening line is on screen by 0.3 s").why).toMatch(/no text lines/);
    expect(lineOf(checkTechnique(T("text-time-to-read"), edl(shots(2, 3), [line("t1", "Hello", 1, 3)])), "An opening line is on screen by 0.3 s").why).toMatch(/no opening line/);
  });

  // The property: for every technique, a set of cuts that hold nothing a line could be about, with every kind of
  // missing clip data. None of them is met, except the lines an absence satisfies, and those only where the cut has
  // measurable shots.
  const EMPTY = edl([]);
  const ZERO = edl([seg("s1", "a", 3, 3)]);
  const NAN = edl([seg("s1", "a", NaN, 2), seg("s2", "b", 0, 2)]);
  const BAD_TEXT = edl(shots(3, 2), [line("t1", "Hello there", NaN, 2)]);
  const NO_TEXT = edl(shots(3, 2, (i) => (i === 2 ? { transition: "fade" } : {})));
  const DATA: CutData[] = [{}, { clips: [] }, { clips: untranscribed }, { clips: untranscribed, beat: { bpm: 120, offsetSec: 0 } }, { beat: { bpm: NaN, offsetSec: 0 } }];
  const absence = (id: string, l: string) => Boolean(MET_BY_ABSENCE[id]?.[l]);

  it("property: an empty cut, a zero-length shot, NaN times and text with NaN times are never met, by any line", () => {
    for (const t of [...seed, ...held]) {
      for (const [name, cut] of [["empty", EMPTY], ["zero", ZERO], ["nan", NAN]] as const) {
        for (const d of DATA) for (const l of checkTechnique(t, cut, d).lines) expect(l.status, `${name} ${t.id}: ${l.line}`).toBe("not_checkable");
      }
      for (const d of DATA) {
        for (const l of checkTechnique(t, BAD_TEXT, d).lines) {
          const spec = checkSpec(t.id, l.line);
          if (spec !== "fixed" && spec?.about === "text") expect(l.status, `bad text ${t.id}: ${l.line}`).toBe("not_checkable");
        }
      }
    }
  });

  it("property: with no text, a line about text is met only if absence satisfies it; with no usable clips, nothing that reads speech or frames is met", () => {
    const metByAbsence: string[] = [];
    for (const t of [...seed, ...held]) {
      for (const d of DATA) {
        for (const l of checkTechnique(t, NO_TEXT, d).lines) {
          const spec = checkSpec(t.id, l.line);
          if (l.status !== "met" || spec === "fixed" || !spec) continue;
          if (spec.about === "text" || spec.about === "logo") {
            expect(absence(t.id, l.line), `${t.id}: "${l.line}" is met with no text`).toBe(true);
            metByAbsence.push(`${t.id}: ${l.line}`);
          }
          expect(spec.needs ?? [], `${t.id}: "${l.line}" is met without usable clips`).not.toContain("clips");
        }
      }
    }
    // Every line on the list is one a measured check can meet, and nothing else is on it.
    for (const [id, lines] of Object.entries(MET_BY_ABSENCE)) for (const l of Object.keys(lines)) expect(T(id).evaluation, `${id}: ${l}`).toContain(l);
    // Five of SOCIA's own, and the research's "at most one ask on screen" (offer-and-link-handoff).
    expect(new Set(metByAbsence).size).toBe(6);
  });
});

describe("pure", () => {
  it("does not change the cut it reads", () => {
    const cut = edl(shots(3, 2, (i) => (i === 1 ? { transition: "fade" } : {})), [line("t1", "Hello there", 0, 2, { role: "opening" })]);
    const before = JSON.stringify(cut);
    for (const t of [...seed, ...held]) checkTechnique(t, cut, { clips: [clip({ id: "a", position: 0 })], beat: { bpm: 100, offsetSec: 0 } });
    expect(JSON.stringify(cut)).toBe(before);
  });
});
