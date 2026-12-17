import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { resolveContext } from "@/lib/context";
import { getEntitlements } from "@/lib/entitlements";
import { loadManager } from "@/lib/manager/load";

export const runtime = "nodejs";

// The briefing again, after a plan or a change, from saved data only (lib/manager/load.ts). No model call.
export async function GET(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const ctx = await resolveContext(supabase, user.id);
  const tz = new URL(req.url).searchParams.get("tz");
  try {
    const data = await loadManager(ctx, await getEntitlements(ctx.client, ctx.ownerId), { tz });
    return NextResponse.json({ data });
  } catch (e) {
    console.error("[manager] overview", (e as Error)?.message ?? e);
    return NextResponse.json({ error: "SOCIA couldn't read your brand just now." }, { status: 503 });
  }
}
