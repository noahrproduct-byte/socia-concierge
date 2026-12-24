import { TEXT_PRESETS, isTextPresetId, type TextSlot } from "@/lib/textPresets";
import { captionsDrawn, linePlace } from "./lineClear";
import type { Edl, EdlText, TranscriptWord } from "./types";

/**
 * The least a line is left on screen when it makes way for another, in hundredths of a second. Above the 0.6 s the
 * finished-video repair calls too short to read (finishedReview.ts): a line left at exactly that would be stretched
 * by the repair, and the line after it taken out.
 */
const LEAST = 70;

/** Times are compared in whole hundredths of a second, never as fractions: 4.02 - 3.52 is not quite 0.5. */
const cs = (n: number) => Math.round(n * 100);
const slotOf = (t: EdlText): TextSlot => t.slot ?? (isTextPresetId(t.presetId) ? TEXT_PRESETS[t.presetId].slot : "top");

/**
 * One line at a time in each place on the frame (Noah, 2026-11-12: one text at a time). Two lines that share a place
 * and a moment cannot both be read: the Rate preview draws one over the other, and the Player and the export
 * (ClipComposition.tsx, linesClearOfGraphics) cut the later one short or leave it out. Of two such lines, in the
 * order they come on:
 *   1. the earlier ends where the later comes on, when that leaves it 0.7 s or more;
 *   2. else the later comes on where the earlier ends, when that leaves it 0.7 s or more;
 *   3. else, when the later is the person's and the earlier runs on 0.7 s or more past it, the earlier comes on where
 *      the person's line ends;
 *   4. else (two of SOCIA's that come on together, or nearly) they share the time the two cover, half each, earlier
 *      first, when that is 1.4 s or more.
 * A line the person gave a time is never moved: the other line makes way.
 * Lines are only ever made shorter inside the time they had (in 4, the later may run to the end of the earlier), and
 * the pairs are taken again from the start after each change, because a line that comes on later may now come after
 * a different line.
 * Left on screen together, because no rule above can part them without moving the person's line or leaving a sliver:
 *   - two lines the person timed;
 *   - two of SOCIA's whose time together (from the first coming on to the last going) is under 1.4 s;
 *   - a line of SOCIA's with less than 0.7 s clear of a person's line both before it comes on and after it goes (it
 *     sits inside the person's line, or sticks out of it by under 0.7 s each side). That clear time may itself be
 *     under another line the person timed.
 * `place` says where a line is drawn; without it, the line's own slot or its look's. A time is rewritten (to whole
 * hundredths) only on a line that moves. The order of the lines and their words do not change. Pure.
 */
export function oneAtATime(lines: EdlText[], place: (t: EdlText) => string = slotOf): EdlText[] {
  const out = lines.map((l) => ({ ...l }));
  const at = out.map((l) => cs(l.at)), end = out.map((l) => cs(l.end)), where = out.map(place);
  const stuck = new Set<string>();
  for (let guard = 0; guard < out.length * out.length * 4 + 4; guard++) {
    const order = out.map((_, i) => i).sort((x, y) => at[x] - at[y] || x - y);
    let changed = false;
    pairs: for (let i = 0; i < order.length; i++) {
      for (let j = i + 1; j < order.length; j++) {
        const a = order[i], b = order[j], key = `${a}:${b}`;
        if (where[a] !== where[b] || Math.min(end[a], end[b]) - Math.max(at[a], at[b]) <= 0 || stuck.has(key)) continue;
        const last = Math.max(end[a], end[b]), mine = !out[a].byPerson, theirs = !out[b].byPerson;
        if (mine && at[b] - at[a] >= LEAST) end[a] = at[b];
        else if (theirs && end[b] - end[a] >= LEAST) at[b] = end[a];
        else if (mine && !theirs && end[a] - end[b] >= LEAST) at[a] = end[b];
        else if (mine && theirs && last - at[a] >= LEAST * 2) { const mid = at[a] + Math.floor((last - at[a]) / 2); end[a] = mid; at[b] = mid; end[b] = last; }
        else { stuck.add(key); continue; }
        changed = true;
        break pairs;
      }
    }
    if (!changed) break;
  }
  out.forEach((l, i) => {
    if (at[i] !== cs(l.at)) l.at = at[i] / 100;
    if (end[i] !== cs(l.end)) l.end = end[i] / 100;
  });
  return out;
}

/**
 * A cut SOCIA made, with one line at a time in each place as the frame is really drawn (lineClear.ts linePlace: live
 * type under captions is drawn at the top). Captions count as drawn when the clips' own words show (captionsDrawn) or
 * when captions are on over a voiceover that is switched on, whose words the renderer shows too. The same object when
 * nothing had to move. For cuts SOCIA makes only, before their checks and before they are stored: the finished-video
 * repair parts two lines it finds in one place by moving one to another part of the frame, which leaves both up at
 * once; parted in time first, it finds nothing to move. Never for a save of the person's own cut: a line they moved in
 * the editor carries no mark. Pure.
 */
export function linesOneAtATime(edl: Edl, words: Record<string, TranscriptWord[] | null | undefined>): Edl {
  if (edl.text.length < 2) return edl;
  const voiced = Boolean(edl.captions) && !edl.captionsOff && Boolean(edl.voiceover?.on);
  const next = oneAtATime(edl.text, linePlace(edl, voiced || captionsDrawn(edl, words)));
  return next.some((t, i) => t.at !== edl.text[i].at || t.end !== edl.text[i].end) ? { ...edl, text: next } : edl;
}

/**
 * What the make screen's check answers (app/api/studio/builds/[id]/check): the repaired cut when the repair changed
 * something; else the cut with its lines parted, said to have changed, when only that pass moved a line; else the
 * request check's own answer, untouched. Pure.
 */
export function checkedAnswer<T extends { edl: Edl; changed: boolean; notes: string[] }>(checked: T, parted: Edl, repaired: { edl: Edl; notes: string[] } | null): T {
  if (repaired) return { ...checked, edl: repaired.edl, changed: checked.changed || repaired.edl !== checked.edl, notes: [...checked.notes, ...repaired.notes] };
  return parted !== checked.edl ? { ...checked, edl: parted, changed: true } : checked;
}
