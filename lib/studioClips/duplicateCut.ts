// Duplicate a finished cut: a new editable cut in the SAME project, so it uses the same stored footage and no file is
// copied or shared across projects (a clip only reads files under its own project's folder, lib/studioClips/storage.ts
// clipOwnsPath, and deleting a project removes only that project's folders). The copy keeps the timeline, text,
// animations, audio layers, captions and the project's creative plan; it starts as an unrendered draft: no render, no
// post, nothing scheduled or published. Pure.
import type { Edl } from "./types";

/** The person's own cuts that are copies sit far below the manual cut (-1) and the single-clip cuts (-1000 - position). */
export const COPY_IDX_BASE = -100_000;

/** The next free index for a copy among the project's existing build indexes. */
export function nextCopyIdx(existing: number[]): number {
  const used = existing.filter((i) => i <= COPY_IDX_BASE);
  return (used.length ? Math.min(...used) : COPY_IDX_BASE + 1) - 1;
}

/** A copy starts its own history of requests: the original's can't be gone back to from it. And nothing is being made of it. */
const withoutAsks = (e: Edl): Edl => { if (!e?.asks && !e?.remaking) return e; const { asks: _a, remaking: _r, ...rest } = e; void [_a, _r]; return rest; };

export type CutRow = { project_id: string; edl: Edl; guide: unknown; caption: string | null };

/** The row for the copy: the cut's content, with every render and post link left out. */
export function copiedCutRow(src: CutRow, ownerId: string, wsId: string | null, idx: number, at: string): Record<string, unknown> {
  const row: Record<string, unknown> = {
    project_id: src.project_id, user_id: ownerId, opportunity_idx: idx, edl: withoutAsks(src.edl), edl_history: [], guide: src.guide,
    caption: src.caption, model: "copy", updated_at: at,
  };
  if (wsId) row.workspace_id = wsId;
  return row;
}
