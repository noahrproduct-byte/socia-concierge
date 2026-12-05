// The numbers a person is told about what SOCIA's editor does to shot lengths and to a cut's length
// (lib/editingDna/editorLimits.ts), held to the editor itself: every number is checked by running the pacing pass
// and the house style on a cut, never against the tables they might have been read from. (The first version of
// the limits was read from the editing styles' tables, which the pacing pass does not use for its longest
// lengths; its test checked the same formula, and a reviewer found the numbers false by running the pass.)

import { describe, expect, it } from "vitest";
import { CUT_KINDS, editorPaceLimits, shotCapSec } from "./editorLimits";
import { EDITOR_ACTS } from "./ownRange";
import type { ClipForEdl } from "@/lib/studioClips/edl";
import { HOUSE_GENRE_IDS, HOUSE_PACING, applyHouseStyle, type HouseGenre } from "@/lib/studioClips/houseStyle";
import { PACING, applyPacing } from "@/lib/studioClips/pacing";
import { EDIT_STYLE_IDS } from "@/lib/studioClips/profiles";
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

describe("the editor's limits a person is told about are the editor's", () => {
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
    // What a person is told is the lowest and the highest the pass really left, across all of that.
    const l = editorPaceLimits();
    for (const k of ["silent", "speech", "openerSilent", "openerSpeech"] as const) expect([k, l[k]]).toEqual([k, [Math.min(...seen[k]), Math.max(...seen[k])]]);
    // Today's numbers, written out so a change to the editor shows here as a change to what customers are told.
    expect(l).toMatchObject({ silent: [5, 12], speech: [10, 12], openerSilent: [5, 12], openerSpeech: [10, 12] });
  });

  it("the editing style changes none of them: the pass's longest lengths are its own and one allowance for two kinds of video", () => {
    for (const genre of CUT_KINDS) for (const speech of [false, true]) {
      const lens = [undefined, ...EDIT_STYLE_IDS].map((editStyle) => applyPacing(edl([seg("s1", "a"), seg("s2", "b")], { ...(editStyle ? { editStyle } : {}), ...(genre ? { genre } : {}) } as Partial<Edl>), [clip("a", 0, speech), clip("b", 1, speech)]).edl.segments.map(len));
      expect(new Set(lens.map((x) => x.join("/"))).size, `${genre} ${speech}`).toBe(1);
    }
    expect(Object.keys(PACING.genreSilentMaxSec).sort()).toEqual(["before_after_match", "one_take_skit"]);
  });

  it("the shortest an opening shot is left, where its clip has that much", () => {
    for (const editStyle of [undefined, ...EDIT_STYLE_IDS]) {
      const out = applyPacing(edl([seg("s1", "a", 0.4), seg("s2", "b", 3)], (editStyle ? { editStyle } : {}) as Partial<Edl>), [clip("a", 0, false), clip("b", 1, false)]).edl.segments;
      expect([editStyle, len(out[0])]).toEqual([editStyle, editorPaceLimits().openerMinSec]);
    }
    expect(editorPaceLimits().openerMinSec).toBe(1);
  });

  it("the length a cut is trimmed to: the house style, run for every kind of video, on a cut made without the person's own brief", () => {
    const tops: number[] = [];
    for (const genre of HOUSE_GENRE_IDS) {
      // Ten shots of 30 seconds from ten clips: five minutes, longer than any kind's length.
      const ids = Array.from({ length: 10 }, (_, i) => `c${i}`);
      const clips = ids.map((id, i) => clip(id, i, false, 30));
      const long = edl(ids.map((id, i) => seg(`s${i}`, id, 30)), { genre } as Partial<Edl>);
      const total = (e: Edl) => e.segments.reduce((n, s) => n + (s.out - s.in), 0);
      const trimmed = applyHouseStyle(long, clips).edl;
      const top = HOUSE_PACING[genre as HouseGenre].lengthSec[1];
      expect(total(trimmed), genre).toBeLessThanOrEqual(top + 0.05);
      expect(total(trimmed), genre).toBeGreaterThan(0);
      tops.push(top);
      // Made from the person's own prompt, reference or voiceover, its length is theirs and it is not trimmed for length.
      expect(total(applyHouseStyle(long, clips, { briefed: true }).edl), `${genre} briefed`).toBe(total(long));
    }
    expect(editorPaceLimits().lengthTop).toEqual([Math.min(...tops), Math.max(...tops)]);
    expect(editorPaceLimits().lengthTop).toEqual([12, 125]);
    // A cut with no kind is not trimmed by the house style at all.
    const plain = edl([seg("s1", "a", 30), seg("s2", "b", 30)]);
    expect(applyHouseStyle(plain, [clip("a", 0, false, 30), clip("b", 1, false, 30)]).edl).toBe(plain);
  });

  it("a one-take skit cut from one clip is kept as one shot, however many cuts were proposed", () => {
    const one = clip("a", 0, false, 12);
    const pieces: EdlSegment[] = [{ id: "s1", clipId: "a", in: 0, out: 4, role: "body", note: "" }, { id: "s2", clipId: "a", in: 4, out: 8, role: "body", note: "" }, { id: "s3", clipId: "a", in: 8, out: 12, role: "body", note: "" }];
    expect(applyHouseStyle(edl(pieces, { genre: "one_take_skit" } as Partial<Edl>), [one]).edl.segments.map((s) => [s.in, s.out])).toEqual([[0, 12]]);
    // From two clips it is not one take, and the cuts stay.
    const two = [{ ...pieces[0] }, { ...pieces[1], clipId: "b", in: 0, out: 4 }];
    expect(applyHouseStyle(edl(two, { genre: "one_take_skit" } as Partial<Edl>), [one, clip("b", 1, false, 12)]).edl.segments).toHaveLength(2);
  });

  it("the sentences say those numbers and nothing about the editing style", () => {
    const l = editorPaceLimits();
    expect(EDITOR_ACTS.shots(l)).toBe("Whatever the numbers are, the editor shortens long shots by limits of its own: a shot with no speech to at most 5 to 12 seconds and a shot with speech to at most 10 to 12, depending on the kind of video. A one-take skit cut from one clip is kept as one shot.");
    expect(EDITOR_ACTS.opener(l)).toBe("Whatever the numbers are, the editor keeps an opening shot to at least 1 second and shortens a long one by limits of its own: to at most 5 to 12 seconds where nobody speaks in it and 10 to 12 where someone does, depending on the kind of video.");
    expect(EDITOR_ACTS.length(l)).toBe("Whatever the numbers are, a cut SOCIA makes without a prompt, a reference or a voiceover of yours is trimmed, when it runs longer, to the usual length for its kind of video: at most 12 to 125 seconds, depending on the kind.");
    for (const s of [EDITOR_ACTS.shots(l), EDITOR_ACTS.opener(l), EDITOR_ACTS.length(l)]) expect(s).not.toMatch(/editing style|\byet\b|—|–|undefined|NaN/);
  });
});
