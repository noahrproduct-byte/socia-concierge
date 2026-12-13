// Whether the footage analysis (POST /api/studio/projects/[id]/understand) has clips left to watch. The analysis is
// counted per run, before it starts; a screen asks for a run only when this says so, and shows the price first. Clips
// already understood (here, or the same footage understood before: registerClip's reuse) are never watched again. Pure.
export type WatchableClip = { card?: unknown; status?: string };

/** The clips the analysis looks at: uploaded or already understood (a clip still uploading, failed or expired is not). */
export const watchable = (c: WatchableClip) => c.status === "uploaded" || c.status === "ready";

export const analysisCharged = (clips: WatchableClip[]): boolean => clips.some((c) => watchable(c) && !c.card);
