// A brand's editing profile as My editing style shows it, read once for the
// page (./page.ts) and for the route the screen reloads from
// (app/api/editing-dna/profile). Server only. One loader, so the two cannot
// read differently.
//
// What is read, for the brand the gate resolved (./routeGate.ts) and nothing
// else: the profile, the video rows, the preferences, the marks and the
// choices kept (five reads, together); then what a look saw in the brand's own
// files, by kind of video too, and what was heard in them (./seenFindingsLoad.ts
// seenFor: the same video rows handed on, and eight reads of the store of what
// is known about a video); and, only
// where the profile holds something about the captions as seen, whether the
// brand has caption settings or style sheet notes saved (one read). Counting
// by kind of video adds no read: it is counting over what these reads return.
//
// Where what was seen or heard cannot be read, the profile is shown without
// either (logged).
// Where anything else cannot be read the profile is not shown in part: the
// reason goes to the server's log only.

import type { BrandCtx } from "@/lib/editingKnowledge/store";
import { listPreferences } from "@/lib/editingKnowledge/store";
import { cutsNameKinds, kindsOn } from "@/lib/editingKnowledge/kindsFlag";
import { profileView, type ProfileView } from "./profileView";
import { savedCaptionsFor, showsCaptionsSeen } from "./savedStyleLoad";
import { seenFor } from "./seenFindingsLoad";
import { TOO_MANY_VIDEOS, getProfile, listKept, listSetAside, listVideos } from "./store";

export type ProfileLoad =
  | { ok: true; view: ProfileView }
  /** too_many: more videos than are read at once (./store.ts MAX_BRAND_VIDEOS), which loading again does not help. */
  | { ok: false; reason: "too_many" | "not_loaded" };

/** `what`: how the server's log names this load when it fails. */
export async function loadProfileView(store: BrandCtx, what: string): Promise<ProfileLoad> {
  const [profile, videos, preferences, marks, kept] = await Promise.all([getProfile(store), listVideos(store), listPreferences(store), listSetAside(store), listKept(store)]);
  if (!videos.ok && videos.error === TOO_MANY_VIDEOS) return { ok: false, reason: "too_many" };
  if (!profile.ok || !videos.ok || !preferences.ok || !marks.ok || !kept.ok) {
    console.error(`[editing-dna] ${what} not loaded:`, [profile, videos, preferences, marks, kept].map((r) => (r.ok ? "ok" : r.error)).join(" | "));
    return { ok: false, reason: "not_loaded" };
  }
  const seen = await seenFor(store, videos.data);
  // Read only where the page shows something about the captions as seen; then it is part of the profile like the rest.
  // A kind's captions as seen are never carried into the editor's settings, so only the brand's own findings count here.
  const saved = showsCaptionsSeen(preferences.data, seen?.all ?? null) ? await savedCaptionsFor(store) : { ok: true as const, data: false };
  if (!saved.ok) {
    console.error(`[editing-dna] ${what} not loaded: saved video settings:`, saved.error);
    return { ok: false, reason: "not_loaded" };
  }
  // Both settings are read now, at the moment of use (lib/editingKnowledge/kindsFlag.ts).
  return { ok: true, view: profileView(profile.data, videos.data, preferences.data, marks.data, kept.data, seen?.all ?? null, saved.data, { seenKinds: seen?.kinds ?? [], kindAnswers: kindsOn(), cutsNameKinds: cutsNameKinds() }) };
}
