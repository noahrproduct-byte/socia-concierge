// The Audio section of the editor's timeline, as lanes to draw (components/studio/Timeline.tsx): the clips' own
// sound under each cut, the soundtrack, the voiceover's lines, then every audio layer with its sound clips. Only the
// layers' clips are dragged and trimmed on the timeline; the first three are changed where they live (a cut's
// volume, the Sound panel, the voiceover card), and clicking them says so. Pure.

import { clipName, layerHeard, originalLevel } from "./audioMix";
import type { Edl } from "./types";

export type AudioItem = { id: string; start: number; end: number; label: string; title: string; muted?: boolean; by?: "socia" };
export type AudioLane = { key: string; name: string; kind: "original" | "music" | "voice" | "layer"; layerId?: string; quiet?: boolean; items: AudioItem[] };

const pct = (v: number) => `${Math.round(v * 100)}%`;

export function audioLanes(edl: Edl, cuts: { start: number; end: number }[], cutSec: number): AudioLane[] {
  const lanes: AudioLane[] = [];
  const orig = originalLevel(edl.audioMix) * (edl.soundtrack ? edl.soundtrack.originalVolume : 1);
  lanes.push({
    key: "original", name: "Clip sound", kind: "original", quiet: orig === 0,
    items: edl.segments.map((s, i) => {
      const v = (s.volume ?? 1) * orig;
      return { id: `cut-${i}`, start: cuts[i]?.start ?? 0, end: cuts[i]?.end ?? 0, label: v === 0 ? "Muted" : pct(v), title: `Cut ${i + 1}'s own sound at ${pct(v)}. Change it on the cut, or ask Tell SOCIA.`, muted: v === 0 };
    }),
  });
  if (edl.soundtrack) lanes.push({ key: "soundtrack", name: "Music", kind: "music", items: [{ id: "soundtrack", start: 0, end: cutSec, label: edl.soundtrack.name, title: `${edl.soundtrack.name} at ${pct(edl.soundtrack.musicVolume)}${edl.soundtrack.duck ? ", lower while someone talks" : ""}. Change it in Sound.` }] });
  const vo = edl.voiceover;
  if (vo?.lines.some((l) => l.dur)) lanes.push({ key: "voice", name: "Voiceover", kind: "voice", quiet: !vo.on, items: vo.lines.filter((l) => l.dur).map((l) => ({ id: `vo-${l.id}`, start: l.at, end: Math.min(cutSec, l.at + (l.dur ?? 0)), label: l.text, title: `Voiceover: "${l.text}". Change it in the voiceover card.`, muted: !vo.on })) });
  const mix = edl.audioMix;
  for (const layer of mix?.layers ?? []) {
    const heard = mix ? layerHeard(mix, layer) : true;
    lanes.push({
      key: layer.id, name: layer.name, kind: "layer", layerId: layer.id, quiet: !heard,
      items: (mix?.clips ?? []).filter((c) => c.layer === layer.id && c.at < cutSec).map((c) => ({
        id: c.id, start: c.at, end: Math.min(cutSec, c.at + c.dur), label: c.label ? `${clipName(c)} · ${c.label}` : clipName(c),
        title: `${clipName(c)}, ${c.at.toFixed(1)}s to ${(c.at + c.dur).toFixed(1)}s at ${pct(c.volume)}. Drag to move, drag the edges to trim.`,
        ...(c.muted || !heard ? { muted: true } : {}), ...(c.by ? { by: c.by } : {}),
      })),
    });
  }
  return lanes;
}
