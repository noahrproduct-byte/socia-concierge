import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { resolveContext } from "@/lib/context";
import { requireFeature } from "@/lib/planGuard";
import { PLATFORMS, type Platform } from "@/lib/publishing/types";
import { createRepurposeDraft } from "@/lib/repurposeDraft";

export const runtime = "nodejs";
export const maxDuration = 60;

// POST /api/repurpose: "Worth posting again" → one draft with the same media
// for the chosen platforms. The file is copied into the viewer's own folder
// (from Instagram for the account's own post, or from SOCIA's storage for a
// post SOCIA sent), so the new draft never shares a file with the original.
// The draft starts from the original caption; Create post then writes a fresh
// caption for each platform. Nothing is scheduled or published here.
//
// body: { source: { kind: "instagram" | "post", id }, platforms: Platform[] }

const fail = (status: number, error: string) => NextResponse.json({ error }, { status });

export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return fail(401, "Not signed in.");
  const ctx = await resolveContext(supabase, user.id);
  const wsId = ctx.workspace?.id ?? null;

  const g = await requireFeature(ctx.client, ctx.ownerId, "repurposing");
  if (g.denied) return g.denied;

  const body = (await req.json().catch(() => null)) as { source?: { kind?: unknown; id?: unknown }; platforms?: unknown } | null;
  const kind = body?.source?.kind;
  const id = typeof body?.source?.id === "string" ? body.source.id.slice(0, 80) : "";
  if ((kind !== "instagram" && kind !== "post") || !id) return fail(400, "Choose a post to repurpose.");
  const wanted = Array.isArray(body?.platforms) ? Array.from(new Set(body!.platforms.filter((p): p is Platform => PLATFORMS.includes(p as Platform)))) : [];
  if (!wanted.length) return fail(400, "Choose at least one platform.");

  const out = await createRepurposeDraft({
    client: ctx.client, storage: supabase, ownerId: ctx.ownerId, viewerId: ctx.viewerId, wsId,
    source: { kind, id }, platforms: wanted,
  });
  if ("error" in out) return fail(out.status, out.error);
  return NextResponse.json(out);
}
