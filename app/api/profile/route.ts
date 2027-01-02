import { NextResponse } from "next/server";
import { cleanFormats } from "@/lib/brandBrief";
import { LIMITS, clipList, firstTooLong, tooLongResponse } from "@/lib/inputLimits";
import { createClient } from "@/lib/supabase/server";
import { getProfile, type BrandDetail } from "@/lib/profile";
import { resolveContext, brandWorkspace, can, forbiddenCopy } from "@/lib/context";
import { updateWorkspace, type WorkspacePatch } from "@/lib/workspaces";
import { mergeGrowth, normalizeGrowth } from "@/lib/growth";
import { syncPostingTarget } from "@/lib/postingStreakLoad";
import { pinOf } from "@/lib/workspacePin";
import { refuseOtherWorkspace } from "@/lib/workspacePinGuard";

export const runtime = "nodejs";

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ profile: null });
    // Per-user fields (theme, platforms) come from the VIEWER's own profile
    // row; the brand is overlaid from the active non-default workspace. This
    // keeps a guest's own theme correct while showing the workspace's brand.
    const ctx = await resolveContext(supabase, user.id);
    const profile = await getProfile(supabase, user.id, brandWorkspace(ctx));
    // `workspace` is the pin a brand form sends back with its save (lib/workspacePin.ts).
    return NextResponse.json({ profile, workspace: pinOf(ctx) });
  } catch {
    return NextResponse.json({ profile: null });
  }
}

export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  let body: {
    niche?: string;
    brand_name?: string;
    goals?: string;
    platforms?: string[];
    account_connected?: boolean;
    brand_detail?: BrandDetail;
    appearance?: string;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  if ("appearance" in body && !["light", "dark", "system"].includes(String(body.appearance))) {
    return NextResponse.json({ error: "appearance must be light, dark or system." }, { status: 400 });
  }

  // A non-default Brand Workspace owns its brand; the default workspace and
  // pre-migration accounts keep their brand on the per-user profile.
  const ctx = await resolveContext(supabase, user.id);
  const brandWs = brandWorkspace(ctx);
  // A brand save from a page that was showing another workspace is refused, never written to this one
  // (lib/workspacePin.ts). The person's own settings (theme) are theirs in every workspace and carry no pin.
  if (["niche", "brand_name", "goals", "brand_detail"].some((k) => k in body)) {
    const moved = refuseOtherWorkspace(req, ctx);
    if (moved) return moved;
  }

  // Per-user fields (theme, legacy platforms, account flag) always go to the
  // profile, whichever workspace is active.
  const row: Record<string, unknown> = {
    user_id: user.id,
    updated_at: new Date().toISOString(),
  };
  // These fields go into most AI prompts, so they are bounded here once.
  const tooLong = firstTooLong({
    niche: { value: body.niche, max: LIMITS.niche, label: "Your niche" },
    brand_name: { value: body.brand_name, max: LIMITS.brandName, label: "Your brand name" },
    goals: { value: body.goals, max: LIMITS.goals, label: "Your goals" },
  });
  if (tooLong) return tooLongResponse(tooLong.label, tooLong.max);
  for (const k of ["niche", "brand_name", "goals"] as const) {
    if (k in body && body[k] != null && typeof body[k] !== "string") return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  if (Array.isArray(body.platforms)) row.platforms = clipList(body.platforms, 10, LIMITS.platformName);
  if (typeof body.account_connected === "boolean") row.account_connected = body.account_connected;
  if ("appearance" in body) row.appearance = body.appearance;

  // Brand fields (niche / name / goals / brand_detail). Only touch what the
  // caller sends, so the brand form, strategist form and connections manager
  // save independently without wiping each other.
  const brand: Record<string, unknown> = {};
  if ("niche" in body) brand.niche = body.niche || null;
  if ("brand_name" in body) brand.brand_name = body.brand_name || null;
  if ("goals" in body) brand.goals = body.goals || null;

  // brand_detail is a single jsonb shared by two forms — merge, never clobber.
  // Merge against the source the brand actually lives in (workspace or profile).
  let brandSaved: boolean | undefined;
  if (body.brand_detail && typeof body.brand_detail === "object") {
    let existing: BrandDetail;
    if (brandWs) {
      // Merge into the row as saved now, not the copy read when the request began: a save made since (the
      // "Automatic niche research" switch, an idea set) must not be undone by this one.
      const { data: cur, error: curErr } = await ctx.client.from("workspaces").select("brand_detail").eq("owner_id", ctx.ownerId).eq("id", brandWs.id).maybeSingle();
      if (curErr) return NextResponse.json({ error: "Couldn't save the brand for this workspace." }, { status: 500 });
      existing = ((cur as { brand_detail?: BrandDetail } | null)?.brand_detail ?? brandWs.brand_detail ?? {}) as BrandDetail;
    } else {
      // A details row that can't be read is never merged into {}: that save would wipe everything else on it.
      const { data: cur, error: curErr } = await supabase.from("profiles").select("brand_detail").eq("user_id", user.id).maybeSingle();
      if (curErr) return NextResponse.json({ error: "Couldn't save your brand details. Try again in a minute." }, { status: 500 });
      existing = (cur?.brand_detail ?? {}) as BrandDetail;
    }
    // Only the fields people fill in here are taken from the request. What
    // SOCIA writes itself (the strategy, time zone, idea sets, music picks)
    // has its own routes and checks, so a request can't overwrite it.
    const sent = body.brand_detail as Record<string, unknown>;
    const filled: Partial<BrandDetail> = {};
    for (const k of ["website", "location", "description", "voice", "avoid"] as const) {
      if (k in sent) filled[k] = typeof sent[k] === "string" ? (sent[k] as string) : undefined;
    }
    // What the account is and how it posts, confirmed from SOCIA's read of its Reels.
    if ("look" in sent) filled.look = typeof sent.look === "string" ? sent.look.slice(0, 240) : undefined;
    if ("formats" in sent) filled.formats = cleanFormats(sent.formats);
    const sentStrategist = sent.strategist && typeof sent.strategist === "object" ? (sent.strategist as Record<string, unknown>) : {};
    const strategist: Record<string, unknown> = {};
    for (const k of ["aggressiveness", "formats", "frequency", "prioritize"]) if (k in sentStrategist) strategist[k] = sentStrategist[k];
    // "Post animated videos": only the choice (on, and how many a day) is taken from here; the scan of whether it suits the account is SOCIA's (/api/animated/fit).
    const sentAnimated = sent.animated && typeof sent.animated === "object" ? (sent.animated as Record<string, unknown>) : null;
    const choice = {
      ...(typeof sentAnimated?.on === "boolean" ? { on: sentAnimated.on } : {}),
      ...(sentAnimated?.perDay === 1 || sentAnimated?.perDay === 2 ? { perDay: sentAnimated.perDay } : {}),
    };
    const animated = Object.keys(choice).length ? { animated: { ...(existing.animated ?? {}), ...choice } } : {};
    brand.brand_detail = {
      ...existing,
      ...filled,
      ...animated,
      strategist: { ...(existing.strategist ?? {}), ...strategist },
      // The Growth Profile is saved a step or a section at a time: validate
      // what was sent and merge it one section deep, never replace the whole.
      ...("growth" in body.brand_detail ? { growth: mergeGrowth(existing.growth, normalizeGrowth(body.brand_detail.growth)) } : existing.growth ? { growth: existing.growth } : {}),
    };
    // Brand details go into almost every AI prompt, so their size is the cost of every call.
    // What SOCIA stores there itself (the last idea set, music picks, the place scan, Discover's niche checks and
    // saved adaptations, the content preferences) is not
    // something the person typed and is not counted.
    const { ideas: _ideas, music: _music, place: _place, videoStyle: _videoStyle, discover: _discover, knowledge: _knowledge, trendNiche: _trendNiche, trendFit: _trendFit, adaptations: _adaptations, manager: _manager, preferences: _preferences, ...typed } = brand.brand_detail as Record<string, unknown>;
    if (JSON.stringify(typed).length > LIMITS.brandDetailChars) return tooLongResponse("Your brand details", LIMITS.brandDetailChars);
    brandSaved = true;
  }

  // Editing a workspace's brand is a manage_workspace action: only the owner or
  // an admin may. Without this, a Member (who acts through the service-role
  // client) could overwrite the owner's brand. Per-user fields (theme etc.)
  // still save below, so a Member can still set their own preferences.
  if (brandWs && Object.keys(brand).length && !can(ctx, "manage_workspace")) {
    return NextResponse.json({ error: forbiddenCopy("manage_workspace") }, { status: 403 });
  }

  // Route the brand to the workspace when one owns it; otherwise fold it into
  // the profile upsert (the historical path).
  if (brandWs) {
    if (Object.keys(brand).length) {
      const ok = await updateWorkspace(ctx.client, ctx.ownerId, brandWs.id, brand as WorkspacePatch);
      if (!ok) return NextResponse.json({ error: "Couldn't save the brand for this workspace." }, { status: 500 });
    }
  } else {
    Object.assign(row, brand);
  }

  // The profile upsert carries the per-user fields (and the brand too, for the
  // default/pre-migration path). Skip it when there is nothing profile-side to
  // write beyond the bookkeeping keys.
  const hasProfileWork = Object.keys(row).some((k) => k !== "user_id" && k !== "updated_at");
  let error: { message: string } | null = null;
  if (hasProfileWork) {
    ({ error } = await supabase.from("profiles").upsert(row, { onConflict: "user_id" }));
    if (error && "appearance" in row) {
      // Column not migrated yet: the device copy still applies; save the rest.
      delete row.appearance;
      ({ error } = await supabase.from("profiles").upsert(row, { onConflict: "user_id" }));
    }
    if (error && "brand_detail" in row) {
      // Column may not exist yet — save everything else and tell the client.
      delete row.brand_detail;
      brandSaved = false;
      ({ error } = await supabase.from("profiles").upsert(row, { onConflict: "user_id" }));
    }
  }

  if (error) {
    return NextResponse.json(
      { error: `Couldn't save — is the profiles table created? (${error.message})` },
      { status: 500 },
    );
  }
  // A new posting target is noted the moment it is chosen, so it starts with the coming week (lib/postingStreak.ts).
  const chosenDays = (brand.brand_detail as BrandDetail | undefined)?.growth?.routine?.post_days;
  if (chosenDays && body?.brand_detail?.growth?.routine) await syncPostingTarget(ctx, chosenDays).catch((e) => console.error("[profile] posting target:", (e as Error)?.message ?? e));
  return NextResponse.json({ ok: true, ...(brandSaved !== undefined ? { brandSaved } : {}) });
}
