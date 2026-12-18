// A silence is dead air only when the picture is too. The pause remover and the pacing rules go by sound alone, so a
// drag across a calendar, a cake being iced or the stare before a laugh was cut out as "a pause" (trial of 2026-12-18:
// the model asked for the whole drag, and the cut lost 5 of its 7 seconds). In a kind of video people watch for its
// picture, a silence stays where SOCIA saw something worth showing; one where nothing happens (loading, waiting) goes,
// and so does every pause of somebody only talking. Only for a cut whose kind was read (STUDIO_CRAFT).
import type { ClipForEdl } from "@/lib/studioClips/edl";
import { KINDS, type Kind } from "./kinds";
import { cleanRead } from "./read";

/** The stretches of a clip SOCIA saw something in, from its card: never its weak moments, nor a label for the whole clip. */
export function seenIn(card: { moments?: { start: number; end: number; label: string; strength: string }[] | null } | null | undefined): { start: number; end: number }[] {
  return (card?.moments ?? []).filter((m) => m.strength !== "weak" && m.label !== "whole clip" && m.end > m.start).map((m) => ({ start: m.start, end: m.end }));
}

/** Whether a silence of this cut is kept for what it shows: most of it lies in something SOCIA saw. Null when silences are judged by sound alone. */
export function silenceShows(read: unknown, clips: Pick<ClipForEdl, "id" | "seen">[]): ((clipId: string, from: number, to: number) => boolean) | null {
  const r = cleanRead(read);
  if (!r) return null;
  const kind: Kind = KINDS[r.kind], also: Kind | null = r.also ? KINDS[r.also] : null;
  if (kind.carrier === "words" && r.carrier === "words" && (also?.carrier ?? "words") === "words") return null;
  const seen = new Map(clips.map((c) => [c.id, c.seen ?? []]));
  return (clipId, from, to) => (seen.get(clipId) ?? []).some((m) => Math.min(m.end, to) - Math.max(m.start, from) >= (to - from) * 0.6);
}
