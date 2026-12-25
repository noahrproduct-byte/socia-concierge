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
import { MAX_TEXT_LAYERS, TEXT_PRESETS } from "@/lib/textPresets";
import { edlDurationSec } from "./edl";
import type { Edl, EdlText } from "./types";

/**
 * The words of a line in order: letters and digits, with a money or percent sign and the point or comma inside a
 * number kept, so "$1.50" is not "$150" and "50% off" is not "$50 off". Punctuation, line breaks, case and emoji
 * do not count, and an accent is the same however it is stored.
 */
const words = (s: string) => s.normalize("NFC").toLowerCase().replace(/(?<=\d)\.(?=\d)/g, "\u0001").replace(/(?<=\d),(?=\d)/g, "\u0002").split(/[^\p{L}\p{N}\p{Sc}%\u0001\u0002]+/u).filter(Boolean);
/** A line's words run together: a line is on the cut when its words are. A line with no words is itself. */
const key = (s: string) => words(s).join("") || s.trim().toLowerCase();
/** Whether one run of words sits whole inside another. */
const inside = (hay: string[], run: string[]) => run.length > 0 && hay.some((_, i) => run.every((w, n) => hay[i + n] === w));
/** The most characters a line of text holds in any style the editor offers (lib/textPresets.ts). */
const LONGEST = Math.max(...Object.values(TEXT_PRESETS).map((p) => p.maxChars));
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
 * the checks read: the person's own text when that is a timed script ("your script"), else SOCIA's fuller version
 * of what they typed ("the script"). The cut is never changed, and this never throws.
 */
export function scriptLinesNamed(final: Edl, brief: { prompt?: string | null; expanded?: string | null; guide?: string | null } | null | undefined): string[] {
  try {
    const own = scriptBeats(brief?.prompt).length > 0;
    const script = followsScript(brief) ? (own ? brief?.prompt : brief?.expanded) : null;
    if (!script) return [];
    const states = scriptLineStates(final, script);
    const name = (x: LineState) => `\u201c${x.line}\u201d${x.of > 1 ? ` (the ${nth(x.nth)} of ${x.of} times)` : ""}`;
    const list = (pick: (x: LineState) => boolean) => [...new Set(states.filter(pick).map(name))];
    const short = list((x) => x.state === "short"), close = list((x) => x.state === "close");
    // A line longer than any style holds cannot be typed whole in the editor: nothing is said about adding it.
    const off = list((x) => x.state === "off" && x.line.length <= LONGEST), long = list((x) => x.state === "off" && x.line.length > LONGEST);
    const whose = own ? "your script" : "the script";
    const it = (n: number) => (n === 1 ? "it" : "them");
    const room = MAX_TEXT_LAYERS - final.text.length;
    const how = room >= off.length ? `You can add ${it(off.length)} in the editor, under Words.`
      : room <= 0 ? `The video already has ${MAX_TEXT_LAYERS} lines of text, the most it holds, so one has to come off for each line you add in the editor, under Words.`
      : `The video holds ${MAX_TEXT_LAYERS} lines of text and has ${final.text.length}, so there is room for only ${room} more in the editor, under Words.`;
    return [
      ...(short.length ? [`Cut short on screen: ${short.join(", ")}.`] : []),
      ...(close.length ? [`Not word for word on screen from ${whose}, but ${close.length === 1 ? "a line close to it is" : "lines close to them are"}: ${close.join(", ")}.`] : []),
      ...(off.length ? [`Not on screen from ${whose}: ${off.join(", ")}. ${how}`] : []),
      ...(long.length ? [`Not on screen from ${whose}, and longer than a line of text can be (${LONGEST} characters): ${long.join(", ")}.`] : []),
    ];
  } catch {
    return [];
  }
}
