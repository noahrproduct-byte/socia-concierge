import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { closedOut } from "@/lib/signupsServer";

// Sign-ups are closed (lib/signups.ts). An account made after the close that
// no team invited lands here: it is signed out and sent to the waitlist. A
// layout can't clear the session cookies itself, so it redirects here. Anyone
// else who follows a link here is not signed out: they go on to the app, or
// to log in when signed out.
export async function GET(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/login", request.url), { status: 303 });
  if (!(await closedOut(user))) return NextResponse.redirect(new URL("/dashboard", request.url), { status: 303 });
  await supabase.auth.signOut();
  return NextResponse.redirect(new URL("/waitlist?closed=1", request.url), { status: 303 });
}
