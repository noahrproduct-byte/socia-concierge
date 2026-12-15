// When an on-screen line is up, from the words it belongs to. In the founder ad (build 0f98c75c, 2026-12-14) five lines
// came on 5 to 10 s after their words. Most of that was SOCIA's own steps: the pacing shortened shots and left the lines
// at their old seconds, then "keep everything I say" put the words back and moved the lines on by as much again. Those
// steps now carry the lines (linesAfterCut). The model also names the words a line goes with (RawEdl text `said`), so
// its place is found in the cut instead of resting on a time the model worked out. Pure.
import { nextMoment } from "./keepWords";
import { outputSecAt } from "./outputTime";
import { timeline } from "./timeline";
import type { Edl, TranscriptWord } from "./types";

type Words = Record<string, TranscriptWord[] | null | undefined>;
type Timed = { at: number; end?: number; text: string; role?: string; said?: string };

const r2 = (n: number) => Math.round(n * 100) / 100;
const norm = (w: string) => w.toLowerCase().replace(/[‘’]/g, "'").replace(/[^\p{L}\p{N}%$']/gu, "");
const tokens = (t: string) => t.split(/\s+/).map(norm).filter(Boolean);

/** Share of the named words that has to be heard, in order, for a place in the cut to be theirs. */
const HEARD_SHARE = 0.7;
/** The least a line is cut to so the next one can come on with its own words. */
const MIN_LINE_SEC = 1;

/** The words heard in the cut, in order, at their output second. */
function heard(edl: Edl, words: Words): { w: string; at: number }[] {
  const tl = timeline(edl);
  return edl.segments.flatMap((s, i) => (s.volume === 0 ? [] : (words[s.clipId] ?? [])
    .filter((x) => x.startMs / 1000 >= s.in && x.startMs / 1000 < s.out)
    .map((x) => ({ w: norm(x.text), at: outputSecAt(edl, i, x.startMs / 1000, tl) }))
    .filter((x) => x.w)));
}

/** Where `said` is heard at or after `from`: the best match, the first of equals; null when the cut doesn't have it. */
function findSaid(said: string[], list: { w: string; at: number }[], from: number): number | null {
  let best: { at: number; score: number } | null = null;
  for (let i = 0; i < list.length; i++) {
    if (list[i].at < from || !said.includes(list[i].w)) continue;
    // The named words in order from here, letting a word or two the model left out pass between them.
    let hits = 0, j = i;
    const last = Math.min(list.length, i + said.length + 3);
    for (const w of said) {
      let k = j;
      while (k < last && list[k].w !== w) k++;
      if (k < last) { hits++; j = k + 1; }
    }
    if (hits / said.length < HEARD_SHARE) continue;
    // Of equal matches, the one with the fewest other words in it ("no" is said three times before "no spending hours").
    const score = hits / said.length - (j - i - hits) * 0.001;
    if (!best || score > best.score + 1e-9) best = { at: list[i].at, score };
  }
  return best?.at ?? null;
}

/**
 * Each line that names the words it belongs to (`said`) on from the moment they start in this cut, for as long as it
 * was to be up, and off by the time the next such line comes on. A line that names none, one whose words are not in
 * the cut, and the opening line keep the time they had.
 */
export function timeToWords<T extends Timed>(lines: T[], edl: Edl, words: Words): T[] {
  if (!edl.segments.length || !lines.some((t) => t.said?.trim())) return lines;
  const list = heard(edl, words);
  const total = timeline(edl).durationSec;
  let from = 0;
  const placed = lines.map((t) => {
    const said = tokens(t.said ?? "");
    if (!said.length || t.role === "opening") return null;
    // Lines come in the order they are said; one given out of order is looked for in the whole cut.
    const at = findSaid(said, list, from) ?? findSaid(said, list, 0);
    if (at == null) return null;
    from = at + 0.01;
    return at;
  });
  return lines.map((t, i) => {
    const at = placed[i];
    if (at == null) return t;
    const next = Math.min(...placed.filter((p): p is number => p != null && p > at + 0.01));
    let end = Math.min(total, at + Math.max(MIN_LINE_SEC, (t.end ?? t.at + 2.5) - t.at));
    if (end > next && next - at >= MIN_LINE_SEC) end = next;
    return { ...t, at: r2(at), end: r2(end) };
  });
}

/** `said` put back on the cut's lines from the model's, by their words: a step in between may drop, add or shorten one. */
export function withSaid<T extends { text: string }>(lines: T[], raw: { text: string; said?: string }[] | undefined): (T & { said?: string })[] {
  const flat = (s: string) => tokens(s).join(" ");
  return lines.map((t) => {
    const mine = flat(t.text);
    const r = mine ? raw?.find((x) => typeof x.text === "string" && x.said?.trim() && flat(x.text).startsWith(mine)) : undefined;
    return r ? { ...t, said: r.said } : t;
  });
}

/** The cut's lines timed to the words the model named for them. The same object when nothing moves. */
export function linesToWords(edl: Edl, raw: { text: string; said?: string }[] | undefined, words: Words): Edl {
  const named = withSaid(edl.text, raw);
  const timed = timeToWords(named, edl, words);
  if (timed.every((t, i) => t.at === edl.text[i].at && t.end === edl.text[i].end)) return edl;
  return { ...edl, text: edl.text.map((t, i) => ({ ...t, at: timed[i].at, end: timed[i].end })) };
}

/**
 * The lines after pauses came out of the cut: each stays with the moment it was on, for as long as it was up. One whose
 * moment was itself taken out goes to the next moment that stayed.
 */
export function linesAfterCut(before: Edl, after: Edl): Edl["text"] {
  if (!before.text.length || !before.segments.length || !after.segments.length) return before.text;
  const total = timeline(after).durationSec;
  return before.text.map((t) => {
    const at = nextMoment(before, after, t.at);
    if (at == null || Math.abs(at - t.at) < 0.02) return t;
    return { ...t, at, end: r2(Math.min(total, at + (t.end - t.at))) };
  });
}
