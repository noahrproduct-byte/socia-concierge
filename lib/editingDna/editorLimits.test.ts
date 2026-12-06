// What a person is told SOCIA's editor does to a cut whatever a range says (lib/editingDna/ownRange.ts
// EDITOR_ACTS), held to the editor itself: each thing the sentences name is shown happening by running the editor's
// own functions on a cut. And why no number is promised: the pacing pass has limits of its own, which are held here
// to the pass, and the steps after it take a shot past them.
//
// History, because it is why this file looks the way it does: the first sentences named limits read from the
// editing styles' tables, which the pacing pass does not use; a reviewer found them false by running the pass. The
// second named the pass's own limits as "at most"; a second reviewer found those false for real cuts by running
// the steps that come after the pass. The sentences now name what the editor does and say a cut can come out
// outside the range.

import { describe, expect, it } from "vitest";
import { CUT_KINDS, shotCapSec } from "./editorLimits";
import { EDITOR_ACTS } from "./ownRange";
import type { ClipForEdl } from "@/lib/studioClips/edl";
import { HOUSE_GENRE_IDS, HOUSE_PACING, applyHouseStyle, type HouseGenre } from "@/lib/studioClips/houseStyle";
import { PACING, applyPacing } from "@/lib/studioClips/pacing";
import { EDIT_STYLE_IDS } from "@/lib/studioClips/profiles";
import { FILL_SEC, briefFloorSec, fillCut } from "@/lib/studioClips/reference";
import { repairCut } from "@/lib/studioClips/cutCheck";
import { EDL_DEFAULTS, edlDurationSec, validateEdl } from "@/lib/studioClips/edl";
import { joinContinuous } from "@/lib/studioClips/teach";
import type { Edl, EdlSegment } from "@/lib/studioClips/types";

const LONG = 60;
/** A clip a minute long: someone speaking without a pause the whole way (a word every half second), or nobody speaking. */
const clip = (id: string, position: number, speech: boolean, durationSec = LONG): ClipForEdl => ({
  id, position, durationSec, silences: null, medianLuma: 0.5, warmth: 0, brightness: "ok", contrastLevel: "ok", rmsDb: -20, audioLevel: "ok", hasSpeech: speech,
  words: speech ? Array.from({ length: durationSec * 2 }, (_, i) => ({ text: "word", startMs: i * 500, endMs: i * 500 + 500, confidence: 1 })) : null,
});
const seg = (id: string, clipId: string, out = LONG): EdlSegment => ({ id, clipId, in: 0, out, role: "body", note: "" });
const edl = (segments: EdlSegment[], over: Partial<Edl> = {}): Edl => ({ version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 8, max: 600 }, segments, text: [], captions: null, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [], ...over });
const len = (s: EdlSegment) => Math.round((s.out - s.in) * 100) / 100;

describe("the pacing pass has limits of its own (one step of several; no number of it is promised to a person)", () => {
  it("the longest a shot is left: the pacing pass, run for every editing style and kind of video, with and without speech, for the opening shot and a later one", () => {
    const seen: Record<string, Set<number>> = { silent: new Set(), speech: new Set(), openerSilent: new Set(), openerSpeech: new Set() };
    for (const editStyle of [undefined, ...EDIT_STYLE_IDS]) {
      for (const genre of CUT_KINDS) {
        for (const speech of [false, true]) {
          // Three shots, each a minute of one clip: far longer than any limit, so each comes back at its limit.
          const clips = ["a", "b", "c"].map((id, i) => clip(id, i, speech));
          const out = applyPacing(edl([seg("s1", "a"), seg("s2", "b"), seg("s3", "c")], { ...(editStyle ? { editStyle } : {}), ...(genre ? { genre } : {}) } as Partial<Edl>), clips).edl.segments;
          const what = `${editStyle ?? "no style"} / ${genre ?? "no kind"} / ${speech ? "speech" : "no speech"}`;
          expect([what, len(out[0]), len(out[1])]).toEqual([what, shotCapSec(genre, speech, true), shotCapSec(genre, speech, false)]);
          seen[speech ? "openerSpeech" : "openerSilent"].add(len(out[0]));
          seen[speech ? "speech" : "silent"].add(len(out[1]));
        }
      }
    }
    // Today's numbers, as the docs state them (docs/editing-knowledge/PERSONAL-DNA.md), written out so a change to
    // the pass shows here.
    const span = (k: string) => [Math.min(...seen[k]), Math.max(...seen[k])];
    expect([span("silent"), span("speech"), span("openerSilent"), span("openerSpeech")]).toEqual([[5, 12], [10, 12], [5, 12], [10, 12]]);
  });

  it("the editing style changes none of them: the pass's longest lengths are its own and one allowance for two kinds of video", () => {
    for (const genre of CUT_KINDS) for (const speech of [false, true]) {
      const lens = [undefined, ...EDIT_STYLE_IDS].map((editStyle) => applyPacing(edl([seg("s1", "a"), seg("s2", "b")], { ...(editStyle ? { editStyle } : {}), ...(genre ? { genre } : {}) } as Partial<Edl>), [clip("a", 0, speech), clip("b", 1, speech)]).edl.segments.map(len));
      expect(new Set(lens.map((x) => x.join("/"))).size, `${genre} ${speech}`).toBe(1);
    }
    expect(Object.keys(PACING.genreSilentMaxSec).sort()).toEqual(["before_after_match", "one_take_skit"]);
  });

});

describe("each thing a person is told the editor does, shown happening", () => {
  const total = (segs: EdlSegment[]) => Math.round(segs.reduce((n, x) => n + (x.out - x.in), 0) * 100) / 100;

  it("it shortens shots that drag", () => {
    const out = applyPacing(edl([seg("s1", "a"), seg("s2", "b")]), [clip("a", 0, false), clip("b", 1, false)]).edl.segments;
    expect(out.map(len)).toEqual([5, 5]);
  });

  it("it joins pieces of one continuous take into one shot", () => {
    const piece = (id: string, a: number, b: number): EdlSegment => ({ id, clipId: "a", in: a, out: b, role: "body", note: "" });
    // Back to back, and with a skip too small to read as a new shot.
    expect(joinContinuous([piece("s1", 0, 5), piece("s2", 5, 10)]).map((x) => [x.in, x.out])).toEqual([[0, 10]]);
    expect(joinContinuous([piece("s1", 0, 5), piece("s2", 5.5, 10)])).toHaveLength(1);
    // A real jump inside the clip, or another clip, stays a cut.
    expect(joinContinuous([piece("s1", 0, 5), piece("s2", 8, 12)])).toHaveLength(2);
    expect(joinContinuous([piece("s1", 0, 5), { ...piece("s2", 5, 10), clipId: "b" }])).toHaveLength(2);
    // The house style does the same for a one-take skit whose pieces follow on, and not for one whose pieces do not
    // (so no sentence says a one-take skit is always one shot: the second review found that false).
    const one = clip("a", 0, false, 12);
    expect(applyHouseStyle(edl([piece("s1", 0, 4), piece("s2", 4, 8), piece("s3", 8, 12)], { genre: "one_take_skit" } as Partial<Edl>), [one]).edl.segments.map((x) => [x.in, x.out])).toEqual([[0, 12]]);
    expect(applyHouseStyle(edl([piece("s1", 0, 6), piece("s2", 8, 12)], { genre: "one_take_skit" } as Partial<Edl>), [one]).edl.segments).toHaveLength(2);
  });

  it("it can run a shot on or add a clip to fill out a short cut, which takes a shot past the pacing pass's own limit", () => {
    // A first shot proposed at 9 seconds with nobody speaking: the pacing pass leaves 5.
    const paced = applyPacing(edl([seg("s1", "a", 9), seg("s2", "b", 3)]), [clip("a", 0, false, 30), clip("b", 1, false, 30)]).edl.segments;
    expect(paced.map(len)).toEqual([5, 3]);
    const clips = [{ id: "a", position: 0, durationSec: 30, moments: [] }, { id: "b", position: 1, durationSec: 30, moments: [] }, { id: "c", position: 2, durationSec: 30, moments: [] }];
    // The cut is short for a post, so it is filled: a clip that was left out is added, and shots run on into their clips.
    const filled = fillCut(paced, clips, 18);
    expect(filled.added).toEqual(["c"]);
    expect(total(filled.segments)).toBeGreaterThan(total(paced));
    // The first shot is longer than the 5 seconds the pacing pass left it. This is why no "at most" is promised.
    expect(len(filled.segments[0])).toBeGreaterThan(shotCapSec(undefined, false, true));
    // Nothing is filled past the length asked for.
    expect(total(fillCut(paced, clips, 18, { maxSec: 8 }).segments)).toBeLessThanOrEqual(18);
  });

  it("a cut can also end past the pacing pass's limit by itself: it stops at the end of a word or at a pause", () => {
    // Words of 0.7 s: the pass's 10 seconds falls inside a word, and the shot runs to that word's end.
    const talk: ClipForEdl = { ...clip("a", 0, true), words: Array.from({ length: 80 }, (_, i) => ({ text: "word", startMs: i * 700, endMs: i * 700 + 700, confidence: 1 })) };
    const out = applyPacing(edl([seg("s1", "a"), seg("s2", "b", 3)]), [talk, clip("b", 1, false)]).edl.segments;
    expect(len(out[0])).toBeGreaterThan(shotCapSec(undefined, true, true));
    expect(len(out[0])).toBeLessThan(shotCapSec(undefined, true, true) + 0.7);
  });

  // The length (EDITOR_ACTS.length): what the cut-making code does with a confirmed range (lib/studioClips/server.ts
  // shaped and buildFromBrief, lib/editingKnowledge/lengthAim.ts), each step run here as it runs there.
  it("length: a cut that runs longer is trimmed to the top of the range, from the end and never the opening shot", () => {
    // Twelve shots of 4.5 s from twelve clips nobody speaks in: 54 s, held to 20 to 30 s as shaped does (the range
    // as the validator's target).
    const clips = Array.from({ length: 12 }, (_, i) => clip(`c${i}`, i, false, 8));
    // The model's own target is 15 to 60 s, which the range takes the place of.
    const raw = { targetSec: { min: 15, max: 60 }, segments: clips.map((c) => ({ clipId: c.id, in: 0, out: 4.5 })), text: [], enhance: [], cta: null, music: null, caption: "", notes: [] };
    const { edl: held } = validateEdl(raw, clips, { fresh: true, targetSec: { min: 20, max: 30 } });
    expect(total(validateEdl(raw, clips, { fresh: true }).edl.segments)).toBe(54);
    expect(held.targetSec).toEqual({ min: 20, max: 30 });
    expect(total(held.segments)).toBeLessThanOrEqual(30);
    expect(total(held.segments)).toBeGreaterThan(29);
    expect([held.segments[0].in, held.segments[0].out]).toEqual([0, 4.5]);
    // The house style does not trim it again to the usual length for its kind (a food reel's is 7 to 14 s): the cut is
    // shaped as one made from a brief.
    expect(total(applyHouseStyle({ ...held, genre: "food_reel" } as Edl, clips, { briefed: true }).edl.segments)).toBe(total(held.segments));
  });

  it("length: the trim keeps the opening shot whole, so a range shorter than the opening shot and the shortest the others may be is not reached", () => {
    // The same twelve shots held to 3 to 5 s: the opening shot alone is 4.5 s, and each of the other eleven can be no
    // shorter than EDL_DEFAULTS.minSegmentSec. The trim goes toward the top and stops there.
    const clips = Array.from({ length: 12 }, (_, i) => clip(`c${i}`, i, false, 8));
    const raw = { targetSec: { min: 15, max: 60 }, segments: clips.map((c) => ({ clipId: c.id, in: 0, out: 4.5 })), text: [], enhance: [], cta: null, music: null, caption: "", notes: [] };
    const { edl: held } = validateEdl(raw, clips, { fresh: true, targetSec: { min: 3, max: 5 } });
    expect([held.segments[0].in, held.segments[0].out]).toEqual([0, 4.5]);
    expect(held.segments).toHaveLength(12);
    for (const s of held.segments.slice(1)) expect(Math.round((s.out - s.in) * 100) / 100).toBe(EDL_DEFAULTS.minSegmentSec);
    expect(total(held.segments)).toBe(Math.round((4.5 + 11 * EDL_DEFAULTS.minSegmentSec) * 100) / 100);
    expect(total(held.segments)).toBeGreaterThan(5);
  });

  it("length: more of the footage can be added to a cut made from a brief that runs shorter, and the added footage does not always reach the range", () => {
    // A 9 s cut of three 3 s shots, from three clips of 10 s. With a range the fill's floor is the range's bottom
    // (lib/studioClips/server.ts buildFromBrief), in place of the brief's usual one.
    const clips = ["a", "b", "c"].map((id, i) => ({ id, position: i, durationSec: 10, moments: [] }));
    const short = [{ ...seg("s1", "a", 3), role: "opener" as const }, seg("s2", "b", 3), seg("s3", "c", 3)];
    expect(total(short)).toBe(9);
    // Reaches it: held to 12 to 20 s, the shots run on into their clips until the cut is 12 s.
    const reached = fillCut(short, clips, 12, { maxSec: 20 });
    expect(total(reached.segments)).toBe(12);
    // Does not reach it: held to 20 to 30 s, each shot runs on by at most FILL_SEC.max (2.5 s), so the cut stops at
    // 16.5 s although the clips hold 30 s.
    expect(FILL_SEC.max).toBe(2.5);
    const shortOf = fillCut(short, clips, 20, { maxSec: 30 });
    expect(total(shortOf.segments)).toBe(16.5);
    expect(total(shortOf.segments)).toBeLessThan(20);
    // Nor with less footage: clips of 5 s leave less to run on into.
    const little = ["a", "b", "c"].map((id, i) => ({ id, position: i, durationSec: 5, moments: [] }));
    const fromLittle = fillCut(short, little, 20, { maxSec: 30 });
    expect(total(fromLittle.segments)).toBe(15);
    expect(fromLittle.segments.every((s) => s.out <= 5)).toBe(true);
    // The floor is the range's bottom, not the brief's usual one (10 s for this footage): held to 4 to 6 s, nothing is added.
    expect(briefFloorSec(30)).toBe(10);
    expect(total(fillCut(short, clips, 4, { maxSec: 6 }).segments)).toBe(9);
  });

  it("length: a later step can let a sentence finish, so a cut can end outside the range", () => {
    // A talking clip whose sentence ends at 31.4 s, in a cut trimmed to end at 30 s (the top of a 20 to 30 s range): the
    // check that runs after shaping lets the sentence finish, and the cut ends past the range.
    const words = Array.from({ length: 64 }, (_, i) => ({ text: i === 62 ? "done." : "word", startMs: i * 500, endMs: i * 500 + 500, confidence: 1 }));
    const talk: ClipForEdl = { ...clip("a", 0, true, 40), words };
    const cut = edl([{ ...seg("s1", "a", 30), role: "opener" }], { targetSec: { min: 20, max: 30 } });
    const { edl: after, fixed } = repairCut(cut, [talk]);
    expect(fixed).toEqual([expect.stringMatching(/runs to .* so its sentence isn't cut off$/)]);
    expect(edlDurationSec(after)).toBeGreaterThan(30);
    expect(edlDurationSec(after)).toBeLessThan(32);
  });

  it("it trims a long cut to the usual length for its kind of video when the person gave no prompt, reference or voiceover, and not when they did", () => {
    for (const genre of HOUSE_GENRE_IDS) {
      // Ten shots of 30 seconds from ten clips: five minutes, longer than any kind's length.
      const ids = Array.from({ length: 10 }, (_, i) => `c${i}`);
      const clips = ids.map((id, i) => clip(id, i, false, 30));
      const long = edl(ids.map((id, i) => seg(`s${i}`, id, 30)), { genre } as Partial<Edl>);
      const top = HOUSE_PACING[genre as HouseGenre].lengthSec[1];
      const trimmed = total(applyHouseStyle(long, clips).edl.segments);
      expect(trimmed, genre).toBeLessThanOrEqual(top + 0.05);
      expect(trimmed, genre).toBeGreaterThan(0);
      expect(total(applyHouseStyle(long, clips, { briefed: true }).edl.segments), `${genre} briefed`).toBe(total(long.segments));
    }
    // A cut with no kind is not trimmed by the house style at all.
    const plain = edl([seg("s1", "a", 30), seg("s2", "b", 30)]);
    expect(applyHouseStyle(plain, [clip("a", 0, false, 30), clip("b", 1, false, 30)]).edl).toBe(plain);
  });

  it("the sentences name those things, promise no number, and say what follows for the person", () => {
    expect(EDITOR_ACTS.shots).toBe("Whatever the numbers are, the editor then shapes the cut by rules of its own: it shortens shots that drag, joins pieces of one continuous take into one shot, and can run a shot on or add a clip to fill out a short cut. So a cut can come out outside these numbers.");
    // The length names the things shown above: trimmed to the top, footage added to a short brief cut (which does not
    // always reach the range), and a later step letting a sentence finish; when it is not done; and that the cut says
    // what it runs.
    expect(EDITOR_ACTS.length).toBe("For a video you have not described in your own words, SOCIA trims a cut that runs longer toward the top of the range, keeping its opening shot whole, and can add more of your footage to one that runs shorter. When you write what you want for a video, choose settings for it, or give a reference or a voiceover, what you ask for that video comes first, and nothing is trimmed or added to meet the range. It is not done for a cut made again from an earlier one, or for a range that ends under three seconds. Later steps in making the cut can change its length, and added footage does not always reach the range, so a cut can end outside these numbers. The cut says how long it runs.");
    expect(EDITOR_ACTS.shots).toMatch(/So a cut can come out outside these numbers\.$/);
    expect(EDITOR_ACTS.length).toMatch(/added footage does not always reach the range, so a cut can end outside these numbers\. The cut says how long it runs\.$/);
    // What the person asks for a video comes first, and the trim keeps the opening shot whole: both said.
    expect(EDITOR_ACTS.length).toMatch(/^For a video you have not described in your own words, /);
    expect(EDITOR_ACTS.length).toContain("keeping its opening shot whole");
    expect(EDITOR_ACTS.length).toContain("When you write what you want for a video, choose settings for it, or give a reference or a voiceover, what you ask for that video comes first, and nothing is trimmed or added to meet the range.");
    for (const said of Object.values(EDITOR_ACTS)) {
      // No number, no "at most", no "always" or "never", nothing about the editing style, no promise. The one "always"
      // there is the length's denial of one ("does not always reach the range"): it is taken out, and only it, before
      // the check, and it is held to be the only one.
      expect(said.match(/always/g)?.length ?? 0).toBe((said.match(/does not always reach the range/g) ?? []).length);
      expect(said.replace("does not always reach the range", "")).not.toMatch(/\d|at most|at least|always|never|editing style|\byet\b|\bwill\b|—|–|undefined|NaN/);
    }
    expect(EDITOR_ACTS.length.match(/does not always reach the range/g)).toHaveLength(1);
  });
});
