"use client";

// "Music in this video" in the editor's Sound panel: one true sentence about the cut's music. When the stored music
// was not served this time (BuildPlayerData.musicUnserved) that sentence says so instead of "is in this video": the
// saved cut is unchanged either way, and for cannot_verify "Try again" loads the cut's links again.
import type { ReactNode } from "react";
import { Loader2, Music, RefreshCw } from "lucide-react";
import type { MusicUnserved } from "@/lib/studioClips/types";

export default function CutMusicCard({ name, unserved, retrying = false, onRetry = null, note = null, canEdit = true }: {
  /** The viewer can change the cut's music; without it, nothing points at a control they don't have. */
  canEdit?: boolean;
  /** The stored soundtrack's name; null when the cut has no music. */
  name: string | null;
  /** Why the stored music was not served this time; null when it was (or the cut has none). */
  unserved: MusicUnserved["reason"] | null;
  retrying?: boolean;
  /** Loads the cut's links again; null where that can't be done (no control is shown then). */
  onRetry?: (() => void) | null;
  note?: ReactNode;
}) {
  return (
    <div className="ov-card cba-current">
      <b><Music size={14} /> Music in this video</b>
      {name == null ? <p>{canEdit ? "No sound in this video yet. Drop one below, or pick one from your playlist." : "No sound in this video yet."}</p>
        : unserved === "cannot_verify" ? (
          <div role="status">
            <p>{"This video's music couldn't be loaded just now. Nothing was removed."}</p>
            {onRetry && <button type="button" className="ov-btn ghost small" disabled={retrying} onClick={onRetry}>{retrying ? <Loader2 size={12} className="spin" /> : <RefreshCw size={12} />} Try again</button>}
          </div>
        ) : unserved === "not_available" ? (
          <p role="status">{canEdit ? "This video's music isn't available to this account any more. Your video is unchanged. Pick another sound to replace it." : "This video's music isn't available to this account any more. Your video is unchanged."}</p>
        ) : <p>“{name}” is in this video.{canEdit ? " Change the levels below, pick another sound from your playlist, or take it out." : ""}</p>}
      {note}
    </div>
  );
}
