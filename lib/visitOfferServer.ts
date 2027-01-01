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
import { CLAIM_MS, OFFER_META, SIGNUP_GRACE_MS, claimUntil, couponProblems, firstFullPayment, halfPriceCents, halfPriceEnds, offerPageMayBeOpen, qualifies, standardCents, windowEnd, type Claim, type CouponFacts, type OfferPrices, type PagesLeft } from "./visitOffer";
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
const STARTED: ProductEventName = "visit_offer_started";

// The same key as lib/studioClips/refToken.ts, with this offer's own message.
function key(): string | null {
  const k = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (k) return k;
  return process.env.NODE_ENV === "production" ? null : "socia-dev-export-key";
}
const sign = (k: string, startMs: number, id: string) => createHmac("sha256", k).update(`visit-offer:${startMs}:${id}`).digest("hex");

/**
 * An account's mark: what a started checkout is stored with in place of its id, so that nothing kept after the
 * account is deleted says whose it was. It has a key of its own, made from the cookie's, and never leaves the server.
 */
function accountMark(userId: string): string {
  const k = key();
  if (!k) throw new Error("no key for an account's mark");
  const own = createHmac("sha256", k).update("visit-offer-account-mark").digest();
  return createHmac("sha256", own).update(userId).digest("hex");
}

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

/** What is stored about a window, in rows that are only ever added. */
type EventRow = { user_id: string | null; props: { window?: unknown; confirmed?: unknown; mark?: unknown } | null };

/** With this many accounts stored for a window, no other is added. */
const MAX_CLAIMS = 20;
/** The most rows read for a window. That many can't be told from more, so nobody has the offer by them. */
const CLAIMS_READ = 50;

async function windowRows(svc: Supa, name: ProductEventName, windowId: string, most: number): Promise<EventRow[]> {
  const { data, error } = await svc.from("product_events").select("user_id, props").eq("name", name).eq("props->>window", windowId).order("id", { ascending: true }).limit(most);
  if (error) throw new Error(error.message);
  return (data ?? []) as EventRow[];
}
async function store(svc: Supa, name: ProductEventName, userId: string | null, props: Record<string, unknown>): Promise<void> {
  const { error } = await svc.from("product_events").insert({ user_id: userId, name, props });
  if (error) throw new Error(error.message);
}

/** An account as the auth server has it, null when there is none. Throws when it can't be asked. */
async function account(svc: Supa, id: string): Promise<User | null> {
  const { data, error } = await svc.auth.admin.getUserById(id);
  if (error && error.status !== 404) throw new Error(error.message);
  return data?.user ?? null;
}
/** When its email was confirmed, by the auth server's clock; signed in without one (a provider that gives none), when it was made. null: not yet. */
function confirmedAt(u: User): number | null {
  const at = u.email_confirmed_at ?? u.confirmed_at ?? (u.last_sign_in_at ? u.created_at : null);
  if (!at) return null;
  const ms = Date.parse(at);
  if (!Number.isFinite(ms)) throw new Error("a confirmation time that isn't one");
  return ms;
}

/** `started`: the mark of the account whose checkout with the coupon was stored first. `claims`: every account stored for the window, in order, with the confirmation time kept for it. */
type WindowFacts = { started: string | null; claims: Map<string, number | null> };

async function windowFacts(svc: Supa, windowId: string): Promise<WindowFacts> {
  const claims: WindowFacts["claims"] = new Map();
  const [start] = await windowRows(svc, STARTED, windowId, 1);
  const rows = await windowRows(svc, CLAIMED, windowId, CLAIMS_READ);
  // A started checkout decides by itself, and its account was among these rows before it: later ones don't matter.
  if (!start && rows.length >= CLAIMS_READ) throw new Error("too many rows for one window");
  for (const r of rows) {
    if (!r.user_id) continue;
    const kept = claims.get(r.user_id) ?? null;
    const at = typeof r.props?.confirmed === "string" ? Date.parse(r.props.confirmed) : NaN;
    claims.set(r.user_id, Number.isFinite(at) ? Math.min(at, kept ?? at) : kept);
  }
  return { started: start ? String(start.props?.mark) : null, claims };
}

/** Who has a window. `settled`: a confirmed account; until there is one, any newer account made in the window takes it. `user`: when it was looked up. */
type Holder = { id: string; settled: boolean; confirmed: number | null; user: User | null };

/**
 * The one place that says who has a window, for the page, the sign-up call and checkout (Noah, 2026-12-31). It is
 * worked out each time from what is stored and what the auth server says, and nothing is handed over:
 *   1. the account whose checkout with the coupon was stored first, for good: once that account is deleted, nobody;
 *   2. else the account whose email was confirmed first, the earlier row on a tie;
 *   3. else, nobody confirmed yet, the newest account.
 * Throws when any of it can't be read: then nobody is told they have it.
 */
async function holderIn(svc: Supa, { started, claims }: WindowFacts): Promise<Holder | null> {
  if (started !== null) {
    const id = [...claims.keys()].find((c) => accountMark(c) === started);
    return id === undefined ? null : { id, settled: true, confirmed: null, user: null };
  }
  const users = new Map<string, User>();
  const times = new Map<string, number>();
  const look = (ids: string[]) => Promise.all(ids.map(async (id) => {
    const u = await account(svc, id);
    if (!u) return;
    users.set(id, u);
    const at = confirmedAt(u);
    if (at !== null) times.set(id, at);
  }));
  for (const [id, kept] of claims) if (kept !== null) times.set(id, kept);
  await look([...claims.keys()].filter((id) => !times.has(id)));
  // One looked up a moment too early may have confirmed before the one found confirmed: asked again, it shows.
  if (times.size) await look([...users.keys()].filter((id) => !times.has(id)));
  const settled = times.size > 0;
  const made = (id: string) => Date.parse(users.get(id)!.created_at);
  const ids = [...claims.keys()].filter((id) => (settled ? times.has(id) : users.has(id)));
  if (!ids.length) return null;
  const id = ids.reduce((a, b) => (settled ? times.get(b)! < times.get(a)! : made(b) >= made(a)) ? b : a);
  return { id, settled, confirmed: times.get(id) ?? null, user: users.get(id) ?? null };
}

/**
 * Whether this account has the window. The first time it does, the confirmation time that decided it is stored:
 * the auth server's may move later (an email change), and the earliest one stored is the one that counts.
 */
async function has(svc: Supa, windowId: string, userId: string): Promise<boolean> {
  const facts = await windowFacts(svc, windowId);
  const holder = await holderIn(svc, facts);
  if (holder?.id !== userId) return false;
  if (holder.confirmed !== null && facts.claims.get(userId) === null) await store(svc, CLAIMED, userId, { window: windowId, confirmed: new Date(holder.confirmed).toISOString() });
  return true;
}

type Person = { id: string; created_at?: string | null };

/** The window this account has: one it is stored for, or `mine`, this browser's, for which it is stored now. Throws when it can't be told. */
async function windowOf(svc: Supa, user: Person, mine: OfferWindow | null, until: number): Promise<string | null> {
  const { data, error } = await svc.from("product_events").select("props").eq("user_id", user.id).eq("name", CLAIMED).order("id", { ascending: true }).limit(CLAIMS_READ);
  if (error) throw new Error(error.message);
  const stored = new Set((data as Pick<EventRow, "props">[] | null ?? []).map((r) => r.props?.window).filter((w): w is string => typeof w === "string"));
  for (const id of stored) if (await has(svc, id, user.id)) return id;
  if (!mine || stored.has(mine.id)) return null;
  const { started, claims } = await windowFacts(svc, mine.id);
  if (started !== null || claims.size >= MAX_CLAIMS) return null;
  await store(svc, CLAIMED, user.id, { window: mine.id, started_at: new Date(mine.startMs).toISOString(), until: new Date(until).toISOString() });
  return (await has(svc, mine.id, user.id)) ? mine.id : null;
}

/**
 * The account's claim. It is stored when the account is created (claimAtSignUp), or else the first time the
 * server sees a qualifying account signed in with its cookie, and read back without the cookie after that, so
 * another browser or device works. One window is redeemed by one account: the one that has it (holderIn).
 * It ends an hour after the account was created (worked out from the account, never from what is stored)
 * or when sign-up is finished, whichever comes first: finished with a plan, checkout has nothing more to
 * give; finished on Free, the offer wasn't taken. Never throws.
 *
 * `checkout`: a Checkout page with the coupon is about to be made. That is stored first, and who has the window is
 * worked out again after: only the account whose start was stored first is still told "claimed".
 */
export async function claimFor(svc: Supa, user: Person, win: OfferWindow | null, now: number = Date.now(), checkout = false): Promise<Claim> {
  const until = claimUntil(user.created_at);
  if (until == null) return { state: "none" };
  const mine = win && qualifies(user.created_at, win.startMs) ? win : null;
  // An account older than an hour can't hold a live claim, so nothing is read for it.
  if (now >= until) return { state: mine ? "expired" : "none" };
  try {
    const id = await windowOf(svc, user, mine, until);
    if (!id) return { state: "none" };
    if (checkout) {
      // On no account's name: rows with one are deleted with the account, and this has to stay. So it holds no id either.
      if ((await windowFacts(svc, id)).started === null) await store(svc, STARTED, null, { window: id, mark: accountMark(user.id) });
      if (!(await has(svc, id, user.id))) return { state: "none" };
    }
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
    if (!user || confirmedAt(user) !== null) return;
    await claimFor(svc, user, win, now);
  } catch (e) {
    console.error("[offer] the claim couldn't be stored at sign-up:", (e as Error)?.message ?? e);
  }
}

/** Accounts looked up in an hour for one window's signed-out pages, which anyone holding its cookie can ask for. */
const LOOKUPS_PER_HOUR = 120;

/**
 * What a signed-out page may say of this browser's window. free: an account created now would get the offer (while
 * the time runs), since no account made in it has confirmed. until: a confirmed account has it, to that moment.
 * used: nobody can get it any more. unknown: it can't be told, so nothing is promised. Never throws.
 */
export async function windowSignedOut(svc: Supa, win: OfferWindow, now: number = Date.now()): Promise<"free" | "used" | "unknown" | { until: number }> {
  // No account made in it can still have a claim: the clock alone decides, and nothing is read.
  if (now >= windowEnd(win.startMs) + SIGNUP_GRACE_MS + CLAIM_MS) return "free";
  try {
    const facts = await windowFacts(svc, win.id);
    const n = facts.claims.size;
    if (facts.started === null && !n) return "free";
    // An answer looks up each account at most twice, the one that has the window once; after a started checkout only that one.
    const looks = facts.started === null ? 2 * n - 1 : 1;
    if ((await rateHit(`offer-window:${win.id}`, 3600, Math.floor(LOOKUPS_PER_HOUR / looks))) !== "ok") return "unknown";
    const holder = await holderIn(svc, facts);
    if (facts.started !== null && !holder) return "used";
    if (!holder?.settled) return n < MAX_CLAIMS ? "free" : "used";
    const until = claimUntil((holder.user ?? (await account(svc, holder.id)))?.created_at);
    if (until === null || now >= until || (await hadPlan(svc, holder.id)) || (await finishedSignUp(svc, holder.id))) return "used";
    return { until };
  } catch (e) {
    console.error("[offer] who has this window couldn't be read:", (e as Error)?.message ?? e);
    return "unknown";
  }
}

/** Whether an account has or had a paid plan or a trial. Throws when it can't be read. */
async function hadPlan(svc: Supa, userId: string): Promise<boolean> {
  const { data, error } = await svc.from("profiles").select("stripe_subscription_id, trial_end").eq("user_id", userId).maybeSingle();
  if (error) throw new Error(error.message);
  const p = data as { stripe_subscription_id?: string | null; trial_end?: string | null } | null;
  return Boolean(p?.stripe_subscription_id || p?.trial_end);
}

/**
 * Close a customer's open Checkout pages that carry the offer, so none is paid after another page was made or
 * the claim ended; `all` closes every open page. A page is known by its coupon, and by what checkout wrote on it
 * in case the coupon's id was changed since. unchecked: Stripe couldn't say whether there are any. open: there is
 * one and it won't close, perhaps because it was just completed. Never throws.
 */
export async function closeOfferPages(stripe: Stripe, customer: string, all = false): Promise<"closed" | PagesLeft> {
  const coupon = visitCouponId();
  let left: PagesLeft = "unchecked";
  try {
    const open = await stripe.checkout.sessions.list({ customer, status: "open", limit: 100 });
    left = "open";
    for (const s of open.data) {
      const carries = Boolean(s.metadata?.[OFFER_META.key]) || (coupon !== null && (s.discounts ?? []).some((d) => (typeof d.coupon === "string" ? d.coupon : d.coupon?.id) === coupon));
      if (all || carries) await stripe.checkout.sessions.expire(s.id);
    }
    return "closed";
  } catch (e) {
    console.error(`[offer] open checkout pages: ${left}:`, (e as Error)?.message ?? e);
    return left;
  }
}

/** Sign-up was finished, which ends the claim: this person's half-price Checkout pages close with it. Never throws. */
export async function closeOfferPagesAfterSignUp(stripe: Stripe | null, svc: Supa | null, user: Person, now: number = Date.now()): Promise<void> {
  if (!stripe || !svc || launchOn(now) || !offerPageMayBeOpen(user.created_at, now)) return;
  try {
    const { data, error } = await svc.from("profiles").select("stripe_customer_id").eq("user_id", user.id).maybeSingle();
    if (error) throw new Error(error.message);
    const customer = (data as { stripe_customer_id?: string | null } | null)?.stripe_customer_id;
    if (customer) await closeOfferPages(stripe, customer);
  } catch (e) {
    console.error("[offer] open half-price checkout pages couldn't be looked for:", (e as Error)?.message ?? e);
  }
}

/**
 * The offer on a live subscription, from Stripe: the standard amount, the half amount and the day of the first
 * payment at the standard price, which a trial puts some days after the coupon's own end (null once the next payment is at the standard price). null: this subscription never had the offer.
 * unknown: it can't be told, so no amount is stated.
 */
export type OfferOnPlan = { fullCents: number; half: { cents: number; endsAt: string } | null } | "unknown" | null;

/**
 * For Settings: what a member who started with the offer pays. Stripe is asked only for someone a claim
 * was stored for. Never throws.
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
