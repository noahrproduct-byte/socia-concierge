import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { getStripe } from "@/lib/stripe";
import { checkoutAvailable } from "@/lib/plans";
import { readBillingInfo } from "@/lib/billing";
import { trialEligible } from "@/lib/trial";
import { SIGNUPS_OPEN } from "@/lib/signups";
import { launchLeft, launchOn } from "@/lib/launch";
import { windowEnd, windowOpen, type OfferView } from "@/lib/visitOffer";
import { OFFER_COOKIE_MAX_AGE, claimFor, newWindow, offerCookieName, offerCookieValue, offerWindow, sameOrigin, visitOfferPrices, windowSignedOut, type OfferWindow } from "@/lib/visitOfferServer";

export const runtime = "nodejs";

// The first-visit offer for whoever is asking (lib/visitOffer.ts). Public:
// signed out, the first call starts the visitor's five minutes in a signed
// cookie, and no later call restarts them. Signed in, it answers for the
// account's own claim and starts nothing.
//   POST -> OfferView: launch | off | open | over | taken | claimed | expired, with the server's clock and Stripe's amounts
// While the launch offer runs (lib/launch.ts) it says only that, and for how long: a
// page whose device has the wrong date follows it. It answers "off" whenever checkout
// couldn't give the offer, so a page never promises it then, and to a request from
// another site, which arrives without the visitor's cookie. Signed out, it says "taken" once a
// confirmed account made in this browser has the offer: "open" is only said while an account
// created now would get it.
export async function POST(req: Request) {
  const answer = (v: OfferView, win?: OfferWindow) => {
    const res = NextResponse.json(v, { headers: { "Cache-Control": "no-store" } });
    // Sent back with the same start each time, so it lasts 400 days from the latest visit, not the first.
    const value = win ? offerCookieValue(win) : null;
    if (value) res.cookies.set(offerCookieName(), value, { path: "/", httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: OFFER_COOKIE_MAX_AGE });
    return res;
  };

  const asked = Date.now();
  if (launchOn(asked)) return answer({ status: "launch", endsIn: launchLeft(asked) });
  if (!sameOrigin(req)) return answer({ status: "off" });
  const stripe = getStripe();
  const svc = createServiceClient();
  if (!stripe || !svc || !checkoutAvailable()) return answer({ status: "off" });

  const started = offerWindow(req);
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
      const prices = await visitOfferPrices(stripe);
      return answer(prices ? { status: "claimed", now: Date.now(), until: claim.until, prices } : { status: "off" });
    }
  } catch {
    return answer({ status: "off" });
  }

  const held = started ? await windowSignedOut(svc, started) : "free";
  if (held === "unknown") return answer({ status: "off" }, started ?? undefined);
  if (held === "used") return answer({ status: "over" }, started ?? undefined);
  if (held !== "free") return answer((await visitOfferPrices(stripe)) ? { status: "taken", now: Date.now(), until: held.until } : { status: "off" }, started ?? undefined);
  if (started && !windowOpen(started.startMs, Date.now())) return answer({ status: "over" }, started);
  const prices = SIGNUPS_OPEN ? await visitOfferPrices(stripe) : null;
  if (!prices) return answer({ status: "off" });
  const now = Date.now();
  const win = started ?? newWindow(now);
  // No key to sign with: a clock that couldn't be kept isn't started.
  if (!offerCookieValue(win)) return answer({ status: "off" });
  return answer(windowOpen(win.startMs, now) ? { status: "open", now, endsAt: windowEnd(win.startMs), prices } : { status: "over" }, win);
}
