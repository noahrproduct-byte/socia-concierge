import { NextResponse } from "next/server";
import { refuseCrossSite } from "@/lib/crossSite";
import { perUserLimit } from "@/lib/rateLimit";
import { dnaRequest } from "@/lib/editingDna/routeGate";
import { removeReferenceVideo } from "@/lib/editingDna/referenceVideosServer";

export const runtime = "nodejs";
export const maxDuration = 30;

// Removes one reference video of the brand (tracker row 28): its row is deleted. Only a reference: a row of the
// brand's own videos is never removed here. For the brand's owner and Admins (lib/editingDna/routeGate.ts); the
// row is looked up inside the brand the server resolved, so an id from another brand is not found.

const MEMBER = "Only the workspace owner or an admin can change this brand's editing style.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const NOT_FOUND = "That video is not one of this brand's references.";

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const who = await dnaRequest(MEMBER);
  if (!who.ok) return who.res;
  const crossSite = refuseCrossSite(req);
  if (crossSite) return crossSite;
  const limited = await perUserLimit(who.ctx.viewerId, "editing_dna_marks", 240, "changing your editing style", who.ctx.ownerId);
  if (limited) return limited;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: NOT_FOUND }, { status: 404 });
  const done = await removeReferenceVideo(who.store, id);
  if (done.ok) return NextResponse.json({ removed: done.data.id });
  if (done.code === "not_found") return NextResponse.json({ error: NOT_FOUND }, { status: 404 });
  console.error("[editing-dna] reference not removed:", done.code, done.error);
  return NextResponse.json({ error: "SOCIA couldn't remove that just now. Try again in a minute." }, { status: 502 });
}
