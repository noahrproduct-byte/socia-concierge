// Guided Creation (Planner, Noah 2026-12-10): each shot of a filmed post's storyboard holds the footage chosen for it.
// Clip ids and the chosen take are stored inside the storyboard shot itself (beats[k].takes), so no table is added.
// Pure and browser-safe. Ownership of the ids is checked on the server (lib/guidedCreationServer.ts).

/** One shot's footage: every take recorded for it, the chosen one, or a shot the person skipped. */
export type ShotTakes = { clips: string[]; chosen: string | null; skipped: boolean };

/** Most takes kept per shot: enough to try again without an unreadable pile. */
export const TAKES_MAX = 8;
/** A studio clip id (a UUID). Anything else is dropped before it is stored or read. */
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isClipId = (v: unknown): v is string => typeof v === "string" && ID.test(v);

/** The stored takes of one shot, read back and cleaned; null when there is nothing to keep. */
export function cleanTakes(raw: unknown): ShotTakes | null {
  const o = (raw && typeof raw === "object" ? raw : null) as Record<string, unknown> | null;
  if (!o) return null;
  const clips = Array.isArray(o.clips) ? [...new Set(o.clips.filter(isClipId))].slice(0, TAKES_MAX) : [];
  const chosen = isClipId(o.chosen) && clips.includes(o.chosen) ? o.chosen : null;
  const skipped = o.skipped === true;
  if (!clips.length && !skipped) return null;
  return { clips, chosen: skipped ? null : chosen, skipped: skipped && !chosen };
}

/** A shot is ready when it has a chosen take, or the person skipped it. Pure. */
export const shotReady = (t: ShotTakes | null | undefined): boolean => Boolean(t && (t.chosen || t.skipped));

/** How far the whole storyboard has come: shots ready out of all shots. Pure. */
export function progressOf(shots: { takes?: ShotTakes | null }[]): { done: number; total: number } {
  return { done: shots.filter((s) => shotReady(s.takes)).length, total: shots.length };
}

/** The chosen clip of each shot, in shot order (skipped and unchosen shots are left out). Pure. */
export function chosenClips(shots: { takes?: ShotTakes | null }[]): string[] {
  return shots.flatMap((s) => (s.takes?.chosen ? [s.takes.chosen] : []));
}

/** Every clip id a storyboard refers to, for the server's ownership check. Pure. */
export const allClipIds = (shots: { takes?: ShotTakes | null }[]): string[] => [...new Set(shots.flatMap((s) => s.takes?.clips ?? []))];

/** Build My Video is offered once every shot is ready and at least one shot has footage. Pure. */
export const canBuild = (shots: { takes?: ShotTakes | null }[]): boolean => {
  const p = progressOf(shots);
  return p.total > 0 && p.done === p.total && chosenClips(shots).length > 0;
};

/** Add a take to a shot (the new take is chosen), keeping at most TAKES_MAX. Pure. */
export function addTake(t: ShotTakes | null | undefined, clip: string): ShotTakes {
  const clips = [...(t?.clips ?? []).filter((c) => c !== clip), clip].slice(-TAKES_MAX);
  return { clips, chosen: clip, skipped: false };
}

/** Choose one of a shot's takes. Pure. */
export const chooseTake = (t: ShotTakes | null | undefined, clip: string): ShotTakes => ({ clips: t?.clips ?? [], chosen: (t?.clips ?? []).includes(clip) ? clip : t?.chosen ?? null, skipped: false });

/** Remove one take; the chosen take moves to the newest one left. Pure. */
export function removeTake(t: ShotTakes | null | undefined, clip: string): ShotTakes | null {
  const clips = (t?.clips ?? []).filter((c) => c !== clip);
  const chosen = t?.chosen === clip ? clips[clips.length - 1] ?? null : t?.chosen ?? null;
  return cleanTakes({ clips, chosen, skipped: t?.skipped === true && !clips.length && !chosen ? true : false });
}

/** Skip an optional shot (it keeps any takes it has, but counts as ready). Pure. */
export const skipShot = (t: ShotTakes | null | undefined): ShotTakes => ({ clips: t?.clips ?? [], chosen: null, skipped: true });

/** The shot to open next: the first one not ready after `from`, else the first not ready, else `from`. Pure. */
export function nextToFinish(shots: { takes?: ShotTakes | null }[], from: number): number {
  const after = shots.findIndex((s, k) => k > from && !shotReady(s.takes));
  if (after >= 0) return after;
  const first = shots.findIndex((s) => !shotReady(s.takes));
  return first >= 0 ? first : from;
}
