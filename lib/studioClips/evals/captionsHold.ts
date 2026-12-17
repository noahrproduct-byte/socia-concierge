// Whether a cut's captions hold one place through each shot and stay off the face, in the finished picture: the face
// found again in drawn frames, and the captions where they are drawn in those frames (components/studio/BenchLab.tsx
// faces, drawn). What the cut says is only used to know what to expect, so a check that saw too little fails. Pure.
import { looksOf, type HeadClip } from "../heads";
import { coverSpans } from "../oneClip";
import { placeOf, type Band, type Look } from "../placement";
import { captionBands, clearOfCards, heldPlaces, linesHideCaptions } from "../placeShots";
import { captionStyle, LEGACY_STYLE, type CaptionPosition } from "../style";
import { captionPages, clearOfText, FPS, timeline } from "../timeline";
import type { Edl, TranscriptWord } from "../types";

/** The placing leaves this much under the chin, and the face found here includes it: less than this is in that margin, not on the face. */
export const MARGIN = 0.02;
export type Drawn = { sec: number; band: Band | null };
export type ShotHeld = {
  shot: number; from: number; to: number; /** the places the captions are seen at, in turn */ places: string[]; face: Band | null;
  /** frames that should show a caption and a face, frames that do, and how many of those have one on the other */
  expected: number; seen: number; crossing: number; worst: number;
};
export type Held = { shots: ShotHeld[]; crossings: { sec: number; place: string; over: number }[]; /** frames with a face in them */ faced: number; /** why it does not pass; empty when it does */ failed: string[] };

/** The place a drawn caption is at: by the edge its place fixes, the bottom one for the bottom and the top one for the rest. */
function placeAt(band: Band, bands: Record<CaptionPosition, Band>): CaptionPosition {
  const off = (p: CaptionPosition) => (p === "bottom" ? Math.abs(band.bottom - bands[p].bottom) : Math.abs(band.top - bands[p].top));
  return (Object.keys(bands) as CaptionPosition[]).reduce((a, b) => (off(b) < off(a) ? b : a));
}

export function captionsHold(edl: Edl, faces: Look[], clips: (HeadClip & { words?: TranscriptWord[] | null })[], drawn: Drawn[]): Held {
  const words = Object.fromEntries(clips.map((c) => [c.clipId, c.words]));
  const style = edl.style ?? LEGACY_STYLE, spec = captionStyle(style.captions.preset), tl = timeline(edl), hidden = coverSpans(edl, tl), bands = captionBands(edl, words);
  const pages = edl.captions ? clearOfCards(clearOfText(captionPages(edl, words, FPS, spec.pageMs, spec.maxWords), linesHideCaptions(edl) ? edl : { text: [] }), edl, words, heldPlaces(edl, clips, words)) : [];
  const said = (p: (typeof pages)[number]) => p.place ?? placeOf(edl, p.key) ?? style.captions.position;
  const read = looksOf(edl, clips), crossings: Held["crossings"] = [], failed: string[] = [];
  let checked = 0;
  const shots = tl.segments.map((s, i): ShotHeld => {
    const from = s.startFrame / FPS, to = (tl.segments[i + 1]?.startFrame ?? tl.durationFrames) / FPS;
    const here = (sec: number) => sec >= from && sec < to && !hidden.some((c) => sec >= c.at && sec < c.end);
    const places: CaptionPosition[] = [];
    let face: Band | null = null, seen = 0, crossing = 0, worst = 0, expected = 0, found = 0, astray = 0;
    for (const d of drawn.filter((x) => here(x.sec))) {
      const head = faces.find((l) => Math.abs(l.sec - d.sec) < 0.02)?.head ?? null;
      // A caption the cut says is up, but for the frame it comes on and the one it goes.
      const page = pages.find((p) => d.sec * FPS >= p.from + 1 && d.sec * FPS < p.from + p.durationInFrames - 1);
      const due = Boolean(page && read.some((l) => l.head && Math.abs(l.sec - d.sec) < 0.1));
      if (due) expected += 1;
      if (head) face = face ? { top: Math.min(face.top, head.top), bottom: Math.max(face.bottom, head.bottom) } : head;
      if (!d.band) continue;
      const place = placeAt(d.band, bands);
      if (places.at(-1) !== place) places.push(place);
      if (page && said(page) !== place) astray += 1;
      if (!head) continue;
      const over = Math.min(d.band.bottom, head.bottom) - Math.max(d.band.top, head.top);
      seen += 1;
      if (due) found += 1;
      if (over > 0.005) { crossing += 1; worst = Math.max(worst, over); crossings.push({ sec: d.sec, place, over: Math.round(over * 1000) / 1000 }); }
    }
    checked += seen;
    if (places.length > 1) failed.push(`shot ${i + 1}: captions change place (${places.join(", then ")})`);
    if (astray) failed.push(`shot ${i + 1}: in ${astray} frames the captions are not drawn where the cut says they are`);
    if (found < expected * 0.7) failed.push(`shot ${i + 1}: a caption and a face seen together in ${found} frames of the ${expected} that should have both, too few to say`);
    if (worst > MARGIN) failed.push(`shot ${i + 1}: captions on the face, by up to ${(worst * 100).toFixed(1)}% of the frame`);
    return { shot: i + 1, from, to, places, face, expected, seen, crossing, worst: Math.round(worst * 1000) / 1000 };
  });
  if (!read.length) failed.unshift("the clips were never measured, so what should be seen is not known");
  const faced = faces.filter((l) => l.head).length;
  if (checked < 5) failed.unshift(`only ${checked} frames had both a caption and a face, so nothing can be said`);
  return { shots, crossings, faced, failed };
}
