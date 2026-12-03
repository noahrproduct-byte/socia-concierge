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
import { dnaAccess } from "./routeGate";
import { runDeps } from "./runDeps";
import { getProfile, listVideos } from "./store";

export type EditingStylePage =
  /** Not signed in: sent to sign in. */
  | { show: "sign_in" }
  /** Not switched on for the brand's account: the page does not exist, whoever asks. */
  | { show: "not_found" }
  /** Switched on, and the person is a Member: told who can open it, shown nothing of the profile. */
  | { show: "member" }
  /** The profile could not be loaded. The reason goes to the server log only. */
  | { show: "not_loaded" }
  | { show: "screen"; view: ProfileView };

export async function editingStylePage(): Promise<EditingStylePage> {
  const who = await dnaAccess();
  if (who.state === "signed_out") return { show: "sign_in" };
  if (who.state === "off") return { show: "not_found" };
  if (who.state === "member") return { show: "member" };
  const [profile, videos, preferences] = await Promise.all([getProfile(who.store), listVideos(who.store), listPreferences(who.store)]);
  if (!profile.ok || !videos.ok || !preferences.ok) {
    console.error("[editing-dna] editing style page not loaded:", [profile, videos, preferences].map((r) => (r.ok ? "ok" : r.error)).join(" | "));
    return { show: "not_loaded" };
  }
  return { show: "screen", view: profileView(profile.data, videos.data, preferences.data) };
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
