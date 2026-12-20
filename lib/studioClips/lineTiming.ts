// The on-screen lines, when the shots under them move. In the founder ad (build 0f98c75c, 2026-12-14) five lines came on
// 5 to 10 s after their words: the pacing shortened shots and left the lines at their old seconds, then "keep everything
// I say" put the words back and moved the lines on by as much again. The model also names the words a line goes with
// (RawEdl text `said`), so its first time is found in the cut instead of resting on one the model worked out. Pure.
import { nextMoment } from "./keepWords";
import { outputSecAt } from "./outputTime";
import { timeline } from "./timeline";
import type { Edl, TranscriptWord } from "./types";

const r2 = (n: number) => Math.round(n * 100) / 100;

/** A line's time is kept in hundredths, so one that starts with its shot can read a moment before it: it is on that shot. */
export function ownTime(edl: Edl, t: number): number {
  const start = timeline(edl).segments.find((s) => s.startSec > t && s.startSec - t <= 0.011)?.startSec;
  return start != null ? start + 0.001 : t;
}

/**
 * The lines of `before` on the cut as it is in `after`: each stays with the moment it was on, for as long as it was up.
 * One whose moment was itself taken out goes to the next moment that stayed. One the person gave a time stays at it,
 * also while the cut is shorter for a moment than it ends up (linesInside, when it is finished).
 */
export function linesAfterCut(before: Edl, after: Edl): Edl["text"] {
  if (!before.text.length || !before.segments.length || !after.segments.length) return before.text;
  const total = timeline(after).durationSec;
  return before.text.map((t) => {
    if (t.byPerson) return t;
    const at = nextMoment(before, after, t.onWords ? ownTime(before, t.at) : t.at);
    if (at == null || Math.abs(at - t.at) < 0.02) return t;
    return { ...t, at, end: r2(Math.min(total, at + (t.end - t.at))) };
  });
}

/** The closing ask after the shots of the cut SOCIA made (`made`) were put in another order, teased or made longer: one that came up to the end there still does, as close to it and for as long. */
export function askAtEnd(made: Edl, after: Edl): Edl["text"] {
  const total = timeline(after).durationSec, was = timeline(made).durationSec;
  return after.text.map((t) => {
    const old = made.text.find((o) => o.role === "cta" && o.text === t.text);
    if (t.role !== "cta" || t.byPerson || t.onWords || !old || old.end < was - 1) return t;
    const end = total - Math.max(0, was - old.end);
    return { ...t, at: r2(Math.max(0, end - (t.end - t.at))), end: r2(end) };
  });
}

/** A line at its own time in a video this long: up to the end, and up long enough to be one. */
const inside = <T extends { at: number; end: number }>(t: T, total: number): T => (t.end <= total ? t : { ...t, at: r2(Math.max(0, Math.min(t.at, total - Math.min(t.end - t.at, MIN_LINE_SEC)))), end: r2(total) });

/** The finished cut with the lines the person gave a time inside it. */
export function linesInside(edl: Edl): Edl {
  if (!edl.text.some((t) => t.byPerson) || !edl.segments.length) return edl;
  const total = timeline(edl).durationSec;
  return { ...edl, text: edl.text.map((t) => (t.byPerson ? inside(t, total) : t)) };
}

/** As linesAfterCut, for the lines on their spoken words only: a theme or a save that moves the shots never takes them off their words. The others stay as they are. */
export function linesOnWords(before: Edl, after: Edl): Edl["text"] {
  if (!before.text.some((t) => t.onWords) || !before.segments.every((s) => Number.isFinite(s.in) && Number.isFinite(s.out))) return before.text;
  const moved = linesAfterCut({ ...before, text: before.text.filter((t) => t.onWords) }, after);
  let k = 0;
  return before.text.map((t) => (t.onWords ? moved[k++] : t));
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

/** A shot's ends are kept in hundredths and words in thousandths: the word a shot starts on can read up to half a hundredth before it. */
const ROUNDED_SEC = 0.0055;

/** The words heard in the cut, in order, at their output second. */
function heard(edl: Edl, words: Words): { w: string; at: number }[] {
  const tl = timeline(edl);
  return edl.segments.flatMap((s, i) => (s.volume === 0 ? [] : (words[s.clipId] ?? [])
    .filter((x) => x.startMs / 1000 >= s.in - ROUNDED_SEC && x.startMs / 1000 < s.out - ROUNDED_SEC)
    .map((x) => ({ w: norm(x.text), at: outputSecAt(edl, i, Math.max(s.in, x.startMs / 1000), tl) }))
    .filter((x) => x.w)));
}

/**
 * Where `said` is heard: of the places that have the most of its words in order, the one nearest the line's own time (a
 * phrase said twice). A place with another word in between ("book your um table") is as good as one without.
 */
function findSaid(said: string[], list: { w: string; at: number }[], near: number): number | null {
  // One place can be read from several starts ("no" is said three times before "no spending hours"): by the word it
  // ends on, the reading with the fewest other words in it.
  const places = new Map<number, { at: number; hits: number; extra: number }>();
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
    const here = { at: list[i].at, hits, extra: j - i - hits }, was = places.get(j);
    if (!was || here.hits > was.hits || (here.hits === was.hits && here.extra < was.extra)) places.set(j, here);
  }
  const top = Math.max(0, ...[...places.values()].map((f) => f.hits));
  const best = [...places.values()].filter((f) => f.hits === top);
  if (!best.length || (said.length < ENOUGH_WORDS && best.length > 1)) return null;
  return best.reduce((b, f) => (Math.abs(f.at - near) < Math.abs(b.at - near) ? f : b)).at;
}

/** The output second at which these words are heard in the cut, the saying nearest `near`; null when they are not in it. */
export function saidAt(said: string, edl: Edl, words: Words, near = 0): number | null {
  const named = tokens(said);
  return named.length ? findSaid(named, heard(edl, words), near) : null;
}

const COUNT: Record<string, number> = Object.fromEntries("one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen".split(" ").map((w, i) => [w, i + 1]).concat([["twenty", 20], ["thirty", 30], ["forty", 40], ["fifty", 50], ["sixty", 60]]));
/** How far the model's time may be from the second the person named and still be that second. */
const SAME_SEC = 0.75;

/** The seconds a piece of the request names: "5s", "0:05", "five", "5-7". Not "25%". */
function secondsIn(t: string): number[] {
  const digits = [...t.matchAll(/(?<![\d.:$])(?:(\d+):(\d\d)|(\d+(?:\.\d+)?))(?![\d:]| ?%)/g)].map((m) => (m[1] ? Number(m[1]) * 60 + Number(m[2]) : Number(m[3])));
  return [...digits, ...[...t.matchAll(/[a-z]+/g)].flatMap((m) => COUNT[m[0]] ?? [])];
}

/**
 * Whether the line's time is one the person gave: the sentence of the request with the line in it (or the line above, in
 * a script's layout) names the second the model put it at, or the start, middle or end where it is. A number that is not
 * where the line is ("a 20-30 second ad", "3 clips") is about something else, so no wording has to be told apart. "When I
 * say it" is the words' time, so it isn't one.
 */
export function timedByPerson(line: { text: string; at: number }, total: number, asked: string | null | undefined): boolean {
  const flat = (t: string) => t.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[ \t]+/g, " ");
  const text = flat(line.text.replace(/\s+/g, " ")).trim();
  if (!text) return false;
  const named = (t: string) => secondsIn(t).some((n) => Math.abs(n - line.at) <= SAME_SEC)
    || (/\b(?:start|beginning|opening|first)\b/.test(t) && line.at <= 1.5)
    || (/\b(?:middle|half ?way)\b/.test(t) && Math.abs(line.at - total / 2) <= total * 0.15)
    || (/\b(?:end|ending|last|final)\b/.test(t) && line.at >= total - 5);
  // A quoted line broken over two lines of the request is one line.
  const p = flat(asked ?? "").replace(/"[^"]*"/g, (q) => q.replace(/\s+/g, " "));
  for (let i = p.indexOf(text); i >= 0; i = p.indexOf(text, i + 1)) {
    const rows = p.slice(0, i).replace(/["']$/, "").split("\n");
    const before = rows.at(-1)!.split(/[.!?](?=\s)/).at(-1)!;
    const after = p.slice(i + text.length).replace(/^[.!?]?["']/, "").split(/\n|[.!?](?=\s|$)/)[0];
    const beside = `${before.split(/[,;"]|\band\b|\bthen\b/).at(-1)} ${after.replace(/^[,; ]+/, "").split(/[,;"]|\band\b|\bthen\b/)[0]}`;
    if (/\b(?:when|as|while) (?:i|i'm|he|she|they|we) (?:say|saying|says|talk|mention)/.test(beside)) continue;
    // Other quoted words are what they are, not times.
    if (named(`${before} | ${after}`.replace(/"[^"]*"/g, " "))) return true;
    const above = rows.slice(0, -1).filter((r) => r.trim()).at(-1);
    if (above && /^[^"]{0,16}$/.test(before.trim()) && !above.includes('"') && secondsIn(above).length && named(above)) return true;
  }
  return false;
}

/**
 * Each line that names the words it belongs to (`said`) on from the moment they start in this cut, for as long as it
 * was to be up, and off by the time the next such line comes on. A line that names none, one whose words are not in
 * the cut, the opening line, and one the person gave a time themselves keep the time they had.
 */
export function timeToWords<T extends Timed>(lines: T[], edl: Edl, words: Words, asked?: string | null): T[] {
  // Only the director names words (`said`, "" for none), so without it nothing here runs.
  if (!edl.segments.length || !lines.some((t) => t.said !== undefined)) return lines;
  const list = heard(edl, words);
  const total = timeline(edl).durationSec;
  const theirs = lines.map((t) => timedByPerson(t, total, asked));
  const placed = lines.map((t, i) => {
    const said = tokens(t.said);
    return !said.length || t.role === "opening" || theirs[i] ? null : findSaid(said, list, t.at);
  });
  return lines.map((t, i) => {
    const at = placed[i];
    if (theirs[i]) return { ...t, byPerson: true };
    if (at == null) return t;
    const next = Math.min(...placed.filter((p): p is number => p != null && p > at + 0.01));
    let end = Math.min(total, at + Math.max(MIN_LINE_SEC, (t.end ?? t.at + 2.5) - t.at));
    if (end > next && next - at >= MIN_LINE_SEC) end = next;
    return { ...t, at: r2(at), end: r2(end), onWords: true };
  });
}
