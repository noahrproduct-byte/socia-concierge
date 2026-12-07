// What the My editing style page shows to whoever opens it
// (app/(app)/settings/editing-style/page.tsx), decided here so it can be
// tested without drawing the page. Server only.
//
// The gate is the routes' own (./routeGate.ts). Nothing of a brand's profile
// is read for anyone the gate turned away.

import { can, type Ctx } from "@/lib/context";
import { CUT_RETRIEVAL_TIMEOUT_MS } from "@/lib/editingKnowledge/cut";
import { editingKnowledgeMasterOn } from "@/lib/editingKnowledge/flag";
import { listPreferences } from "@/lib/editingKnowledge/store";
import { createServiceClient } from "@/lib/supabase/service";
import { profileView, type ProfileView } from "./profileView";
import { savedCaptionsFor, showsCaptionsSeen } from "./savedStyleLoad";
import { seenFor } from "./seenFindingsLoad";
import { dnaAccess } from "./routeGate";
import { runDeps } from "./runDeps";
import { safeZone } from "@/lib/postingStreak";
import { TOO_MANY_VIDEOS, getProfile, listKept, listVideos, listSetAside } from "./store";

export type EditingStylePage =
  /** Not signed in: sent to sign in. */
  | { show: "sign_in" }
  /** Not switched on for the brand's account: the page does not exist, whoever asks. */
  | { show: "not_found" }
  /** Switched on, and the person is a Member: told who can open it, shown nothing of the profile. */
  | { show: "member" }
  /** The profile could not be loaded. The reason goes to the server log only. */
  | { show: "not_loaded" }
  /** The brand has more videos than are read at once (./store.ts MAX_BRAND_VIDEOS): loading again will not help, so the page says what it is. */
  | { show: "too_many" }
  /** `timeZone` is the one zone every date on the screen is said in, on the server and in the browser alike. */
  | { show: "screen"; view: ProfileView; timeZone: string };

/**
 * The reader's own time zone, as their browser last reported it (app/api/timezone keeps it on the person's own
 * profile row), or UTC. The screen is drawn on the server and again in the browser; a date said in each one's own
 * zone can differ by a day between the two, so one zone is chosen here and both use it. Never fails the page.
 */
async function readerZone(store: { client: unknown; viewerId?: string | null }): Promise<string> {
  try {
    if (!store.viewerId) return "UTC";
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data } = await (store.client as any).from("profiles").select("brand_detail").eq("user_id", store.viewerId).maybeSingle();
    return safeZone((data as { brand_detail?: { timezone?: string } } | null)?.brand_detail?.timezone);
  } catch { return "UTC"; }
}

export async function editingStylePage(): Promise<EditingStylePage> {
  const who = await dnaAccess();
  if (who.state === "signed_out") return { show: "sign_in" };
  if (who.state === "off") return { show: "not_found" };
  if (who.state === "member") return { show: "member" };
  const [profile, videos, preferences, marks, kept, timeZone] = await Promise.all([getProfile(who.store), listVideos(who.store), listPreferences(who.store), listSetAside(who.store), listKept(who.store), readerZone(who.store)]);
  if (!videos.ok && videos.error === TOO_MANY_VIDEOS) return { show: "too_many" };
  if (!profile.ok || !videos.ok || !preferences.ok || !marks.ok || !kept.ok) {
    console.error("[editing-dna] editing style page not loaded:", [profile, videos, preferences, marks, kept].map((r) => (r.ok ? "ok" : r.error)).join(" | "));
    return { show: "not_loaded" };
  }
  const seen = await seenFor(who.store, videos.data);
  // Read only where the page shows something about the captions as seen; then it is part of the profile like the rest.
  const saved = showsCaptionsSeen(preferences.data, seen) ? await savedCaptionsFor(who.store) : { ok: true as const, data: false };
  if (!saved.ok) {
    console.error("[editing-dna] editing style page not loaded: saved video settings:", saved.error);
    return { show: "not_loaded" };
  }
  return { show: "screen", view: profileView(profile.data, videos.data, preferences.data, marks.data, kept.data, seen, saved.data), timeZone };
}

/**
 * Whether Settings shows the link to the page: the feature is switched on for the brand's account and the person
 * may open it (the page's own two checks). Settings is everyone's page, so this never holds it up: with the
 * server's setting off nothing is read and no server access is made; with it on, the answer is "no" if the
 * database has not said otherwise within the limit (the same 1.5 seconds as a cut's own knowledge).
 */
export async function editingStyleLinked(ctx: Pick<Ctx, "ownerId" | "workspace" | "role">, opts: { timeoutMs?: number } = {}): Promise<boolean> {
  if (!editingKnowledgeMasterOn()) return false;
  const wsId = ctx.workspace?.id;
  if (!wsId || !can(ctx, "manage_workspace")) return false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<boolean>((resolve) => { timer = setTimeout(() => resolve(false), opts.timeoutMs ?? CUT_RETRIEVAL_TIMEOUT_MS); });
  const asked = (async () => {
    try {
      const svc = createServiceClient();
      return svc ? await runDeps(svc).enabled({ ownerId: ctx.ownerId, wsId }) : false;
    } catch { return false; }
  })();
  try { return await Promise.race([asked, late]); } finally { clearTimeout(timer); }
}
