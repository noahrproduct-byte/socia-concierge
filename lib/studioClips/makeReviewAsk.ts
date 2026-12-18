// What the model is given for one look at a made video, built the same way for the route
// (app/api/studio/builds/[id]/make-review) and the evaluation bench (scripts/evals/video-bench.ts). Pure.
import type { TrackProfile } from "@/lib/music/profile";
import { reviewCraft } from "@/lib/editingCraft/guide";
import { cleanRead } from "@/lib/editingCraft/read";
import { cutEvents } from "./audioOps";
import { describeCut, type InstructClip } from "./instruct";
import { frameLabels, spokenLines } from "./makeReview";
import { soundEvidence, timelineEvents } from "./renderedReviewPlan";
import { RENDER, type SoundRead } from "./renderCheck";
import { timeline } from "./timeline";
import type { Edl } from "./types";

export const ASKED_MAX = 4000;

/** Throws on a cut that can't be read: the caller refuses it before paying. */
export function lookAsk(edl: Edl, clips: InstructClip[], o: { asked: string; frames: { t: number; why: string; data: string }[]; sound: SoundRead | null; song?: TrackProfile | null; /** the craft guide is on for this account (lib/editingCraft/flag.ts) */ craft?: boolean }) {
  const said = cutEvents(edl, clips).spoken ?? [];
  const label = frameLabels(edl, clips, said, o.craft);
  return {
    totalSec: timeline(edl).durationSec,
    ask: {
      asked: o.asked.slice(0, ASKED_MAX),
      description: describeCut(edl, clips),
      spoken: spokenLines(said),
      events: timelineEvents(edl, o.song ?? null),
      sound: soundEvidence(o.sound, edl, said.map((w) => ({ start: w.t, end: w.end })), RENDER.windowSec),
      frames: o.frames.map((f) => ({ label: label(f), data: f.data })),
      ...(o.craft ? { craft: reviewCraft(cleanRead(edl.read)) } : {}),
    },
  };
}
