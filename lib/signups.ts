// Whether new people can create a SOCIA account. Reopened on 2026-12-09 (Noah).
// While closed (from 2026-12-06):
// every "Get started" button leads to the waitlist, /signup sends people
// there, and the log-in page's magic link no longer offers to create accounts.
// Supabase can still create an auth user (a first Google sign-in, or its
// public sign-up API), so the server is what enforces it: an account created
// after SIGNUPS_CLOSED_AT that isn't a member of a team workspace is signed
// out at /auth/callback and before the app or onboarding (closedOut in lib/signupsServer.ts). Accounts
// from before the close log in as always, and a real team invite still lets a
// new person in (accepting it makes them a member). An account made in the
// minutes between SIGNUPS_CLOSED_AT and the deploy that already pays is let
// in too (only Stripe can set that; an account's own niche never counts).
// To reopen sign-ups, set SIGNUPS_OPEN to true.
export const SIGNUPS_OPEN = true;
export const SIGNUPS_CLOSED_AT = "2026-12-06T03:45:49Z";

/** Where a signed-out "start" button goes, and what it says. */
export const START_HREF = SIGNUPS_OPEN ? "/signup" : "/waitlist";
export const START_LABEL = SIGNUPS_OPEN ? "Get started free" : "Join the waitlist";

/** Where a closed-out account is sent: a route that signs it out, then the waitlist. */
export const CLOSED_OUT_PATH = "/auth/closed";

/** A ?next= path that comes from a team invite link. Only the shape: the invite page checks the token. */
export function isInvitePath(next: string | null | undefined): boolean {
  return typeof next === "string" && /^\/invite\/[^/?#]+$/.test(next);
}

/** An account created once sign-ups had closed. */
export function madeAfterClose(createdAt: string | null | undefined): boolean {
  if (!createdAt) return false;
  const t = Date.parse(createdAt);
  return Number.isFinite(t) && t >= Date.parse(SIGNUPS_CLOSED_AT);
}
