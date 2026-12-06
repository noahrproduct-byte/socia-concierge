import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Sign-ups are closed (lib/signups.ts). An account made after the close that
// no team invited lands here: it is signed out and sent to the waitlist.
// A layout can't clear the session cookies itself, so it redirects here.
export async function GET(request: Request) {
  const supabase = await createClient();
  await supabase.auth.signOut();
  return NextResponse.redirect(new URL("/waitlist?closed=1", request.url), { status: 303 });
}
