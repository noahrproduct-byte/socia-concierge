"use client";
// SOCIA's designed moments (lib/motionSpec) made with the video, before SOCIA checks it and shows it. Until 2026-12-18
// they were only made when the video was first opened in the editor, so the video handed to the person had none of them
// and SOCIA's check never saw them. The same two steps of the same route as the editor's (ClipBuilder.tsx): design,
// then one review of drawn frames. Used only where the server says so (BuildPlayerData.designFirst), and never when the
// person chose no graphics: that is recorded with the cut itself (the save's `designs: "none"`).
import { reviewPicks } from "@/lib/motionSpec/review";
import { runOf } from "@/lib/motionSpec/run";
import type { BuildPlayerData, Edl } from "@/lib/studioClips/types";
import { prepareRender } from "./renderBuild";
import { sampleComposition } from "./sampleComposition";

/**
 * Why the video has no new designs. failed: tried now, and none came of it. before: tried when this video was first
 * made, and tried once only. refused: never started (a limit, a service that is off), in the server's words. dropped:
 * the connection was lost, and late: still at it when SOCIA stopped waiting; the server may still finish them on the stored video.
 */
export type DesignOutcome = { why: "failed" | "before" | "refused" | "dropped" | "late" | null; said: string | null; /** designs of the last version this cut has no place for */ lost: number; /** one in the video was never looked at: its review failed, was lost, or could not see it */ unchecked: boolean; /** the designs on the video before anybody looked at them there */ made: number; /** looked for, and nothing in the video needed one */ none: boolean };

/** The waits before asking again when the connection drops: a step on the server goes on without it. */
const AGAIN_MS = [1000, 3000, 8000];

export async function designMade(data: BuildPlayerData, opts: { signal?: AbortSignal; onStep?: (s: string | null) => void; again?: number[] } = {}): Promise<{ edl: Edl } & DesignOutcome> {
  const stopped = () => { if (opts.signal?.aborted) { const e = new Error("Stopped."); e.name = "AbortError"; throw e; } };
  type Answer = { edl?: Edl; failed?: true | "before"; late?: true; lost?: number; moments?: unknown[]; error?: string };
  /** The route's answer, or null when none came back. Asked again after a drop, it waits for the step under way. */
  const step = async (body: object): Promise<{ ok: boolean; j: Answer; dropped: boolean } | null> => {
    for (let n = 0; ; n++) {
      stopped();
      const res = await fetch(`/api/studio/builds/${data.build.id}/motion`, { method: "POST", headers: { "content-type": "application/json" }, signal: opts.signal, body: JSON.stringify(body) }).catch(() => null);
      stopped();
      const j = res ? ((await res.json().catch(() => null)) as Answer | null) : null;
      if (res && j) return { ok: res.ok, j, dropped: n > 0 };
      const wait = (opts.again ?? AGAIN_MS)[n];
      if (wait == null) return null;
      await new Promise((r) => setTimeout(r, wait));
    }
  };
  let edl = data.build.edl!;
  const designs = (e: Edl) => (e.scenes ?? []).filter((s) => s.motion);
  const out = (x: Partial<DesignOutcome>) => ({ edl, why: null, said: null, lost: runOf(edl)?.lost ?? 0, unchecked: false, made: 0, none: false, ...x });
  opts.onStep?.(designs(edl).length ? "Checking the animations" : "Designing the animations");
  const first = await step({ step: "design" });
  if (!first) return out({ why: "dropped" });
  if (!first.ok) return out(first.j.failed ? { why: "failed" } : { why: "refused", said: first.j.error ?? null });
  // "before" after a drop is this same try, whose answer was lost on the way.
  if (!first.j.edl) return out({ why: first.j.failed ? (first.j.failed === "before" && !first.dropped ? "before" : "failed") : first.j.late ? "late" : null, ...(first.j.lost ? { lost: first.j.lost } : {}), none: !first.j.failed && !first.j.late && Array.isArray(first.j.moments) && !designs(edl).length });
  edl = first.j.edl;
  const drawn = designs(edl).length;
  const picks = reviewPicks(designs(edl).filter((s) => !s.motion!.reviewed));
  if (picks.length) {
    opts.onStep?.("Checking the animations");
    const p = await prepareRender({ ...data, build: { ...data.build, edl } }).catch(() => null);
    const frames = p ? await sampleComposition(p.edl, p.withTracks, picks, opts.signal).catch(() => []) : [];
    if (frames.length) { const seen = await step({ step: "review", frames }); edl = seen?.j.edl ?? edl; }
  }
  // The server marks each design its review looked at; one without the mark was seen by nobody.
  return out({ unchecked: designs(edl).some((s) => !s.motion!.reviewed), made: drawn });
}

/** What somebody has to know before they post, said beside the video. `shown`: the designs in the finished video, counted there. */
export function designWarnings(o: DesignOutcome, shown: number): string[] {
  const why = shown ? null
    : o.why === "failed" ? "The animations couldn't be designed, so this video has none."
    : o.why === "before" ? "The animations couldn't be designed when this video was first made, and SOCIA designs them once per video, so it has none."
    : o.why === "refused" ? `SOCIA didn't design animations for this video.${o.said ? ` ${o.said}` : ""}`
    : o.why === "dropped" ? "The connection was lost while the animations were being designed, so this video has none. If SOCIA finishes them, you'll see them when you open the video in the editor."
    : o.why === "late" ? "SOCIA was still designing the animations when it made this video, so it has none. If they get finished, you'll see them when you open the video in the editor."
    // Taken off by SOCIA's close look at them, or by its check of the finished video: none of them is left either way.
    : o.made ? `SOCIA had ${o.made} animation${o.made === 1 ? "" : "s"} for this video and took ${o.made === 1 ? "it" : "them"} off, because ${o.made === 1 ? "it" : "they"} didn't work there. This video has none.`
    : o.lost ? `${o.lost === 1 ? "The animation" : `The ${o.lost} animations`} from the last version didn't fit this cut, so this video has none.`
    : null;
  return [
    ...(why ? [why] : []),
    ...(shown && o.unchecked ? ["SOCIA couldn't check every animation up close. Look at them before you post."] : []),
  ];
}

/** The rest of what SOCIA did about them, for its list. */
export function designNotes(o: DesignOutcome, shown: number): string[] {
  const off = shown ? Math.max(0, o.made - shown) : 0;
  return [
    ...(!shown && o.none ? ["SOCIA looked for a moment that needed an animation and found none in this video."] : []),
    ...(off ? [`SOCIA took ${off} animation${off === 1 ? "" : "s"} off after looking at ${off === 1 ? "it" : "them"} on your video.`] : []),
    ...(shown && o.lost ? [`${o.lost} animation${o.lost === 1 ? "" : "s"} from the last version didn't fit this cut and ${o.lost === 1 ? "was" : "were"} left out.`] : []),
  ];
}
