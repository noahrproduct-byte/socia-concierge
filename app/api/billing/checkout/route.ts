import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { getStripe, isBillingInterval, isPaidPlan, resolvePriceId } from "@/lib/stripe";
import { hasLiveSubscription, readBillingInfo, saveCustomerId } from "@/lib/billing";
import { PLANS, checkoutAvailable, onSale } from "@/lib/plans";
import { recordEvent } from "@/lib/planGuard";
import { supporterPromotionCode } from "@/lib/waitlist/discount";

export const runtime = "nodejs";

// Start a Stripe Checkout for a paid plan. Body: { plan, interval }.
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

  const body = (await req.json().catch(() => null)) as { plan?: unknown; interval?: unknown; from?: unknown } | null;
  // A plan chosen at the end of onboarding comes back to onboarding, which finishes setup and opens the dashboard.
  const fromOnboarding = body?.from === "onboarding";
  const plan = typeof body?.plan === "string" ? body.plan : "";
  const interval = typeof body?.interval === "string" ? body.interval : "month";
  if (!isPaidPlan(plan) || !isBillingInterval(interval)) {
    return NextResponse.json({ error: "Choose a paid plan and a billing period." }, { status: 400 });
  }
  if (!onSale(plan)) return NextResponse.json({ error: `The ${PLANS[plan].name} plan is not on sale yet.` }, { status: 503 });
  const price = await resolvePriceId(stripe, plan, interval).catch(() => null);
  if (!price) return NextResponse.json({ error: `The ${PLANS[plan].name} price is not configured yet.` }, { status: 503 });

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
  // One of the waitlist's first 100, after launch: their personal discount, applied for them
  // (Stripe takes either a set discount or a code box, not both).
  const supporterCode = await supporterPromotionCode(stripe, svc, user, customer);
  let session: Awaited<ReturnType<typeof stripe.checkout.sessions.create>>;
  try {
    session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer,
      client_reference_id: user.id,
      line_items: [{ price, quantity: 1 }],
      // No free trial (Noah, 2026-11-03): the full price, unless the person
      // enters a promotion code from SOCIA's videos at checkout. Codes, their
      // discount and their end date are set in the Stripe Dashboard.
      payment_method_collection: "always",
      subscription_data: {
        metadata: { user_id: user.id, plan, interval },
      },
      // Promotion codes work on monthly and yearly plans (Umar, 2026-11-21; monthly only
      // before, Noah 2026-11-17). A percent-off code comes off the whole first payment, so
      // on a yearly plan that is the year: limit a code in the Stripe Dashboard if it shouldn't.
      ...(supporterCode ? { discounts: [{ promotion_code: supporterCode }] } : { allow_promotion_codes: true }),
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
    // A supporter is never quietly charged full price instead: they hear why, and nothing is charged.
    if (supporterCode && !setup) return NextResponse.json({ error: "Your early supporter discount couldn't be applied, so nothing was charged. Write to us and we'll sort it out." }, { status: 502 });
    return NextResponse.json({ error: setup ? "Checkout isn't fully set up yet. Nothing was charged; try again soon." : "Stripe couldn't start the checkout. Nothing was charged; try again." }, { status: 502 });
  }
  if (!session.url) return NextResponse.json({ error: "Stripe did not return a checkout page. Try again." }, { status: 502 });

  recordEvent(supabase, user.id, "checkout_started", { plan, interval });
  return NextResponse.json({ url: session.url });
}
