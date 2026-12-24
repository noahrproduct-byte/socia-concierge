// The script's on-screen lines, put on a finished cut when the model left one out (Noah, 2026-12-23: the real
// remake of the Salvo's script came back with 7 of its 9 lines; the check's own "add this line" steps were not in a
// shape the editor takes, so nothing put them on). No model call: the lines and their beats are read from the
// script's fixed headings (lib/assistant/editorBrief.ts), the same reading the checks use.
import { scriptBeats, scriptSeconds } from "@/lib/assistant/editorBrief";
import { designedLine, MAX_TEXT_LAYERS } from "@/lib/textPresets";
import { edlDurationSec } from "./edl";
import type { Edl, EdlText } from "./types";

/** Letters and digits only: a line is on the cut when its words are, whatever its punctuation, line break or emoji. */
const words = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const r2 = (n: number) => Math.round(n * 100) / 100;
/** The pause between two lines of one beat, and the least time one line is given. */
const GAP = 0.15, LEAST = 1;

/**
 * The cut with every on-screen line of the script on it. A beat that already has all its lines is left exactly as
 * it is. In a beat with a line missing, the beat's lines share the beat's part of the video in the script's order,
 * each for a share that follows its length, so no two are up together; a line the person timed themselves is never
 * moved. `added` are the lines put on, `left` the ones there was no room for (the cut holds MAX_TEXT_LAYERS).
 */
export function fillScriptLines(edl: Edl, script: string | null | undefined): { edl: Edl; added: string[]; left: string[] } {
  const beats = scriptBeats(script);
  const secs = scriptSeconds(script);
  const total = edlDurationSec(edl);
  if (!beats.length || !secs || !(total > 0)) return { edl, added: [], left: [] };
  const k = total / secs;
  let texts: EdlText[] = [...edl.text];
  const added: string[] = [], left: string[] = [];
  const onCut = (line: string) => texts.find((t) => words(t.text) === words(line)) ?? null;
  beats.forEach((beat, bi) => {
    const lines = beat.lines.filter((l) => words(l));
    if (!lines.length || lines.every((l) => onCut(l))) return;
    const mine = new Set(lines.map((l) => onCut(l)?.id).filter(Boolean));
    let from = Math.min(total, beat.from * k);
    let to = bi === beats.length - 1 ? total : Math.min(total, beat.to * k);
    // Lines of other beats that reach into this part keep their time when there is still room beside them.
    const others = texts.filter((t) => !mine.has(t.id));
    const room = lines.length * LEAST;
    const before = Math.max(from, ...others.filter((t) => t.at < from && t.end > from).map((t) => t.end + GAP));
    if (to - before >= room) from = before;
    const after = Math.min(to, ...others.filter((t) => t.at >= from && t.at < to).map((t) => t.at - GAP));
    if (after - from >= room) to = after;
    const weights = lines.map((l) => Math.max(12, l.length));
    const sum = weights.reduce((n, w) => n + w, 0);
    let at = from;
    lines.forEach((line, i) => {
      const span = ((to - from) * weights[i]) / sum;
      const start = r2(at + (i ? GAP / 2 : 0)), end = r2(at + span - (i < lines.length - 1 ? GAP / 2 : 0));
      at += span;
      const cur = onCut(line);
      if (cur) { if (!cur.byPerson) texts = texts.map((t) => (t.id === cur.id ? { ...t, at: start, end } : t)); return; }
      if (texts.length >= MAX_TEXT_LAYERS || end - start < 0.4) { left.push(line); return; }
      const last = bi === beats.length - 1 && i === lines.length - 1, first = bi === 0 && i === 0;
      let n = texts.length + 1;
      while (texts.some((t) => t.id === `ts${n}`)) n++;
      texts.push({
        id: `ts${n}`, at: start, end, text: line.trim(), role: first ? "opening" : last ? "cta" : "mid",
        ...(designedLine(line) !== null ? { presetId: "hook_pair" as const, designed: true as const } : { presetId: first ? ("hook_title" as const) : ("caption_bar" as const) }),
      });
      added.push(line);
    });
  });
  if (!added.length) return { edl, added, left };
  return { edl: { ...edl, text: [...texts].sort((a, b) => a.at - b.at) }, added, left };
}
