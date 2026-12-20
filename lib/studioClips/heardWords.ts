/**
 * Which words of the clips a cut lets people hear (STUDIO_CRAFT): the repairs, saves and theme re-cuts of a cut whose kind
 * was read ask here before they move a shot. A voice that runs on over the next shot (voiceTail) is heard too.
 */
import type { ClipForEdl } from "./edl";
import type { EdlSegment, TranscriptWord } from "./types";

export type Heard = Pick<EdlSegment, "clipId" | "in" | "out" | "volume" | "voiceTail">;
type Clips = Map<string, Pick<ClipForEdl, "words">>;

const mid = (w: TranscriptWord): number => (w.startMs + w.endMs) / 2000;
const hears = (s: Heard, t: number): boolean => s.volume !== 0 && t >= s.in && t <= s.out + (s.voiceTail ?? 0);
const times = (list: Heard[], id: string, t: number): number => list.filter((s) => s.clipId === id && hears(s, t)).length;
const anyWord = (list: Heard[], clips: Clips, test: (id: string, t: number) => boolean): boolean =>
  [...new Set(list.map((s) => s.clipId))].some((id) => clips.get(id)?.words?.some((w) => test(id, mid(w))));

/** A whole cut as it is played: a voice runs on only over a shot that follows, and no longer than that shot. */
export const played = <S extends Heard>(cut: S[]): S[] =>
  cut.map((s, i) => { const next = cut[i + 1], tail = next ? Math.min(s.voiceTail ?? 0, next.out - next.in) : 0; return tail === (s.voiceTail ?? 0) ? s : { ...s, voiceTail: tail }; });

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
