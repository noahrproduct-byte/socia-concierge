// Is SOCIA's Stripe set up so a person can actually pay? The rules here take
// plain facts read from Stripe (lib/billingCheckLoad.ts) and say, line by
// line, what is right and what to fix. Nothing secret is read or returned:
// the key's mode comes from its prefix, and ids are Stripe object ids. Pure.

import { PLANS, type PlanId } from "./plans";
import { YEARLY_ON_SALE, yearlyTotalCents } from "./yearly";
import { LAUNCH_END_TEXT, STANDARD_FROM_TEXT, STANDARD_PRICE, launchOn, priceNowCents } from "./launch";
import { OFFER_MONTHS, OFFER_PERCENT_OFF, centsText, couponProblems, type CouponFacts, type OfferPrices } from "./visitOffer";

export type CheckState = "ok" | "fix" | "info";
export type CheckLine = { id: string; state: CheckState; label: string; detail: string };

export type PriceFacts = {
  plan: Exclude<PlanId, "free">;
  /** what the environment holds: a price, a product, or nothing */
  configured: "price" | "product" | "missing";
  /** the price checkout would charge; null when none was found (monthly: the product's active price at the advertised amount) */
  price: { id: string; active: boolean; currency: string; unitAmount: number | null; interval: string | null; taxBehavior: string | null } | null;
  /** monthly, while the launch offer runs: the product's active standard price, which checkout charges once the offer ends; null when there is none */
  standard?: { id: string; active: boolean; currency: string; unitAmount: number | null; interval: string | null; taxBehavior: string | null } | null;
  product: { id: string; name: string; active: boolean; taxCode: string | null } | null;
  /** a Stripe error reading it, in Stripe's own words */
  error: string | null;
};

export type BillingFacts = {
  keyMode: "test" | "live" | "missing";
  checkoutSwitch: boolean;
  webhookSecretSet: boolean;
  appUrl: string;
  prices: PriceFacts[];
  /** The yearly prices (STRIPE_PRICE_<PLAN>_ANNUAL); absent or empty before yearly plans are set up. */
  yearly?: PriceFacts[];
  webhooks: { url: string; status: string; events: string[] }[] | null;
  portal: { active: boolean; isDefault: boolean; updateEnabled: boolean; productIds: string[]; /** the prices plan switching offers, by product (empty = Stripe lists none) */ productPrices?: Record<string, string[]>; /** which of those are launch prices, read once the launch offer is over; null when they couldn't be read */ launchPriceIds?: string[] | null; updateProration: string | null; cancelEnabled: boolean; cancelMode: string | null; cardUpdate: boolean } | null;
  /** Active promotion codes (what people type at checkout) and their coupon; null when they couldn't be read. */
  promos?: PromoFacts[] | null;
  /** The first-visit offer's coupon (VISIT_OFFER_COUPON_ID) and what Stripe says each plan costs with it: null when the variable isn't set; absent when it wasn't read. */
  visitCoupon?: { coupon: CouponFacts | null; error: string | null; prices?: OfferPrices | null; pricesError?: string | null } | null;
  /** errors reading the webhook or portal lists */
  errors: string[];
};

export type PromoFacts = {
  code: string;
  percentOff: number | null;
  amountOff: number | null;
  duration: string;
  durationMonths: number | null;
  /** the code's own end, else the coupon's (unix seconds) */
  expiresAt: number | null;
  /** the code's own cap, else the coupon's */
  maxRedemptions: number | null;
  timesRedeemed: number;
  firstTimeOnly: boolean;
  couponValid: boolean;
  /** products the coupon is limited to; empty = every product */
  appliesTo: string[];
};

export const WEBHOOK_EVENTS = ["checkout.session.completed", "customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted"];
/** Stripe Managed Payments needs a tax code on each product; this is SaaS for business use. */
export const SAAS_TAX_CODE = "txcd_10103001";

const usd = (cents: number) => `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;

export function assessBilling(f: BillingFacts, now: number = Date.now()): CheckLine[] {
  const out: CheckLine[] = [];
  const line = (id: string, state: CheckState, label: string, detail: string) => out.push({ id, state, label, detail });

  line("key", f.keyMode === "missing" ? "fix" : "info", "Stripe key",
    f.keyMode === "missing" ? "STRIPE_SECRET_KEY is not set in Vercel." : f.keyMode === "test" ? "Test mode (sandbox): payments use test cards; no real money moves." : "Live mode: real cards are charged.");
  line("switch", f.checkoutSwitch ? "ok" : "fix", "Checkout switched on",
    f.checkoutSwitch ? "STRIPE_CHECKOUT_ENABLED is true." : "Add STRIPE_CHECKOUT_ENABLED = true in Vercel (Production), then redeploy. Until then the plan buttons say Contact us.");
  line("whsecret", f.webhookSecretSet ? "ok" : "fix", "Webhook signing secret",
    f.webhookSecretSet ? "STRIPE_WEBHOOK_SECRET is set." : "Add STRIPE_WEBHOOK_SECRET (the endpoint's signing secret) in Vercel.");

  for (const p of f.prices) {
    const name = PLANS[p.plan].name;
    // What the pricing page shows at this moment: the launch price until the offer ends (lib/launch.ts).
    const want = priceNowCents(p.plan, now);
    const id = `price-${p.plan}`;
    if (p.configured === "missing") { line(id, "fix", `${name} price`, `No STRIPE_PRICE_${p.plan.toUpperCase()} in Vercel.`); continue; }
    if (p.error) { line(id, "fix", `${name} price`, `Stripe said: ${p.error}`); continue; }
    // A price id in Vercel is used only at exactly the advertised amount (lib/stripe.ts resolvePriceId): the fix is the product id.
    const productIdAdvice = (cents: number) => `Put the ${name} product id (prod_...) in STRIPE_PRICE_${p.plan.toUpperCase()} in Vercel instead of a price id and redeploy, and make sure that product has an active ${usd(cents)} monthly USD price with "Include tax in price" set to No.`;
    if (!p.price) { line(id, "fix", `${name} price`, p.configured === "price" ? `STRIPE_PRICE_${p.plan.toUpperCase()} holds a price id that isn't exactly the advertised price (active, monthly, USD, ${usd(want)}, tax not included), so checkout won't open for ${name}. ${productIdAdvice(want)}` : `The product has no active ${usd(want)} monthly USD price with tax not included, so checkout won't open for ${name}. Add one in Stripe with "Include tax in price" set to No.`); continue; }
    const problems: string[] = [];
    if (!p.price.active) problems.push("the price is archived");
    if (p.price.interval !== "month") problems.push(`it bills every ${p.price.interval ?? "one time"}, not monthly`);
    if (p.price.currency !== "usd") problems.push(`it is in ${p.price.currency.toUpperCase()}, not USD`);
    if (p.price.unitAmount !== want) problems.push(`it charges ${p.price.unitAmount == null ? "a custom amount" : usd(p.price.unitAmount)}, but SOCIA's pricing page says ${usd(want)}`);
    if (p.product && !p.product.active) problems.push("the product is archived");
    line(id, problems.length ? "fix" : "ok", `${name} price`, problems.length ? `Fix in Stripe: ${problems.join("; ")}.` : `${usd(want)} a month (${p.price.id}).`);
    // Prices are shown before tax (pricing page): each price must add tax on top at checkout.
    const behavior = p.price.taxBehavior;
    line(`taxmode-${p.plan}`, behavior === "exclusive" ? "ok" : "fix", `${name} price excludes tax`,
      behavior === "exclusive" ? `Tax is added on top at checkout, so customers pay ${usd(want)} plus any sales tax.`
        : behavior === "inclusive" ? `This price includes tax, but the pricing page says ${usd(want)} before tax. Stripe can't change that on an existing price: add a new ${usd(want)} monthly price with "Include tax in price" set to No, make it the product's default, then archive the old one.`
        : `This price doesn't say whether tax is included. In Stripe, open the price and set "Include tax in price" to No (it can be set once).`);
    if (launchOn(now)) {
      // The standard price must already be on the product, so new members pay it the moment the offer ends.
      const std = Math.round(STANDARD_PRICE[p.plan] * 100);
      const s = p.standard ?? null;
      const ok = s && s.active && s.interval === "month" && s.currency === "usd" && s.unitAmount === std && s.taxBehavior === "exclusive";
      line(`standard-${p.plan}`, ok ? "ok" : "fix", `${name} standard price`,
        ok ? `${usd(std)} a month (${s!.id}), charged to new members from ${STANDARD_FROM_TEXT}.`
          : p.configured === "price" ? `STRIPE_PRICE_${p.plan.toUpperCase()} holds a price id, so after ${LAUNCH_END_TEXT} checkout for ${name} stops. ${productIdAdvice(std)} Keep the ${usd(want)} price active: launch members stay on it.`
          : `Add a ${usd(std)} monthly price to the ${name} product in Stripe now, with "Include tax in price" set to No. Without it, checkout for ${name} stops after ${LAUNCH_END_TEXT}. Keep the ${usd(want)} price active: launch members stay on it.`);
    }
    const tax = p.product?.taxCode ?? null;
    line(`tax-${p.plan}`, tax ? "ok" : "fix", `${name} tax code`,
      tax ? `Product tax code ${tax}${tax === SAAS_TAX_CODE ? " (SaaS, business use)" : ""}.` : `Managed Payments needs a tax code on the product. Set ${SAAS_TAX_CODE} (Software as a service, business use) on "${p.product?.name ?? name}".`);
  }

  // Yearly plans (lib/yearly.ts): shown on the pricing page only once all four are set, at the amounts the page states.
  const yearly = f.yearly ?? [];
  if (!YEARLY_ON_SALE) line("yearly-sale", "info", "Yearly plans for new members", "Closed (lib/yearly.ts YEARLY_ON_SALE): new members pay monthly. Members already on a yearly plan keep it and its price.");
  if (!yearly.length || yearly.every((p) => p.configured === "missing")) {
    line("yearly", "info", "Yearly plans", "Not on sale: no STRIPE_PRICE_<PLAN>_ANNUAL in Vercel, so the pricing page shows monthly prices only.");
  } else {
    for (const p of yearly) {
      const name = PLANS[p.plan].name;
      const want = yearlyTotalCents(p.plan);
      const id = `yearly-${p.plan}`;
      if (p.configured === "missing") { line(id, "fix", `${name} yearly price`, `No STRIPE_PRICE_${p.plan.toUpperCase()}_ANNUAL in Vercel. Until all four are set the yearly switch stays hidden.`); continue; }
      if (p.error) { line(id, "fix", `${name} yearly price`, `Stripe said: ${p.error}`); continue; }
      if (!p.price) { line(id, "fix", `${name} yearly price`, "The variable doesn't lead to an active yearly price."); continue; }
      const problems: string[] = [];
      if (!p.price.active) problems.push("the price is archived");
      if (p.price.interval !== "year") problems.push(`it bills every ${p.price.interval ?? "one time"}, not yearly`);
      if (p.price.currency !== "usd") problems.push(`it is in ${p.price.currency.toUpperCase()}, not USD`);
      if (p.price.unitAmount !== want) problems.push(`it charges ${p.price.unitAmount == null ? "a custom amount" : usd(p.price.unitAmount)}, but the pricing page says ${usd(want)} a year`);
      if (p.price.taxBehavior !== "exclusive") problems.push('"Include tax in price" must be No');
      line(id, problems.length ? "fix" : "ok", `${name} yearly price`, problems.length ? `Fix in Stripe: ${problems.join("; ")}.` : `${usd(want)} a year (${p.price.id}).`);
    }
  }

  const target = `${f.appUrl.replace(/\/$/, "")}/api/stripe/webhook`;
  if (f.webhooks == null) line("webhook", "fix", "Webhook endpoint", "SOCIA couldn't list the webhook endpoints with this key.");
  else {
    const ep = f.webhooks.find((w) => w.url.replace(/\/$/, "") === target);
    if (!ep) line("webhook", "fix", "Webhook endpoint", `No endpoint for ${target}. Add one in Stripe (Developers, Webhooks) in the same mode as the key.`);
    else {
      const missing = ep.events.includes("*") ? [] : WEBHOOK_EVENTS.filter((e) => !ep.events.includes(e));
      const problems = [ep.status !== "enabled" ? `it is ${ep.status}` : null, missing.length ? `it doesn't send ${missing.join(", ")}` : null].filter(Boolean);
      line("webhook", problems.length ? "fix" : "ok", "Webhook endpoint", problems.length ? `Fix the endpoint for ${target}: ${problems.join("; ")}.` : `${target} receives all four events.`);
    }
  }

  if (!f.portal) line("portal", "fix", "Customer Portal", "No active default Customer Portal configuration. Set it up in Stripe (Settings, Billing, Customer portal), or Manage billing won't open.");
  else {
    const sold = f.prices.map((p) => p.product?.id).filter((x): x is string => Boolean(x));
    const notSwitchable = sold.filter((id) => !f.portal!.productIds.includes(id));
    const problems = [
      !f.portal.updateEnabled ? "switching plans is off" : notSwitchable.length ? `${notSwitchable.length} of the plan products can't be switched to` : null,
      !f.portal.cancelEnabled ? "cancelling is off" : f.portal.cancelMode !== "at_period_end" ? "cancelling ends the plan at once instead of at the period end" : null,
      !f.portal.cardUpdate ? "updating the card is off" : null,
    ].filter(Boolean);
    // Switching plans moves a subscription to the price the portal lists for the new plan: that has to be the one new members pay.
    const listed = f.portal.productPrices;
    if (f.portal.updateEnabled && listed) {
      const wrong = f.prices.filter((p) => p.product && p.price && f.portal!.productIds.includes(p.product.id) && !(listed[p.product.id] ?? []).includes(p.price.id));
      if (wrong.length) problems.push(`plan switching doesn't offer ${wrong.map((p) => `${PLANS[p.plan].name} at ${usd(priceNowCents(p.plan, now))}`).join(", ")}; in the portal settings, set each plan's price to that one`);
    }
    // After the offer a plan change takes that day's price (Noah, option A): the launch prices come out of plan switching.
    // One left there is a wrong price, not a note: a member with the first-visit coupon could switch to it and pay half of half.
    const extra = !launchOn(now) && f.portal.updateEnabled && listed ? f.prices.filter((p) => p.product && (listed[p.product.id] ?? []).length > 1) : [];
    const left = !launchOn(now) && f.portal.updateEnabled && listed && f.portal.launchPriceIds ? f.prices.filter((p) => p.product && (listed[p.product.id] ?? []).some((id) => f.portal!.launchPriceIds!.includes(id))) : [];
    const names = (ps: PriceFacts[]) => ps.map((p) => PLANS[p.plan].name).join(", ");
    const why = `After ${LAUNCH_END_TEXT} a member who changes plan pays the standard price (the launch offer's terms), and a member with the first-visit coupon could switch to a launch price and pay half of half.`;
    if (left.length) line("portal-extra", "fix", "Launch prices left in plan switching", `Remove the launch price of ${names(left)} from the portal's plan switching. ${why} Keep the prices themselves active: launch members stay on them.`);
    else if (extra.length && !f.portal.launchPriceIds) line("portal-extra", "fix", "Plan switching offers more than one price", `Plan switching lists more than one price for ${names(extra)}, and SOCIA couldn't read which they are. If a launch price is among them, remove it. ${why}`);
    else if (extra.length) line("portal-extra", "info", "Plan switching offers more than one price", `Plan switching lists more than one price for ${names(extra)}. None of them is a launch price.`);
    line("portal", problems.length ? "fix" : "ok", "Customer Portal", problems.length ? `Fix in Stripe: ${problems.join("; ")}.` : "Switch plans, update the card and cancel at period end are all on.");
    // Stripe can't switch the portal's prices by date: on the offer's last day this has to be done by hand.
    if (launchOn(now) && f.portal.updateEnabled) line("portal-switch", "info", "Plan switching after the offer", `On ${STANDARD_FROM_TEXT}, set each plan's price in the portal's plan switching to the standard price (${(["starter", "growth", "pro", "scale"] as const).map((p) => `${PLANS[p].name} ${usd(Math.round(STANDARD_PRICE[p] * 100))}`).join(", ")}). and remove the launch prices from it. Until then this check asks for the launch prices.`);
    if (f.portal.updateEnabled && f.portal.updateProration && f.portal.updateProration !== "none") {
      line("proration", "info", "Plan switch proration", `Set to "${f.portal.updateProration}". Managed Payments can't bill one-off proration invoices; if a switch fails, set proration to none.`);
    }
  }
  if (f.promos !== undefined) {
    if (f.promos == null) line("promos", "info", "Promo codes", "SOCIA couldn't list the promotion codes with this key.");
    else if (!f.promos.length) line("promos", "info", "Promo codes", "No active promotion code. Customers pay the price on the pricing page.");
    const sold = f.prices.map((p) => p.product?.id).filter((x): x is string => Boolean(x));
    if (launchOn(now) && f.promos?.length) line("promos-offer", "info", "Promo codes during the launch offer", `Checkout takes no promo code and adds no waitlist discount until ${STANDARD_FROM_TEXT}: the launch price is the discount. The codes below work again after that.`);
    for (const pc of f.promos ?? []) {
      const off = pc.percentOff != null ? `${pc.percentOff}% off` : pc.amountOff != null ? `${usd(pc.amountOff)} off` : "a discount";
      const how = pc.duration === "once" ? "the first month" : pc.duration === "forever" ? "every month, forever" : `${pc.durationMonths ?? "?"} months`;
      const until = pc.expiresAt ? `, until ${new Date(pc.expiresAt * 1000).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Chicago", timeZoneName: "short" })}` : ", with no end date";
      const cap = pc.maxRedemptions != null ? `, ${pc.timesRedeemed} of ${pc.maxRedemptions} used` : `, used ${pc.timesRedeemed} times`;
      const problems = [
        !pc.couponValid ? "its coupon is no longer valid" : null,
        pc.maxRedemptions === 1 ? "it can be used only once in total, by one customer" : null,
        pc.appliesTo.length && sold.some((id) => !pc.appliesTo.includes(id)) ? "its coupon doesn't apply to every plan" : null,
      ].filter(Boolean);
      line(`promo-${pc.code.toLowerCase()}`, problems.length ? "fix" : "ok", `Promo code ${pc.code}`,
        `${off} ${how}${until}${cap}${pc.firstTimeOnly ? ", new customers only" : ""}.${problems.length ? ` Fix: ${problems.join("; ")}.` : ""}`);
    }
  }
  if (f.visitCoupon !== undefined) {
    const label = "First-visit offer coupon";
    const want = `${OFFER_PERCENT_OFF}% off, repeating, ${OFFER_MONTHS} months`;
    const starts = launchOn(now) ? ` The offer starts ${STANDARD_FROM_TEXT}, when the launch offer ends.` : "";
    const c = f.visitCoupon?.coupon;
    if (f.visitCoupon == null) line("visit-offer", "info", label, `Off: no VISIT_OFFER_COUPON_ID in Vercel, so nobody is shown the offer and everyone pays the ${launchOn(now) ? "launch price now and the standard price after it" : "standard price"}. To turn it on, put the id of a coupon that is ${want} there and redeploy.${starts}`);
    else if (!c) line("visit-offer", "fix", label, `Stripe said: ${f.visitCoupon.error ?? "the coupon couldn't be read"}. Until VISIT_OFFER_COUPON_ID leads to a coupon in the same mode as the key, nobody is shown the offer.${starts}`);
    else {
      const problems = couponProblems(c);
      const prices = f.visitCoupon.prices;
      const limits = [
        c.redeemBy ? `it stops on ${new Date(c.redeemBy * 1000).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" })}` : null,
        c.maxRedemptions != null ? `it can be used ${c.maxRedemptions} times in total` : null,
      ].filter(Boolean);
      if (problems.length) line("visit-offer", "fix", label, `Nobody is shown the offer: ${problems.join("; ")}. Make a coupon that is ${want}, for every product, and put its id in VISIT_OFFER_COUPON_ID.${starts}`);
      else if (!prices) line("visit-offer", "fix", label, `The coupon is right, but Stripe's preview didn't give the price of each plan with it, so nobody is shown the offer: ${f.visitCoupon.pricesError ?? "no answer"}.${starts}`);
      else line("visit-offer", "ok", label, `${want}, on every plan's standard monthly price. Stripe charges ${(["starter", "growth", "pro", "scale"] as const).filter((p) => prices[p] != null).map((p) => `${PLANS[p].name} ${centsText(prices[p]!)}`).join(", ")} with it.${limits.length ? ` Note: ${limits.join(" and ")}; the offer goes away then.` : ""}${starts}`);
    }
  }
  for (const e of f.errors) line(`err-${out.length}`, "fix", "Stripe error", e);
  return out;
}

export const readyToSell = (lines: CheckLine[]): boolean => lines.every((l) => l.state !== "fix");
