/**
 * Which words of the clips a cut lets people hear (STUDIO_CRAFT): the repairs, saves and theme re-cuts of a cut whose kind
 * was read ask here before they move a shot. A voice that runs on over the next shot (voiceTail) is heard too.
 */
import type { ClipForEdl } from "./edl";
import { segmentFrames } from "./motion";
import { OUTPUT } from "./types";
import type { EdlSegment, TranscriptWord } from "./types";

export type Heard = Pick<EdlSegment, "clipId" | "in" | "out" | "volume" | "voiceTail" | "motion">;
type Clips = Map<string, Pick<ClipForEdl, "words">>;

/** A length in hundredths and the same one in whole frames differ by less than this. */
const FRAME_SEC = 0.02;
const mid = (w: TranscriptWord): number => (w.startMs + w.endMs) / 2000;
const hears = (s: Heard, t: number): boolean => s.volume !== 0 && t >= s.in && t <= s.out + (s.voiceTail ?? 0);
const times = (list: Heard[], id: string, t: number): number => list.filter((s) => s.clipId === id && hears(s, t)).length;
const anyWord = (list: Heard[], clips: Clips, test: (id: string, t: number) => boolean): boolean =>
  [...new Set(list.map((s) => s.clipId))].some((id) => clips.get(id)?.words?.some((w) => test(id, mid(w))));

const rateOf = (s: Heard): number => s.motion?.speed?.rate ?? 1;
/** How long a voice running on past `s` can play over the shot after it: as long as that one is on screen, its speed counted, and not at all from a shot that is itself sped up or slowed down (the player would take the voice from the wrong second). */
export const roomOver = (s: Heard, next: Heard | undefined): number => (next && rateOf(s) === 1 ? segmentFrames(next) / OUTPUT.fps : 0);

/** A whole cut as it is played: a voice runs on only over a shot that follows, and no longer than that shot is on screen. */
export const played = <S extends Heard>(cut: S[]): S[] =>
  cut.map((s, i) => { const whole = s.voiceTail ?? 0, tail = Math.min(whole, roomOver(s, cut[i + 1])); return whole - tail <= FRAME_SEC ? s : { ...s, voiceTail: tail }; });

/** Whether a change takes out a word that is heard now and nowhere else after it: a tidier picture is never worth a missing word. */
export const losesWords = (before: Heard[], after: Heard[], clips: Clips): boolean =>
  anyWord(before, clips, (id, t) => times(before, id, t) > 0 && !times(after, id, t));

/** Whether a word is heard more times after a change than before it, and more than once. */
export const repeatsWords = (before: Heard[], after: Heard[], clips: Clips): boolean =>
  anyWord(after, clips, (id, t) => times(after, id, t) > Math.max(1, times(before, id, t)));

/** The first word a voice running on from `s` to `end` would share with another shot of the clip: said there, or chosen not to be heard there. Null when it shares none. */
export function saidElsewhere(s: Heard, end: number, others: Heard[], clips: Clips): { at: number; by: Heard } | null {
  for (const w of clips.get(s.clipId)?.words ?? []) {
    const t = mid(w);
    if (t <= s.out || t > end) continue;
    const by = others.find((o) => o !== s && o.clipId === s.clipId && t >= o.in && t <= o.out + (o.volume === 0 ? 0 : o.voiceTail ?? 0));
    if (by) return { at: w.startMs / 1000, by };
  }
  return null;
}

/** Whether anything is said in this part of a clip: more than the edge of a word. */
export const saidIn = (words: TranscriptWord[] | null | undefined, from: number, to: number): boolean => Boolean(words?.some((w) => Math.min(to, w.endMs / 1000) - Math.max(from, w.startMs / 1000) > 0.05));

/** How far the voice of two parts of one take joined into one shot runs on past its end. */
export const joinedTail = (a: Heard, b: Heard, out: number): number => Math.max(0, Math.round((Math.max(a.out + (a.voiceTail ?? 0), b.out + (b.voiceTail ?? 0)) - out) * 100) / 100);

/**
 * The last word on every voice that runs on past its shot, whatever moved, shortened or took out the shots around it: it
 * stops before words another shot says, and plays over the next shot only where that one is quiet and long enough. Where it
 * can't, its own picture runs on with it, so the line is still heard. `ranOn` are the shots made longer. Pure.
 */
export function settleVoices<S extends Heard>(cut: S[], clips: Map<string, Pick<ClipForEdl, "words" | "durationSec">>): { cut: S[]; ranOn: S[] } {
  const r2 = (n: number) => Math.round(n * 100) / 100, ranOn: S[] = [];
  if (!cut.some((s) => s.voiceTail)) return { cut, ranOn };
  const out = cut.map((s) => ({ ...s }));
  const talks = (s: Heard, from: number, to: number) => s.volume !== 0 && saidIn(clips.get(s.clipId)?.words, from, to);
  out.forEach((s, i) => {
    if (!s.voiceTail) return;
    if (s.volume === 0) { delete s.voiceTail; return; }
    const whole = s.voiceTail, before = out.map((x) => ({ ...x })), shared = saidElsewhere(s, s.out + whole, out, clips);
    if (shared) {
      const kept = r2(shared.at - s.out);
      if (kept > 0) s.voiceTail = kept; else delete s.voiceTail;
      if (losesWords(before, out, clips)) s.voiceTail = whole;
    }
    const tail = s.voiceTail, next = out[i + 1];
    // Nothing said in what is left of it: there is no voice to carry.
    if (tail && !talks(s, s.out, s.out + tail)) { delete s.voiceTail; return; }
    if (!tail || (next && roomOver(s, next) >= tail - FRAME_SEC && !talks(next, next.in, next.in + tail * Math.max(1, rateOf(next))))) return;
    delete s.voiceTail;
    s.out = r2(Math.max(s.out, Math.min(clips.get(s.clipId)?.durationSec ?? s.out, s.out + tail)));
    ranOn.push(s);
  });
  return { cut: out, ranOn };
}
