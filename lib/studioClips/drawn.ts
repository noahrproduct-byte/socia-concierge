import { fxNeedsPerson, SCENE_FX, type SceneFxId } from "./sceneFx";
import type { SceneSpan } from "./scenes";
import type { Edl } from "./types";

// Whether an effect that needs the person in front can be drawn where it sits. The video leaves one out where the
// person can't be cut out of the picture (ClipComposition.tsx), so Tell SOCIA must not count it as added. Pure.

type Seg = { clipId: string; startFrame: number; durationFrames: number; frame?: { path?: unknown }; motion?: { speed?: { rate: number } } };

/** `sized`: the clip's picture size is known; `graded`: its colours are corrected (the cut-out would not match). */
export function personCanBeCut(sp: Pick<SceneSpan, "from" | "durationInFrames">, segments: Seg[], sized: (clipId: string) => boolean, graded: (clipId: string) => boolean): boolean {
  return segments.every((s) => {
    if (sp.from >= s.startFrame + s.durationFrames || sp.from + sp.durationInFrames <= s.startFrame) return true;
    return sized(s.clipId) && !s.frame?.path && !graded(s.clipId) && (!s.motion?.speed || s.motion.speed.rate === 1);
  });
}

/** Whether a clip's colours are corrected in the finished video, as ClipComposition draws them. */
export const gradedClip = (edl: Pick<Edl, "finish">, clipId: string): boolean => Boolean(edl.finish && edl.finish.look !== "off" && edl.finish.grades[clipId]);

/** Whether a graphic is really drawn on the video. A clip whose size isn't known here is taken as known: the player measures it. */
export function isDrawn(edl: Edl, sp: SceneSpan, segments: Seg[]): boolean {
  if (sp.scene.kind !== "effect") return true;
  if (!sp.scene.fx) return false;
  return !fxNeedsPerson(sp.scene.fx) || personCanBeCut(sp, segments, () => true, (id) => gradedClip(edl, id));
}

/** The effects that need the person in front, by id, for telling the motion designer what not to use. */
export const PERSON_FX = (Object.keys(SCENE_FX) as SceneFxId[]).filter(fxNeedsPerson);
