import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { getStripe, isAdvertisedPrice, isBillingInterval, isPaidPlan, resolvePriceId } from "@/lib/stripe";
import { hasLiveSubscription, readBillingInfo, saveCustomerId } from "@/lib/billing";
import { PLANS, checkoutAvailable, onSale } from "@/lib/plans";
import { recordEvent } from "@/lib/planGuard";
import { supporterPromotionCode } from "@/lib/waitlist/discount";
import { checkoutExpiresAt, launchOn, priceNowCents } from "@/lib/launch";
import { YEARLY_ON_SALE, yearlyTotalCents } from "@/lib/yearly";
import { TRIAL_DAYS, trialEligible, trialOffered } from "@/lib/trial";
import { OFFER_META, OFFER_PERCENT_OFF, PAGES_LEFT_TEXT, offerAtCheckout, offerCheckoutExpiresAt, offerPageMayBeOpen, priceMoved, priceMovedText } from "@/lib/visitOffer";
import { claimFor, closeOfferPages, offerWindow, visitCouponId, visitOfferPrices } from "@/lib/visitOfferServer";

export const runtime = "nodejs";

const OFFER_REFUSED = `Your ${OFFER_PERCENT_OFF}% off couldn't be applied, so nothing was charged. Try again in a minute, or contact us and we'll sort it out.`;
const OFFER_UNCHECKED = "We couldn't check whether your account has the first-visit offer, so nothing was charged. Try again in a minute.";

// Start a Stripe Checkout for a paid plan. Body: { plan, interval, shownCents }.
// shownCents is the monthly amount the page showed for that plan. When checkout
// would charge another one, no session is made: 409 with code "price_changed" and
// the amount that applies now (half: with the first-visit offer), so the person
// chooses again (every caller sends it).
// Sold through Stripe Managed Payments: Stripe (via Link) is the merchant of
// record and handles sales tax, receipts, fraud and disputes. That requires a
// Managed Payments tax code on each Product in the Stripe Dashboard and rules
// out automatic_tax, tax_id_collection, payment_method_types, customer_update
// and invoice_creation on this session, none of which are used here.
// Returns { url } to send the browser to. Someone who already has a live
// subscription is sent to the Customer Portal instead (plan changes, including
// up/downgrades, happen there with Stripe's proration rules).
export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to choose a plan." }, { status: 401 });

  const stripe = getStripe();
  const svc = createServiceClient();
  if (!stripe || !svc || !checkoutAvailable()) {
    return NextResponse.json({ error: "Checkout is not available yet." }, { status: 503 });
  }

  const body = (await req.json().catch(() => null)) as { plan?: unknown; interval?: unknown; from?: unknown; shownCents?: unknown } | null;
  // A plan chosen at the end of onboarding comes back to onboarding, which finishes setup and opens the dashboard.
  const fromOnboarding = body?.from === "onboarding";
  const plan = typeof body?.plan === "string" ? body.plan : "";
  const interval = typeof body?.interval === "string" ? body.interval : "month";
  if (!isPaidPlan(plan) || !isBillingInterval(interval)) {
    return NextResponse.json({ error: "Choose a paid plan and a billing period." }, { status: 400 });
  }
  const said = body?.shownCents;
  if (said !== undefined && !(typeof said === "number" && Number.isInteger(said) && said > 0)) {
    return NextResponse.json({ error: "Reload the page and choose the plan again. Nothing was charged." }, { status: 400 });
  }
  const shown = said ?? null;
  if (!onSale(plan)) return NextResponse.json({ error: `The ${PLANS[plan].name} plan is not on sale yet.` }, { status: 503 });
  // Yearly plans are closed to new members (lib/yearly.ts YEARLY_ON_SALE); members on one change it in the Portal.
  if (interval === "year" && !YEARLY_ON_SALE) return NextResponse.json({ error: "Yearly plans aren't available right now. Choose monthly billing." }, { status: 400 });
  // The offers' clocks are read once: a request that straddles the launch offer's end is one or the other throughout.
  const now = Date.now();
  const offer = launchOn(now);
  // What the pricing page shows this moment (the launch price until the offer ends, lib/launch.ts), and nothing else.
  const want = interval === "month" ? priceNowCents(plan, now) : yearlyTotalCents(plan);
  const price = await resolvePriceId(stripe, plan, interval, interval === "month" ? want : null).catch(() => null);
  if (!price) {
    console.error("[billing] no active Stripe price at the advertised amount:", plan, interval, want);
    return NextResponse.json({ error: `The ${PLANS[plan].name} price is being updated. Nothing was charged; try again soon.` }, { status: 503 });
  }
  const charged = await stripe.prices.retrieve(price).catch(() => null);
  if (!isAdvertisedPrice(charged, want, interval)) {
    console.error("[billing] Stripe price doesn't match the advertised amount:", plan, interval, want, charged?.id ?? null, charged?.unit_amount ?? null);
    return NextResponse.json({ error: `The ${PLANS[plan].name} price is being updated. Nothing was charged; try again soon.` }, { status: 503 });
  }

  const origin = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || new URL(req.url).origin;
  const billing = await readBillingInfo(supabase, user.id);

  // Already paying: the Portal is where the plan changes.
  if (hasLiveSubscription(billing)) {
    const { data } = await svc.from("profiles").select("stripe_customer_id").eq("user_id", user.id).maybeSingle();
    const customer = (data as { stripe_customer_id?: string | null } | null)?.stripe_customer_id;
    if (!customer) return NextResponse.json({ error: "Your billing account could not be found. Contact us and we'll sort it out." }, { status: 409 });
    const portal = await stripe.billingPortal.sessions.create({ customer, return_url: `${origin}/settings#plan` });
    return NextResponse.json({ url: portal.url, portal: true });
  }

  // One Stripe customer per person, created on first checkout.
  let customer: string | null = null;
  {
    const { data } = await svc.from("profiles").select("stripe_customer_id").eq("user_id", user.id).maybeSingle();
    customer = (data as { stripe_customer_id?: string | null } | null)?.stripe_customer_id ?? null;
  }
  if (!customer) {
    const created = await stripe.customers.create({ email: user.email ?? undefined, metadata: { user_id: user.id } });
    customer = created.id;
    await saveCustomerId(svc, user.id, customer);
  }

  // Stripe is the truth, not the profile (a webhook may not have arrived yet):
  // a second checkout while one subscription is live goes to the Portal.
  const existing = await stripe.subscriptions.list({ customer, status: "all", limit: 10 }).catch(() => null);
  if (existing?.data.some((x) => ["active", "trialing", "past_due"].includes(x.status))) {
    const portal = await stripe.billingPortal.sessions.create({ customer, return_url: `${origin}/settings#plan` });
    return NextResponse.json({ url: portal.url, portal: true });
  }
  // The Growth trial (lib/trial.ts): a first subscription only, by the profile and by Stripe.
  const history = { hasSubscription: billing.hasSubscription, trialEnd: billing.trialEnd, stripeSubscriptions: existing ? existing.data.length : null };
  const trial = trialOffered(plan, interval) && trialEligible(history, true);
  // During the 50% launch offer no other discount is added on top (Noah, 2026-12-20): no code box,
  // and the waitlist's 25% (worth less than the launch price) waits until the offer ends.
  // The first-visit offer (lib/visitOffer.ts), once the launch offer is over: a live claim gets the coupon on
  // the standard price, at the amount Stripe gives now. With no coupon ready, everyone pays the standard price.
  const claim = offer || !visitCouponId() || interval !== "month" ? { state: "none" as const } : await claimFor(svc, user, offerWindow(req), now);
  const prices = claim.state === "claimed" ? await visitOfferPrices(stripe, true) : null;
  const visit = offerAtCheckout({
    interval, claim, shown, standard: want, now,
    // The trial's own history test; null when Stripe couldn't be asked.
    firstSubscription: !trialEligible(history) ? false : existing ? trialEligible(history, true) : null,
    offerCents: prices?.[plan] ?? null,
  });
  if (visit.use === "refuse") {
    console.error("[billing] first-visit offer couldn't be checked:", visit.why);
    return NextResponse.json({ error: OFFER_UNCHECKED }, { status: 503 });
  }
  // The amount on the page is the amount charged, in both periods, or nothing is.
  const monthly = visit.use === "offer" ? visit.cents : interval === "month" ? want : Math.round(want / 12);
  if (priceMoved(shown, monthly)) {
    return NextResponse.json({ error: priceMovedText(PLANS[plan].name, monthly, visit.use === "offer" ? want : null), code: "price_changed", plan, cents: monthly, half: visit.use === "offer" }, { status: 409 });
  }
  const visitCoupon = visit.use === "offer" ? visitCouponId() : null;
  // This start is stored before a page with the coupon is made, and who has the offer is worked out again after:
  // of two accounts made in one visitor's five minutes, one gets the coupon. The other is told the price it pays.
  if (visitCoupon) {
    const still = await claimFor(svc, user, offerWindow(req), now, true);
    if (still.state === "unknown") return NextResponse.json({ error: OFFER_UNCHECKED }, { status: 503 });
    if (still.state !== "claimed") return NextResponse.json({ error: priceMovedText(PLANS[plan].name, want, null), code: "price_changed", plan, cents: want, half: false }, { status: 409 });
  }
  // One discounted page at a time: before a page with the offer, this person's other open Checkout pages stop
  // taking payment; before any other page, the ones with the offer do. Only a new account can have one open.
  if (!offer && (visitCoupon || offerPageMayBeOpen(user.created_at, now))) {
    const pages = await closeOfferPages(stripe, customer, visitCoupon !== null);
    if (pages !== "closed") return NextResponse.json({ error: PAGES_LEFT_TEXT[pages] }, { status: 503 });
  }
  const closesAt = visit.use === "offer" ? offerCheckoutExpiresAt(Date.now()) : checkoutExpiresAt(now);
  // One of the waitlist's first 100, after launch: their personal discount, applied for them
  // (Stripe takes either a set discount or a code box, not both).
  // The first-visit offer wins: it is what the screen promised, and their code stays unused for later.
  const supporterCode = offer || visitCoupon ? null : await supporterPromotionCode(stripe, svc, user, customer);
  let session: Awaited<ReturnType<typeof stripe.checkout.sessions.create>>;
  try {
    session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer,
      client_reference_id: user.id,
      line_items: [{ price, quantity: 1 }],
      // The card is always collected, trial or not (Noah, 2026-12-22): a Growth trial
      // bills the price on the pricing page after day 3 unless it is cancelled first.
      // After the launch offer a person may enter a promotion code from SOCIA's
      // videos at checkout; codes, their discount and their end date are set in Stripe.
      payment_method_collection: "always",
      // A page opened with an offer stops taking payment when that offer ends (lib/launch.ts, lib/visitOffer.ts).
      ...(closesAt ? { expires_at: closesAt } : {}),
      // Written on the page too, so it can be found and closed (lib/visitOfferServer.ts closeOfferPages).
      ...(visitCoupon ? { metadata: { [OFFER_META.key]: OFFER_META.value } } : {}),
      subscription_data: {
        metadata: { user_id: user.id, plan, interval, ...(offer && interval === "month" ? { launch_offer: "2026-12" } : {}), ...(visit.use === "offer" ? { [OFFER_META.key]: OFFER_META.value, [OFFER_META.cents]: String(visit.cents) } : {}), ...(trial ? { trial: `${TRIAL_DAYS}d` } : {}) },
        ...(trial ? { trial_period_days: TRIAL_DAYS } : {}),
      },
      // Promotion codes work on monthly and yearly plans (Umar, 2026-11-21; monthly only
      // before, Noah 2026-11-17). A percent-off code comes off the whole first payment, so
      // on a yearly plan that is the year: limit a code in the Stripe Dashboard if it shouldn't.
      ...(visitCoupon ? { discounts: [{ coupon: visitCoupon }] } : supporterCode ? { discounts: [{ promotion_code: supporterCode }] } : offer ? {} : { allow_promotion_codes: true }),
      managed_payments: { enabled: true },
      success_url: fromOnboarding
        ? `${origin}/onboarding?billing=success&session_id={CHECKOUT_SESSION_ID}`
        : `${origin}/settings?billing=success&session_id={CHECKOUT_SESSION_ID}#plan`,
      cancel_url: fromOnboarding ? `${origin}/onboarding?billing=cancelled` : `${origin}/pricing?billing=cancelled&plan=${plan}`,
    });
  } catch (e) {
    // Stripe's own words (no secret in them) go to the logs; the person gets a plain sentence.
    const err = e as { type?: string; code?: string; message?: string };
    console.error("[billing] checkout session failed:", err.type ?? "", err.code ?? "", err.message ?? e);
    const setup = /tax code|tax_code|managed payments|terms/i.test(err.message ?? "");
    if (visitCoupon && !setup) return NextResponse.json({ error: OFFER_REFUSED }, { status: 502 });
    // A supporter is never quietly charged full price instead: they hear why, and nothing is charged.
    if (supporterCode && !setup) return NextResponse.json({ error: "Your early supporter discount couldn't be applied, so nothing was charged. Write to us and we'll sort it out." }, { status: 502 });
    return NextResponse.json({ error: setup ? "Checkout isn't fully set up yet. Nothing was charged; try again soon." : "Stripe couldn't start the checkout. Nothing was charged; try again." }, { status: 502 });
  }
  if (!session.url) return NextResponse.json({ error: "Stripe did not return a checkout page. Try again." }, { status: 502 });

  recordEvent(supabase, user.id, "checkout_started", { plan, interval, trial, ...(visitCoupon ? { visit_offer: true } : {}) });
  return NextResponse.json({ url: session.url, trial });
}
