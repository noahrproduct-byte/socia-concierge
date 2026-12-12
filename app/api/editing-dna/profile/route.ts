import { NextResponse } from "next/server";
import { perUserLimit } from "@/lib/rateLimit";
import { loadProfileView } from "@/lib/editingDna/profileLoad";
import { dnaRequest } from "@/lib/editingDna/routeGate";

export const runtime = "nodejs";
export const maxDuration = 60;

// A brand's editing profile as its owner or an Admin may see it
// (lib/editingDna/profileView.ts): how the study stands, the videos studied,
// what they have in common with the evidence for it, and the preferences the
// brand holds. Read only: nothing is written, no file is fetched and no model
// is called. Who may ask, and what everyone else is told, is
// lib/editingDna/routeGate.ts. Nothing in the request chooses the brand.
//
// What a look at the brand's videos saw (lib/editingDna/seenFindingsLoad.ts) is
// read after the gate, for this brand's own files only. If that reading fails
// the rest of the profile is still shown, without it: the failure is logged,
// and the page shows nothing about what was seen rather than something that
// may be wrong. Whether the brand has a caption setting or a style sheet note saved for
// its videos (lib/editingDna/savedStyleLoad.ts) is read as one yes or no, only
// where the profile holds something about the captions as seen. What the
// editor does with such an answer depends on it, so where it cannot be read
// the profile is not shown in part: the answer is the same "try again" as for
// any other row that could not be loaded. The reading is lib/editingDna/profileLoad.ts,
// the page's own, so the two cannot differ.

const MEMBER = "Only the workspace owner or an admin can see this brand's editing style.";
const NOT_LOADED = () => NextResponse.json({ error: "SOCIA couldn't load this just now. Try again in a minute." }, { status: 502 });
// Trying again does not help here, so the person is not told to.
const TOO_MANY = () => NextResponse.json({ error: "This brand's editing profile holds more videos than SOCIA can show at once, so it is not shown in part.", code: "too_many_videos" }, { status: 422 });

export async function GET() {
  const who = await dnaRequest(MEMBER);
  if (!who.ok) return who.res;
  // One call reads every video row of the brand, so it is limited like the routes that write.
  const limited = await perUserLimit(who.ctx.viewerId, "editing_dna_profile", 600, "loading your editing style", who.ctx.ownerId);
  if (limited) return limited;
  // The one loader the page shares (lib/editingDna/profileLoad.ts).
  const loaded = await loadProfileView(who.store, "profile");
  if (!loaded.ok) return loaded.reason === "too_many" ? TOO_MANY() : NOT_LOADED();
  return NextResponse.json({ profile: loaded.view });
}
