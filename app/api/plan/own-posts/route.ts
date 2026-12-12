import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { resolveContext } from "@/lib/context";
import { ownRecentPosts } from "@/lib/ownPostsServer";

export const runtime = "nodejs";

// GET [?youtube=1] -> { posts, connected, taken }: the brand's own recent published posts on every connected platform, from the
// data SOCIA already keeps (lib/ownPostsServer.ts), so the Planner can link a planned video to the post it became.
// Scoped to the signed-in person's active brand. No AI, nothing published.
export async function GET(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const ctx = await resolveContext(supabase, user.id);
  const youtube = new URL(req.url).searchParams.get("youtube") === "1";
  const out = await ownRecentPosts(ctx.client, ctx.ownerId, ctx.workspace?.id ?? null, youtube);
  return NextResponse.json(out, { headers: { "cache-control": "private, no-store" } });
}
