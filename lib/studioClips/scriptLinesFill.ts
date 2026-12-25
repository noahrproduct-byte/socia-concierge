// The script's on-screen lines, put on a finished cut when the model left one out (Noah, 2026-12-23: the real
// remake of the Salvo's script came back with 7 of its 9 lines; the check's own "add this line" steps were not in a
// shape the editor takes, so nothing put them on. The live make of 2026-12-24 had 8 of 9). No model call: the lines
// and their beats are read from the script's fixed headings (lib/assistant/editorBrief.ts), the same reading the
// checks use.
//
// Narrowed 2026-12-25 on Noah's word after the second review failed: this step only ever adds a line. It never
// rewords one. A line is added only when its words are nowhere on the cut, no line close to it is on during its
// beat, and the request check, which reads what the person typed, still lists it as a line of the script and has
// no ask of the person's own about it (linesCheckWants). Every other line that is not on screen is named.
//
// Rewritten 2026-12-24 after the first version failed review (881b2123). What changed, by finding:
//   - an added line never shares a moment with any other text or graphic: it goes in time nothing else is on;
//   - a line too long for the screen, stored shortened, is the same line the next time (not added twice);
//   - a line the script uses in two beats is looked for once per use;
//   - no line is put on for under a second (captionClear.ts LINE_MIN_SEC);
//   - the notes say "your script" only when the script is the person's own text, not SOCIA's fuller version of it.
// Times are worked in whole hundredths of a second, as oneAtATime.ts does.
import { followsScript, scriptBeats, scriptSeconds } from "@/lib/assistant/editorBrief";
import { MAX_TEXT_LAYERS, designedLine, fitLine, presetForLine } from "@/lib/textPresets";
import { LINE_MIN_SEC } from "./captionClear";
import { edlDurationSec } from "./edl";
import { cardTime, type Busy } from "./lineClear";
import { minReadSec } from "./pacing";
import type { CheckItem } from "./requestCheck";
import type { Edl, EdlText } from "./types";

/** Letters and digits only: a line is on the cut when its words are, whatever its punctuation, line break or emoji. */
const key = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "") || s.trim().toLowerCase();
/** The words of a line in order, and whether one run of words sits whole inside another. */
const words = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const inside = (hay: string[], run: string[]) => run.length > 0 && hay.some((_, i) => run.every((w, n) => hay[i + n] === w));
/** The words of a line, for telling a line close to another from a different one. */
const tokens = (s: string) => new Set(s.toLowerCase().split(/\s+/).map((w) => w.replace(/[^\p{L}\p{N}]+/gu, "")).filter(Boolean));
const cs = (n: number) => Math.round(n * 100);
/** The pause left between a line and whatever is on before or after it, and the least time a line is given. */
const GAP = 15, LEAST = cs(LINE_MIN_SEC);
/** What a line needs to be read (pacing.ts), and the most it is left up when there is time to spare. */
const need = (line: string) => Math.max(LEAST, cs(minReadSec(line)));
const most = (line: string) => Math.max(250, need(line) * 2);
/** A line on the cut is close to a script line when they share this share of their words, and two at least. */
const CLOSE = 0.6;

type Span = { at: number; end: number };
/** One use of a line by the script: its beat, its place in the beat, and the layer that holds it on the cut. */
type Use = { beat: number; i: number; line: string; key: string; held: string | null; /** the layer holds only this line, word for word */ own: boolean; /** a layer on during the beat that is close to the line without being it */ close: string | null };
type Beat = { from: number; to: number };

/** The cut's time each beat of the script covers, in hundredths: the script's own times scaled to the cut's length. */
function beatSpans(edl: Edl, script: string | null | undefined): { beats: ReturnType<typeof scriptBeats>; spans: Beat[]; until: number } | null {
  const beats = scriptBeats(script);
  const secs = scriptSeconds(script);
  const total = edlDurationSec(edl);
  if (!beats.length || !secs || !(total > 0)) return null;
  // Text stops where the ending card comes on (lineClear.ts cardTime; Infinity where the cut draws none).
  const until = cs(Math.min(total, cardTime(edl)));
  if (until < LEAST) return null;
  const k = total / secs;
  const clamp = (n: number) => Math.max(0, Math.min(until, cs(n * k)));
  return { beats, until, spans: beats.map((b, bi) => ({ from: clamp(b.from), to: bi === beats.length - 1 ? until : clamp(b.to) })) };
}

/** How far a layer is from a beat's time: 0 when it is on during the beat. */
const away = (t: EdlText, b: Beat) => Math.max(0, cs(t.at) - b.to, b.from - cs(t.end));

/**
 * Each use of a line by the script, with the layer that holds it. A layer holds a use when its words are the line's
 * (or the line's beginning, on a layer stored shortened); each layer holds one use, the nearest to its beat, so a
 * line the script uses twice needs two layers. A use still without one is held by a layer on during its beat that
 * is no script line itself and has the line's words, whole and in order, inside its own (two lines merged into
 * one). A use still without one is marked close when a layer on during its beat shares most of its words.
 */
function uses(texts: EdlText[], beats: ReturnType<typeof scriptBeats>, spans: Beat[]): Use[] {
  const all: Use[] = beats.flatMap((b, bi) => b.lines.map((line, i) => ({ beat: bi, i, line, key: key(line), held: null, own: false, close: null })).filter((u) => u.key));
  const keys = new Map(texts.map((t) => [t.id, key(t.text)]));
  const same = (t: EdlText, u: Use) => { const k = keys.get(t.id) ?? ""; return k === u.key || (k.length >= 8 && u.key.startsWith(k) && (t.shortened === true || k.length >= 60)); };
  // Nearest first over every use and layer, so the one layer of a line the script uses twice goes to the beat it is in.
  const pairs = all.flatMap((u, ui) => texts.filter((t) => same(t, u)).map((t) => ({ u, ui, t, far: away(t, spans[u.beat]) }))).sort((a, b) => a.far - b.far || a.ui - b.ui || a.t.at - b.t.at);
  const taken = new Set<string>();
  for (const p of pairs) {
    if (p.u.held || taken.has(p.t.id)) continue;
    p.u.held = p.t.id; p.u.own = true; taken.add(p.t.id);
  }
  const wordsOf = new Map(texts.map((t) => [t.id, words(t.text)]));
  for (const u of all) {
    if (u.held || u.key.length < 4) continue;
    const mine = words(u.line);
    const wide = { from: spans[u.beat].from - 100, to: spans[u.beat].to + 100 };
    const merged = texts.find((t) => { const w = wordsOf.get(t.id) ?? []; return !taken.has(t.id) && w.length > mine.length && inside(w, mine) && away(t, wide) === 0; });
    if (merged) u.held = merged.id;
  }
  const holds = new Set(all.map((u) => u.held).filter(Boolean)), near = new Set<string>();
  for (const u of all) {
    if (u.held) continue;
    const mine = tokens(u.line);
    const best = texts.filter((t) => !holds.has(t.id) && !near.has(t.id) && away(t, spans[u.beat]) === 0)
      .map((t) => { const theirs = tokens(t.text); const shared = [...mine].filter((w) => theirs.has(w)).length; return { t, shared, part: shared / Math.max(mine.size, theirs.size, 1) }; })
      .filter((c) => c.shared >= 2 && c.part >= CLOSE).sort((a, b) => b.part - a.part)[0];
    if (best) { u.close = best.t.id; near.add(best.t.id); }
  }
  return all;
}

/** The script's on-screen lines that are not on the cut and have no line close to them on it, once per use, in the script's order. Empty for a text that is not a timed script. */
export function scriptLinesMissing(edl: Edl, script: string | null | undefined): string[] {
  const at = beatSpans(edl, script);
  return at ? uses(edl.text, at.beats, at.spans).filter((u) => !u.held && !u.close).map((u) => u.line) : [];
}

/**
 * The script's lines this step may put on, going by the request check's answer (requestCheck.ts CheckItem). The
 * check reads what the person typed with the script and lists each line of the script it still holds the cut to
 * ("unless what they wrote says otherwise"). A line may be put on when some item quotes it whole, and no ask of the
 * person's own is about it: an item from their request that names the line, or two words running of it, holds the
 * line back, unless it quotes the whole line and is not yet done. Nothing when the check did not run. A line held
 * back is still named when it is not on screen (scriptLineNotes).
 */
export function linesCheckWants(items: CheckItem[], script: string | null | undefined): string[] {
  const big = (w: string[]) => w.filter((x) => x.length >= 3);
  const asks = items.map((i) => ({ i, all: words(i.ask), big: big(words(i.ask)) }));
  return [...new Set(scriptBeats(script).flatMap((b) => b.lines))].filter((l) => {
    const mine = words(l), run = big(mine);
    if (key(l).length < 4 || !mine.length) return false;
    const whole = (a: (typeof asks)[number]) => inside(a.all, mine);
    const about = (a: (typeof asks)[number]) => whole(a) || run.slice(1).some((w, n) => inside(a.big, [run[n], w]));
    const held = asks.some((a) => a.i.from === "request" && about(a) && !(whole(a) && !a.i.met));
    return !held && asks.some(whole);
  });
}

/** The stretches of `lo` to `hi` that nothing in `taken` is on, a pause clear of each. */
function gaps(lo: number, hi: number, taken: Span[]): Span[] {
  const hits = taken.map((s) => ({ at: s.at - GAP, end: s.end + GAP })).filter((s) => s.end > lo && s.at < hi).sort((a, b) => a.at - b.at);
  const out: Span[] = [];
  let at = lo;
  for (const h of hits) { if (h.at > at) out.push({ at, end: Math.min(h.at, hi) }); at = Math.max(at, h.end); }
  if (at < hi) out.push({ at, end: hi });
  return out;
}

/**
 * `lines` one after the other inside `gap`, a pause between them, each for a share of the time that follows what it
 * needs to be read and never more than `most`. Null when one of them would be up for under a second. `full`: every
 * line has at least `share` of its reading time.
 */
function lay(lines: string[], gap: Span, share = 1): { spans: Span[]; full: boolean } | null {
  const room = gap.end - gap.at - GAP * (lines.length - 1);
  const needs = lines.map(need), sum = needs.reduce((n, w) => n + w, 0);
  if (!lines.length || room < LEAST * lines.length) return null;
  const spans: Span[] = [];
  let at = gap.at;
  for (let i = 0; i < lines.length; i++) {
    const len = Math.min(most(lines[i]), Math.floor((room * needs[i]) / sum));
    if (len < LEAST) return null;
    spans.push({ at, end: at + len });
    at += len + GAP;
  }
  return { spans, full: spans.every((s, i) => s.end - s.at >= Math.ceil(needs[i] * share)) };
}

/** A new text layer for a script line, set the way a fresh line of SOCIA's is (edl.ts): designed when its words allow, else fitted to a plain look. */
function layer(id: string, line: string, span: Span): EdlText {
  const role: EdlText["role"] = span.at < 100 ? "opening" : "mid";
  const at = span.at / 100, end = span.end / 100;
  if (designedLine(line) !== null) return { id, at, end, text: line.trim(), role, presetId: "hook_pair", designed: true };
  const fit = fitLine(line, presetForLine(role, line));
  return { id, at, end, text: fit.text, role, presetId: fit.preset.id, ...(fit.slot ? { slot: fit.slot } : {}), ...(fit.shortened ? { shortened: true as const } : {}) };
}

export type Filled = {
  edl: Edl;
  /** lines put on, once per use */
  added: string[];
  /** lines this step tried to put on and found no room for */
  left: string[];
  /** every line still not on the cut when the step was done, once per use: for telling later what a later step took off */
  rest: string[];
};

/**
 * The cut with the script's missing on-screen lines on it. `wanted`: the only lines that may be put on
 * (linesCheckWants); without it, every missing line. `busy`: when a graphic is on (lineClear.ts graphicTimes).
 * No line already on the cut has its words changed.
 *
 * In the script's order, beat by beat:
 *   1. A line of SOCIA's on during the beat that says the missing line in other words (most of its words shared) gets
 *      the script's words back, in its own time.
 *   2. A missing line goes in time nothing else is on (no other text in any place, no graphic), inside its beat and
 *      between the beat's lines before and after it, for at least its reading time.
 *   3. Where no such time is free, the beat's own lines of SOCIA's make way: they and the missing lines share the
 *      longest stretch of the beat that is clear of everything else, in the script's order, each for at least three
 *      quarters of its reading time.
 *   4. Failing that, the missing line takes the longest free stretch it can have for a second or more.
 *   5. Else it is left out and named in `left`.
 * A line the person timed is never moved or reworded, a beat with all its lines is untouched, and no line is put on
 * for under a second or past the ending card. The same object comes back when nothing changed. Pure.
 */
export function fillScriptLines(edl: Edl, script: string | null | undefined, opts: { wanted?: string[]; busy?: Busy[] } = {}): Filled {
  const none: Filled = { edl, added: [], left: [], rest: [] };
  const at = beatSpans(edl, script);
  if (!at) return none;
  const { beats, spans } = at;
  const wanted = opts.wanted ? new Set(opts.wanted.map(key)) : null;
  const busy: Span[] = (opts.busy ?? []).map((b) => ({ at: cs(b.at), end: cs(b.end) }));
  let texts: EdlText[] = edl.text.map((t) => ({ ...t }));
  const all = uses(texts, beats, spans);
  const missing = (u: Use) => !u.held && !u.close && (!wanted || wanted.has(u.key));
  const off = () => all.filter((u) => !u.held).map((u) => u.line);
  if (!all.some(missing)) return { ...none, rest: off() };
  const added: string[] = [], left: string[] = [];
  const span = (t: EdlText): Span => ({ at: cs(t.at), end: cs(t.end) });
  const byId = (id: string | null) => texts.find((t) => t.id === id) ?? null;
  const put = (u: Use, s: Span) => {
    let n = texts.length + 1;
    while (texts.some((t) => t.id === `ts${n}`)) n++;
    texts.push(layer(`ts${n}`, u.line, s));
    u.held = `ts${n}`; u.own = true;
    added.push(u.line);
  };

  const widestFirst = (a: Span, b: Span) => b.end - b.at - (a.end - a.at) || a.at - b.at;
  beats.forEach((_, bi) => {
    const mineAll = all.filter((u) => u.beat === bi);
    const win = spans[bi];
    const everything = () => [...texts.map(span), ...busy];
    // Taken again from the cut as it now is after every line put on, until nothing more can be: so running this on
    // its own answer changes nothing.
    for (let guard = 0; guard <= mineAll.length && mineAll.some(missing); guard++) {
      // The missing lines in runs: neighbours in the script, between the beat's lines that are on during the beat.
      const runs: { lines: Use[]; lo: number; hi: number }[] = [];
      let run: Use[] = [], lo = win.from;
      const close = (hi: number) => { if (run.length) runs.push({ lines: run, lo, hi }); run = []; };
      for (const u of mineAll) {
        if (missing(u)) { run.push(u); continue; }
        const t = byId(u.held);
        if (!t || away(t, win) > 0) continue; // held somewhere else in the video: no bound for this beat
        close(Math.min(win.to, cs(t.at)));
        lo = Math.max(lo, Math.min(win.to, cs(t.end)));
      }
      close(win.to);
      // No room in the script's order: anywhere in the beat, rather than not at all.
      for (const r of runs) if (r.hi - r.lo < LEAST) { r.lo = win.from; r.hi = win.to; }
      const news = runs.reduce((n, r) => n + r.lines.length, 0);

      // 2. Every run in free time, each line for its reading time.
      const plan: { u: Use; s: Span }[] = [];
      let fits = texts.length + news <= MAX_TEXT_LAYERS;
      for (const r of runs) {
        if (!fits) break;
        const got = gaps(r.lo, r.hi, [...everything(), ...plan.map((p) => p.s)]).map((g) => lay(r.lines.map((u) => u.line), g)).find((l) => l?.full);
        if (got) got.spans.forEach((s, i) => plan.push({ u: r.lines[i], s }));
        else fits = false;
      }
      if (fits) { plan.forEach((p) => put(p.u, p.s)); break; }

      // 3. The beat's own lines of SOCIA's make way.
      const movable = mineAll.filter((u) => { const t = u.own ? byId(u.held) : null; return Boolean(t && !t.byPerson && cs(t.at) >= win.from && cs(t.end) <= win.to && all.filter((x) => x.held === u.held).length === 1); });
      if (movable.length && texts.length + news <= MAX_TEXT_LAYERS) {
        const share = mineAll.filter((u) => missing(u) || movable.includes(u));
        const moving = new Set(movable.map((u) => u.held));
        const widest = gaps(win.from, win.to, [...texts.filter((t) => !moving.has(t.id)).map(span), ...busy]).sort(widestFirst)[0];
        const got = widest ? lay(share.map((u) => u.line), widest, 0.75) : null;
        if (got?.full) {
          share.forEach((u, i) => {
            const s = got.spans[i];
            if (missing(u)) put(u, s);
            else texts = texts.map((t) => (t.id === u.held ? { ...t, at: s.at / 100, end: s.end / 100 } : t));
          });
          break;
        }
      }

      // 4. The first run that can have some of its lines, from its start, in the widest free stretch that gives each a second.
      let placed = false;
      for (const r of runs) {
        for (let n = Math.min(r.lines.length, MAX_TEXT_LAYERS - texts.length); n > 0 && !placed; n--) {
          const got = gaps(r.lo, r.hi, everything()).sort(widestFirst).map((g) => lay(r.lines.slice(0, n).map((u) => u.line), g)).find(Boolean);
          if (got) { got.spans.forEach((s, i) => put(r.lines[i], s)); placed = true; }
        }
        if (placed) break;
      }
      if (!placed) break;
    }
    // 5. What is still missing is named.
    left.push(...mineAll.filter(missing).map((u) => u.line));
  });

  if (!added.length) return { ...none, left, rest: off() };
  return { edl: { ...edl, text: [...texts].sort((a, b) => a.at - b.at) }, added, left, rest: off() };
}

const quoted = (lines: string[]) => lines.map((l) => `\u201c${l}\u201d`).join(", ");

/**
 * What the result screen is told about the script's lines, read from the cut as it finally is (after the lines were
 * parted and the finished-video repair ran): what was put on and is still there, each line left alone because a
 * line close to it is on, and every other line that is not on screen, whatever the reason. `own`: the script is
 * the person's own text ("your script"), not SOCIA's fuller version of what they typed ("the script"). Pure.
 */
export function scriptLineNotes(final: Edl, script: string | null | undefined, filled: Pick<Filled, "added" | "rest">, opts: { own: boolean }): string[] {
  const at = beatSpans(final, script);
  const now = at ? uses(final.text, at.beats, at.spans).filter((u) => !u.held) : [];
  // A line put on that a later step took off again: more of its uses are off the final cut than this step left off.
  const lost = new Map<string, number>();
  now.forEach((u) => lost.set(u.key, (lost.get(u.key) ?? 0) + 1));
  filled.rest.forEach((l) => lost.set(key(l), (lost.get(key(l)) ?? 0) - 1));
  const put = filled.added.filter((l) => { const n = lost.get(key(l)) ?? 0; if (n > 0) lost.set(key(l), n - 1); return n <= 0; });
  const close = now.filter((u) => u.close).map((u) => u.line), not = now.filter((u) => !u.close).map((u) => u.line);
  const short = final.text.filter((t) => t.shortened === true && put.some((l) => key(l).startsWith(key(t.text)) && key(l) !== key(t.text))).map((t) => t.text);
  const whose = opts.own ? "your script" : "the script";
  const it = (n: number) => (n === 1 ? "it" : "them");
  return [
    ...(put.length ? [`Put on ${put.length === 1 ? "a line" : `${put.length} lines`} of ${whose} that the cut was missing: ${quoted(put)}.`] : []),
    ...(short.length ? [`Too long for the screen, so shortened: ${quoted(short)}. Retype ${it(short.length)} in the editor, under Words.`] : []),
    ...(close.length ? [`Left alone, because ${close.length === 1 ? "a line close to it is" : "lines close to them are"} already on screen: ${quoted(close)}.`] : []),
    ...(not.length ? [`Not on screen from ${whose}: ${quoted(not)}. You can add ${it(not.length)} in the editor, under Words.`] : []),
  ];
}

/**
 * The make screen's step (app/api/studio/builds/[id]/check): the request check's answer with the script's missing
 * lines put on, and what to say about them once the cut is final. The script is the one the checks read
 * (editorBrief.ts scriptChecksFor): the person's own text when that is a timed script, else SOCIA's fuller version
 * of it; nothing happens on a cut that does not follow a script. `checked` comes back as the same object when no
 * line was put on. Only lines the check still lists are put on (linesCheckWants), so with the check off or failed
 * nothing is; the lines not on screen are named either way. Pure, and what it says never throws.
 */
export function scriptLinesPut<T extends { edl: Edl; changed: boolean; items: CheckItem[] }>(
  checked: T,
  brief: { prompt?: string | null; expanded?: string | null; guide?: string | null } | null | undefined,
  busy: Busy[] = [],
): { checked: T; filled: Filled | null; notes: (final: Edl) => string[] } {
  const own = scriptBeats(brief?.prompt).length > 0;
  const script = followsScript(brief) ? (own ? brief?.prompt : brief?.expanded) : null;
  const filled = script ? fillScriptLines(checked.edl, script, { wanted: linesCheckWants(checked.items, script), busy }) : null;
  return {
    checked: filled && filled.edl !== checked.edl ? { ...checked, edl: filled.edl, changed: true } : checked,
    filled,
    notes: (final) => { try { return filled ? scriptLineNotes(final, script, filled, { own }) : []; } catch { return []; } },
  };
}
