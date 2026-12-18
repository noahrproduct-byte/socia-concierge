// A silence is dead air only when the picture is too. The pause remover and the pacing rules go by sound alone, so a
// drag across a calendar, a cake being iced or the stare before a laugh was cut out as "a pause" (trial of 2026-12-18:
// the model asked for the whole drag, and the cut lost 5 of its 7 seconds). In a kind of video people watch for its
// picture, a silence stays where SOCIA saw something worth showing; one where nothing happens (loading, waiting) goes,
// and so does every pause of somebody only talking, in any kind of video: a story told to camera has the same dead air
// as advice does (review of 2026-12-18). A pause the model held on purpose is its own (`intent.pause`), and somebody
// who asks for every pause out gets that. Only for a cut whose kind was read (STUDIO_CRAFT).
import type { ClipForEdl } from "@/lib/studioClips/edl";
import { paceAsked, type SpeechPace } from "@/lib/studioClips/speech";
import type { TranscriptWord } from "@/lib/studioClips/types";
import { KINDS, type Kind } from "./kinds";
import { cleanRead } from "./read";

const GAPS = "(?:pauses?|silences?|gaps?|dead air|breaths?)\\b";
const EVERY_PAUSE = new RegExp(`\\b(?:cut|cutting|remove|take|taking|get rid of|delete|trim|edit|strip|lose|drop)\\b[^.;!?]{0,16}\\b(?:every|all|any)\\b[^.;!?]{0,16}\\b${GAPS}|\\b(?:no|zero|without(?: any)?)\\s+(?:more\\s+)?${GAPS}|\\bjump[- ]?cuts?\\b`, "gi");
/** Said just before it, the ask is the other way round: "don't cut out every pause", "no jump cuts". */
const REFUSED = /(?:\b(?:don't|dont|do not|never|not|without|avoid|stop|instead of|rather than)(?:\s+(?:you|want|need|use|using|add|adding|make|making|do|have|any|to|please|just|ever|so|many|too)){0,4}|\bno(?:\s+(?:more|harsh|hard|choppy|random))?)\s+$/i;
/** Whether they ask for every pause out, however they put it; the last thing they say about it counts. */
export function everyPauseOut(asked: string | null | undefined): boolean {
  const t = (asked ?? "").replace(/[\u2018\u2019\u02bc]/g, "'");
  let out = false;
  for (const m of t.matchAll(EVERY_PAUSE)) out = !REFUSED.test(t.slice(0, m.index));
  return out;
}
/** How tight the talking is cut: as asked, else the style's own pace. Without a kind read, by the older words (speech.ts). */
export const paceFor = (read: unknown, asked: string | null | undefined, fallback: SpeechPace): SpeechPace => (cleanRead(read) ? (everyPauseOut(asked) ? "jump" : fallback) : paceAsked(asked, fallback));

/** What a moment's label says when the moment is somebody talking, and nothing more. */
const TALK = /\b(talk|speak|say|tell|explain|describ|introduc|discuss|answer|ask|pitch|address|interview|present|narrat|chat|convers|monolog|story ?tell|to (the )?camera|punchline|opinion|testimon)/i;
/** From this share of a moment with words in it, the moment is talk: its silences are the pauses between them. */
const TALK_SHARE = 0.35;

/** The share of a stretch somebody speaks in; the breath between two words counts as speech. */
function spokenShare(words: TranscriptWord[], start: number, end: number): number {
  let said = 0, upTo = start;
  for (const w of [...words].sort((a, b) => a.startMs - b.startMs)) {
    const a = w.startMs / 1000, b = w.endMs / 1000;
    if (b <= start || a >= end) continue;
    const from = a - upTo < 0.6 ? upTo : a, to = Math.min(end, b);
    if (to > from) { said += to - Math.max(start, from); upTo = Math.max(upTo, to); }
  }
  return said / (end - start);
}

/** The stretches of a clip SOCIA saw something in, from its card: never its weak moments, a label for the whole clip, or somebody only talking. */
export function seenIn(card: { moments?: { start: number; end: number; label: string; strength: string }[] | null } | null | undefined, words?: TranscriptWord[] | null): { start: number; end: number }[] {
  const said = words ?? [];
  const talk = (m: { start: number; end: number; label: string }) => { const share = said.length ? spokenShare(said, m.start, m.end) : 0; return share >= TALK_SHARE || (share > 0 && TALK.test(m.label)); };
  return (card?.moments ?? []).filter((m) => m.strength !== "weak" && m.label !== "whole clip" && m.end > m.start && !talk(m)).map((m) => ({ start: m.start, end: m.end }));
}

/** Whether a silence of this cut is kept for what it shows: most of it lies in something SOCIA saw. Null when silences are judged by sound alone. */
export function silenceShows(read: unknown, clips: Pick<ClipForEdl, "id" | "seen">[], /** what the person asked for */ asked?: string | null): ((clipId: string, from: number, to: number) => boolean) | null {
  const r = cleanRead(read);
  if (!r || everyPauseOut(asked)) return null;
  const within = (list: { start: number; end: number }[], from: number, to: number) => list.some((m) => Math.min(m.end, to) - Math.max(m.start, from) >= (to - from) * 0.6);
  // The model saw the footage and says which silences the video needs: a stare between two lines, a pour somebody talks
  // at both ends of. What a moment's label and its share of speech can tell only adds to that.
  const needed = (clipId: string, from: number, to: number) => within((r.quiet ?? []).filter((q) => q.clipId === clipId), from, to);
  const kind: Kind = KINDS[r.kind], also: Kind | null = r.also ? KINDS[r.also] : null;
  if (kind.carrier === "words" && r.carrier === "words" && (also?.carrier ?? "words") === "words") return r.quiet?.length ? needed : null;
  const seen = new Map(clips.map((c) => [c.id, c.seen ?? []]));
  return (clipId, from, to) => needed(clipId, from, to) || within(seen.get(clipId) ?? [], from, to);
}
