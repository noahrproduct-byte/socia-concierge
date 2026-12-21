import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { resolveContext } from "@/lib/context";
import { todayContent } from "@/lib/todayContent";

export const runtime = "nodejs";

// Today and the next six days of the active brand's plan: each post's date, status and next action
// (lib/todayContent.ts). Reads only, no AI, on every plan (Noah, 2026-12-20, D2). Used by Today and SOCIA Manager.
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const ctx = await resolveContext(supabase, user.id);
  try {
    return NextResponse.json(await todayContent(ctx));
  } catch (e) {
    console.error("[today]", (e as Error)?.message ?? e);
    return NextResponse.json({ error: "SOCIA couldn't read your plan just now. Try again." }, { status: 500 });
  }
}
