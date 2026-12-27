import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { refuseCrossSite } from "@/lib/crossSite";
import { can, resolveContext } from "@/lib/context";
import { rateHit } from "@/lib/oauth/runtime";
import { syncTikTokAccount, tiktokSyncRow } from "@/lib/tiktokSync";

export const runtime = "nodejs";
export const maxDuration = 60;

// "Update now" on TikTok analytics: reads this workspace's TikTok account straight away and says what TikTok answered.
// The same read the background job does (lib/tiktokSync.ts), so it also records the day's point. Reads only.
export async function POST(req: Request) {
  const crossSite = refuseCrossSite(req);
  if (crossSite) return crossSite;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const ctx = await resolveContext(supabase, user.id);
  if (!can(ctx, "draft")) return NextResponse.json({ error: "Only people in this workspace can update its numbers." }, { status: 403 });
  const svc = createServiceClient();
  if (!svc) return NextResponse.json({ error: "TikTok can't be read just now. Try again later." }, { status: 503 });

  const row = await tiktokSyncRow(svc, ctx.ownerId, ctx.workspace?.id ?? null).catch(() => null);
  if (!row?.access_token) return NextResponse.json({ error: "TikTok isn't connected." }, { status: 404 });
  if (row.plan_suspended_at != null) return NextResponse.json({ error: "This TikTok account is paused by your plan." }, { status: 409 });
  if ((await rateHit(`tt:sync:${ctx.ownerId}:${ctx.workspace?.id ?? "-"}`, 600, 5)) === "limited") {
    return NextResponse.json({ error: "Updated a few times already. Try again in ten minutes." }, { status: 429 });
  }
  const outcome = await syncTikTokAccount(svc, row);
  if (outcome === "synced") return NextResponse.json({ ok: true });
  if (outcome === "partial") return NextResponse.json({ error: "TikTok sent the account's numbers but not its videos. SOCIA will try again on its own." }, { status: 502 });
  return outcome === "refused"
    ? NextResponse.json({ error: "TikTok no longer accepts this connection.", code: "reconnect" }, { status: 409 })
    : NextResponse.json({ error: "TikTok didn't answer. SOCIA will try again on its own." }, { status: 502 });
}
