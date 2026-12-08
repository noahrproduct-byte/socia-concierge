import { NextResponse } from "next/server";
import { refuseCrossSite } from "@/lib/crossSite";
import { perUserLimit } from "@/lib/rateLimit";
import { preferenceViewFor } from "@/lib/editingDna/preferenceViewLoad";
import { storeFailure } from "@/lib/editingDna/routeAnswers";
import { dnaRequest } from "@/lib/editingDna/routeGate";
import { rememberEdit } from "@/lib/editingLearning/remember";
import { REMEMBER_BODY } from "@/lib/editingLearning/rememberRequest";

export const runtime = "nodejs";
export const maxDuration = 30;

// "Remember this" from the video editor (lib/editingLearning/remember.ts):
//   POST { "kind": "caption_position", "buildId": "<cut id>", "scope": "brand" | "project", "value": "top" }
// saves the thing as the cut stores it now as the customer's own stated
// preference: for the brand, or for the cut's project only. `kind` is one of
// lib/editingDna/feedback.ts FEEDBACK_KINDS; what is saved is never taken from
// the request, so the editor saves the cut first and then asks. `value` is the
// value the person was shown, as the cut stores it (required: the editor is the
// only caller); where the stored value is no longer that one, nothing is saved
// (400, REMEMBER_NOTES.changed). The answer is
//   200 { preference: PreferenceView, level: { level, label, says }, said }
//       `said` is the one sentence to show: what was saved and what the editor
//       does with it, at its true level (never "will be applied" for what the
//       editor cannot set), and that it waits for the profile to be confirmed
//       where it is not;
//   400 { error } a sentence to show: no place for it in the editing style, the
//       cut has none, no way to keep that value, the cut changed after the
//       person was asked, or it would contradict or repeat a preference of the
//       customer's own (named);
//   404 { error } not a cut of this brand; or "Not found." where Personal
//       Editing DNA is not switched on for the account (the editor should then
//       not offer the button);
//   403 { error } a Member: only the owner and Admins change the brand's style.
// Nothing here changes a cut, and no model is called. The request's shape is REMEMBER_BODY
// (lib/editingLearning/rememberRequest.ts), the one the editor's "Remember this" builds its request with.

const MEMBER = "Only the workspace owner or an admin can change this brand's editing style.";
const body = REMEMBER_BODY;
const BAD = "Send what to remember (one of the editor's settings), the cut it is on, the value you were shown, and whether it is for the brand or for this project only.";

export async function POST(req: Request) {
  const who = await dnaRequest(MEMBER);
  if (!who.ok) return who.res;
  const crossSite = refuseCrossSite(req);
  if (crossSite) return crossSite;
  const limited = await perUserLimit(who.ctx.viewerId, "editing_dna_decisions", 120, "changing your editing style", who.ctx.ownerId);
  if (limited) return limited;
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: BAD }, { status: 400 });
  const done = await rememberEdit(who.store, parsed.data);
  if (!done.ok) return storeFailure("edit not remembered", done);
  return NextResponse.json({ preference: await preferenceViewFor(who.store, done.data.preference), level: done.data.level, said: done.data.said });
}
