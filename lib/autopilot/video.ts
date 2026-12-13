// The finished file of a video Autopilot made (studio_builds.render_path), for the card's player. The cut is made on
// the server; the file is rendered in the person's browser (components/autopilot/AutopilotVideo.tsx, the same
// renderBuild the editor's Make and schedule uses) and kept as a Calendar draft, so the next visit plays it as it is.

export type MadeVideo = {
  url: string;
  renderedAt: string | null;
  /** The cut was changed in the editor after this file was made, so the file is older than the cut. */
  older: boolean;
};

/** A cut saved more than this long after its file means it was edited since (markRendered writes both at once). */
const EDIT_GAP_MS = 10_000;

/** The build's stored file, or null when none was made. Pure. */
export function madeVideo(b: { render_path: string | null; render_status: string | null; rendered_at: string | null; updated_at: string | null }, url: string | null): MadeVideo | null {
  if (!b.render_path || !url || (b.render_status && b.render_status !== "done")) return null;
  const made = b.rendered_at ? Date.parse(b.rendered_at) : NaN;
  const edited = b.updated_at ? Date.parse(b.updated_at) : NaN;
  return { url, renderedAt: b.rendered_at, older: Number.isFinite(made) && Number.isFinite(edited) && edited - made > EDIT_GAP_MS };
}
