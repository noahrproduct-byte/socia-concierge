import { TEXT_PRESETS, isTextPresetId, type TextSlot } from "@/lib/textPresets";
import { captionsDrawn, linePlace } from "./lineClear";
import type { Edl, EdlText, TranscriptWord } from "./types";

/** The least a line is left on screen when it makes way for another. */
const LEAST = 0.5;
/** Times are kept in hundredths: two lines that share less than this do not meet. */
const EPS = 0.005;

const r2 = (n: number) => Math.round(n * 100) / 100;
const slotOf = (t: EdlText): TextSlot => t.slot ?? (isTextPresetId(t.presetId) ? TEXT_PRESETS[t.presetId].slot : "top");

/**
 * One line at a time in each place on the frame (Noah, 2026-11-12: one text at a time). Each line is drawn on its own,
 * so two that share a place and a moment are drawn on top of each other and neither can be read (lib/textRender.ts
 * knows one line, not its neighbours). Of two such lines, in the order they come on:
 *   1. the earlier ends where the later comes on, when that leaves it half a second or more;
 *   2. else the later comes on where the earlier ends, when that leaves it half a second or more;
 *   3. else, when the later is the person's and the earlier runs on half a second or more past it, the earlier comes on
 *      where the person's line ends;
 *   4. else (two of SOCIA's that come on together, or nearly) they share the time the two cover, half each, earlier first.
 * A line the person gave a time is never moved: the other line makes way.
 * Lines are only ever made shorter inside the time they had (in 4, the later may run to the end of the earlier), and
 * the pairs are taken again from the start after each change, because a line that comes on later may now come after
 * a different line.
 * Left on screen together, because no rule above can part them without moving the person's line or leaving a sliver
 * (the cut check reports lines in one place at one time):
 *   - two lines the person timed;
 *   - two of SOCIA's whose time together is under a second;
 *   - a line of SOCIA's with less than half a second clear of a person's line both before it comes on and after it
 *     goes (it sits inside the person's line, or sticks out of it by under half a second each side). That clear time
 *     may itself be under another line the person timed.
 * `place` says where a line is drawn (lineClear.ts linePlace, which knows live type under captions is drawn at the
 * top); without it, the line's own slot or its look's. The order of the lines and their words do not change. Pure.
 */
export function oneAtATime(lines: EdlText[], place: (t: EdlText) => string = slotOf): EdlText[] {
  const out = lines.map((l) => ({ ...l }));
  const stuck = new Set<string>();
  const meet = (a: EdlText, b: EdlText) => Math.min(a.end, b.end) - Math.max(a.at, b.at) > EPS;
  for (let guard = 0; guard < out.length * out.length * 4 + 4; guard++) {
    const order = out.map((_, i) => i).sort((x, y) => out[x].at - out[y].at || x - y);
    let changed = false;
    pairs: for (let i = 0; i < order.length; i++) {
      for (let j = i + 1; j < order.length; j++) {
        const a = out[order[i]], b = out[order[j]];
        const key = `${order[i]}:${order[j]}`;
        if (place(a) !== place(b) || !meet(a, b) || stuck.has(key)) continue;
        const end = Math.max(a.end, b.end);
        if (!a.byPerson && b.at - a.at >= LEAST) a.end = b.at;
        else if (!b.byPerson && b.end - a.end >= LEAST) b.at = a.end;
        else if (!a.byPerson && b.byPerson && a.end - b.end >= LEAST) a.at = b.end;
        else if (!a.byPerson && !b.byPerson && end - a.at >= LEAST * 2) { const mid = r2(a.at + (end - a.at) / 2); a.end = mid; b.at = mid; b.end = end; }
        else { stuck.add(key); continue; }
        changed = true;
        break pairs;
      }
    }
    if (!changed) break;
  }
  return out;
}

/**
 * A cut SOCIA made, with one line at a time in each place as the frame is really drawn (lineClear.ts linePlace knows
 * live type under captions is drawn at the top). The same object when nothing had to move. For cuts SOCIA makes
 * only, before their checks and before they are stored: the finished-video repair parts two lines it finds in one
 * place by moving one to another part of the frame, which leaves both up at once; parted in time first, it finds
 * nothing to move. Never for a save of the person's own cut: a line they moved in the editor carries no mark. Pure.
 */
export function linesOneAtATime(edl: Edl, words: Record<string, TranscriptWord[] | null | undefined>): Edl {
  if (edl.text.length < 2) return edl;
  const next = oneAtATime(edl.text, linePlace(edl, captionsDrawn(edl, words)));
  return next.some((t, i) => t.at !== edl.text[i].at || t.end !== edl.text[i].end) ? { ...edl, text: next } : edl;
}

