import { NextResponse } from "next/server";
import { refuseCrossSite } from "@/lib/crossSite";
import { perUserLimit } from "@/lib/rateLimit";
import { storeFailure } from "@/lib/editingDna/routeAnswers";
import { dnaRequest, type DnaRequest } from "@/lib/editingDna/routeGate";
import { clearConfirmation, confirmProfile } from "@/lib/editingDna/store";

export const runtime = "nodejs";
export const maxDuration = 30;

// The customer confirms their brand's editing profile (POST) or takes the
// confirmation back (DELETE). For the brand's owner and Admins on an account
// Personal Editing DNA is switched on for (lib/editingDna/routeGate.ts).
// Confirming needs something to confirm (lib/editingDna/store.ts
// confirmProfile: a video SOCIA read that still counts, or a preference the
// customer stated) and is refused while a study is under way. Nothing else is
// written: preferences and videos are not touched. Which system governs a cut
// once a profile is confirmed is lib/editingDna/authority.ts, read for each
// cut by lib/editingDna/cutAuthority.ts. The request says nothing: a body that names
// anything is refused.

const MEMBER = "Only the workspace owner or an admin can confirm this brand's editing style.";
const NO_FIELDS = "Confirming takes no fields: send nothing.";
/** A request that says nothing: no body, null, or an empty object. Anything named is refused, like on the other routes. */
async function saysNothing(req: Request): Promise<boolean> {
  const text = (await req.text().catch(() => "")).trim();
  if (!text) return true;
  try { const body: unknown = JSON.parse(text); return body === null || (typeof body === "object" && !Array.isArray(body) && Object.keys(body).length === 0); } catch { return false; }
}

type Allowed = { res: NextResponse } | { who: Extract<DnaRequest, { ok: true }> };
async function allowed(req: Request): Promise<Allowed> {
  // The gate first (lib/editingDna/routeGate.ts): to an account the feature is off for, this route does not exist,
  // whatever else is wrong with the request.
  const who = await dnaRequest(MEMBER);
  if (!who.ok) return { res: who.res };
  const crossSite = refuseCrossSite(req);
  if (crossSite) return { res: crossSite };
  const limited = await perUserLimit(who.ctx.viewerId, "editing_dna_decisions", 120, "changing your editing style", who.ctx.ownerId);
  if (limited) return { res: limited };
  return { who };
}

export async function POST(req: Request) {
  const a = await allowed(req);
  if ("res" in a) return a.res;
  if (!(await saysNothing(req))) return NextResponse.json({ error: NO_FIELDS }, { status: 400 });
  const done = await confirmProfile(a.who.store);
  if (!done.ok) return storeFailure("profile not confirmed", done);
  return NextResponse.json({ confirmedAt: done.data.confirmedAt });
}

export async function DELETE(req: Request) {
  const a = await allowed(req);
  if ("res" in a) return a.res;
  if (!(await saysNothing(req))) return NextResponse.json({ error: NO_FIELDS }, { status: 400 });
  const done = await clearConfirmation(a.who.store);
  if (!done.ok) return storeFailure("confirmation not cleared", done);
  return NextResponse.json({ confirmedAt: null });
}
