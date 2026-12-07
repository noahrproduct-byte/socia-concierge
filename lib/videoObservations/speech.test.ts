// What is counted from a transcript, and how it is cut into segments (lib/videoObservations/speech.ts). Pure; every
// word here is made up.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SPEECH_RULES, restsOnSpeech, segmentsOf, speechFacts } from "./speech";
import type { HeardWord } from "./transcript";

const w = (t: string, s: number, e: number): HeardWord => ({ t, s, e, c: null });
/** `n` words of 0.3 s each, one every `every` seconds from `from`. */
const run = (n: number, from = 0, every = 0.35, t = (i: number) => `w${i}`): HeardWord[] => Array.from({ length: n }, (_, i) => w(t(i), Math.round((from + i * every) * 1000) / 1000, Math.round((from + i * every + 0.3) * 1000) / 1000));

describe("the segments a reading cites", () => {
  it("none from no words; one from one word; numbered from 1, covering every word once, in order", () => {
    expect(segmentsOf([])).toEqual([]);
    expect(segmentsOf([w("hi", 1, 1.2)])).toEqual([{ n: 1, from: 0, to: 0, startSec: 1, endSec: 1.2 }]);
    const segs = segmentsOf(run(40));
    expect(segs.map((s) => s.n)).toEqual(segs.map((_, i) => i + 1));
    expect(segs[0].from).toBe(0);
    expect(segs[segs.length - 1].to).toBe(39);
    for (let i = 1; i < segs.length; i++) expect(segs[i].from).toBe(segs[i - 1].to + 1);
  });

  it("a sentence's closing mark ends a segment, after a closing quote or bracket too; a mark inside a word does not", () => {
    const words = [w("Hello.", 0, 0.3), w("Is", 0.35, 0.5), w("it?", 0.55, 0.7), w("Yes!”", 0.75, 0.9), w("so…", 0.95, 1.1), w("(really.)", 1.15, 1.3), w("3.5", 1.35, 1.5), w("percent", 1.55, 1.7)];
    expect(segmentsOf(words).map((s) => [s.from, s.to])).toEqual([[0, 0], [1, 2], [3, 3], [4, 4], [5, 5], [6, 7]]);
    // Commas, colons and dashes do not.
    expect(segmentsOf([w("one,", 0, 0.2), w("two:", 0.25, 0.4), w("three-", 0.45, 0.6), w("four", 0.65, 0.8)])).toHaveLength(1);
  });

  it("a gap of 0.6 s or more ends a segment; 0.59 s does not; the gap is from the latest end so far, so an overlapping word counts", () => {
    expect(segmentsOf([w("a", 0, 0.3), w("b", 0.9, 1.0)])).toHaveLength(2);
    expect(segmentsOf([w("a", 0, 0.3), w("b", 0.89, 1.0)])).toHaveLength(1);
    // "a" runs on past "b": the gap to "c" is from "a"'s end, so there is none, though "b" ended 0.8 s before "c".
    expect(segmentsOf([w("a", 0, 2.0), w("b", 0.5, 0.8), w("c", 1.6, 1.8)]).map((s) => [s.from, s.to, s.endSec])).toEqual([[0, 2, 2.0]]);
    expect(segmentsOf([w("a", 0, 0.3), w("b", 0.1, 1.0), w("c", 1.6, 1.7)]).map((s) => [s.from, s.to, s.endSec])).toEqual([[0, 1, 1.0], [2, 2, 1.7]]);
    expect(SPEECH_RULES.segmentGapSec).toBe(0.6);
  });

  it("at most 14 words in a segment, however the words run on", () => {
    const segs = segmentsOf(run(30));
    expect(segs.map((s) => s.to - s.from + 1)).toEqual([14, 14, 2]);
    expect(segmentsOf(run(14)).length).toBe(1);
    expect(segmentsOf(run(15)).length).toBe(2);
  });
});

describe("what is counted from the transcript", () => {
  it("no words: nothing counted is made up; the rates are not given, and no pause is said to be 0", () => {
    expect(speechFacts({ words: [], videoSec: 30 })).toEqual({ words: 0, firstWordSec: null, lastWordSec: null, spokenSec: 0, share: 0, wordsPerMin: null, pausesPerMin: null, longestPauseSec: null });
    expect(speechFacts({ words: [w("hi", 2, 2.5)], videoSec: 30 })).toEqual({ words: 1, firstWordSec: 2, lastWordSec: 2.5, spokenSec: 0.5, share: 0.017, wordsPerMin: null, pausesPerMin: null, longestPauseSec: null });
  });

  it("spoken time joins words with gaps under 0.3 s and not 0.3 s or more; the share is of the video, at most 1", () => {
    expect(speechFacts({ words: [w("a", 0, 1), w("b", 1.29, 2)], videoSec: 10 }).spokenSec).toBe(2);
    expect(speechFacts({ words: [w("a", 0, 1), w("b", 1.3, 2)], videoSec: 10 }).spokenSec).toBe(1.7);
    // Overlapping words are not counted twice.
    expect(speechFacts({ words: [w("a", 0, 2), w("b", 0.5, 1), w("c", 1.5, 3)], videoSec: 10 }).spokenSec).toBe(3);
    expect(speechFacts({ words: [w("a", 0, 10.4)], videoSec: 10 }).share).toBe(1);
  });

  it("words a minute are of spoken time, and not given under 10 words or under 3 s of spoken time", () => {
    // 10 words, 0.3 s each with 0.05 s gaps: one stretch of 3.45 s.
    const ten = speechFacts({ words: run(10), videoSec: 30 });
    expect([ten.words, ten.spokenSec, ten.wordsPerMin]).toEqual([10, 3.45, Math.round((10 / (3.45 / 60)) * 10) / 10]);
    expect(speechFacts({ words: run(9), videoSec: 30 }).wordsPerMin).toBeNull();
    // 10 words in under 3 s of speech: not given.
    const quick = Array.from({ length: 10 }, (_, i) => w(`q${i}`, i * 0.25, i * 0.25 + 0.2));
    expect(speechFacts({ words: quick, videoSec: 30 })).toMatchObject({ spokenSec: 2.45, wordsPerMin: null, pausesPerMin: null });
  });

  it("a pause is a gap of 0.7 s or more; 0.69 s is not; pauses a minute are over the time from the first word to the last", () => {
    const words = [...run(5, 0), ...run(5, 2.15), ...run(5, 4.2)];
    // Gaps: from 1.7 to 2.15 (0.45 s, not a pause), from 3.85 to 4.2 (0.35 s): none.
    expect(speechFacts({ words, videoSec: 30 })).toMatchObject({ longestPauseSec: 0, pausesPerMin: 0 });
    const paused = [...run(5, 0), ...run(5, 2.4), ...run(5, 5.5)];
    // Gaps: 1.7 to 2.4 is 0.7 s (a pause); 4.1 to 5.5 is 1.4 s (a pause). The last word ends at 7.2 s: 2 in 7.2 s.
    const f = speechFacts({ words: paused, videoSec: 30 });
    expect([f.longestPauseSec, f.pausesPerMin, f.firstWordSec, f.lastWordSec]).toEqual([1.4, Math.round((2 / (7.2 / 60)) * 10) / 10, 0, 7.2]);
    const almost = [...run(5, 0), ...run(5, 2.39)];
    expect(speechFacts({ words: almost, videoSec: 30 }).longestPauseSec).toBe(0);
    expect(SPEECH_RULES.pauseSec).toBe(0.7);
  });
});

describe("when the words are taken as said", () => {
  it("only with at least 10 words and speech judged likely: a song's words, or speech not judged, count for nothing said", () => {
    expect(restsOnSpeech({ words: 10, speechLikely: true })).toBe(true);
    expect(restsOnSpeech({ words: 9, speechLikely: true })).toBe(false);
    expect(restsOnSpeech({ words: 0, speechLikely: true })).toBe(false);
    for (const speechLikely of [false, null, undefined]) expect(restsOnSpeech({ words: 500, speechLikely })).toBe(false);
  });
});

describe("what the code says about its numbers", () => {
  it("nothing in the heard modules calls a count measured or gives an accuracy, and no word is matched to decide what it means", () => {
    for (const file of ["speech.ts", "transcript.ts", "story.ts", "vocab.ts"]) {
      const src = readFileSync(join(__dirname, file), "utf8");
      // "never measured" is how the headers say what a count is not; no other use is allowed.
      expect([file, src.replace(/never (a )?measure(d|ment)/g, "").match(/\bmeasured\b|\baccura(te|cy)\b|\d+(\.\d+)?\s?%/gi)]).toEqual([file, null]);
      expect([file, /\u2014/.test(src)]).toEqual([file, false]);
    }
  });
});
