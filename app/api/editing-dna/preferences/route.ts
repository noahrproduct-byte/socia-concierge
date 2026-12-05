import { NextResponse } from "next/server";
import { z } from "zod";
import { refuseCrossSite } from "@/lib/crossSite";
import { perUserLimit } from "@/lib/rateLimit";
import { STYLE_CATEGORIES, styleSpec, type StyleCategory } from "@/lib/editingKnowledge/style";
import { addPreference, addRange, decidePattern } from "@/lib/editingDna/decisions";
import { preferenceView } from "@/lib/editingDna/profileView";
import { storeFailure } from "@/lib/editingDna/routeAnswers";
import { dnaRequest } from "@/lib/editingDna/routeGate";

export const runtime = "nodejs";
export const maxDuration = 30;

// What the customer decides about their brand's editing style
// (lib/editingDna/decisions.ts), one decision a request:
//   { "confirm": "pacing.cutsPerMin" }   what SOCIA found is theirs
//   { "reject": "pacing.cutsPerMin" }    they do not want it
//   { "add": { category, name, value } } a preference of their own
//   { "addRange": { path, min, max } }   a range of their own for one of the
//                                        things SOCIA measures; the value is
//                                        built by the server (ownRange.ts)
// For the brand's owner and Admins on an account Personal Editing DNA is
// switched on for (lib/editingDna/routeGate.ts). A confirmed or rejected value
// is never taken from the request: it is worked out from the brand's videos at
// that moment. Nothing in the request chooses the brand.

const MEMBER = "Only the workspace owner or an admin can change this brand's editing style.";
const path = z.string().regex(/^[a-z]+\.[a-zA-Z]+$/).max(80);
const decision = z.union([
  z.object({ confirm: path }).strict(),
  z.object({ reject: path }).strict(),
  z.object({ add: z.object({ category: z.enum(STYLE_CATEGORIES as [StyleCategory, ...StyleCategory[]]), name: z.string().trim().min(1).max(120), value: styleSpec }).strict() }).strict(),
  // The two numbers are checked by the rule itself, which answers a missing or odd one with a sentence for a person.
  z.object({ addRange: z.object({ path, min: z.unknown().optional(), max: z.unknown().optional() }).strict() }).strict(),
]);
const BAD = "Send one decision: confirm (a style path), reject (a style path), add (a category, a name and a value), or addRange (a style path and two numbers).";

export async function POST(req: Request) {
  // The gate first (lib/editingDna/routeGate.ts): to an account the feature is off for, this route does not exist,
  // whatever else is wrong with the request.
  const who = await dnaRequest(MEMBER);
  if (!who.ok) return who.res;
  const crossSite = refuseCrossSite(req);
  if (crossSite) return crossSite;
  const limited = await perUserLimit(who.ctx.viewerId, "editing_dna_decisions", 120, "changing your editing style", who.ctx.ownerId);
  if (limited) return limited;
  const parsed = decision.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: BAD }, { status: 400 });
  const d = parsed.data;
  const done = "confirm" in d ? await decidePattern(who.store, d.confirm, "confirm")
    : "reject" in d ? await decidePattern(who.store, d.reject, "reject")
    : "addRange" in d ? await addRange(who.store, d.addRange)
    : await addPreference(who.store, d.add);
  if (!done.ok) return storeFailure("decision not saved", done);
  return NextResponse.json({ preference: preferenceView(done.data) });
}
