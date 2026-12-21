import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import TimezoneSync from "@/components/TimezoneSync";
import { getViewer } from "@/lib/supabase/server";
import { resolveContext, brandWorkspace } from "@/lib/context";
import { PIN_ATTR, pinOf } from "@/lib/workspacePin";
import { getProfile } from "@/lib/profile";
import { readOnboarding } from "@/lib/growthStore";
import { needsOnboarding } from "@/lib/onboarding";
import { INTRO_COOKIE, introDue } from "@/lib/intro";
import { cookies } from "next/headers";
import IntroGate from "@/components/intro/IntroGate";
import WelcomeStage from "@/components/welcome/WelcomeStage";
import { welcomeSeen } from "@/lib/welcome";
import { welcomeDue } from "@/lib/welcomeLoad";
import RefCapture from "@/components/referrals/RefCapture";
import { CLOSED_OUT_PATH } from "@/lib/signups";
import { closedOut } from "@/lib/signupsServer";
import { scheduleBackground } from "@/lib/background";
import { noteBrandOpened } from "@/lib/backgroundAi/load";

// Every signed-in section shares this shell. As a layout it stays mounted
// while the person moves between sections: the sidebar and top bar are not
// re-read or re-drawn on each click, and only the content area swaps (behind
// the loading skeleton in ./loading.tsx).
//
// Onboarding is required (Noah, 2026-10-29): a brand's owner who hasn't
// finished setting it up is sent to /onboarding first (lib/onboarding.ts).
// A new account sees the intro film once, on whichever page it lands on first
// (here or /onboarding).
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { supabase, user } = await getViewer();
  // Sign-ups are closed: an account made since, that no team invited, is turned away.
  if (user && (await closedOut(user))) redirect(CLOSED_OUT_PATH);
  // A first subscription, paid: the welcome film plays once over the page it opens onto (lib/welcome.ts).
  const welcomeP = welcomeDue(supabase, user);
  // The workspace this page is drawn for. Brand saves send it back, so a tab left open after the account was
  // switched elsewhere is refused instead of writing to the other brand (lib/workspacePin.ts).
  let pin: string | null = null;
  if (user) {
    const ctx = await resolveContext(supabase, user.id);
    pin = pinOf(ctx);
    // This brand is in use, so SOCIA's scheduled AI keeps working for it (lib/backgroundAi). At most once a day, after the response.
    scheduleBackground("brand opened", () => noteBrandOpened(ctx));
    if (ctx.isOwner) {
      const [{ tableReady, row }, profile] = await Promise.all([
        readOnboarding(ctx),
        getProfile(ctx.client, ctx.ownerId, brandWorkspace(ctx)).catch(() => null),
      ]);
      if (needsOnboarding({ isOwner: ctx.isOwner, row, tableReady, niche: profile?.niche ?? null })) redirect("/onboarding");
    }
  }
  const welcome = await welcomeP;
  return (
    <>
    <AppShell>
      {pin && <span hidden {...{ [PIN_ATTR]: pin }} />}
      <TimezoneSync />
      {/* a new account that came through an invite link says so, once */}
      {user && <RefCapture claim />}
      {children}
      {/* the first-run film, once per account, over the page it leads into */}
      {user && !welcome && !welcomeSeen(user) && introDue(user) && <IntroGate userId={user.id} seen={Boolean((await cookies()).get(INTRO_COOKIE))} />}
    </AppShell>
    {user && <WelcomeStage userId={user.id} due={welcome} />}
    </>
  );
}
