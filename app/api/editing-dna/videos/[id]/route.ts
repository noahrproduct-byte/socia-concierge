import { NextResponse } from "next/server";
import { z } from "zod";
import { refuseCrossSite } from "@/lib/crossSite";
import { perUserLimit } from "@/lib/rateLimit";
import { videoView } from "@/lib/editingDna/profileView";
import { dnaRequest } from "@/lib/editingDna/routeGate";
import { ROW_BUSY, setVideoExcluded, setVideoFavorite, setVideoKind } from "@/lib/editingDna/store";

export const runtime = "nodejs";
export const maxDuration = 30;

// The customer's own marks on one video of their brand's editing profile:
// taking it out of the profile or putting it back, saying what kind of video
// it is or taking that back, and marking it as a favourite or unmarking it.
// One mark a request. For the brand's owner and Admins on an account Personal
// Editing DNA is switched on for (lib/editingDna/routeGate.ts). The video is
// looked up inside the brand the server resolved: an id from another brand is
// not found. Nothing is read from a file and no model is called.

const MEMBER = "Only the workspace owner or an admin can change this brand's editing style.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const NOT_FOUND = "That video is not in this brand's editing profile.";

const mark = z.union([
  z.object({ excluded: z.boolean() }).strict(),
  // The name's own rule (1 to 80 characters as it is kept) is the store's, which answers with its own sentence.
  z.object({ kind: z.string().max(400).nullable() }).strict(),
  z.object({ favorite: z.boolean() }).strict(),
]);

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  // The gate first (lib/editingDna/routeGate.ts): to an account the feature is off for, this route does not exist,
  // whatever else is wrong with the request.
  const who = await dnaRequest(MEMBER);
  if (!who.ok) return who.res;
  const crossSite = refuseCrossSite(req);
  if (crossSite) return crossSite;
  const limited = await perUserLimit(who.ctx.viewerId, "editing_dna_marks", 240, "changing your editing style", who.ctx.ownerId);
  if (limited) return limited;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: NOT_FOUND }, { status: 404 });
  const parsed = mark.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Send one change: excluded (true or false), kind (a name of 1 to 80 characters, or null), or favorite (true or false)." }, { status: 400 });
  const m = parsed.data;
  const done = "excluded" in m ? await setVideoExcluded(who.store, id, m.excluded)
    : "kind" in m ? await setVideoKind(who.store, id, m.kind)
    : await setVideoFavorite(who.store, id, m.favorite);
  if (done.ok) return NextResponse.json({ video: videoView(done.data) });
  if (done.code === "not_found") return NextResponse.json({ error: NOT_FOUND }, { status: 404 });
  // One of the store's own fixed sentences about what was sent (a kind's name).
  if (done.code === "invalid") return NextResponse.json({ error: done.error }, { status: 400 });
  if (done.error === ROW_BUSY) return NextResponse.json({ error: "This video was being changed at the same moment. Try again." }, { status: 409 });
  console.error("[editing-dna] video mark not saved:", done.code, done.error);
  return NextResponse.json({ error: "SOCIA couldn't save that just now. Try again in a minute." }, { status: 502 });
}
