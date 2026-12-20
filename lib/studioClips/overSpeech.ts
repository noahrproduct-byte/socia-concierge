// Footage shown while someone keeps talking (a cutaway, B-roll): the oldest move there is in a talking video, and until
// 2026-12-18 one the cut model could not ask for. It could only put a silent shot between two sentences, which stops
// the talk. It names the footage and the words it goes with (RawEdl `over`); here it lands on those words in the cut as
// it is. It keeps those words (BrollItem `said`) and is placed on them again each time SOCIA saves the cut it is making,
// because pacing, the look and the person's instructions all move them. Pure.
import { saidAt } from "./lineTiming";
import { coverSpans } from "./oneClip";
import { outputSpans } from "./outputTime";
import { timeline } from "./timeline";
import type { BrollItem, Edl, TranscriptWord } from "./types";

/** What the cut model asks for: this stretch of this clip, from the moment these words are said. */
export type RawOver = { clipId?: unknown; in?: unknown; out?: unknown; said?: unknown };

/** Shorter can't be taken in; longer and the person talking is lost. */
export const OVER_SEC = { min: 1, max: 5 };
const OVER_MAX = 12;
/** The talk is seen and heard before anything goes over it, and at its end. */
const CLEAR_SEC = { start: 1, end: 0.8 };
/** Back to the face for less than this reads as a mistake: the footage runs on to the cut, or to the next footage. */
const FLASH_SEC = 0.5;

const r2 = (n: number) => Math.round(n * 100) / 100;
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

export type OverClip = { id: string; durationSec: number; words?: TranscriptWord[] | null };

/** The model's list, bounded to real clips and real times. */
export function cleanOver(raw: unknown, clips: OverClip[]): BrollItem[] {
  const byId = new Map(clips.map((c) => [c.id, c]));
  return (Array.isArray(raw) ? raw : []).flatMap((o: RawOver | null, i) => {
    const c = typeof o?.clipId === "string" ? byId.get(o.clipId) : undefined;
    if (!c || !num(o?.in) || !num(o?.out) || typeof o?.said !== "string" || !o.said.trim()) return [];
    const from = Math.max(0, Math.min(o.in, o.out)), to = Math.min(c.durationSec, Math.max(o.in, o.out), from + OVER_SEC.max);
    return to - from < OVER_SEC.min ? [] : [{ id: `b${i + 1}`, clipId: c.id, in: r2(from), out: r2(to), at: 0, said: o.said.trim().slice(0, 160) }];
  }).slice(0, OVER_MAX);
}

/**
 * The cut with its named footage on the words it goes with. One whose words are not in the cut, that would play over
 * its own clip, over a shot where nobody talks, or over other footage, is left out; so is any the person said must not
 * be seen (`hidden`). Footage with no words (a person's own, a theme's) is left as it is.
 */
export function layOver(edl: Edl, clips: OverClip[], hidden: (clipId: string, from: number, to: number) => boolean = () => false): Edl {
  const asked = (edl.broll ?? []).filter((b) => b.said);
  if (!asked.length || !edl.segments.length) return edl;
  const words = Object.fromEntries(clips.map((c) => [c.id, c.words])), length = new Map(clips.map((c) => [c.id, c.durationSec]));
  const tl = timeline(edl), spans = outputSpans(edl), covers = coverSpans(edl, tl), end = tl.durationSec;
  const own = (edl.broll ?? []).filter((b) => !b.said);
  // Over the opening only where the footage under it is covered anyway.
  const clear = (t: number) => t >= Math.max(CLEAR_SEC.start, edl.grid?.sec ?? 0) || covers.some((c) => t >= c.at - 0.05 && t < c.end);
  const talks = (i: number) => edl.segments[i].volume !== 0 && (words[edl.segments[i].clipId] ?? []).some((w) => w.startMs / 1000 < edl.segments[i].out && w.endMs / 1000 > edl.segments[i].in);
  const found = asked.flatMap((b) => { const at = saidAt(b.said!, edl, words, b.at); return at == null ? [] : [{ ...b, at: r2(at) }]; }).sort((a, b) => a.at - b.at);
  const out: BrollItem[] = [];
  found.forEach((b, i) => {
    const before = out.at(-1), freeFrom = before ? before.at + before.out - before.in : 0;
    const at = Math.max(b.at, b.at < freeFrom && freeFrom - b.at < FLASH_SEC ? freeFrom : b.at);
    if (at < freeFrom - 0.005 || !clear(at) || hidden(b.clipId, b.in, b.out)) return;
    const next = found[i + 1]?.at ?? Infinity;
    let stop = Math.min(at + (b.out - b.in), end - CLEAR_SEC.end, next);
    // Run on over a flash of the face, as far as the clip has footage.
    const cut = [next, ...spans.map((s) => s.end)].filter((t) => t > stop && t - stop < FLASH_SEC && t <= end - CLEAR_SEC.end).sort((x, y) => x - y)[0];
    if (cut != null && b.in + cut - at <= (length.get(b.clipId) ?? 0) && !hidden(b.clipId, b.in, b.in + cut - at)) stop = cut;
    if (stop - at < OVER_SEC.min - 0.01) return;
    const under = spans.flatMap((s, k) => (s.start < stop - 0.05 && s.end > at + 0.05 ? [k] : []));
    if (!under.every((k) => talks(k) && edl.segments[k].clipId !== b.clipId) || own.some((o) => o.at < stop && o.at + o.out - o.in > at)) return;
    out.push({ ...b, id: `b${out.length + 1}`, at: r2(at), out: r2(b.in + stop - at) });
  });
  const all = [...own, ...out];
  if (all.length) return { ...edl, broll: all };
  const { broll: _b, ...rest } = edl; void _b;
  return rest as Edl;
}

/**
 * A save that is not the make screen's: footage the person moved or trimmed is theirs from then on, and no longer
 * follows its words. What they left alone still does, when the video is made again.
 */
export function ownWhatMoved(edl: Edl, stored: Edl | null | undefined): Edl {
  if (!edl.broll?.some((b) => b.said)) return edl;
  const same = (b: BrollItem) => (stored?.broll ?? []).some((o) => o.said === b.said && o.clipId === b.clipId && o.in === b.in && o.out === b.out && o.at === b.at);
  return { ...edl, broll: edl.broll.map((b) => { if (!b.said || same(b)) return b; const { said: _s, ...own } = b; void _s; return own; }) };
}

/** The cut model's field for it, and how it is told to use it. */
export const OVER_SCHEMA = { type: "array", items: { type: "object", additionalProperties: false, properties: { clipId: { type: "string" }, in: { type: "number" }, out: { type: "number" }, said: { type: "string" } }, required: ["clipId", "in", "out", "said"] } } as const;

export const OVER_RULES = `over: footage shown while someone keeps talking. Their voice plays on and only the picture changes, so the talk is never stopped to show something. Use it when another clip shows the very thing being said (the place, the product, the hands, the result), and to carry a join between two parts of one take. Show it while it is being said, not only after they finish: more than about 10 seconds on one face, with a clip of what they are talking about left unused or kept for the end, needs a reason (a joke, a confession, a reaction that only works unbroken).
- clipId, in, out: the footage, 1 to 5 seconds, from a clip other than the one talking. Its own sound is not heard.
- said: the spoken words it comes on with, 3 to 8 of them, copied exactly from the transcript.
- Stay on the face for a feeling, a joke, a claim that needs trust, and the opening line, unless what is named is stronger to see. Cut away for what the viewer wants to see, then come back.
- Footage that only fills time is worse than the face. [] when nothing given shows what is being said, when nobody talks, or when what people do is the video.
- A clip used here does not also need a segment of its own. A silent shot stays a segment where the video should stop talking and look.`;
