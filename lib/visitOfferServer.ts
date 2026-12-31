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
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { CLAIM_MS, OFFER_META, SIGNUP_GRACE_MS, claimUntil, couponProblems, firstFullPayment, halfPriceCents, halfPriceEnds, offerPageMayBeOpen, qualifies, standardCents, windowEnd, type Claim, type CouponFacts, type OfferPrices } from "./visitOffer";
import { launchOn, type PaidPlanId } from "./launch";
import { SALE_ORDER } from "./plans";
import { resolvePriceId } from "./stripe";
import { rateHit } from "./oauth/runtime";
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

/**
 * A stored claim. `from`: the claim (its row's id) it takes the window over from, when that account had never
 * confirmed; without it, the claim is for a window nobody holds. `undo`: not a claim, but the take-over it cancels.
 */
type ClaimRow = { id: number; user_id: string; props: { window?: unknown; from?: unknown; undo?: unknown } | null };

/** With this many rows stored, a window moves no more. A few more are read, for those stored at the same moment. */
const MAX_CLAIMS = 20;
const CLAIMS_READ = 50;

async function windowRows(svc: Supa, windowId: string): Promise<ClaimRow[]> {
  const { data, error } = await svc.from("product_events").select("id, user_id, props").eq("name", CLAIMED).eq("props->>window", windowId).order("id", { ascending: true }).limit(CLAIMS_READ);
  if (error) throw new Error(error.message);
  return (data ?? []) as ClaimRow[];
}

/**
 * Every claim that has held a window, in order; the last one holds it now. This is the one place that is decided,
 * for the page and for checkout, and from the stored rows alone: no clock and no other lookup can change the
 * answer. The first claim holds it, and a later one only by naming the claim it takes over from while that one
 * still holds (Noah, 2026-12-31: the offer moves from an address never confirmed to the account made after it;
 * takeWindow decides whether it may). Of two that name the same claim, the first stored has it. An account's rows
 * go with it when it is deleted: a claim that names one of those still counts.
 */
function holders(rows: ClaimRow[]): ClaimRow[] {
  const undone = new Set(rows.map((r) => r.props?.undo).filter((x) => x != null));
  const ids = new Set<unknown>(rows.map((r) => r.id));
  const replaced = new Set<unknown>();
  const held: ClaimRow[] = [];
  for (const r of rows) {
    if (r.props?.undo != null || undone.has(r.id)) continue;
    const from = r.props?.from ?? null;
    const next = from === null ? !held.length : !replaced.has(from) && (from === held.at(-1)?.id || !ids.has(from));
    if (!next) continue;
    if (from !== null) replaced.add(from);
    held.push(r);
  }
  return held;
}
const holderOf = async (svc: Supa, windowId: string): Promise<ClaimRow | null> => holders(await windowRows(svc, windowId)).at(-1) ?? null;

/** An account as the auth server has it, null when there is none. Throws when it can't be asked. */
async function account(svc: Supa, id: string): Promise<User | null> {
  const { data, error } = await svc.auth.admin.getUserById(id);
  if (error && error.status !== 404) throw new Error(error.message);
  return data?.user ?? null;
}
const confirmed = (u: User | null): boolean => Boolean(u?.email_confirmed_at || u?.confirmed_at);

/** What decides whether a holder keeps its window, and whether its claim is still worth anything. Throws when it can't be read. */
async function holderFacts(svc: Supa, id: string): Promise<{ created_at: string | null; inUse: boolean; hadPlan: boolean }> {
  const user = await account(svc, id);
  const { data, error } = await svc.from("profiles").select("stripe_customer_id, stripe_subscription_id, trial_end").eq("user_id", id).maybeSingle();
  if (error) throw new Error(error.message);
  const p = data as { stripe_customer_id?: string | null; stripe_subscription_id?: string | null; trial_end?: string | null } | null;
  return {
    created_at: user?.created_at ?? null,
    // Checkout makes the Stripe customer before its page, so a started checkout shows here too.
    inUse: confirmed(user) || Boolean(user?.last_sign_in_at) || Boolean(p?.stripe_customer_id),
    hadPlan: Boolean(p?.stripe_subscription_id || p?.trial_end),
  };
}

/**
 * Take a window for an account made in it: one nobody holds, or whose holder was made earlier and never confirmed
 * its email, signed in or started a checkout. An account that held it once can't have it back. Whether the account
 * then holds it. Throws when it can't be told.
 */
async function takeWindow(svc: Supa, user: { id: string; created_at?: string | null }, win: OfferWindow, until: number): Promise<boolean> {
  const save = async (props: Record<string, unknown>) => {
    const { error } = await svc.from("product_events").insert({ user_id: user.id, name: CLAIMED, props: { window: win.id, ...props } });
    if (error) throw new Error(error.message);
  };
  // Again when another account's claim was stored first at the same moment: that one may never be confirmed either.
  for (let tries = 0; tries < 3; tries++) {
    const rows = await windowRows(svc, win.id);
    const held = holders(rows);
    const holder = held.at(-1);
    if (holder?.user_id === user.id) return true;
    if (rows.length >= MAX_CLAIMS || held.some((r) => r.user_id === user.id)) return false;
    if (holder) {
      const facts = await holderFacts(svc, holder.user_id);
      if (facts.inUse || Date.parse(facts.created_at ?? "") > Date.parse(user.created_at ?? "")) return false;
    }
    await save({ started_at: new Date(win.startMs).toISOString(), until: new Date(until).toISOString(), ...(holder ? { from: holder.id } : {}) });
    const now = await holderOf(svc, win.id);
    if (now?.user_id !== user.id) continue;
    if (!holder) return true;
    // The holder may have confirmed between the look and the store: then it keeps the window. After this it can't.
    if (!(await holderFacts(svc, holder.user_id).then((f) => f.inUse, () => true))) return true;
    await save({ undo: now.id });
    return false;
  }
  return false;
}

/**
 * The account's claim. It is stored when the account is created (claimAtSignUp), or else the first time the
 * server sees a qualifying account signed in with its cookie, and read back without the cookie after that, so
 * another browser or device works. One window is redeemed by one account: the one that holds it (holders).
 * An account that holds none of the windows it was stored for can still take the one in this browser (takeWindow).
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
    const { data, error } = await svc.from("product_events").select("props").eq("user_id", user.id).eq("name", CLAIMED).order("id", { ascending: true }).limit(CLAIMS_READ);
    if (error) throw new Error(error.message);
    const stored = new Set((data as Pick<ClaimRow, "props">[] | null ?? []).map((r) => r.props?.window).filter((w): w is string => typeof w === "string"));
    let held = false;
    for (const id of stored) held ||= (await holderOf(svc, id))?.user_id === user.id;
    if (!held && mine) held = await takeWindow(svc, user, mine, until);
    if (!held) return { state: "none" };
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
 * decides, with claimFor's rules. For anything else, for the made-up id Supabase answers with when the address
 * already has an account, and for an account that is already confirmed (it is stored when it is seen signed in,
 * and an unsigned word about it would show in what this browser is told next), nothing is stored and nothing
 * is said. Never throws.
 */
export async function claimAtSignUp(svc: Supa, win: OfferWindow | null, accountId: unknown, now: number = Date.now()): Promise<void> {
  if (!win || typeof accountId !== "string" || !ACCOUNT_ID.test(accountId)) return;
  // The page sends this as soon as the account exists: long after the window there is nothing to look up.
  if (now > windowEnd(win.startMs) + 2 * SIGNUP_GRACE_MS) return;
  try {
    const user = await account(svc, accountId);
    if (!user || confirmed(user) || user.last_sign_in_at) return;
    await claimFor(svc, user, win, now);
  } catch (e) {
    console.error("[offer] the claim couldn't be stored at sign-up:", (e as Error)?.message ?? e);
  }
}

/** Times an hour one window's holder is looked up for signed-out pages, which anyone holding its cookie can ask for. */
const LOOKS_PER_HOUR = 120;

/**
 * What a signed-out page may say of this browser's window. free: an account created now would get the offer (while
 * the time runs), since nobody holds it or the holder never confirmed. until: a confirmed account has it, to that
 * moment. used: nobody can get it any more. unknown: it can't be told, so nothing is promised. Never throws.
 */
export async function windowSignedOut(svc: Supa, win: OfferWindow, now: number = Date.now()): Promise<"free" | "used" | "unknown" | { until: number }> {
  // No account made in it can still have a claim: the clock alone decides, and nothing is read.
  if (now >= windowEnd(win.startMs) + SIGNUP_GRACE_MS + CLAIM_MS) return "free";
  try {
    const rows = await windowRows(svc, win.id);
    if (!rows.length) return "free";
    if ((await rateHit(`offer-window:${win.id}`, 3600, LOOKS_PER_HOUR)) !== "ok") return "unknown";
    const holder = holders(rows).at(-1);
    if (!holder) return "free";
    const facts = await holderFacts(svc, holder.user_id);
    if (!facts.inUse) return rows.length < MAX_CLAIMS ? "free" : "used";
    const until = claimUntil(facts.created_at);
    return until === null || now >= until || facts.hadPlan || (await finishedSignUp(svc, holder.user_id)) ? "used" : { until };
  } catch (e) {
    console.error("[offer] who holds this window couldn't be read:", (e as Error)?.message ?? e);
    return "unknown";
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
