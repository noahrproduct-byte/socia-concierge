import { NextResponse } from "next/server";
import { z } from "zod";
import { refuseCrossSite } from "@/lib/crossSite";
import { perUserLimit } from "@/lib/rateLimit";
import { dnaRequest } from "@/lib/editingDna/routeGate";
import { REFERENCE_WORDS, parseReferenceLink } from "@/lib/editingDna/referenceVideos";
import { addReferenceVideo, heldChoices, heldSource } from "@/lib/editingDna/referenceVideosServer";

export const runtime = "nodejs";
export const maxDuration = 30;

// Reference videos on My editing style (lib/editingDna/referenceVideos.ts). GET: the videos SOCIA already holds for
// the brand that can be picked. POST: add one, from a pasted Instagram Reel or YouTube link, or by the id of a video
// the brand holds; only its identifier and link are kept. For the brand's owner and Admins on an account Personal
// Editing DNA is switched on for (lib/editingDna/routeGate.ts). Nothing is fetched from the video and no model is called.

const MEMBER = "Only the workspace owner or an admin can change this brand's editing style.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const body = z.union([z.object({ link: z.string().max(1000) }).strict(), z.object({ held: z.string().max(64) }).strict()]);

export async function GET() {
  const who = await dnaRequest(MEMBER);
  if (!who.ok) return who.res;
  return NextResponse.json({ choices: await heldChoices(who.store).catch(() => []) });
}

export async function POST(req: Request) {
  const who = await dnaRequest(MEMBER);
  if (!who.ok) return who.res;
  const crossSite = refuseCrossSite(req);
  if (crossSite) return crossSite;
  const limited = await perUserLimit(who.ctx.viewerId, "editing_dna_marks", 240, "changing your editing style", who.ctx.ownerId);
  if (limited) return limited;
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: REFERENCE_WORDS.notALink }, { status: 400 });
  const b = parsed.data;
  // A held video is looked up inside the brand the server resolved; an id from another brand is not found.
  const source = "link" in b ? parseReferenceLink(b.link) : UUID.test(b.held) ? await heldSource(who.store, b.held) : null;
  if (!source) return NextResponse.json({ error: "link" in b ? REFERENCE_WORDS.notALink : "That video is not one SOCIA holds for this brand." }, { status: "link" in b ? 400 : 404 });
  const done = await addReferenceVideo(who.store, source);
  if (done.ok) return NextResponse.json({ reference: done.data }, { status: done.data.created ? 201 : 200 });
  if (done.code === "invalid") return NextResponse.json({ error: done.error }, { status: 400 });
  console.error("[editing-dna] reference not saved:", done.code, done.error);
  return NextResponse.json({ error: "SOCIA couldn't save that just now. Try again in a minute." }, { status: 502 });
}
