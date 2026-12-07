// What can be counted from a video's transcript (./transcript.ts), and how its
// words are cut into the numbered segments a reading of it cites (./story.ts).
// Pure, and never stored: worked out again from the kept words whenever it is
// needed, so a change to these rules changes no row.
//
// Every number here is counted from a recogniser's output: it is "counted from
// the transcript", never measured. A recogniser writes down sung words as it
// does spoken ones, so restsOnSpeech says when the words may be taken as said.
// Nothing here decides what a word means: only where words fall in time, and
// whether one ends with a sentence's closing mark.

import type { HeardWord, Transcript } from "./transcript";

/**
 * SOCIA's own thresholds, not taken from any study: chosen so a segment is about one spoken sentence, a pause is a
 * stop a viewer would hear, and a rate is not given from too little speech to mean anything.
 */
export const SPEECH_RULES = {
  /** A new segment starts after a gap of at least this, in seconds. */
  segmentGapSec: 0.6,
  /** A segment holds at most this many words. */
  segmentMaxWords: 14,
  /** Two words with a gap shorter than this are one stretch of speech when the spoken time is added up. */
  joinGapSec: 0.3,
  /** A gap between two words of at least this is a pause. */
  pauseSec: 0.7,
  /** Words a minute and pauses a minute are not given from fewer words than this, */
  rateMinWords: 10,
  /** or from less spoken time than this, in seconds. */
  rateMinSpokenSec: 3,
  /** The words are taken as said (not sung, not a recogniser's guess at noise) only with at least this many and speech likely. */
  saidMinWords: 10,
} as const;

/** A sentence's closing mark at a word's end, after any closing quote or bracket. */
const CLOSES = /[.!?…。！？]["'’”»)\]]*$/;

/** One numbered stretch of the transcript. `n` counts from 1, as segments are numbered when they are sent. Word indexes are into the transcript's words, `to` included. */
export type Segment = { n: number; from: number; to: number; startSec: number; endSec: number };

/**
 * The transcript's words cut into segments, in order: a segment ends at a word that closes a sentence, before a gap
 * of 0.6 s or more, or at 14 words. (A closing mark after an abbreviation ends a segment too: nothing here reads
 * what a word is.)
 */
export function segmentsOf(words: readonly HeardWord[]): Segment[] {
  const out: Segment[] = [];
  let from = 0;
  // The latest end so far in this segment: two words can overlap, and a gap is from there to the next start.
  let reach = 0;
  for (let i = 0; i < words.length; i++) {
    reach = i === from ? words[i].e : Math.max(reach, words[i].e);
    const next = words[i + 1];
    const end = !next || CLOSES.test(words[i].t) || next.s - reach >= SPEECH_RULES.segmentGapSec || i - from + 1 >= SPEECH_RULES.segmentMaxWords;
    if (!end) continue;
    out.push({ n: out.length + 1, from, to: i, startSec: words[from].s, endSec: reach });
    from = i + 1;
  }
  return out;
}

export type SpeechFacts = {
  /** How many words the recogniser wrote down. */
  words: number;
  /** When the first word starts, and the last one ends; null with no words. */
  firstWordSec: number | null;
  lastWordSec: number | null;
  /** How long words are being said, with gaps under 0.3 s between them counted as speech. */
  spokenSec: number;
  /** That time as a share of the video, 0 to 1. */
  share: number;
  /** Words a minute of spoken time; null under 10 words or 3 s of spoken time. */
  wordsPerMin: number | null;
  /** Pauses (gaps of 0.7 s or more between words) a minute, from the first word to the last; null as for words a minute. */
  pausesPerMin: number | null;
  /** The longest pause; 0 when no gap between two words is a pause; null with fewer than two words. */
  longestPauseSec: number | null;
};

const r2 = (n: number) => Math.round(n * 100) / 100;
const r1 = (n: number) => Math.round(n * 10) / 10;

/** What is counted from a kept transcript. Its words are in the order they start (./transcript.ts keeps them so). */
export function speechFacts(t: Pick<Transcript, "words" | "videoSec">): SpeechFacts {
  const w = t.words;
  if (!w.length) return { words: 0, firstWordSec: null, lastWordSec: null, spokenSec: 0, share: 0, wordsPerMin: null, pausesPerMin: null, longestPauseSec: null };
  // Spoken time: the words' own intervals, joined where the gap between them is short.
  let spoken = 0;
  let [a, b] = [w[0].s, w[0].e];
  // Gaps between words: from the latest end so far to the next start (two words can overlap).
  let reach = w[0].e;
  let pauses = 0;
  let longest = 0;
  for (const x of w.slice(1)) {
    const gap = x.s - reach;
    if (gap >= SPEECH_RULES.pauseSec) pauses++;
    if (gap > longest && gap >= SPEECH_RULES.pauseSec) longest = gap;
    reach = Math.max(reach, x.e);
    if (x.s - b < SPEECH_RULES.joinGapSec) b = Math.max(b, x.e);
    else { spoken += b - a; [a, b] = [x.s, x.e]; }
  }
  spoken += b - a;
  const first = w[0].s;
  const last = reach;
  const enough = w.length >= SPEECH_RULES.rateMinWords && spoken >= SPEECH_RULES.rateMinSpokenSec;
  const span = last - first;
  return {
    words: w.length,
    firstWordSec: r2(first),
    lastWordSec: r2(last),
    spokenSec: r2(spoken),
    share: t.videoSec > 0 ? Math.round(Math.min(1, spoken / t.videoSec) * 1000) / 1000 : 0,
    wordsPerMin: enough ? r1(w.length / (spoken / 60)) : null,
    pausesPerMin: enough && span > 0 ? r1(pauses / (span / 60)) : null,
    longestPauseSec: w.length >= 2 ? r2(longest) : null,
  };
}

/**
 * Whether a video's words may be taken as said: at least 10 of them, and the reader's speech detector judged speech
 * likely (lib/editingDna/readFile.ts). A recogniser writes down the words of a song too, so a video with words and
 * no likely speech counts for nothing said, and its words are not read for how it is told. Speech not judged at all
 * (null) is not taken as likely.
 */
export function restsOnSpeech(told: { words: number; speechLikely: boolean | null | undefined }): boolean {
  return told.words >= SPEECH_RULES.saidMinWords && told.speechLikely === true;
}
