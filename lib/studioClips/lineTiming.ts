// The on-screen lines, when the shots under them move. In the founder ad (build 0f98c75c, 2026-12-14) five lines came on
// 5 to 10 s after their words: the pacing shortened shots and left the lines at their old seconds, then "keep everything
// I say" put the words back and moved the lines on by as much again. The model also names the words a line goes with
// (RawEdl text `said`), so its first time is found in the cut instead of resting on one the model worked out. Pure.
import { nextMoment } from "./keepWords";
import { outputSecAt } from "./outputTime";
import { timeline } from "./timeline";
import type { Edl, TranscriptWord } from "./types";

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * The lines of `before` on the cut as it is in `after`: each stays with the moment it was on, for as long as it was up.
 * One whose moment was itself taken out goes to the next moment that stayed.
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

type Words = Record<string, TranscriptWord[] | null | undefined>;
type Timed = { at: number; end?: number; text: string; role?: string; said?: string };

const norm = (w: string) => w.toLowerCase().replace(/[‘’]/g, "'").replace(/[^\p{L}\p{N}%$']/gu, "");
const tokens = (t: string | undefined) => (typeof t === "string" ? t.split(/\s+/).map(norm).filter(Boolean) : []);

/** Share of the named words that has to be heard, in order, for a place in the cut to be theirs. */
const HEARD_SHARE = 0.7;
/** Fewer named words than this ("so", "no more") can be said anywhere: they place a line only when said once. */
const ENOUGH_WORDS = 3;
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

/** Where `said` is heard: the best match, and of equal ones (a phrase said twice) the one nearest the line's own time. */
function findSaid(said: string[], list: { w: string; at: number }[], near: number): number | null {
  const found: { at: number; score: number }[] = [];
  for (let i = 0; i < list.length; i++) {
    if (!said.includes(list[i].w)) continue;
    // The named words in order from here, letting a word or two the model left out pass between them.
    let hits = 0, j = i;
    const last = Math.min(list.length, i + said.length + 3);
    for (const w of said) {
      let k = j;
      while (k < last && list[k].w !== w) k++;
      if (k < last) { hits++; j = k + 1; }
    }
    if (hits / said.length < (said.length < ENOUGH_WORDS ? 1 : HEARD_SHARE)) continue;
    // Fewer other words in it is the better match ("no" is said three times before "no spending hours").
    found.push({ at: list[i].at, score: hits / said.length - (j - i - hits) * 0.001 });
  }
  if (!found.length) return null;
  const top = Math.max(...found.map((f) => f.score));
  const best = found.filter((f) => f.score > top - 1e-9);
  if (said.length < ENOUGH_WORDS && best.length > 1) return null;
  return best.reduce((b, f) => (Math.abs(f.at - near) < Math.abs(b.at - near) ? f : b)).at;
}

const TIME = /\b\d+(?:[.:]\d+)?\s*(?:s|secs?|seconds?|min|minutes?)\b|\b\d+:\d\d\b|\bat (?:the )?(?:\d|start|beginning|end|very)|\b(?:first|last|opening|final) (?:\d|few|second|frame|shot|clip)/i;
/** How far from a line's words in the request a time still reads as that line's. */
const NEAR_CHARS = 60;

/** Whether the person gave this line a time themselves, beside its words in the request: that time is theirs. */
export function timedByPerson(text: string, asked: string | null | undefined): boolean {
  const flat = (t: string) => t.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[ \t]+/g, " ");
  const p = flat(asked ?? ""), line = flat(text).trim();
  if (!line) return false;
  for (let i = p.indexOf(line); i >= 0; i = p.indexOf(line, i + 1)) {
    // The same line of the request, and no further than the next quoted line.
    const lead = p.slice(Math.max(0, i - NEAR_CHARS), i).replace(/["']$/, "").split("\n").at(-1)!.split('"');
    // After another quoted line, the words up to a comma or "and" are still about that one.
    const before = lead.length > 1 ? lead.at(-1)!.split(/[,;]|\band\b|\bthen\b/).at(-1)! : lead[0];
    const after = p.slice(i + line.length, i + line.length + NEAR_CHARS).replace(/^["']/, "").split(/[\n"]/)[0];
    if (TIME.test(before) || TIME.test(after)) return true;
  }
  return false;
}

/**
 * Each line that names the words it belongs to (`said`) on from the moment they start in this cut, for as long as it
 * was to be up, and off by the time the next such line comes on. A line that names none, one whose words are not in
 * the cut, the opening line, and one the person gave a time themselves keep the time they had.
 */
export function timeToWords<T extends Timed>(lines: T[], edl: Edl, words: Words, asked?: string | null): T[] {
  if (!edl.segments.length || !lines.some((t) => tokens(t.said).length)) return lines;
  const list = heard(edl, words);
  const total = timeline(edl).durationSec;
  const placed = lines.map((t) => {
    const said = tokens(t.said);
    return !said.length || t.role === "opening" || timedByPerson(t.text, asked) ? null : findSaid(said, list, t.at);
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
