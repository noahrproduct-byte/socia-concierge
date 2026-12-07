// A cut whose stored music wasn't served must never be exported without it: the export is refused before any
// render, with one plain message, and nothing is saved. Used by every client render path (the editor's Export,
// renderBuild for QuickEdit and Make and schedule) and, server side, by the export and draft routes, which check the
// stored soundtrack themselves (lib/music/tracks.ts soundtrackOwned) instead of trusting the browser.
import type { MusicUnserved } from "./types";

export const MUSIC_EXPORT_BLOCK: Record<MusicUnserved["reason"], string> = {
  cannot_verify: "This video's music couldn't be loaded just now, so it can't be exported yet. Try again in a moment.",
  not_available: "This video's music isn't available to this account any more. Pick another sound or take the music out, then export.",
};

/** Why this cut can't be exported now because of its music, or null. Pure. */
export function musicExportBlock(edl: { soundtrack?: { trackId: string } | null } | null | undefined, unserved: MusicUnserved | null | undefined): string | null {
  const st = edl?.soundtrack;
  if (!st || !unserved || unserved.trackId !== st.trackId) return null;
  return MUSIC_EXPORT_BLOCK[unserved.reason];
}

/** The server's own answer for a stored soundtrack (soundtrackOwned): the message to refuse with, or null. Pure. */
export function storedMusicBlock(owned: "yes" | "no" | "unknown" | null): string | null {
  return owned == null || owned === "yes" ? null : MUSIC_EXPORT_BLOCK[owned === "unknown" ? "cannot_verify" : "not_available"];
}

type Load = { music?: Record<string, string>; musicUnserved?: MusicUnserved | null } | null | undefined;

/**
 * The editor's soundtrack links after a load of the cut's links: the load's new links are added, and music the load
 * didn't serve loses any older link, so nothing shows as playing (or exports) on a link the server just withheld. Pure.
 */
export function linksAfterLoad(urls: Record<string, string>, load: Load): Record<string, string> {
  const next = { ...urls, ...(load?.music ?? {}) };
  if (load?.musicUnserved?.trackId) delete next[load.musicUnserved.trackId];
  return next;
}

/**
 * The one rule for a cut's music, used by the card, the editor's Export and renderBuild: a cut with a stored
 * soundtrack plays and exports only with a signed link for it from the latest load. With no link: refused, with
 * not_available when the load said so, else cannot_verify. Pure.
 */
export function musicLinkBlock(edl: { soundtrack?: { trackId: string } | null } | null | undefined, links: Record<string, string> | null | undefined, unserved?: MusicUnserved | null): string | null {
  const st = edl?.soundtrack;
  if (!st || links?.[st.trackId]) return null;
  return MUSIC_EXPORT_BLOCK[unserved?.trackId === st.trackId && unserved.reason === "not_available" ? "not_available" : "cannot_verify"];
}

/** Export after the cut's links were loaded again: the fresh link, or the refusal (musicLinkBlock). Pure. */
export function musicAfterReload(edl: { soundtrack?: { trackId: string } | null } | null | undefined, fresh: Load): { block: string | null; url: string | null } {
  const st = edl?.soundtrack;
  if (!st) return { block: null, url: null };
  const block = musicLinkBlock(edl, fresh?.music, fresh?.musicUnserved);
  return block ? { block, url: null } : { block: null, url: fresh!.music![st.trackId] };
}
