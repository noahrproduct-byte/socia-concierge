// The script's on-screen lines that are not on a finished cut, named on the result screen (Noah, 2026-12-23: the
// real remake of the Salvo's script came back with 7 of its 9 lines; the live make of 2026-12-24 had 8 of 9, and
// nothing told him). No model call: the lines and their beats are read from the script's fixed headings
// (lib/assistant/editorBrief.ts), the same reading the checks use.
//
// This step only names. It never adds, moves or rewords a line (Noah, 2026-12-25: "cut it down to naming only").
// Three versions that put the missing lines on failed review: without reading what the person typed, a step cannot
// tell a line SOCIA forgot from a line the person asked to drop or change, and putting one back undoes their words.
// The person adds a named line in the editor, under Words.
//
// It is read on the make screen from the cut that is rendered (components/studio/QuickEdit.tsx), not at the request
// check: SOCIA's own review of the video runs after the check and can take a line or a shot off, and a check that
// fails must not leave the lines unnamed (review round 4).
import { followsScript, scriptBeats, scriptSeconds } from "@/lib/assistant/editorBrief";
import { MAX_TEXT_LAYERS } from "@/lib/textPresets";
import { edlDurationSec } from "./edl";
import type { Edl, EdlText } from "./types";

/** A sign that is part of a number, kept inside its word. */
const sign = (m: string) => `\uE000${m.codePointAt(0)}\uE001`;
/**
 * The words of a line in order. Punctuation, line breaks, case and emoji do not count, and an accent is the same
 * however it is stored. Numbers are read exactly: a sign between two digits ("1.50", "1/2", "5:30", "9-5", the
 * comma in "1,000"), a point that starts a number (".50"), a plus after one ("5+") and a money or percent sign
 * stay in the word, so "$1.50" is not "$150" and "24/7" is not "247". A comma that only lists numbers ("7,8,9")
 * and a space before a percent sign, after a money sign or between a number and its unit ("5 pm") do not count.
 */
const words = (s: string) => s.normalize("NFC").toLowerCase()
  .replace(/[\u2010-\u2015\u2212]/g, "-")
  .replace(/(?<=\d)\s+%/g, "%").replace(/(\p{Sc})\s+(?=[\d.])/gu, "$1")
  .replace(/(?<=\d),(?=\d{3}(?!\d))/g, sign)
  .replace(/(?<=\d)[^\p{L}\p{N}\s,\uE000\uE001](?=\d)/gu, sign)
  .replace(/(?<![\p{L}\p{N}\uE001])\.(?=\d)/gu, sign)
  .replace(/(?<=\d)\+/g, sign)
  .replace(/(?<=\d)(?=\p{L})/gu, " ")
  .split(/[^\p{L}\p{N}\p{Sc}%\uE000\uE001]+/u).filter(Boolean);
/** A line's words with one space between them: a line is on the cut when its words are. A line with no words is itself. */
const key = (s: string) => words(s).join(" ") || s.trim().toLowerCase();
/** Whether one run of words sits whole inside another. */
const inside = (hay: string[], run: string[]) => run.length > 0 && hay.some((_, i) => run.every((w, n) => hay[i + n] === w));
const cs = (n: number) => Math.round(n * 100);
/** A line on the cut is close to a script line when they share this share of their words, and two at least. */
const CLOSE = 0.6;

type Beat = { from: number; to: number };
/**
 * One use of a line by the script, and where it stands on the cut: "on" (its words are on screen), "short" (only
 * its beginning is, on a line cut short), "close" (a line on during its beat shares most of its words), "off".
 */
export type LineState = { line: string; beat: number; /** which use of these words this is in the script, and of how many */ nth: number; of: number; state: "on" | "short" | "close" | "off" };

/** How far a layer is from a beat's time, in hundredths: 0 when it is on during the beat. */
const away = (t: EdlText, b: Beat) => Math.max(0, cs(t.at) - b.to, b.from - cs(t.end));

/**
 * Every use of an on-screen line by the script, in the script's order, with where it stands on the cut. Each layer
 * that is a line word for word holds one use of it, the nearest to its beat, so a line the script uses twice needs
 * two layers. A layer that is no script line itself holds each line whose words sit whole and in order inside it
 * (two lines merged into one), once per line. Only then is a layer that is a line's beginning (stored shortened, or
 * 60 letters of it) taken to hold that line cut short, so a line shown whole elsewhere is not called cut short. Empty for a text that is not a timed script. Pure: the cut is only read.
 */
export function scriptLineStates(edl: Edl, script: string | null | undefined): LineState[] {
  const beats = scriptBeats(script), secs = scriptSeconds(script), total = edlDurationSec(edl);
  if (!beats.length || !secs || !(total > 0)) return [];
  const k = total / secs, end = cs(total);
  const spans: Beat[] = beats.map((b, bi) => ({ from: Math.min(end, cs(b.from * k)), to: bi === beats.length - 1 ? end : Math.min(end, cs(b.to * k)) }));
  const texts = edl.text;
  const all = beats.flatMap((b, bi) => b.lines.map((line) => ({ line, beat: bi, key: key(line), layer: null as string | null, state: "off" as LineState["state"] }))).filter((u) => u.key);
  const keys = new Map(texts.map((t) => [t.id, key(t.text)]));
  const taken = new Set<string>();
  // Nearest first over every use and layer, so the one layer of a line the script uses twice goes to the beat it is in.
  const give = (state: "on" | "short", same: (k: string, t: EdlText, line: string) => boolean) => {
    const pairs = all.flatMap((u, ui) => (u.layer ? [] : texts.filter((t) => !taken.has(t.id) && same(keys.get(t.id) ?? "", t, u.key)).map((t) => ({ u, ui, t, far: away(t, spans[u.beat]) }))))
      .sort((a, b) => a.far - b.far || a.ui - b.ui || a.t.at - b.t.at);
    for (const p of pairs) {
      if (p.u.layer || taken.has(p.t.id)) continue;
      p.u.layer = p.t.id; p.u.state = state; taken.add(p.t.id);
    }
  };
  // Word for word first, so a line's own layer is never taken as the beginning of a longer line.
  give("on", (k, _t, line) => k === line);
  const wordsOf = new Map(texts.map((t) => [t.id, words(t.text)]));
  const holds = new Set<string>(), merged = new Set<string>();
  for (const u of all) {
    if (u.layer) continue;
    const mine = words(u.line);
    const t = texts.filter((x) => { const w = wordsOf.get(x.id) ?? []; return !taken.has(x.id) && !holds.has(`${x.id} ${u.key}`) && w.length > mine.length && inside(w, mine); })
      .sort((a, b) => away(a, spans[u.beat]) - away(b, spans[u.beat]) || a.at - b.at)[0];
    if (t) { u.layer = t.id; u.state = "on"; holds.add(`${t.id} ${u.key}`); merged.add(t.id); }
  }
  give("short", (k, t, line) => k.length >= 8 && k.length < line.length && line.startsWith(k) && (t.shortened === true || k.length >= 60));
  const near = new Set<string>();
  for (const u of all) {
    if (u.layer) continue;
    const mine = new Set(words(u.line));
    const best = texts.filter((t) => !taken.has(t.id) && !merged.has(t.id) && !near.has(t.id) && away(t, spans[u.beat]) === 0)
      .map((t) => { const theirs = new Set(wordsOf.get(t.id) ?? []); const shared = [...mine].filter((w) => theirs.has(w)).length; return { t, shared, part: shared / Math.max(mine.size, theirs.size, 1) }; })
      .filter((c) => c.shared >= 2 && c.part >= CLOSE).sort((a, b) => b.part - a.part || a.t.at - b.t.at)[0];
    if (best) { u.state = "close"; near.add(best.t.id); }
  }
  return all.map((u, i) => ({ line: u.line, beat: u.beat, state: u.state, nth: all.slice(0, i + 1).filter((x) => x.key === u.key).length, of: all.filter((x) => x.key === u.key).length }));
}

const nth = (n: number) => `${n}${n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th"}`;

/**
 * What the result screen is told about a script's on-screen lines, read from the cut as it finally is: each line
 * that is cut short, each that is only close to a line on screen, and each that is not on screen. Nothing for a
 * cut that does not follow a script (editorBrief.ts followsScript) or that has every line. The script is the one
 * the checks read (editorBrief.ts scriptChecksFor): the person's own text when it has on-screen lines ("your
 * script"), else SOCIA's fuller version of what they typed ("the script"). A line is only named, with no word on
 * whether it can be typed in: how long a line may be depends on its style. The cut is never changed, and this
 * never throws.
 */
export function scriptLinesNamed(final: Edl, brief: { prompt?: string | null; expanded?: string | null; guide?: string | null } | null | undefined): string[] {
  try {
    const lined = (t: string | null | undefined) => scriptBeats(t).some((b) => b.lines.length > 0);
    const own = lined(brief?.prompt);
    const script = followsScript(brief) ? (own ? brief?.prompt : lined(brief?.expanded) ? brief?.expanded : null) : null;
    if (!script) return [];
    const states = scriptLineStates(final, script);
    const name = (x: LineState) => `\u201c${x.line}\u201d${x.of > 1 ? ` (the ${nth(x.nth)} of ${x.of} times)` : ""}`;
    const list = (pick: (x: LineState) => boolean) => [...new Set(states.filter(pick).map(name))];
    const short = list((x) => x.state === "short"), close = list((x) => x.state === "close");
    const off = list((x) => x.state === "off");
    const whose = own ? "your script" : "the script";
    const room = MAX_TEXT_LAYERS - final.text.length;
    // The one thing said about adding a line is the room for it, which holds for a line of any length.
    const how = room >= off.length ? ""
      : room <= 0 ? ` The video already has ${MAX_TEXT_LAYERS} lines of text, the most it holds, so one has to come off for each line you add in the editor, under Words.`
      : ` The video holds ${MAX_TEXT_LAYERS} lines of text and has ${final.text.length}, so there is room for only ${room} more in the editor, under Words.`;
    return [
      ...(short.length ? [`Cut short on screen: ${short.join(", ")}.`] : []),
      ...(close.length ? [`Not word for word on screen from ${whose}, but ${close.length === 1 ? "a line close to it is" : "lines close to them are"}: ${close.join(", ")}.`] : []),
      ...(off.length ? [`Not on screen from ${whose}: ${off.join(", ")}.${how}`] : []),
    ];
  } catch {
    return [];
  }
}
