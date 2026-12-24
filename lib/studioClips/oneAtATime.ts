import { TEXT_PRESETS, isTextPresetId, type TextSlot } from "@/lib/textPresets";
import type { EdlText } from "./types";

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
 *   3. else (they come on together, or nearly) they share the time the two cover, half each, earlier first.
 * A line the person gave a time is never moved: the other line makes way, and two such lines are left as they are.
 * Lines are only ever made shorter inside the time they had (in 3, the later may run to the end of the earlier), so
 * fixing one pair never makes another meet, and the pairs are taken again from the start after each change because a
 * line that comes on later may now come after a different line. Left alone: two lines whose time together is under a
 * second, and a line that sits inside one the person timed (the cut check reports both). The order of the lines and
 * their words do not change. Pure.
 */
export function oneAtATime(lines: EdlText[]): EdlText[] {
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
        if (slotOf(a) !== slotOf(b) || !meet(a, b) || stuck.has(key)) continue;
        const end = Math.max(a.end, b.end);
        if (!a.byPerson && b.at - a.at >= LEAST) a.end = b.at;
        else if (!b.byPerson && b.end - a.end >= LEAST) b.at = a.end;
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
