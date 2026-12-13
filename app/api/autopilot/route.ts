import { emailOn } from "@/lib/autopilot/email";
import { madeVideo, type MadeVideo } from "@/lib/autopilot/video";
import { NextResponse } from "next/server";
import { studioRequest } from "@/lib/studioClips/auth";
import { can, forbiddenCopy } from "@/lib/context";
import { getEntitlements, canUseFeature, upgradeFor } from "@/lib/entitlements";
import { featureError } from "@/lib/planErrors";
import { deny } from "@/lib/planGuard";
import { errorResponse } from "@/lib/dbError";
import { perUserLimit } from "@/lib/rateLimit";
import { actionCredits } from "@/lib/credits/config";
import { creditBalance } from "@/lib/credits/ledger";
import { signUrls } from "@/lib/studioClips/storage";
import { clipOwnsPath } from "@/lib/studioClips/storage";
import { createServiceClient } from "@/lib/supabase/service";
import { isMissing, readLibrary, readOpportunities, readSettings, SETUP_HINT, spentThisMonth, startedThisWeek, writeSettings } from "@/lib/autopilot/server";
import { searchObservations } from "@/lib/autopilot/observations";
import { cleanMemory, settingsPatch } from "@/lib/autopilot/types";
import { brandFromRow, discoverBrand, lockBrand, unlockBrand, DEBOUNCE_MS } from "@/lib/autopilot/run";

export const runtime = "nodejs";
export const maxDuration = 120;

// SOCIA Autopilot for the active brand (Growth and up, checked here on every call).
//   GET  ?q=           -> the brand's settings, footage library (observations), opportunities, and the credit picture
//   PATCH { mode?, weeklyMax?, monthlyCredits?, contentTypes?, platforms?, notify?, reuse? }   owner or admin
//   PATCH { memory: { confirm | wrong | undo: text } }                                           owner or admin
//   POST { action: "refresh" } -> look at the library now (at most once per 20 minutes; the job does it otherwise)

const THUMBS = 80;

/** Post statuses that mean the video is going out through SOCIA (a Calendar draft, failed or cancelled post is not). */
const GOING_OUT = new Set(["scheduled", "publishing", "published"]);

export async function GET(req: Request) {
  const r = await studioRequest();
  if (!r.ok) return r.res;
  const { ctx } = r;
  const wsId = ctx.workspace?.id ?? null;
  try {
    const ent = await getEntitlements(ctx.client, ctx.ownerId);
    const costs = { video: actionCredits("video_builds"), analysis: actionCredits("content_build") };
    if (!canUseFeature(ent, "autopilot")) {
      return NextResponse.json({ available: false, plan: ent.plan, upgrade: upgradeFor(ent, "autopilot"), costs });
    }
    const svc = createServiceClient() ?? ctx.client;
    let setup = true;
    let settings = null, opportunities: Awaited<ReturnType<typeof readOpportunities>> = [];
    try {
      settings = (await readSettings(svc, ctx.ownerId, wsId)).settings;
      opportunities = await readOpportunities(svc, ctx.ownerId, wsId);
    } catch (e) {
      if (!isMissing(e)) throw e;
      setup = false;
    }
    const lib = await readLibrary(ctx.client, ctx.ownerId, wsId);
    // Each made video's finished file, when one was made (the card plays it), and the made drafts already going out
    // through SOCIA (scheduled, publishing or published; a Calendar draft is not): their results come from there, so
    // they aren't offered "Link the post".
    const builds = opportunities.filter((o) => o.status === "created" && o.buildId).map((o) => o.buildId!).slice(0, 100);
    const viaSocia = new Set<string>();
    const files = new Map<string, MadeVideo>();
    if (builds.length) {
      const first: { data: Record<string, unknown>[] | null; error: unknown } = await svc.from("studio_builds").select("id, post_id, render_path, render_status, rendered_at, updated_at").eq("user_id", ctx.ownerId).in("id", builds);
      // Before rendered_at exists (lib/studioClips/server.ts markRendered falls back the same way): no "older" check.
      const rows = first.error ? (await svc.from("studio_builds").select("id, post_id, render_path, render_status").eq("user_id", ctx.ownerId).in("id", builds)).data : first.data;
      const list = ((rows ?? []) as { id: string; post_id: string | null; render_path: string | null; render_status: string | null; rendered_at?: string | null; updated_at?: string | null }[]).map((b) => ({ ...b, rendered_at: b.rendered_at ?? null, updated_at: b.updated_at ?? null }));
      const postIds = list.map((b) => b.post_id).filter((x): x is string => Boolean(x));
      const { data: posts } = postIds.length ? await svc.from("scheduled_posts").select("id, status").eq("user_id", ctx.ownerId).in("id", postIds) : { data: [] };
      const statusOf = new Map(((posts ?? []) as { id: string; status: string }[]).map((p) => [p.id, p.status] as const));
      for (const b of list) {
        if (b.post_id && GOING_OUT.has(statusOf.get(b.post_id) ?? "")) viaSocia.add(b.id);
        const file = madeVideo(b, b.render_path ? svc.storage.from("scheduled-media").getPublicUrl(b.render_path).data.publicUrl : null);
        if (file) files.set(b.id, file);
      }
    }
    const q = new URL(req.url).searchParams.get("q")?.slice(0, 80) ?? "";
    const shown = q ? searchObservations(lib.observations, q) : lib.observations;
    // A small picture for each clip: its first keyframe, signed for a short while, only from the clip's own folder.
    const rowById = new Map(lib.rows.map((x) => [x.id, x] as const));
    const firstFrame = (id: string) => {
      const row = rowById.get(id) as (typeof lib.rows)[number] & { frames?: { path: string }[] | null };
      const p = row?.frames?.[0]?.path;
      return p && clipOwnsPath(row, p) ? p : null;
    };
    const paths = shown.slice(0, THUMBS).map((o) => firstFrame(o.clipId)).filter((p): p is string => Boolean(p));
    const urls = paths.length ? await signUrls(ctx.client, paths, 1800) : {};
    const [spent, week, balance] = setup && settings
      ? await Promise.all([spentThisMonth(svc, ctx.ownerId, wsId), startedThisWeek(svc, ctx.ownerId, wsId), creditBalance(ctx.ownerId, ent).catch(() => null)])
      : [0, 0, null];
    return NextResponse.json({
      available: true, setup, setupHint: setup ? null : SETUP_HINT, plan: ent.plan, emailOn: emailOn(),
      canManage: can(ctx, "manage_workspace"), canDraft: can(ctx, "draft"),
      settings, opportunities, costs,
      publishedViaSocia: opportunities.filter((o) => o.buildId && viaSocia.has(o.buildId)).map((o) => o.id),
      videos: Object.fromEntries(opportunities.filter((o) => o.buildId && files.has(o.buildId)).map((o) => [o.id, files.get(o.buildId!)!])),
      usage: { spentThisMonth: spent, startedThisWeek: week, balance },
      library: {
        total: lib.observations.length, pending: lib.pending, unread: lib.unread, notUploaded: lib.notUploaded, query: q,
        clips: shown.slice(0, 200).map((o) => {
          const p = firstFrame(o.clipId);
          return { ...o, thumb: p ? urls[p] ?? null : null };
        }),
      },
    });
  } catch (e) {
    return errorResponse("autopilot", e);
  }
}

export async function PATCH(req: Request) {
  const r = await studioRequest();
  if (!r.ok) return r.res;
  const { ctx } = r;
  // Autopilot spends the account's credits: only the owner and admins change how.
  if (!can(ctx, "manage_workspace")) return NextResponse.json({ error: forbiddenCopy("manage_workspace") }, { status: 403 });
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  try {
    const ent = await getEntitlements(ctx.client, ctx.ownerId);
    if (!canUseFeature(ent, "autopilot")) return deny(featureError(ent.plan, "autopilot"));
    const svc = createServiceClient();
    if (!svc) return NextResponse.json({ error: "Autopilot is unavailable right now." }, { status: 503 });
    const wsId = ctx.workspace?.id ?? null;
    const patch: Record<string, unknown> = settingsPatch(body);
    if (body.memory && typeof body.memory === "object") {
      const m = body.memory as Record<string, unknown>;
      const { settings } = await readSettings(svc, ctx.ownerId, wsId);
      const mem = { ...settings.memory };
      const text = typeof (m.confirm ?? m.wrong ?? m.undo) === "string" ? String(m.confirm ?? m.wrong ?? m.undo).trim().slice(0, 120) : "";
      if (!text) return NextResponse.json({ error: "Say what to confirm or correct." }, { status: 400 });
      const without = (a: string[]) => a.filter((x) => x.toLowerCase() !== text.toLowerCase());
      mem.confirmed = without(mem.confirmed);
      mem.wrong = without(mem.wrong);
      if (typeof m.confirm === "string") mem.confirmed = [...mem.confirmed, text];
      if (typeof m.wrong === "string") { mem.wrong = [...mem.wrong, text]; mem.inferred = mem.inferred.filter((i) => i.text.toLowerCase() !== text.toLowerCase()); }
      patch.memory = cleanMemory(mem);
    }
    if (!Object.keys(patch).length) return NextResponse.json({ error: "Nothing to change." }, { status: 400 });
    const settings = await writeSettings(svc, ctx.ownerId, wsId, patch);
    return NextResponse.json({ settings });
  } catch (e) {
    if (isMissing(e)) return NextResponse.json({ error: SETUP_HINT, setup: false }, { status: 503 });
    return errorResponse("autopilot", e);
  }
}

export async function POST(req: Request) {
  const r = await studioRequest();
  if (!r.ok) return r.res;
  const { ctx } = r;
  if (!can(ctx, "draft")) return NextResponse.json({ error: forbiddenCopy("draft") }, { status: 403 });
  const body = (await req.json().catch(() => null)) as { action?: unknown } | null;
  if (body?.action !== "refresh") return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  try {
    const ent = await getEntitlements(ctx.client, ctx.ownerId);
    if (!canUseFeature(ent, "autopilot")) return deny(featureError(ent.plan, "autopilot"));
    const limited = await perUserLimit(ctx.ownerId, "autopilot-refresh", 6, "library checks");
    if (limited) return limited;
    const svc = createServiceClient();
    if (!svc) return NextResponse.json({ error: "Autopilot is unavailable right now." }, { status: 503 });
    const wsId = ctx.workspace?.id ?? null;
    const { id, settings } = await readSettings(svc, ctx.ownerId, wsId);
    if (!id || settings.mode === "off") return NextResponse.json({ error: "Turn on Autopilot first." }, { status: 409 });
    const looked = settings.discoveredAt ? Date.parse(settings.discoveredAt) : 0;
    const changed = settings.libraryChangedAt ? Date.parse(settings.libraryChangedAt) : 0;
    if (changed <= looked) return NextResponse.json({ ok: true, unchanged: true });
    if (Date.now() - looked < DEBOUNCE_MS) return NextResponse.json({ ok: true, waiting: true, nextAt: new Date(looked + DEBOUNCE_MS).toISOString() });
    if (!(await lockBrand(svc, id))) return NextResponse.json({ ok: true, running: true });
    try {
      const { data } = await svc.from("autopilot_settings").select("*").eq("id", id).single();
      const out = await discoverBrand(svc, await brandFromRow(svc, data), new Date(), "user");
      return NextResponse.json({ ok: true, ...out });
    } finally {
      await unlockBrand(svc, id);
    }
  } catch (e) {
    if (isMissing(e)) return NextResponse.json({ error: SETUP_HINT, setup: false }, { status: 503 });
    return errorResponse("autopilot", e);
  }
}
