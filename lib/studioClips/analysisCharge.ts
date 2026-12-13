// The footage analysis (POST /api/studio/projects/[id]/understand) is counted once per footage: a run is charged only
// when some clip it would watch has no card yet. Cards carry over to every copy of the same footage (registerClip's
// reuse, copyClipsInto), so watching footage again, or making the video from it, never counts again. Pure; shared by
// the route and the screens that show the price first.
export type WatchableClip = { card?: unknown; status?: string };

/** The clips the analysis looks at: uploaded or already understood (a clip still registering or failed is skipped). */
const watched = (c: WatchableClip) => c.status === undefined || c.status === "uploaded" || c.status === "ready";

export const analysisCharged = (clips: WatchableClip[]): boolean => clips.some((c) => watched(c) && !c.card);
