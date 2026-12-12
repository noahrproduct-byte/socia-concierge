// Whether the video editor offers "Remember this" (roadmap 7c), decided when a cut is opened
// (app/api/studio/builds/[id] GET). Server only.
//
// The gate is the one Settings uses to link My editing style (lib/editingDna/page.ts editingStyleLinked): the route's
// own two checks (lib/editingDna/routeGate.ts), Personal Editing DNA switched on for the brand's account and the
// person its owner or an Admin, with the server's setting off answered at once with nothing read, and never keeping
// the cut's load waiting more than the same 1.5 seconds. Where it is on, whether the brand's editing style is
// confirmed is read too, so the prompt says before the choice what the route says after it; where the whole answer
// cannot be had within the limit, the prompt is not offered (nothing is said on a guess). The route checks
// everything again on its own.

import type { Ctx } from "@/lib/context";
import { CUT_RETRIEVAL_TIMEOUT_MS } from "@/lib/editingKnowledge/cut";
import { editingStyleLinked } from "@/lib/editingDna/page";
import { getProfile } from "@/lib/editingDna/store";
import { createServiceClient } from "@/lib/supabase/service";
import type { RememberGateView } from "./rememberPrompt";

export async function rememberGate(ctx: Pick<Ctx, "ownerId" | "workspace" | "role" | "viewerId">, opts: { timeoutMs?: number } = {}): Promise<RememberGateView> {
  const OFF: RememberGateView = { on: false };
  const limit = opts.timeoutMs ?? CUT_RETRIEVAL_TIMEOUT_MS;
  // One limit for the whole answer: the cut's load never waits longer for this than for a cut's own knowledge.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<RememberGateView>((resolve) => { timer = setTimeout(() => resolve(OFF), limit); });
  const asked = (async (): Promise<RememberGateView> => {
    if (!(await editingStyleLinked(ctx, { timeoutMs: limit }))) return OFF;
    const wsId = ctx.workspace?.id;
    const svc = createServiceClient();
    if (!svc || !wsId) return OFF;
    const profile = await getProfile({ client: svc, ownerId: ctx.ownerId, workspace: { id: wsId }, viewerId: ctx.viewerId });
    return profile.ok ? { on: true, confirmed: Boolean(profile.data?.confirmedAt) } : OFF;
  })().catch(() => OFF);
  try { return await Promise.race([asked, late]); } finally { clearTimeout(timer); }
}
