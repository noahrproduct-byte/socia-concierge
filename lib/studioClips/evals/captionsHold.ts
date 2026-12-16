// Whether a cut's captions hold one place through each shot and stay off the face, against the face found in the
// finished picture (components/studio/BenchLab.tsx faces), not against the readings the placing used. Pure.
import { coverSpans } from "../oneClip";
import { captionBand, placeOf, type Band, type Look } from "../placement";
import { clearOfCards, linesHideCaptions } from "../placeShots";
import { captionStyle, LEGACY_STYLE } from "../style";
import { captionPages, clearOfText, FPS, timeline } from "../timeline";
import type { Edl, TranscriptWord } from "../types";

export type ShotHeld = { shot: number; from: number; to: number; places: string[]; face: Band | null; /** frames with a caption and a face in them, and how many of those have one on the other */ seen: number; crossing: number; worst: number };

export function captionsHold(edl: Edl, faces: Look[], words: Record<string, TranscriptWord[] | null | undefined>): { shots: ShotHeld[]; crossings: { sec: number; place: string; over: number }[] } {
  const style = edl.style ?? LEGACY_STYLE, spec = captionStyle(style.captions.preset), tl = timeline(edl), hidden = coverSpans(edl, tl);
  const pages = edl.captions ? clearOfCards(clearOfText(captionPages(edl, words, FPS, spec.pageMs, spec.maxWords), linesHideCaptions(edl) ? edl : { text: [] }), edl, words) : [];
  const crossings: { sec: number; place: string; over: number }[] = [];
  const shots = tl.segments.map((s, i): ShotHeld => {
    const from = s.startFrame, to = tl.segments[i + 1]?.startFrame ?? tl.durationFrames;
    const placeAt = (p: { key: string }) => placeOf(edl, p.key) ?? style.captions.position;
    const places = pages.filter((p) => p.from >= from && p.from < to && !hidden.some((c) => p.from / FPS >= c.at && p.from / FPS < c.end)).map(placeAt).filter((p, k, all) => k === 0 || p !== all[k - 1]);
    let face: Band | null = null, seen = 0, crossing = 0, worst = 0;
    for (const l of faces.filter((x) => x.head && x.sec * FPS >= from && x.sec * FPS < to && !hidden.some((c) => x.sec >= c.at && x.sec < c.end))) {
      face = face ? { top: Math.min(face.top, l.head!.top), bottom: Math.max(face.bottom, l.head!.bottom) } : l.head!;
      const p = pages.find((x) => l.sec * FPS >= x.from && l.sec * FPS < x.from + x.durationInFrames);
      if (!p) continue;
      const band = captionBand(placeAt(p), style.captions.size, edl), over = Math.min(band.bottom, l.head!.bottom) - Math.max(band.top, l.head!.top);
      seen += 1;
      if (over > 0.005) { crossing += 1; worst = Math.max(worst, over); crossings.push({ sec: l.sec, place: placeAt(p), over: Math.round(over * 1000) / 1000 }); }
    }
    return { shot: i + 1, from: from / FPS, to: to / FPS, places, face, seen, crossing, worst: Math.round(worst * 1000) / 1000 };
  });
  return { shots, crossings };
}
