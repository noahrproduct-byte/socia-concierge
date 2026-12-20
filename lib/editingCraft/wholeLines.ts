// A shot of somebody talking starts on the first word of what it is for and ends on the last (STUDIO_CRAFT).
// The model gives its times to about half a second, from lines stamped to the second. One that lands on the last word
// of the sentence before, or on the first word of the one after, was moved to take that whole word in (edl.ts snapTime):
// on 2026-12-18 a shot meant to open on "Well, my name is" opened on "revenue?" and a second of nothing.
import type { TranscriptWord } from "@/lib/studioClips/types";

/** How far an end may move, and how much of the sentence on the wrong side may be given up: its one word, never more. */
const REACH_SEC = 1.5;
/** Left before the first word and after the last, so neither is clipped. */
const ROOM_SEC = 0.08;

/** "Dr. Smith", "J. Cole" and "a.m." go on after their full stop. */
const SHORTENED = /^["'“‘(]*(?:dr|mr|mrs|ms|prof|st|jr|sr|vs|etc|approx|inc|ltd|co|[a-z]|(?:[a-z]\.)+[a-z])\.$/i;
const ends = (w: TranscriptWord) => /[.?!]["'”’)]*$/.test(w.text.trim()) && !SHORTENED.test(w.text.trim());
/** Said in one breath: a word on its own after a silence is a line of its own ("Bye"), never a stray one. */
const BREATH_SEC = 0.7;
/** The next shot picks the take up this soon and is heard too: a sentence across the two is one sentence, with no stray word in it. */
const ON_SEC = 0.75;
/** A shot under 0.8 s is not kept (edl.ts minSegmentSec), and its ends still move onto words and pauses after this: a stray word stays rather than take its shot with it. */
const LEAST_SEC = 1.3;
type Cut = { clipId: string; in: number; out: number; playsOn?: unknown; volume?: number };
const goesOn = (a: Cut | undefined, b: Cut | undefined) => Boolean(a && b && a.clipId === b.clipId && a.volume !== 0 && b.volume !== 0 && b.in > a.in && Math.abs(b.in - a.out) < ON_SEC);

/** The same cuts, with one stray word of a neighbouring sentence left out at either end. Only with punctuation to read sentences from. */
export function wholeLines<S extends Cut>(segments: S[], wordsOf: (clipId: string) => TranscriptWord[] | null | undefined): S[] {
  return segments.map((s, i) => {
    const words = wordsOf(s.clipId);
    if (!words?.length) return s;
    const at = (w: TranscriptWord) => w.startMs / 1000, till = (w: TranscriptWord) => w.endMs / 1000;
    let from = s.in, to = s.out;
    const k = words.findIndex((w) => till(w) > from + 0.02), first = words[k], next = words[k + 1];
    // It starts inside a word, or just before one, that ends a sentence: the shot is for the sentence after it.
    if (!s.playsOn && !goesOn(segments[i - 1], s) && first && next && ends(first) && k > 0 && !ends(words[k - 1]) && at(first) - till(words[k - 1]) < BREATH_SEC && at(first) < from + 0.1 && at(next) - from <= REACH_SEC && till(next) < to) from = Math.max(till(first), at(next) - ROOM_SEC);
    let l = -1;
    for (let j = 0; j < words.length && at(words[j]) < to - 0.02; j++) l = j;
    const last = words[l], prev = words[l - 1], more = words[l + 1];
    // It ends inside a word that begins a sentence: the shot was over with the one before it.
    if (!segments[i + 1]?.playsOn && !goesOn(s, segments[i + 1]) && last && prev && more && at(more) - till(last) < BREATH_SEC && ends(prev) && !ends(last) && till(last) > to - 0.1 && to - till(prev) <= REACH_SEC && at(prev) > from) to = Math.min(at(last), till(prev) + ROOM_SEC);
    return (from === s.in && to === s.out) || to - from < LEAST_SEC ? s : { ...s, in: Math.round(from * 100) / 100, out: Math.round(to * 100) / 100 };
  });
}
