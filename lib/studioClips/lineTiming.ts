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

const NUM = String.raw`(?:\d+(?:[.:]\d+)?(?! ?(?:%|am\b|pm\b|o'clock))|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|sixty)`;
/** A point in the video: "at five seconds", "from 5 to 7", "0:05", "halfway", "at the end", "the last 2 seconds". Not a length ("a 30 second ad", "under 30 seconds"). */
const POINT = new RegExp(String.raw`\b(?:at|from|after|until|till|around|between|by) (?:about |around |the )*(?:${NUM}\b|start|beginning|middle|very|halfway|end\b)|\b\d+:\d\d\b|\b\d+(?:\.\d+)? ?(?:-|–|to) ?\d+(?:\.\d+)? ?(?:s|secs?|seconds?)\b|\bhalf ?way\b|\b(?:first|last|final|opening) (?:few |couple of |${NUM} )?(?:s|secs?|seconds?|frames?|shot|clip)\b`, "i");
/** A line of a script that is only a time: "5-7s:", "0:05", "[5 to 7]". */
const TIME_HEADING = /^[\s[(*-]*\d+(?:[.:]\d+)?\s*(?:s|secs?|seconds?)?(?:\s*(?:-|–|to)\s*\d+(?:[.:]\d+)?\s*(?:s|secs?|seconds?)?)?[\s\])*:.-]*$/i;

/**
 * Whether the person gave this line a time themselves, in the same sentence of the request or in a time written above it
 * (a script's layout): that time is theirs. "When I say it" is the words' time, so it isn't one.
 */
export function timedByPerson(text: string, asked: string | null | undefined): boolean {
  const flat = (t: string) => t.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[ \t]+/g, " ");
  const line = flat(text.replace(/\s+/g, " ")).trim();
  if (!line) return false;
  // A quoted line broken over two lines of the request is one line.
  const p = flat(asked ?? "").replace(/"[^"]*"/g, (q) => q.replace(/\s+/g, " "));
  for (let i = p.indexOf(line); i >= 0; i = p.indexOf(line, i + 1)) {
    const ahead = p.slice(0, i).replace(/["']$/, ""), behind = p.slice(i + line.length).replace(/^[.!?]?["']/, "");
    const rows = ahead.split("\n");
    const lead = rows.at(-1)!.split(/[.!?](?=\s)/).at(-1)!.split('"');
    // After another quoted line, the words up to a comma or "and" are still about that one.
    const before = lead.length > 1 ? lead.at(-1)!.split(/[,;]|\band\b|\bthen\b/).at(-1)! : lead[0];
    const after = behind.split(/\n|"|[.!?](?=\s|$)|[,;]|\band\b|\bthen\b/)[0];
    if (/\b(?:when|as|while) (?:i|i'm|he|she|they|we) (?:say|saying|says|talk|mention)/.test(`${before} ${after}`)) continue;
    if (POINT.test(before) || POINT.test(after)) return true;
    const above = rows.slice(0, -1).filter((r) => r.trim()).at(-1);
    if (/^[\s>*•-]*$/.test(rows.at(-1)!) && above && TIME_HEADING.test(above)) return true;
    if (TIME_HEADING.test(rows.at(-1)!) && /\d/.test(rows.at(-1)!)) return true;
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
