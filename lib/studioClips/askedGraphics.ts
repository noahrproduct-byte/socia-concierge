import { sanitizeScenes, sceneSpans, tokens, withPictures, type EdlScene } from "./scenes";
import { coverNote } from "./oneClip";
import { FPS, timeline } from "./timeline";
import { picturesFor, type SaidWord } from "./visualsModel";
import { isDrawn, PERSON_FX } from "./drawn";
import { namedMoment, namedSecond } from "./namedMoment";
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
 * an older picture or effect stays unless a new one lands on it. `on` is the new graphics
 * the finished video really shows, in order (none when nothing asked for could be shown); `designed` how many there
 * were to show; `replaced` how many older graphics gave way to them; `missed` the second the person named, when none of them is there.
 */
/** `ask` is what to make (it may be SOCIA's summary of the request); `typed` is the person's own words, the only typed source of a figure or line. */
export async function askedGraphics(edl: Edl, words: Words, ask: string, typed: string, ownerId: string, positions: Record<string, number>, /** put it at the moment their words name; not for a whole brief, where that moment may be about something else */ place = true): Promise<{ scenes: EdlScene[]; on: { sec: number; text: string }[]; designed: number; replaced: number; missed?: number }> {
  const tl = timeline(edl), cutSec = tl.durationSec, said = saidIn(edl, words);
  const design = (note: string) => picturesFor(said, ask + coverNote(edl) + note, ownerId, [], Boolean(edl.logo?.src), { cutSec, shots: shotsLine(edl, positions), typed });
  // What the video can really show: a graphic the player would leave out is never put on the cut and counted as made.
  // Each is read as the save reads it (sanitizeScenes), so one the save would change or refuse is never counted either.
  const clipIds = new Set(edl.segments.map((s) => s.clipId));
  const showable = (list: EdlScene[]) => list.flatMap((s) => {
    const [kept] = sanitizeScenes([fits(edl, s, words, cutSec)], clipIds) ?? [];
    const [sp] = kept ? sceneSpans({ ...edl, scenes: [kept] }, words) : [];
    return sp && isDrawn(edl, sp, tl.segments) ? [kept] : [];
  });
  const none = { scenes: edl.scenes ?? [], on: [], designed: 0, replaced: 0 };
  const first = await design("");
  let fresh = showable(first);
  // Everything it chose was something this video can't show: asked once more, told which those are.
  if (first.length && !fresh.length) fresh = showable(await design(` (These can't be drawn on this video, so make it another way: ${PERSON_FX.join(", ")}.)`));
  if (!fresh.length) return none;
  // One graphic for a moment the person named, by its words ("when I say fresh dough") or its time ("at 5 seconds"), goes there.
  const word = place ? namedMoment(typed, said) : null, second = word || !place ? null : namedSecond(typed, cutSec);
  const named = word ? { sec: word.sec, at: { key: word.key } } : second != null ? { sec: second, at: { key: "", atSec: second } } : null;
  // A time after the video ends is nowhere to put it: it stays where it was designed, and the answer says so.
  if (named && named.sec < cutSec && fresh.length === 1 && fresh[0].kind !== "steps" && fresh[0].kind !== "sequence") {
    const [sp] = sceneSpans({ ...edl, scenes: fresh }, words);
    if (sp && Math.abs(sp.from / FPS - named.sec) > 1) {
      const { atSec: _a, ...rest } = fresh[0]; void _a;
      const moved = showable([{ ...rest, ...named.at }]);
      if (moved.length) fresh = moved;
    }
  }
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
  if (!shown.length) return none;
  // Older pictures and effects stay where no new graphic lands on them.
  const old = sceneSpans({ ...edl, scenes: (edl.scenes ?? []).filter((s) => s.kind === "picture" || s.kind === "effect") }, words);
  const mine = sceneSpans({ ...edl, scenes: shown }, words);
  const keepOld = old.filter((o) => !mine.some((m) => o.from < m.from + m.durationInFrames && m.from < o.from + o.durationInFrames)).map((o) => o.scene);
  const scenes = withPictures(edl, [...shown, ...keepOld], words);
  // Counted on the cut as it now is, not on what was sent to it.
  const like = (s: EdlScene) => JSON.stringify([s.kind, s.fx, s.text, s.label, s.atSec, s.key, s.dur]);
  const mineNow = new Set(shown.map(like)), now = sceneSpans({ ...edl, scenes }, words);
  const on = now.filter((sp) => mineNow.has(like(sp.scene))).map((sp) => ({ sec: Math.round((sp.from / FPS) * 10) / 10, text: (sp.scene.text || sp.scene.label || "").replace(/\s+/g, " ").trim() }));
  if (!on.length) return none;
  const there = !named || now.some((sp) => mineNow.has(like(sp.scene)) && named.sec >= sp.from / FPS - 1.5 && named.sec <= (sp.from + sp.durationInFrames) / FPS + 0.5);
  return { scenes, on, ...(there ? {} : { missed: named.sec }), designed: Math.max(first.length, fresh.length), replaced: Math.max(0, sceneSpans(edl, words).length - (now.length - on.length)) };
}

/** A graphic that would start too near the end to be seen starts early enough to be; anything else is as it was. */
function fits(edl: Edl, s: EdlScene, words: Words, cutSec: number): EdlScene {
  if (sceneSpans({ ...edl, scenes: [s] }, words).length || s.kind === "steps" || s.kind === "sequence" || s.kind === "logo") return s;
  const start = s.atSec ?? tokens(edl, words).filter((t) => t.key === s.key).map((t) => t.startMs / 1000)[0];
  return start == null || cutSec < 1.5 ? s : { ...s, key: "", atSec: Math.round(Math.max(0, cutSec - Math.min(s.dur, 2.5)) * 10) / 10 };
}
