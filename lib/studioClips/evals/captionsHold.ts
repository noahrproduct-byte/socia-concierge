// Whether a cut's captions hold one place through each shot and stay off the face, in the finished picture: the face
// found again in drawn frames, and the captions where they are drawn in those frames (components/studio/BenchLab.tsx
// faces, drawn), not the readings and sizes the placing worked from. Pure.
import type { HeadClip } from "../heads";
import { coverSpans } from "../oneClip";
import { placeOf, type Band, type Look } from "../placement";
import { captionBands, clearOfCards, heldPlaces, linesHideCaptions } from "../placeShots";
import { captionStyle, LEGACY_STYLE } from "../style";
import { captionPages, clearOfText, FPS, timeline } from "../timeline";
import type { Edl, TranscriptWord } from "../types";

/** The placing leaves this much under the chin, and the face found here includes it: less than this is in that margin, not on the face. */
export const MARGIN = 0.02;
export type Drawn = { sec: number; band: Band | null };
export type ShotHeld = { shot: number; from: number; to: number; places: string[]; face: Band | null; /** frames with a caption and a face in them, and how many of those have one on the other */ seen: number; crossing: number; worst: number };
export type Held = { shots: ShotHeld[]; crossings: { sec: number; place: string; over: number }[]; /** frames with a face in them */ faced: number; /** why it does not pass; empty when it does */ failed: string[] };

export function captionsHold(edl: Edl, faces: Look[], clips: (HeadClip & { words?: TranscriptWord[] | null })[], drawn?: Drawn[]): Held {
  const words = Object.fromEntries(clips.map((c) => [c.clipId, c.words]));
  const style = edl.style ?? LEGACY_STYLE, spec = captionStyle(style.captions.preset), tl = timeline(edl), hidden = coverSpans(edl, tl), bands = captionBands(edl);
  const pages = edl.captions ? clearOfCards(clearOfText(captionPages(edl, words, FPS, spec.pageMs, spec.maxWords), linesHideCaptions(edl) ? edl : { text: [] }), edl, words, heldPlaces(edl, clips, words)) : [];
  const crossings: Held["crossings"] = [];
  const placeAt = (p: (typeof pages)[number]) => p.place ?? placeOf(edl, p.key) ?? style.captions.position;
  const shots = tl.segments.map((s, i): ShotHeld => {
    const from = s.startFrame, to = tl.segments[i + 1]?.startFrame ?? tl.durationFrames;
    const places = pages.filter((p) => p.from >= from && p.from < to && !hidden.some((c) => p.from / FPS >= c.at && p.from / FPS < c.end)).map(placeAt).filter((p, k, all) => k === 0 || p !== all[k - 1]);
    let face: Band | null = null, seen = 0, crossing = 0, worst = 0;
    for (const l of faces.filter((x) => x.head && x.sec * FPS >= from && x.sec * FPS < to && !hidden.some((c) => x.sec >= c.at && x.sec < c.end))) {
      face = face ? { top: Math.min(face.top, l.head!.top), bottom: Math.max(face.bottom, l.head!.bottom) } : l.head!;
      const p = pages.find((x) => l.sec * FPS >= x.from && l.sec * FPS < x.from + x.durationInFrames);
      const band = drawn ? drawn.find((d) => Math.abs(d.sec - l.sec) < 0.02)?.band : p && bands[placeAt(p)];
      if (!band) continue;
      const over = Math.min(band.bottom, l.head!.bottom) - Math.max(band.top, l.head!.top);
      seen += 1;
      if (over > 0.005) { crossing += 1; worst = Math.max(worst, over); crossings.push({ sec: l.sec, place: p ? placeAt(p) : "?", over: Math.round(over * 1000) / 1000 }); }
    }
    return { shot: i + 1, from: from / FPS, to: to / FPS, places, face, seen, crossing, worst: Math.round(worst * 1000) / 1000 };
  });
  const faced = faces.filter((l) => l.head).length, failed: string[] = [];
  if (!faced) failed.push("no face was found in any frame, so nothing was checked");
  else if (!shots.some((s) => s.seen)) failed.push("no frame had both a caption and a face, so nothing was checked");
  for (const s of shots) {
    if (s.places.length > 1) failed.push(`shot ${s.shot}: captions change place (${s.places.join(", then ")})`);
    if (s.face && s.places.length && !s.seen) failed.push(`shot ${s.shot}: has a face and captions, but none were seen together, so it was not checked`);
    if (s.worst > MARGIN) failed.push(`shot ${s.shot}: captions on the face, by up to ${(s.worst * 100).toFixed(1)}% of the frame`);
  }
  return { shots, crossings, faced, failed };
}
