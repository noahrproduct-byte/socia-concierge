import { NextResponse } from "next/server";
import { z } from "zod";
import { refuseCrossSite } from "@/lib/crossSite";
import { perUserLimit } from "@/lib/rateLimit";
import { confirmProposal, dismissProposal, loadLearned } from "@/lib/editingLearning/load";
import { LEARNED_WORDS } from "@/lib/editingLearning/words";
import { preferenceViewFor } from "@/lib/editingDna/preferenceViewLoad";
import { storeFailure } from "@/lib/editingDna/routeAnswers";
import { dnaRequest } from "@/lib/editingDna/routeGate";

export const runtime = "nodejs";
export const maxDuration = 30;

// What SOCIA learned from a brand's own edits and from how its posts did
// (lib/editingLearning), as My editing style shows it under "From your own
// edits":
//   GET                       { learned: LearnedView | null }: null where there
//                             is nothing to show, so the page is what it was
//   POST { "confirm": key }   a proposal is the customer's style: worked out
//                             again from the rows as they stand and saved as a
//                             preference of theirs (lib/editingDna/decisions.ts
//                             addPreference: staged until the profile is
//                             confirmed; refused where it would contradict or
//                             repeat a preference of their own, naming it)
//   POST { "dismiss": key }   not offered again for the same value
// A key is only a name for a proposal: what is saved is never taken from the
// request. For the brand's owner and Admins on an account Personal Editing DNA
// is switched on for (lib/editingDna/routeGate.ts); a Member is refused.
// Nothing here changes a cut, and no model is called.

const MEMBER = "Only the workspace owner or an admin can change this brand's editing style.";
const SEE_MEMBER = "Only the workspace owner or an admin can see this brand's editing style.";
const key = z.string().min(3).max(500);
const decision = z.union([z.object({ confirm: key }).strict(), z.object({ dismiss: key }).strict()]);
const BAD = "Send one answer: confirm or dismiss, with the proposal's key.";
const NOT_LOADED = () => NextResponse.json({ error: "SOCIA couldn't load this just now. Try again in a minute." }, { status: 502 });

export async function GET() {
  const who = await dnaRequest(SEE_MEMBER);
  if (!who.ok) return who.res;
  const limited = await perUserLimit(who.ctx.viewerId, "editing_dna_profile", 600, "loading your editing style", who.ctx.ownerId);
  if (limited) return limited;
  const loaded = await loadLearned(who.store);
  if (!loaded.ok) {
    console.error("[editing-learning] not loaded:", loaded.code, loaded.error);
    return NOT_LOADED();
  }
  return NextResponse.json({ learned: loaded.data });
}

export async function POST(req: Request) {
  const who = await dnaRequest(MEMBER);
  if (!who.ok) return who.res;
  const crossSite = refuseCrossSite(req);
  if (crossSite) return crossSite;
  const limited = await perUserLimit(who.ctx.viewerId, "editing_dna_decisions", 120, "changing your editing style", who.ctx.ownerId);
  if (limited) return limited;
  const parsed = decision.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: BAD }, { status: 400 });
  const d = parsed.data;
  if ("dismiss" in d) {
    const done = await dismissProposal(who.store, d.dismiss);
    if (!done.ok) return storeFailure("proposal not dismissed", done);
    return NextResponse.json({ dismissed: d.dismiss, said: LEARNED_WORDS.dismissed });
  }
  const done = await confirmProposal(who.store, d.confirm);
  if (!done.ok) return storeFailure("proposal not saved", done);
  return NextResponse.json({ preference: await preferenceViewFor(who.store, done.data) });
}
