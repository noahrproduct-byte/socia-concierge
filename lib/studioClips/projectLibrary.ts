// What a person may change about a Studio project's place in the library: its name, whether it is archived, and the
// folder it is filed in. Archiving hides a project from the main list; nothing is deleted and no file moves.
// Pure, so the route and the list share one rule.
export const FOLDER_MAX = 40;
export const TITLE_MAX = 120;

export type ProjectLibraryPatch = { title?: string | null; archived_at?: string | null; folder?: string | null };

/** The patch a request asks for, or null when it asks for nothing valid. */
export function projectLibraryPatch(body: { title?: unknown; archived?: unknown; folder?: unknown } | null, now = new Date()): ProjectLibraryPatch | null {
  if (!body) return null;
  const out: ProjectLibraryPatch = {};
  if (typeof body.title === "string") out.title = body.title.trim().slice(0, TITLE_MAX) || null;
  if (typeof body.archived === "boolean") out.archived_at = body.archived ? now.toISOString() : null;
  if (body.folder === null) out.folder = null;
  else if (typeof body.folder === "string") out.folder = body.folder.trim().replace(/\s+/g, " ").slice(0, FOLDER_MAX) || null;
  return Object.keys(out).length ? out : null;
}

type Listed = { title: string | null; folder: string | null; archivedAt: string | null; updatedAt: string };

/** The list the person sees: archived apart, filtered by a search of the name or folder, grouped by folder (unfiled first). */
export function organiseProjects<T extends Listed>(projects: T[], query: string): { active: { folder: string | null; items: T[] }[]; archived: T[] } {
  const q = query.trim().toLowerCase();
  const hit = (p: T) => !q || (p.title ?? "").toLowerCase().includes(q) || (p.folder ?? "").toLowerCase().includes(q);
  const shown = projects.filter(hit);
  const groups = new Map<string | null, T[]>();
  for (const p of shown.filter((x) => !x.archivedAt)) groups.set(p.folder, [...(groups.get(p.folder) ?? []), p]);
  const keys = [...groups.keys()].sort((a, b) => (a === null ? -1 : b === null ? 1 : a.localeCompare(b)));
  return { active: keys.map((folder) => ({ folder, items: groups.get(folder)! })), archived: shown.filter((x) => x.archivedAt) };
}
