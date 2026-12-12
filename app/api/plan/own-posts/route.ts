import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { resolveContext } from "@/lib/context";
import { getIgSnapshot } from "@/lib/instagramSync";
import type { OwnPost } from "@/lib/planPosted";

export const runtime = "nodejs";

// GET -> { posts }: the brand's own newest published Instagram posts, from the snapshot SOCIA already keeps (no new
// read from Instagram, no AI), for "Already posted" in the Planner to link a planned video to the post it became.
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const ctx = await resolveContext(supabase, user.id);
  const snap = await getIgSnapshot(ctx.client, ctx.ownerId, ctx.workspace?.id ?? null).catch(() => null);
  const posts: OwnPost[] = (snap?.media ?? [])
    .filter((m) => m.id && !m.collab_owner)
    .slice(0, 20)
    .map((m) => ({
      id: String(m.id),
      caption: (m.caption ?? "").slice(0, 160),
      timestamp: m.timestamp ?? null,
      permalink: m.permalink ?? null,
      thumb: m.thumbnail_url ?? (m.media_type === "IMAGE" ? m.media_url ?? null : null),
      type: m.media_type ?? null,
    }));
  return NextResponse.json({ posts, connected: Boolean(snap) });
}
