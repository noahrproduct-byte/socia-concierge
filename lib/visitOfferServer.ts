// The first-visit offer's server side (rules in lib/visitOffer.ts): the signed
// cookie that starts a visitor's window, the Stripe coupon behind the offer,
// and the claim an account holds. Server only.
//
// The coupon is made by Noah in the Stripe Dashboard: 50% off, repeating, 3
// months. Its id goes in VISIT_OFFER_COUPON_ID. Until Stripe confirms it is
// exactly that, the offer is shown to nobody.
import { createHmac, timingSafeEqual } from "node:crypto";
import type Stripe from "stripe";
import type { SupabaseClient } from "@supabase/supabase-js";
import { claimUntil, couponProblems, qualifies, type Claim, type CouponFacts } from "./visitOffer";
import type { ProductEventName } from "./events";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = SupabaseClient<any, any, any>;

export const OFFER_COOKIE = "socia_offer";
/** 400 days, the longest a browser keeps a cookie. */
export const OFFER_COOKIE_MAX_AGE = 400 * 24 * 3600;

const CLAIMED: ProductEventName = "visit_offer_claimed";

// The same key as lib/studioClips/refToken.ts, with this offer's own message.
function key(): string | null {
  const k = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (k) return k;
  return process.env.NODE_ENV === "production" ? null : "socia-dev-export-key";
}
const sign = (k: string, startMs: number) => createHmac("sha256", k).update(`visit-offer:${startMs}`).digest("hex");

/** The cookie's value for a window that started at `startMs`, or null when the server has no key. */
export function offerCookieValue(startMs: number): string | null {
  const k = key();
  return k ? `v1.${startMs}.${sign(k, startMs)}` : null;
}

/** When this visitor's window started, or null when the cookie is missing or its signature is wrong. */
export function readOfferCookie(value: string | null | undefined): number | null {
  const m = /^v1\.(\d{13})\.([0-9a-f]{64})$/.exec(value ?? "");
  const k = key();
  if (!m || !k) return null;
  const startMs = Number(m[1]);
  return timingSafeEqual(Buffer.from(sign(k, startMs)), Buffer.from(m[2])) ? startMs : null;
}

/** The window's start from a request's cookies. */
export function offerStart(req: Request): number | null {
  const pair = (req.headers.get("cookie") ?? "").split(";").map((s) => s.trim()).find((s) => s.startsWith(`${OFFER_COOKIE}=`));
  return readOfferCookie(pair?.slice(OFFER_COOKIE.length + 1));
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

// Every visit asks, so the answer is kept a few minutes; a failed read is asked again sooner.
let known: { id: string; ok: boolean; until: number } | null = null;
const KEEP_MS = 5 * 60_000;
const RETRY_MS = 30_000;

/** Whether checkout can really give the offer. `fresh` asks Stripe now (checkout does). Never throws. */
export async function visitCouponReady(stripe: Stripe | null, fresh = false): Promise<boolean> {
  const id = visitCouponId();
  if (!stripe || !id) return false;
  if (!fresh && known && known.id === id && Date.now() < known.until) return known.ok;
  let next: { id: string; ok: boolean; until: number };
  try {
    const problems = couponProblems(await readVisitCoupon(stripe, id));
    if (problems.length) console.error("[offer] VISIT_OFFER_COUPON_ID is not the first-visit offer:", problems.join("; "));
    next = { id, ok: problems.length === 0, until: Date.now() + KEEP_MS };
  } catch (e) {
    console.error("[offer] the first-visit coupon couldn't be read:", (e as Error)?.message ?? e);
    next = { id, ok: false, until: Date.now() + RETRY_MS };
  }
  known = next;
  return next.ok;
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

/**
 * The account's claim. It is stored the first time the server sees a qualifying account with its
 * cookie, and read back without the cookie after that, so a second device works. It ends an hour after
 * the account was created (worked out from the account, never from what is stored) or when sign-up is
 * finished, whichever comes first: finished with a plan, checkout has nothing more to give; finished on
 * Free, the offer wasn't taken. Never throws.
 */
export async function claimFor(svc: Supa, user: { id: string; created_at?: string | null }, startMs: number | null, now: number = Date.now()): Promise<Claim> {
  const until = claimUntil(user.created_at);
  if (until == null) return { state: "none" };
  const byCookie = startMs != null && qualifies(user.created_at, startMs);
  // An account older than an hour can't hold a live claim, so nothing is read for it.
  if (now >= until) return { state: byCookie ? "expired" : "none" };
  try {
    const { data, error } = await svc.from("product_events").select("id").eq("user_id", user.id).eq("name", CLAIMED).limit(1);
    if (error) throw new Error(error.message);
    if (!data?.length) {
      if (!byCookie) return { state: "none" };
      const saved = await svc.from("product_events").insert({
        user_id: user.id, name: CLAIMED,
        props: { started_at: new Date(startMs).toISOString(), until: new Date(until).toISOString() },
      });
      if (saved.error) console.error("[offer] the claim couldn't be saved:", saved.error.message);
    }
  } catch (e) {
    console.error("[offer] the claim couldn't be read:", (e as Error)?.message ?? e);
    if (!byCookie) return { state: "unknown" };
  }
  return (await finishedSignUp(svc, user.id)) ? { state: "expired" } : { state: "claimed", until };
}

/** The offer on a live subscription: when the half price ends (ISO), none, or unknown when Stripe couldn't say. */
export type OfferOnPlan = { endsAt: string } | "unknown" | null;

/**
 * For Settings: whether this person's subscription is still at half price. Stripe is asked only for
 * someone who held a claim. Never throws.
 */
export async function offerOnPlan(stripe: Stripe | null, svc: Supa | null, userId: string, now: number = Date.now()): Promise<OfferOnPlan> {
  if (!svc) return null;
  try {
    const { data, error } = await svc.from("product_events").select("id").eq("user_id", userId).eq("name", CLAIMED).limit(1);
    if (error || !data?.length) return null;
    const { data: profile } = await svc.from("profiles").select("stripe_subscription_id").eq("user_id", userId).maybeSingle();
    const id = (profile as { stripe_subscription_id?: string | null } | null)?.stripe_subscription_id;
    if (!id) return null;
    if (!stripe) return "unknown";
    const sub = await stripe.subscriptions.retrieve(id, { expand: ["discounts"] });
    if (!sub.metadata?.visit_offer) return null;
    const ends = sub.discounts.map((d) => (typeof d === "string" ? null : d.end)).filter((e): e is number => e != null && e * 1000 > now);
    return ends.length ? { endsAt: new Date(Math.max(...ends) * 1000).toISOString() } : null;
  } catch (e) {
    console.error("[offer] the plan's discount couldn't be read:", (e as Error)?.message ?? e);
    return "unknown";
  }
}
