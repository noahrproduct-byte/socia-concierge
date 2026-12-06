// Whether new people can create a SOCIA account. Closed from 2026-12-05 (Noah):
// every "Get started" button leads to the waitlist instead, /signup sends
// people there, the log-in page's magic link no longer creates accounts, and
// /auth/callback signs out a brand-new account made through Google. Existing
// accounts log in as before, and team invites still let a new person in.
// To reopen sign-ups, set this to true.
export const SIGNUPS_OPEN = false;

/** Where a signed-out "start" button goes, and what it says. */
export const START_HREF = SIGNUPS_OPEN ? "/signup" : "/waitlist";
export const START_LABEL = SIGNUPS_OPEN ? "Get started free" : "Join the waitlist";

/** A ?next= path that comes from a team invite: the one way in while sign-ups are closed. */
export function isInvitePath(next: string | null | undefined): boolean {
  return typeof next === "string" && /^\/invite\/[^/?#]+$/.test(next);
}

/** An account made in the last few minutes: what a first sign-in through Google looks like. */
export function isBrandNew(createdAt: string | null | undefined, now = Date.now()): boolean {
  if (!createdAt) return false;
  const t = Date.parse(createdAt);
  return Number.isFinite(t) && now - t < 10 * 60 * 1000;
}
