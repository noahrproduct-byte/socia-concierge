import { NextResponse } from "next/server";
import { z } from "zod";
import { refuseCrossSite } from "@/lib/crossSite";
import { perUserLimit } from "@/lib/rateLimit";
import { styleSpec } from "@/lib/editingKnowledge/style";
import { changePreference, changeRange, resetPreference } from "@/lib/editingDna/decisions";
import { preferenceView } from "@/lib/editingDna/profileView";
import { UUID, storeFailure } from "@/lib/editingDna/routeAnswers";
import { dnaRequest, type DnaRequest } from "@/lib/editingDna/routeGate";

export const runtime = "nodejs";
export const maxDuration = 30;

// One preference of the brand: changing its name or value, or the two numbers
// of a range that is the customer's own ({ "range": { min, max } }) (PATCH), and
// resetting it, after which it is no longer used (DELETE). For the brand's
// owner and Admins on an account Personal Editing DNA is switched on for
// (lib/editingDna/routeGate.ts). The preference is looked up inside the brand
// the server resolved: an id from another brand is not found.

const MEMBER = "Only the workspace owner or an admin can change this brand's editing style.";
const NOT_FOUND = "That preference is not part of this brand.";
const change = z.object({ name: z.string().trim().min(1).max(120).optional(), value: styleSpec.optional() }).strict().refine((c) => c.name !== undefined || c.value !== undefined);
const range = z.object({ range: z.object({ min: z.unknown().optional(), max: z.unknown().optional() }).strict() }).strict();
const BAD = "Send what to change: a name, a value, or both; or a range (two numbers) alone.";

type Allowed = { res: NextResponse } | { who: Extract<DnaRequest, { ok: true }>; id: string };
async function allowed(req: Request, params: Promise<{ id: string }>): Promise<Allowed> {
  const crossSite = refuseCrossSite(req);
  if (crossSite) return { res: crossSite };
  const who = await dnaRequest(MEMBER);
  if (!who.ok) return { res: who.res };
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
  const numbers = range.safeParse(body);
  const parsed = numbers.success ? null : change.safeParse(body);
  if (!numbers.success && !parsed?.success) return NextResponse.json({ error: BAD }, { status: 400 });
  const done = numbers.success ? await changeRange(a.who.store, a.id, numbers.data.range) : await changePreference(a.who.store, a.id, parsed!.data!);
  if (!done.ok) return storeFailure("preference not changed", done);
  return NextResponse.json({ preference: preferenceView(done.data) });
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await allowed(req, params);
  if ("res" in a) return a.res;
  const done = await resetPreference(a.who.store, a.id);
  if (!done.ok) return storeFailure("preference not reset", done);
  return NextResponse.json({ reset: true, id: done.data.id });
}
