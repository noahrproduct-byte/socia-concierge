"use client";
// Measures the playlist songs that have no profile yet (lib/music/profile.ts), in this browser, and keeps each one on
// the server so it is never measured again. A few at a time, one after another, so opening the editor never
// downloads the whole library; songs already measured are skipped. Free: no AI, nothing but the song is read.
import { analysisOfTrack } from "@/lib/studioClips/beatClient";
import { profileFrom, type TrackProfile } from "./profile";

/** Songs measured per opening of a screen; the rest wait for the next time. */
export const PROFILE_BATCH = 4;
const asked = new Set<string>();

export async function measureMissing<T extends { id: string; url: string | null; profile?: TrackProfile; unavailable?: true }>(tracks: T[], onProfile?: (id: string, p: TrackProfile) => void): Promise<number> {
  const todo = tracks.filter((t) => t.url && !t.profile && !t.unavailable && !asked.has(t.id)).slice(0, PROFILE_BATCH);
  let n = 0;
  for (const t of todo) {
    asked.add(t.id);
    const a = await analysisOfTrack(t.url!).catch(() => null);
    if (!a) continue;
    const profile = profileFrom({ rms: a.rms, durationSec: a.durationSec, beat: a.beat });
    const res = await fetch(`/api/studio/tracks/${t.id}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ profile }) }).catch(() => null);
    if (res?.ok) { n++; onProfile?.(t.id, profile); }
  }
  return n;
}
