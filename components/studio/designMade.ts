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

/** `failed`: a design was tried and nothing came of it. `lost`: designs of the last version this cut has no place for. */
export async function designMade(data: BuildPlayerData, opts: { signal?: AbortSignal; onStep?: (s: string | null) => void } = {}): Promise<{ edl: Edl; designed: number; failed: boolean; lost: number }> {
  const step = async (body: object): Promise<{ /** the request came back at all */ answered: boolean; failed: boolean; edl: Edl | null }> => {
    const res = await fetch(`/api/studio/builds/${data.build.id}/motion`, { method: "POST", headers: { "content-type": "application/json" }, signal: opts.signal, body: JSON.stringify(body) }).catch(() => null);
    if (opts.signal?.aborted) { const e = new Error("Stopped."); e.name = "AbortError"; throw e; }
    const j = res?.ok ? ((await res.json().catch(() => null)) as { edl?: Edl; failed?: boolean } | null) : null;
    return { answered: Boolean(res), failed: !j || Boolean(j.failed), edl: j?.edl ?? null };
  };
  let edl = data.build.edl!;
  const designs = (e: Edl) => (e.scenes ?? []).filter((s) => s.motion);
  const lost = runOf(edl)?.lost ?? 0;
  opts.onStep?.(designs(edl).length ? "Checking the animations" : "Designing the animations");
  let first = await step({ step: "design" });
  // The connection dropped: the server goes on without it, so asking again waits for that design instead of paying for
  // another, and the video is not made without animations the stored cut has.
  if (!first.answered) first = await step({ step: "design" });
  if (!first.edl) return { edl, designed: designs(edl).length, failed: first.failed && !designs(edl).length, lost };
  edl = first.edl;
  const picks = reviewPicks(designs(edl).filter((s) => !s.motion!.reviewed));
  if (picks.length) {
    opts.onStep?.("Checking the animations");
    const p = await prepareRender({ ...data, build: { ...data.build, edl } }).catch(() => null);
    const frames = p ? await sampleComposition(p.edl, p.withTracks, picks, opts.signal).catch(() => []) : [];
    if (frames.length) edl = (await step({ step: "review", frames })).edl ?? edl;
  }
  return { edl, designed: designs(edl).length, failed: false, lost };
}
