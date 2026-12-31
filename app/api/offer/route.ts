import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { getStripe } from "@/lib/stripe";
import { checkoutAvailable } from "@/lib/plans";
import { readBillingInfo } from "@/lib/billing";
import { trialEligible } from "@/lib/trial";
import { SIGNUPS_OPEN } from "@/lib/signups";
import { windowEnd, windowOpen, type OfferView } from "@/lib/visitOffer";
import { OFFER_COOKIE, OFFER_COOKIE_MAX_AGE, claimFor, offerCookieValue, offerStart, visitCouponReady } from "@/lib/visitOfferServer";

export const runtime = "nodejs";

// The first-visit offer for whoever is asking (lib/visitOffer.ts). Public:
// signed out, the first call starts the visitor's five minutes in a signed
// cookie, and no later call restarts them. Signed in, it answers for the
// account's own claim and starts nothing.
//   POST -> OfferView: off | open | over | claimed | expired, with the server's clock
// It answers "off" whenever checkout couldn't give the offer, so a page never
// promises it then.
export async function POST(req: Request) {
  const answer = (v: OfferView, startMs?: number) => {
    const res = NextResponse.json(v, { headers: { "Cache-Control": "no-store" } });
    // Sent back with the same start each time, so it lasts 400 days from the latest visit, not the first.
    const value = startMs == null ? null : offerCookieValue(startMs);
    if (value) res.cookies.set(OFFER_COOKIE, value, { path: "/", httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: OFFER_COOKIE_MAX_AGE });
    return res;
  };

  const stripe = getStripe();
  const svc = createServiceClient();
  if (!stripe || !svc || !checkoutAvailable()) return answer({ status: "off" });

  const started = offerStart(req);
  try {
    const supabase = await createClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    // Sign-in couldn't be checked: this may be a member, so no visitor's clock is started.
    if (error?.name === "AuthRetryableFetchError") return answer({ status: "off" });
    if (user) {
      const claim = await claimFor(svc, user, started);
      if (claim.state === "expired") return answer({ status: "expired" });
      if (claim.state !== "claimed") return answer({ status: "off" });
      // A first subscription only, the trial's own test; checkout asks Stripe as well.
      if (!trialEligible(await readBillingInfo(supabase, user.id))) return answer({ status: "off" });
      if (!(await visitCouponReady(stripe))) return answer({ status: "off" });
      return answer({ status: "claimed", now: Date.now(), until: claim.until });
    }
  } catch {
    return answer({ status: "off" });
  }

  if (started != null && !windowOpen(started, Date.now())) return answer({ status: "over" }, started);
  if (!SIGNUPS_OPEN || !(await visitCouponReady(stripe))) return answer({ status: "off" });
  const now = Date.now();
  const start = started ?? now;
  // No key to sign with: a clock that couldn't be kept isn't started.
  if (!offerCookieValue(start)) return answer({ status: "off" });
  return answer(windowOpen(start, now) ? { status: "open", now, endsAt: windowEnd(start) } : { status: "over" }, start);
}
