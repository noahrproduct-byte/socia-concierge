import { NextResponse } from "next/server";
import { z } from "zod";
import { refuseCrossSite } from "@/lib/crossSite";
import { perUserLimit } from "@/lib/rateLimit";
import { styleSpec } from "@/lib/editingKnowledge/style";
import { changePreference, changeRange, keepPreference, resetPreference } from "@/lib/editingDna/decisions";
import { preferenceViewFor } from "@/lib/editingDna/preferenceViewLoad";
import { UUID, storeFailure } from "@/lib/editingDna/routeAnswers";
import { dnaRequest, type DnaRequest } from "@/lib/editingDna/routeGate";

export const runtime = "nodejs";
export const maxDuration = 30;

// One preference of the brand (lib/editingDna/decisions.ts):
//   PATCH  { name?, value? }          its name or value
//          { "range": { min, max } }  the two numbers of a range
//          { "keep": true }           keep one that was set aside
//   DELETE                            take it out
// A preference a cut already reads (one not made in My Editing Style) is never
// changed or removed by these before the profile is confirmed: the change is
// staged (lib/editingDna/staging.ts). `"now": true` beside a change or in a
// DELETE's body is the customer saying to do it to their own preference now,
// which changes what the next cut reads; the screen says so before sending it. For the brand's
// owner and Admins on an account Personal Editing DNA is switched on for
// (lib/editingDna/routeGate.ts). The preference is looked up inside the brand
// the server resolved: an id from another brand is not found.

const MEMBER = "Only the workspace owner or an admin can change this brand's editing style.";
const NOT_FOUND = "That preference is not part of this brand.";
const now = z.literal(true).optional();
const change = z.object({ name: z.string().trim().min(1).max(120).optional(), value: styleSpec.optional(), now }).strict().refine((c) => c.name !== undefined || c.value !== undefined);
const range = z.object({ range: z.object({ min: z.unknown().optional(), max: z.unknown().optional() }).strict(), now }).strict();
const keep = z.object({ keep: z.literal(true) }).strict();
const removal = z.union([z.object({ now }).strict(), z.null(), z.undefined()]);
const BAD = "Send what to change: a name, a value, or both; or a range (two numbers) alone; or keep alone.";
const BAD_REMOVAL = "Send nothing with a removal, or now alone.";

type Allowed = { res: NextResponse } | { who: Extract<DnaRequest, { ok: true }>; id: string };
async function allowed(req: Request, params: Promise<{ id: string }>): Promise<Allowed> {
  // The gate first (lib/editingDna/routeGate.ts): to an account the feature is off for, this route does not exist,
  // whatever else is wrong with the request.
  const who = await dnaRequest(MEMBER);
  if (!who.ok) return { res: who.res };
  const crossSite = refuseCrossSite(req);
  if (crossSite) return { res: crossSite };
  const limited = await perUserLimit(who.ctx.viewerId, "editing_dna_decisions", 120, "changing your editing style", who.ctx.ownerId);
  if (limited) return { res: limited };
  const { id } = await params;
  if (!UUID.test(id)) return { res: NextResponse.json({ error: NOT_FOUND }, { status: 404 }) };
  return { who, id };
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await allowed(req, params);
  if ("res" in a) return a.res;
  const body = await req.json().catch(() => null);
  const kept = keep.safeParse(body);
  const numbers = kept.success ? null : range.safeParse(body);
  const parsed = kept.success || numbers?.success ? null : change.safeParse(body);
  if (!kept.success && !numbers?.success && !parsed?.success) return NextResponse.json({ error: BAD }, { status: 400 });
  const done = kept.success ? await keepPreference(a.who.store, a.id)
    : numbers?.success ? await changeRange(a.who.store, a.id, numbers.data.range, new Date(), { applyNow: numbers.data.now === true })
    : await changePreference(a.who.store, a.id, { name: parsed!.data!.name, value: parsed!.data!.value }, new Date(), { applyNow: parsed!.data!.now === true });
  if (!done.ok) return storeFailure("preference not changed", done);
  return NextResponse.json({ preference: await preferenceViewFor(a.who.store, done.data) });
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await allowed(req, params);
  if ("res" in a) return a.res;
  // A removal carries no body, or `{"now": true}`. Anything else is refused: nothing rides along with a removal.
  const text = await req.text().catch(() => "");
  let sent: unknown = null;
  if (text.trim()) { try { sent = JSON.parse(text); } catch { return NextResponse.json({ error: BAD_REMOVAL }, { status: 400 }); } }
  const how = removal.safeParse(sent);
  if (!how.success) return NextResponse.json({ error: BAD_REMOVAL }, { status: 400 });
  const done = await resetPreference(a.who.store, a.id, { applyNow: how.data?.now === true });
  if (!done.ok) return storeFailure("preference not reset", done);
  // reset: it is removed. setAside: it is marked, and stays as it is until the confirmed profile governs a cut.
  return NextResponse.json({ reset: !done.data.setAside, setAside: done.data.setAside, id: done.data.preference.id });
}
