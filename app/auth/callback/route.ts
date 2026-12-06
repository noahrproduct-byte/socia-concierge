import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/safeNext";
import { isInvitePath } from "@/lib/signups";
import { closedOut } from "@/lib/signupsServer";

// Where Google logins, magic links, email confirmations, and password-reset
// links land. It exchanges the one-time code for a real session, then sends
// the user on to the dashboard (or wherever `next` says).
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  // Only a path on this site: "?next=@evil.example" must never leave sociaos.com.
  const next = safeNext(searchParams.get("next"));

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      // Sign-ups are closed (lib/signups.ts): a first Google log-in still
      // creates an auth user, so an account made after the close is signed
      // straight out again, unless it is on its way to an invite link (the
      // invite page checks the token; a forged one leads nowhere, because the
      // app and onboarding run the same check before showing anything).
      if (!isInvitePath(next)) {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (user && (await closedOut(user))) {
          await supabase.auth.signOut();
          return NextResponse.redirect(`${origin}/waitlist?closed=1`);
        }
      }
      // First-time users (no niche set yet) go through onboarding, unless the
      // link already points somewhere specific (e.g. password reset).
      if (!searchParams.get("next")) {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (user) {
          const { data: profile } = await supabase
            .from("profiles")
            .select("niche")
            .eq("user_id", user.id)
            .maybeSingle();
          if (!profile?.niche) return NextResponse.redirect(`${origin}/onboarding`);
        }
      }
      return NextResponse.redirect(`${origin}${next}`);
    }
  }

  // Something went wrong — send them back to login with a flag.
  return NextResponse.redirect(`${origin}/login?error=auth`);
}
