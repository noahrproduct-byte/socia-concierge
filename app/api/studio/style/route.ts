import { NextResponse } from "next/server";
import { refuseCrossSite } from "@/lib/crossSite";
import { can, forbiddenCopy } from "@/lib/context";
import { studioRequest, requireMutate } from "@/lib/studioClips/auth";
import { sanitizeSheet, sanitizeStyle } from "@/lib/studioClips/style";
import { changePresets, readPresets } from "@/lib/studioClips/styleStore";
import { sheetFromVideoStyle } from "@/lib/studioClips/styleTemplates";
import { savedVideoStyle } from "@/lib/videoStyleLoad";
import { createServiceClient } from "@/lib/supabase/service";
import { ownLookFor, personalStyleFor } from "@/lib/editingDna/cutAuthority";
import { kindsForRequest } from "@/lib/editingDna/cutKinds";

export const runtime = "nodejs";

// The brand's video style (Editor V2). GET reads the preset and templates;
// POST changes them: the brand preset is for owners and admins, templates
// for anyone who may edit videos.
export async function GET() {
  const r = await studioRequest();
  if (!r.ok) return r.res;
  const presets = await readPresets(r.ctx);
  // Without an approved sheet, the style in force is the account's own (lib/studioClips/styleTemplates.ts), by the
  // same rule the cut itself is made by (lib/editingDna/cutAuthority.ts): once the customer's confirmed editing
  // profile governs, a read of the Reels that nobody saved is not in force. With Personal Editing DNA not switched on,
  // which is every account today, this is as before and reads nothing more.
  // With an approved sheet the account's own look is not read (as before); which system governs is still said, so the
  // panel is right the moment the sheet is removed.
  const [read, personal] = await Promise.all([
    presets.sheet ? null : savedVideoStyle(r.ctx).catch(() => null),
    personalStyleFor(() => createServiceClient(), { ownerId: r.ctx.ownerId, wsId: r.ctx.workspace?.id ?? null }),
  ]);
  // `profileGoverns`: the customer's confirmed editing profile governs their cuts, so the panel can say that instead of
  // a sentence about the account's own style that would no longer be true.
  // `kinds`: the kinds of video the person may say a cut is (lib/editingDna/cutKinds.ts), only where the confirmed
  // profile governs, the setting EDITING_DNA_KINDS is on, the person is the owner or an Admin and the brand has a
  // preference for at least one kind in use. Otherwise nothing more is read and the answer is exactly as before.
  const kinds = personal.governs === "dna" ? await kindsForRequest(r.ctx, personal) : [];
  return NextResponse.json({ ...presets, auto: presets.sheet ? null : sheetFromVideoStyle(ownLookFor(personal, read)), ...(personal.governs === "dna" ? { profileGoverns: true } : {}), ...(kinds.length ? { kinds: kinds.map((k) => ({ name: k.name, key: k.key })) } : {}) });
}

export async function POST(req: Request) {
  const crossSite = refuseCrossSite(req);
  if (crossSite) return crossSite;
  const r = await studioRequest();
  if (!r.ok) return r.res;
  const { ctx } = r;
  const forbidden = requireMutate(ctx);
  if (forbidden) return forbidden;
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const style = sanitizeStyle(b?.style);
  const w = Number(b?.width), h = Number(b?.height);
  let saved = null;
  if (b?.action === "brand") {
    if (!can(ctx, "manage_workspace")) return NextResponse.json({ error: forbiddenCopy("manage_workspace") }, { status: 403 });
    if (!style) return NextResponse.json({ error: "Invalid style." }, { status: 400 });
    saved = await changePresets(ctx, { action: "brand", style, width: w, height: h });
  } else if (b?.action === "template") {
    const name = typeof b.name === "string" ? b.name.trim() : "";
    if (!style || !name) return NextResponse.json({ error: "Give the template a name." }, { status: 400 });
    saved = await changePresets(ctx, { action: "template", name, style, width: w, height: h });
  } else if (b?.action === "sheet") {
    // The style sheet every cut follows: the brand's, so owners and admins approve or remove it.
    if (!can(ctx, "manage_workspace")) return NextResponse.json({ error: forbiddenCopy("manage_workspace") }, { status: 403 });
    const sheet = b.sheet == null ? null : sanitizeSheet(b.sheet);
    if (b.sheet != null && !sheet) return NextResponse.json({ error: "That style sheet is empty." }, { status: 400 });
    saved = await changePresets(ctx, { action: "sheet", sheet });
    // Its caption look becomes the brand's video style too, when it came with one.
    if (saved && sheet && style) saved = (await changePresets(ctx, { action: "brand", style, width: w, height: h })) ?? saved;
  } else if (b?.action === "delete_template" && typeof b.id === "string") {
    saved = await changePresets(ctx, { action: "delete_template", id: b.id });
  } else {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  return saved ? NextResponse.json(saved) : NextResponse.json({ error: "Couldn't save the style. Try again." }, { status: 500 });
}
