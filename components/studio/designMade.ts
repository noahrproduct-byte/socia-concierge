"use client";
// SOCIA's designed moments (lib/motionSpec) made with the video, before SOCIA checks it and shows it. Until 2026-12-18
// they were only made when the video was first opened in the editor, so the video handed to the person had none of them
// and SOCIA's check never saw them. The same two steps of the same route as the editor's (ClipBuilder.tsx): design,
// then one review of drawn frames. Used only where the server says so (BuildPlayerData.designFirst).
import { reviewPicks } from "@/lib/motionSpec/review";
import type { BuildPlayerData, Edl } from "@/lib/studioClips/types";
import { prepareRender } from "./renderBuild";
import { sampleComposition } from "./sampleComposition";

export async function designMade(data: BuildPlayerData, opts: { /** the person chose no graphics */ none: boolean; signal?: AbortSignal; onStep?: (s: string | null) => void }): Promise<{ edl: Edl; designed: number; failed: boolean }> {
  const step = async (body: object): Promise<{ ok: boolean; edl: Edl | null }> => {
    const res = await fetch(`/api/studio/builds/${data.build.id}/motion`, { method: "POST", headers: { "content-type": "application/json" }, signal: opts.signal, body: JSON.stringify({ ...body, by: "make" }) }).catch(() => null);
    if (opts.signal?.aborted) { const e = new Error("Stopped."); e.name = "AbortError"; throw e; }
    const j = res?.ok ? ((await res.json().catch(() => null)) as { edl?: Edl } | null) : null;
    return { ok: Boolean(j), edl: j?.edl ?? null };
  };
  const count = (e: Edl) => (e.scenes ?? []).filter((s) => s.motion).length;
  let edl = data.build.edl!;
  if (opts.none) { await step({ step: "skip" }); return { edl, designed: 0, failed: false }; }
  opts.onStep?.("Designing the animations");
  const first = await step({ step: "design" });
  if (!first.edl) return { edl, designed: 0, failed: !first.ok };
  edl = first.edl;
  const picks = reviewPicks((edl.scenes ?? []).filter((s) => s.motion && !s.motion.reviewed));
  if (picks.length) {
    opts.onStep?.("Checking the animations");
    const p = await prepareRender({ ...data, build: { ...data.build, edl } }).catch(() => null);
    const frames = p ? await sampleComposition(p.edl, p.withTracks, picks, opts.signal).catch(() => []) : [];
    if (frames.length) edl = (await step({ step: "review", frames })).edl ?? edl;
  }
  return { edl, designed: count(edl), failed: false };
}
