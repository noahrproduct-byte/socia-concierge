import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { resolveContext, can, forbiddenCopy } from "@/lib/context";
import { getEntitlements, canUseFeature } from "@/lib/entitlements";
import { readRepostSettings, writeRepostSettings } from "@/lib/smartRepostServer";
import { normalizeRepostSettings } from "@/lib/smartRepost";

export const runtime = "nodejs";

// Smart reposting for the active brand (lib/smartRepost.ts). Off by default.
//   GET  -> { settings, stored }   stored: false before supabase/repost-settings.sql
//   POST { enabled, minAgeDays, gapDays, platforms } -> { settings }
// Owner or Admin, on plans with repurposing. The setting only decides what the
// Dashboard offers; nothing is scheduled or published because of it.
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const ctx = await resolveContext(supabase, user.id);
  return NextResponse.json(await readRepostSettings(ctx.client, ctx.ownerId, ctx.workspace?.id ?? null));
}

export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const ctx = await resolveContext(supabase, user.id);
  if (!can(ctx, "publish")) return NextResponse.json({ error: forbiddenCopy("publish") }, { status: 403 });
  const ent = await getEntitlements(ctx.client, ctx.ownerId);
  if (!canUseFeature(ent, "repurposing")) return NextResponse.json({ error: "Reposting suggestions are on Growth and up." }, { status: 403 });
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (typeof body?.enabled !== "boolean") return NextResponse.json({ error: "Say whether to turn it on or off." }, { status: 400 });
  const next = normalizeRepostSettings(body);
  if (next.enabled && !next.platforms.length) return NextResponse.json({ error: "Choose at least one platform." }, { status: 400 });
  const svc = createServiceClient();
  if (!svc) return NextResponse.json({ error: "Reposting settings aren't set up on this server yet." }, { status: 503 });
  const settings = await writeRepostSettings(svc, ctx.ownerId, ctx.workspace?.id ?? null, ctx.viewerId, next);
  if (!settings) return NextResponse.json({ error: "SOCIA couldn't save that. Reposting needs a database update (supabase/repost-settings.sql)." }, { status: 503 });
  return NextResponse.json({ settings });
}
