// The first-visit offer's server side (rules in lib/visitOffer.ts): the signed
// cookie that starts a visitor's window, the Stripe coupon behind the offer
// with the amounts it leads to, and the claim an account holds. Server only.
//
// The coupon is made by Noah in the Stripe Dashboard: 50% off, repeating, 3
// months. Its id goes in VISIT_OFFER_COUPON_ID. Until Stripe confirms it is
// exactly that, and says what each plan costs with it, the offer is shown to
// nobody and everyone pays the standard price.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type Stripe from "stripe";
import type { SupabaseClient } from "@supabase/supabase-js";
import { OFFER_META, SIGNUP_GRACE_MS, claimUntil, couponProblems, firstFullPayment, halfPriceCents, halfPriceEnds, offerPageMayBeOpen, qualifies, standardCents, windowEnd, type Claim, type CouponFacts, type OfferPrices } from "./visitOffer";
import { launchOn, type PaidPlanId } from "./launch";
import { SALE_ORDER } from "./plans";
import { resolvePriceId } from "./stripe";
import type { ProductEventName } from "./events";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = SupabaseClient<any, any, any>;

/** In production the browser itself then refuses a copy set for another path, another host or without HTTPS. */
export const offerCookieName = (): string => (process.env.NODE_ENV === "production" ? "__Host-socia_offer" : "socia_offer");
/** 400 days, the longest a browser keeps a cookie. */
export const OFFER_COOKIE_MAX_AGE = 400 * 24 * 3600;

const CLAIMED: ProductEventName = "visit_offer_claimed";

// The same key as lib/studioClips/refToken.ts, with this offer's own message.
function key(): string | null {
  const k = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (k) return k;
  return process.env.NODE_ENV === "production" ? null : "socia-dev-export-key";
}
const sign = (k: string, startMs: number, id: string) => createHmac("sha256", k).update(`visit-offer:${startMs}:${id}`).digest("hex");

/** A visitor's window: when it started, and a random id so that one window is redeemed by one account. */
export type OfferWindow = { startMs: number; id: string };

export const newWindow = (startMs: number): OfferWindow => ({ startMs, id: randomBytes(16).toString("hex") });

/** The cookie's value for a window, or null when the server has no key. */
export function offerCookieValue(w: OfferWindow): string | null {
  const k = key();
  return k ? `v1.${w.startMs}.${w.id}.${sign(k, w.startMs, w.id)}` : null;
}

/** The window in a cookie's value, or null when it is missing or its signature is wrong. */
export function readOfferCookie(value: string | null | undefined): OfferWindow | null {
  const m = /^v1\.(\d{13})\.([0-9a-f]{32})\.([0-9a-f]{64})$/.exec(value ?? "");
  const k = key();
  if (!m || !k) return null;
  const startMs = Number(m[1]);
  return timingSafeEqual(Buffer.from(sign(k, startMs, m[2])), Buffer.from(m[3])) ? { startMs, id: m[2] } : null;
}

/**
 * This visitor's window, from every cookie of the offer's name in the request: the earliest valid start wins,
 * so a second cookie beside the first can't give more time.
 */
export function offerWindow(req: Request): OfferWindow | null {
  const name = `${offerCookieName()}=`;
  return (req.headers.get("cookie") ?? "").split(";").map((s) => s.trim()).filter((s) => s.startsWith(name))
    .map((s) => readOfferCookie(s.slice(name.length))).filter((w): w is OfferWindow => w !== null)
    .reduce<OfferWindow | null>((a, w) => (a && a.startMs <= w.startMs ? a : w), null);
}

/**
 * From SOCIA's own page: the browser's Sec-Fetch-Site must say so, else its Origin. A request from another
 * site arrives without the visitor's (SameSite=Lax) cookie, and would otherwise start their time again.
 */
export function sameOrigin(req: Request): boolean {
  const site = req.headers.get("sec-fetch-site");
  if (site) return site === "same-origin";
  const origin = req.headers.get("origin");
  if (!origin) return false;
  const own = [req.url, process.env.NEXT_PUBLIC_APP_URL].map((u) => { try { return new URL(u ?? "").origin; } catch { return null; } });
  return own.includes(origin);
}

export const visitCouponId = (): string | null => process.env.VISIT_OFFER_COUPON_ID?.trim() || null;

/** The coupon as Stripe has it. Throws when Stripe can't be asked or doesn't know the id. */
export async function readVisitCoupon(stripe: Stripe, id: string): Promise<CouponFacts> {
  const c = await stripe.coupons.retrieve(id, { expand: ["applies_to"] });
  return {
    valid: c.valid, percentOff: c.percent_off ?? null, amountOff: c.amount_off ?? null,
    duration: c.duration, durationMonths: c.duration_in_months ?? null,
    appliesTo: c.applies_to?.products ?? [], redeemBy: c.redeem_by ?? null, maxRedemptions: c.max_redemptions ?? null,
  };
}

/**
 * What each plan on sale costs a month with the coupon, in cents, from Stripe itself: how it rounds half of a
 * price ending in .99 is not documented. This is Stripe's invoice preview, a read: no customer, nothing created.
 * Throws when Stripe can't say, or says something that isn't half the standard price.
 */
export async function previewOfferPrices(stripe: Stripe, couponId: string): Promise<OfferPrices> {
  const plans = SALE_ORDER.filter((p): p is PaidPlanId => p !== "free");
  const cents = await Promise.all(plans.map(async (plan) => {
    const full = standardCents(plan);
    const price = await resolvePriceId(stripe, plan, "month", full);
    if (!price) throw new Error(`${plan} has no active standard price in Stripe`);
    const inv = await stripe.invoices.createPreview({ currency: "usd", discounts: [{ coupon: couponId }], subscription_details: { items: [{ price, quantity: 1 }] } });
    const off = (inv.total_discount_amounts ?? []).reduce((s, d) => s + d.amount, 0);
    const half = inv.subtotal - off;
    if (inv.currency !== "usd" || inv.subtotal !== full || !Number.isInteger(half) || Math.abs(half * 2 - full) > 2) throw new Error(`${plan} at ${full} cents previews as ${inv.subtotal} less ${off} ${inv.currency}`);
    return [plan, half] as const;
  }));
  return Object.fromEntries(cents);
}

// Every visit asks, so the answer is kept a few minutes; a failed read is asked again sooner.
let known: { id: string; prices: OfferPrices | null; until: number } | null = null;
let asking: { id: string; answer: Promise<OfferPrices | null> } | null = null;
const KEEP_MS = 5 * 60_000;
const RETRY_MS = 30_000;

async function askStripe(stripe: Stripe, id: string): Promise<OfferPrices | null> {
  let next: NonNullable<typeof known>;
  try {
    const problems = couponProblems(await readVisitCoupon(stripe, id));
    if (problems.length) console.error("[offer] VISIT_OFFER_COUPON_ID is not the first-visit offer:", problems.join("; "));
    next = { id, prices: problems.length ? null : await previewOfferPrices(stripe, id), until: Date.now() + KEEP_MS };
  } catch (e) {
    console.error("[offer] the first-visit coupon or its prices couldn't be read:", (e as Error)?.message ?? e);
    next = { id, prices: null, until: Date.now() + RETRY_MS };
  }
  known = next;
  return next.prices;
}

/** The offer's prices when checkout can really give it, or null: no offer for anyone. `fresh` asks Stripe now (checkout does). Never throws. */
export async function visitOfferPrices(stripe: Stripe | null, fresh = false): Promise<OfferPrices | null> {
  const id = visitCouponId();
  if (!stripe || !id) return null;
  if (fresh) return askStripe(stripe, id);
  if (known && known.id === id && Date.now() < known.until) return known.prices;
  // Visitors arriving together share one question.
  if (asking?.id !== id) asking = { id, answer: askStripe(stripe, id).finally(() => { asking = null; }) };
  return asking.answer;
}

/** Whether this person finished onboarding (lib/growthStore.ts sets completed_at). When it can't be read, the hour alone decides. */
async function finishedSignUp(svc: Supa, userId: string): Promise<boolean> {
  try {
    const { data, error } = await svc.from("onboarding_state").select("id").eq("user_id", userId).not("completed_at", "is", null).limit(1);
    return !error && Boolean(data?.length);
  } catch {
    return false;
  }
}

/** The account that holds a window's claim: the first one stored. null when nobody does. Throws when it can't be read. */
async function holderOf(svc: Supa, windowId: string): Promise<string | null> {
  const { data, error } = await svc.from("product_events").select("user_id").eq("name", CLAIMED).eq("props->>window", windowId).order("id", { ascending: true }).limit(1);
  if (error) throw new Error(error.message);
  return (data?.[0] as { user_id?: string } | undefined)?.user_id ?? null;
}

/**
 * The account's claim. It is stored when the account is created (claimAtSignUp), or else the first time the
 * server sees a qualifying account signed in with its cookie, and read back without the cookie after that, so
 * another browser or device works. One window is redeemed
 * by one account: the first claim stored for its id wins, also when two are stored at the same moment.
 * It ends an hour after the account was created (worked out from the account, never from what is stored)
 * or when sign-up is finished, whichever comes first: finished with a plan, checkout has nothing more to
 * give; finished on Free, the offer wasn't taken. Never throws.
 */
export async function claimFor(svc: Supa, user: { id: string; created_at?: string | null }, win: OfferWindow | null, now: number = Date.now()): Promise<Claim> {
  const until = claimUntil(user.created_at);
  if (until == null) return { state: "none" };
  const mine = win && qualifies(user.created_at, win.startMs) ? win : null;
  // An account older than an hour can't hold a live claim, so nothing is read for it.
  if (now >= until) return { state: mine ? "expired" : "none" };
  try {
    const { data, error } = await svc.from("product_events").select("props").eq("user_id", user.id).eq("name", CLAIMED).order("id", { ascending: true }).limit(1);
    if (error) throw new Error(error.message);
    const stored = (data?.[0] as { props?: { window?: unknown } | null } | undefined)?.props?.window;
    const id = typeof stored === "string" ? stored : mine?.id;
    if (!id) return { state: "none" };
    let holder = await holderOf(svc, id);
    if (!holder && mine) {
      const saved = await svc.from("product_events").insert({
        user_id: user.id, name: CLAIMED,
        props: { window: id, started_at: new Date(mine.startMs).toISOString(), until: new Date(until).toISOString() },
      });
      if (saved.error) throw new Error(saved.error.message);
      holder = await holderOf(svc, id);
    }
    if (holder !== user.id) return { state: "none" };
  } catch (e) {
    console.error("[offer] the claim couldn't be read or saved:", (e as Error)?.message ?? e);
    return { state: "unknown" };
  }
  return (await finishedSignUp(svc, user.id)) ? { state: "expired" } : { state: "claimed", until };
}

const ACCOUNT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * An account was just created in the browser that holds this window: store its claim now, before its email is
 * confirmed, since the link in that email may open in another browser. Nobody is signed in yet, so the id is
 * only what the browser says: it is used to look the account up, and the auth server's own creation time
 * decides, with claimFor's rules (one account per window, one window per account). For anything else, and for
 * the made-up id Supabase answers with when the address already has an account, nothing is stored and nothing
 * is said. Never throws.
 */
export async function claimAtSignUp(svc: Supa, win: OfferWindow | null, accountId: unknown, now: number = Date.now()): Promise<void> {
  if (!win || typeof accountId !== "string" || !ACCOUNT_ID.test(accountId)) return;
  // The page sends this as soon as the account exists: long after the window there is nothing to look up.
  if (now > windowEnd(win.startMs) + 2 * SIGNUP_GRACE_MS) return;
  try {
    const { data, error } = await svc.auth.admin.getUserById(accountId);
    if (error || !data?.user) return;
    await claimFor(svc, data.user, win, now);
  } catch (e) {
    console.error("[offer] the claim couldn't be stored at sign-up:", (e as Error)?.message ?? e);
  }
}

/**
 * Close a customer's open Checkout pages that carry the offer, so none is paid after another page was made or
 * the claim ended; `all` closes every open page. A page is known by its coupon, and by what checkout wrote on it
 * in case the coupon's id was changed since. Throws when Stripe can't: a page that won't close may have just been paid.
 */
export async function closeOfferPages(stripe: Stripe, customer: string, all = false): Promise<void> {
  const coupon = visitCouponId();
  const open = await stripe.checkout.sessions.list({ customer, status: "open", limit: 100 });
  for (const s of open.data) {
    const carries = Boolean(s.metadata?.[OFFER_META.key]) || (coupon !== null && (s.discounts ?? []).some((d) => (typeof d.coupon === "string" ? d.coupon : d.coupon?.id) === coupon));
    if (all || carries) await stripe.checkout.sessions.expire(s.id);
  }
}

/** Sign-up was finished, which ends the claim: this person's half-price Checkout pages close with it. Never throws. */
export async function closeOfferPagesAfterSignUp(stripe: Stripe | null, svc: Supa | null, user: { id: string; created_at?: string | null }, now: number = Date.now()): Promise<void> {
  if (!stripe || !svc || launchOn(now) || !offerPageMayBeOpen(user.created_at, now)) return;
  try {
    const { data, error } = await svc.from("profiles").select("stripe_customer_id").eq("user_id", user.id).maybeSingle();
    if (error) throw new Error(error.message);
    const customer = (data as { stripe_customer_id?: string | null } | null)?.stripe_customer_id;
    if (customer) await closeOfferPages(stripe, customer);
  } catch (e) {
    console.error("[offer] open half-price checkout pages couldn't be closed:", (e as Error)?.message ?? e);
  }
}

/**
 * The offer on a live subscription, from Stripe: the standard amount, the half amount and the day of the first
 * payment at the standard price, which a trial puts some days after the coupon's own end (null once the next payment is at the standard price). null: this subscription never had the offer.
 * unknown: it can't be told, so no amount is stated.
 */
export type OfferOnPlan = { fullCents: number; half: { cents: number; endsAt: string } | null } | "unknown" | null;

/**
 * For Settings: what a member who started with the offer pays. Stripe is asked only for someone who held a
 * claim. Never throws.
 */
export async function offerOnPlan(stripe: Stripe | null, svc: Supa | null, userId: string): Promise<OfferOnPlan> {
  if (!svc) return "unknown";
  try {
    const { data, error } = await svc.from("product_events").select("id").eq("user_id", userId).eq("name", CLAIMED).limit(1);
    if (error) throw new Error(error.message);
    if (!data?.length) return null;
    const { data: profile, error: unread } = await svc.from("profiles").select("stripe_subscription_id").eq("user_id", userId).maybeSingle();
    if (unread) throw new Error(unread.message);
    const id = (profile as { stripe_subscription_id?: string | null } | null)?.stripe_subscription_id;
    if (!id) return null;
    if (!stripe) return "unknown";
    const sub = await stripe.subscriptions.retrieve(id, { expand: ["discounts"] });
    if (!sub.metadata?.[OFFER_META.key]) return null;
    const item = sub.items.data[0];
    const full = item?.price.unit_amount;
    // Stripe's own end of the discount; once Stripe has dropped it, three months from the start.
    const discount = sub.discounts.map((d) => (typeof d === "string" ? null : d.end)).find((e): e is number => e != null) ?? null;
    const ends = discount ?? halfPriceEnds(sub);
    if (!full || !ends) return "unknown";
    // The next payment opens the next period: at half price only when that is before the coupon ends.
    if (item.current_period_end >= ends) return { fullCents: full, half: null };
    // Half price is due by the dates, but the discount isn't there (removed by hand): no amount is stated.
    const cents = discount == null ? null : halfPriceCents(sub, full);
    return cents == null ? "unknown" : { fullCents: full, half: { cents, endsAt: new Date(firstFullPayment(sub.billing_cycle_anchor ?? item.current_period_end, ends) * 1000).toISOString() } };
  } catch (e) {
    console.error("[offer] the plan's discount couldn't be read:", (e as Error)?.message ?? e);
    return "unknown";
  }
}
