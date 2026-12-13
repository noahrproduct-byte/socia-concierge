import { sceneSpans, tokens, withPictures, type EdlScene } from "./scenes";
import { coverNote } from "./oneClip";
import { FPS, timeline } from "./timeline";
import { picturesFor, type SaidWord } from "./visualsModel";
import type { Edl, TranscriptWord } from "./types";

// Graphics the person asked for in their own words (the prompt, or Tell SOCIA): the motion designer
// makes them from the words said and the words typed, placed on a word or on a second of the
// finished video, so a cut nobody talks in gets them too (Noah, 2026-12-10: "it shouldn't just
// ignore the request"). Nothing is invented: a figure or line on a graphic is one that was said or
// typed (visualsModel.ts cardsFrom).

type Words = Record<string, TranscriptWord[] | null | undefined>;

/** The cut's shots as the motion designer reads them: "Clip 2 0.0-3.0s; Clip 3 3.0-5.0s". Pure. */
export function shotsLine(edl: Edl, positions: Record<string, number>): string {
  const t = timeline(edl);
  return t.segments.map((s) => `Clip ${(positions[s.clipId] ?? 0) + 1} ${s.startSec.toFixed(1)}-${(s.startSec + s.durationFrames / FPS).toFixed(1)}s`).join("; ");
}

/** The words kept in the cut, as the motion designer reads them. Pure. */
export function saidIn(edl: Edl, words: Words): SaidWord[] {
  return tokens(edl, words).map((t) => ({ text: t.text, key: t.key, sec: t.startMs / 1000 }));
}

/**
 * The cut's scenes with the graphics asked for added: new ones win a clash with an older card,
 * an older picture or effect stays unless a new one lands on it. `made` is how many new
 * graphics are on the cut (0 when nothing asked for could be shown).
 */
/** `ask` is what to make (it may be SOCIA's summary of the request); `typed` is the person's own words, the only typed source of a figure or line. */
export async function askedGraphics(edl: Edl, words: Words, ask: string, typed: string, ownerId: string, positions: Record<string, number>): Promise<{ scenes: EdlScene[]; made: number }> {
  const cutSec = timeline(edl).durationSec;
  const fresh = await picturesFor(saidIn(edl, words), ask + coverNote(edl), ownerId, [], Boolean(edl.logo?.src), { cutSec, shots: shotsLine(edl, positions), typed });
  if (!fresh.length) return { scenes: edl.scenes ?? [], made: 0 };
  // Every new graphic gets an id of its own before it is merged, so the count below is of the ones that stayed.
  // Back-to-back graphics (a number on each shot) each end where the next one starts, so one longer than its shot
  // doesn't push the rest off the cut.
  // Each one's start on its own (placed together, the overlapping ones would already be gone).
  const startOf = new Map(fresh.flatMap((s, i) => sceneSpans({ ...edl, scenes: [{ ...s, id: `a${i + 1}` }] }, words).map((sp) => [sp.scene.id, sp.from / FPS] as const)));
  const order = [...startOf.entries()].sort((a, b) => a[1] - b[1]);
  const tagged = fresh.map((s, i) => {
    const id = `a${i + 1}`, at = startOf.get(id);
    const next = at == null ? undefined : order.find(([, t]) => t > at + 0.01)?.[1];
    return { ...s, id, ...(at != null && next != null && at + s.dur > next ? { dur: Math.round((next - at) * 100) / 100 } : {}) };
  });
  const shown = sceneSpans({ ...edl, scenes: tagged }, words).map((sp) => sp.scene);
  if (!shown.length) return { scenes: edl.scenes ?? [], made: 0 };
  // Older pictures and effects stay where no new graphic lands on them.
  const old = sceneSpans({ ...edl, scenes: (edl.scenes ?? []).filter((s) => s.kind === "picture" || s.kind === "effect") }, words);
  const mine = sceneSpans({ ...edl, scenes: shown }, words);
  const keepOld = old.filter((o) => !mine.some((m) => o.from < m.from + m.durationInFrames && m.from < o.from + o.durationInFrames)).map((o) => o.scene);
  const scenes = withPictures(edl, [...shown, ...keepOld], words);
  return { scenes, made: shown.length };
}
