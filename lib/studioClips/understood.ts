import type { StudioClip } from "./types";

/**
 * Whether SOCIA has already watched this footage. A project understood in full has a yield; a project that Build My
 * Video filled with copies of clips SOCIA already watched has their cards but no yield. A cut, the prompt helper and
 * the request check read the cards, never the yield, so footage whose every clip has a card is not analysed (or
 * charged) again. A clip still uploading, or added since, has no card: then it is not understood. Pure.
 */
export function footageUnderstood(project: { yield: unknown; status: string; clips: Pick<StudioClip, "status" | "card">[] } | null | undefined): boolean {
  if (!project) return false;
  if (project.yield && project.status === "ready") return true;
  if (project.status === "understanding") return false;
  const live = project.clips.filter((c) => c.status === "registered" || c.status === "uploaded" || c.status === "ready");
  return live.length > 0 && live.every((c) => c.status === "ready" && c.card != null);
}
