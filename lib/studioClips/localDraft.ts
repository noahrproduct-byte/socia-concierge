// An unsaved edit kept in this browser, so a reload or a closed tab never
// loses work: the editor mirrors its unsaved cut here and offers it back the
// next time the same build opens, when it differs from what the server has.
// Pure apart from localStorage; fail-safe (private windows, full storage).
import { withoutRun } from "@/lib/motionSpec/run";
import { cleanAsk, type AskEntry } from "./askHistory";
import type { Edl } from "./types";

const KEY = (buildId: string) => `socia.editor.draft.${buildId}`;
/** A kept edit older than this is dropped (a week). */
const MAX_AGE_MS = 7 * 24 * 3600 * 1000;
/** The clips' signed links last an hour (lib/studioClips/storage.ts): they are signed again after this long. */
export const SOURCE_REFRESH_MS = 50 * 60 * 1000;

/** `seen`: the animations the screen had shown when the edit was kept (carry.ts designsSeen): one that landed since was never taken off in it. */
export function writeLocalDraft(buildId: string, edl: Edl, seen: string[] = [], /** the request to SOCIA this edit carries out, when its save failed */ ask?: AskEntry): void {
  try { localStorage.setItem(KEY(buildId), JSON.stringify({ at: Date.now(), edl, seen, ...(ask ? { ask } : {}) })); } catch { /* no storage */ }
}

export function clearLocalDraft(buildId: string): void {
  try { localStorage.removeItem(KEY(buildId)); } catch { /* no storage */ }
}

/** The kept edit for this build when there is one that differs from `current` and isn't stale; null otherwise. */
export function readLocalDraft(buildId: string, current: Edl, now = Date.now()): Edl | null {
  try {
    const raw = localStorage.getItem(KEY(buildId));
    if (!raw) return null;
    const j = JSON.parse(raw) as { at?: number; edl?: Edl };
    if (!j?.edl || typeof j.at !== "number" || now - j.at > MAX_AGE_MS || !Array.isArray(j.edl.segments) || !j.edl.segments.length) { clearLocalDraft(buildId); return null; }
    // The motion design's record (lib/motionSpec/run.ts) and the history of requests (askHistory.ts) are the server's: a
    // draft differing only in them is no edit.
    const own = (e: Edl) => JSON.stringify({ ...withoutRun(e), asks: undefined });
    if (own(j.edl) === own(current)) { clearLocalDraft(buildId); return null; }
    return j.edl;
  } catch {
    return null;
  }
}

/** The animations that edit's screen had shown; none when it doesn't say. */
export function localDraftSeen(buildId: string): string[] {
  try { const j = JSON.parse(localStorage.getItem(KEY(buildId)) ?? "null") as { seen?: unknown } | null; return Array.isArray(j?.seen) ? j.seen.filter((x): x is string => typeof x === "string") : []; } catch { return []; }
}

/** The request to SOCIA that edit carries out and that was never stored, if any. */
export function localDraftAsk(buildId: string): AskEntry | null {
  try { return cleanAsk((JSON.parse(localStorage.getItem(KEY(buildId)) ?? "null") as { ask?: unknown } | null)?.ask); } catch { return null; }
}

// ---- an export in flight ----
// The reserved storage path and the quality of an export that is rendering in
// this browser. A reload mid-render finds it and makes the video again on the
// same path (the plan unit was taken when the path was reserved, so nothing
// is charged twice); the record is dropped when the export ends either way.

const EXPORT_KEY = (buildId: string) => `socia.editor.export.${buildId}`;
/** A reserved path is good for this long (the export route's signature is checked when the draft is saved). */
const EXPORT_MAX_AGE_MS = 50 * 60 * 1000;

export type LocalExport = { path: string; quality: "high" | "medium" };

export function writeLocalExport(buildId: string, e: LocalExport): void {
  try { localStorage.setItem(EXPORT_KEY(buildId), JSON.stringify({ at: Date.now(), ...e })); } catch { /* no storage */ }
}

export function clearLocalExport(buildId: string): void {
  try { localStorage.removeItem(EXPORT_KEY(buildId)); } catch { /* no storage */ }
}

export function readLocalExport(buildId: string, now = Date.now()): LocalExport | null {
  try {
    const raw = localStorage.getItem(EXPORT_KEY(buildId));
    if (!raw) return null;
    const j = JSON.parse(raw) as { at?: number; path?: string; quality?: string };
    if (typeof j.at !== "number" || typeof j.path !== "string" || !j.path || now - j.at > EXPORT_MAX_AGE_MS) { clearLocalExport(buildId); return null; }
    return { path: j.path, quality: j.quality === "medium" ? "medium" : "high" };
  } catch {
    return null;
  }
}
