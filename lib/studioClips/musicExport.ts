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
