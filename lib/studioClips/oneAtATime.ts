import { TEXT_PRESETS, isTextPresetId, type TextSlot } from "@/lib/textPresets";
import type { EdlText } from "./types";

/** The least a line is left on screen when it makes way for the next one. */
const LEAST = 0.5;

const slotOf = (t: EdlText): TextSlot => t.slot ?? (isTextPresetId(t.presetId) ? TEXT_PRESETS[t.presetId].slot : "top");

/**
 * One line at a time in each place on the frame (Noah, 2026-11-12: one text at a time). Each line is drawn on its own,
 * so two that share a place and a moment are drawn on top of each other and neither can be read (lib/textRender.ts
 * knows one line, not its neighbours). Of two such lines the earlier ends where the later comes on; when that would
 * leave it under half a second, the later comes on where the earlier ends instead. A line the person gave a time is
 * never moved (the other line makes way), and two lines in different places are left alone. The order of the lines and
 * their words do not change. Pure.
 */
export function oneAtATime(lines: EdlText[]): EdlText[] {
  const out = lines.map((l) => ({ ...l }));
  const order = out.map((_, i) => i).sort((a, b) => out[a].at - out[b].at || a - b);
  for (let i = 0; i < order.length; i++) {
    for (let j = i + 1; j < order.length; j++) {
      const a = out[order[i]], b = out[order[j]];
      if (slotOf(a) !== slotOf(b) || a.end <= b.at) continue;
      if (!a.byPerson && b.at - a.at >= LEAST) a.end = b.at;
      else if (!b.byPerson && b.end - a.end >= LEAST) b.at = a.end;
    }
  }
  return out;
}
