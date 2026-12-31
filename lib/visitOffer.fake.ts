// Stand-ins for the first-visit offer's tests: Stripe with the right coupon, and the database as the few calls
// lib/visitOfferServer.ts makes. Nothing is sent anywhere.
import { vi } from "vitest";
import type Stripe from "stripe";

export const FAKE_PRICES = { starter: 3999, growth: 6999, pro: 9999, scale: 15999 } as const;
/** What the fake Stripe rounds half of each price to: up, unlike SOCIA's launch prices, so arithmetic would show. */
export const FAKE_HALF = { starter: 2000, growth: 3500, pro: 5000, scale: 8000 } as const;
export const RIGHT_COUPON = { valid: true, percent_off: 50, amount_off: null, duration: "repeating", duration_in_months: 3 };

/** The product ids the environment holds, so lib/stripe.ts finds each plan's price in the fake. */
export function stubPrices() {
  vi.stubEnv("VISIT_OFFER_COUPON_ID", "c_right");
  for (const p of Object.keys(FAKE_PRICES)) vi.stubEnv(`STRIPE_PRICE_${p.toUpperCase()}`, `prod_${p}`);
}

const priceOf = (plan: string, cents: number) => ({ id: `price_${plan}_${cents}`, active: true, currency: "usd", unit_amount: cents, tax_behavior: "exclusive", recurring: { interval: "month" } });

export function fakeStripe(coupon: () => unknown = () => RIGHT_COUPON) {
  const x = {
    coupons: { retrieve: vi.fn(async () => coupon()) },
    prices: {
      list: vi.fn(async ({ product }: { product: string }) => { const plan = product.slice(5) as keyof typeof FAKE_PRICES; return { data: [priceOf(plan, Math.floor(FAKE_PRICES[plan] / 2)), priceOf(plan, FAKE_PRICES[plan])] }; }),
      retrieve: vi.fn(async (id: string) => { const [, plan, cents] = id.split("_"); return priceOf(plan, Number(cents)); }),
    },
    invoices: {
      createPreview: vi.fn(async (p: Stripe.InvoiceCreatePreviewParams) => {
        const full = Number(p.subscription_details!.items![0].price!.split("_")[2]);
        const plan = p.subscription_details!.items![0].price!.split("_")[1] as keyof typeof FAKE_PRICES;
        return { currency: "usd", subtotal: full, total_discount_amounts: [{ amount: full - FAKE_HALF[plan] }] };
      }),
    },
  };
  return x;
}
export const asStripe = (x: unknown) => x as Stripe;

type Row = Record<string, unknown>;
/** `customer`: has a Stripe customer. */
export type Account = { id: string; created_at: string; email_confirmed_at?: string | null; last_sign_in_at?: string | null; customer?: boolean };
/**
 * product_events in memory; onboarding_state and profiles as given; `accounts`: the auth server's own. Like a real
 * database it returns rows in no useful order unless one is asked for (here: newest first), and holds an unfinished
 * onboarding row for everybody, so a read that forgets its order or its completed_at filter goes wrong.
 */
export function fakeDb(x: { finished?: string[] | "error"; subscription?: string | null; customer?: string | null; accounts?: Account[] } = {}) {
  const rows: { id: number; user_id: string; name: string; props: Record<string, unknown> }[] = [];
  const state = { down: false, saveFails: false, reads: 0, lookups: [] as string[], /** runs once just before a row is stored: another account getting there first */ beforeInsert: null as null | (() => void) };
  const add = (user_id: string, props: Record<string, unknown>) => { rows.push({ id: rows.length + 1, user_id, name: "visit_offer_claimed", props }); };
  const table = (name: string): Row[] => {
    if (name === "product_events") return [...rows].reverse();
    if (name === "onboarding_state") return [{ id: "s0", user_id: "*", completed_at: null }, ...(Array.isArray(x.finished) ? x.finished : []).map((u, i) => ({ id: `s${i + 1}`, user_id: u, completed_at: "2027-01-25T18:30:00.000Z" }))];
    // An account the auth server knows has a customer only when it says so.
    const known = (x.accounts ?? []).map((a) => ({ user_id: a.id, stripe_subscription_id: null, stripe_customer_id: a.customer ? `cus_${a.id}` : null }));
    return [...known, { user_id: "*", stripe_subscription_id: x.subscription ?? null, stripe_customer_id: x.customer === undefined ? "cus_1" : x.customer }];
  };
  const value = (r: Row, k: string) => (k === "props->>window" ? (r.props as Row).window : r[k]);
  const from = (name: string) => {
    const tests: ((r: Row) => boolean)[] = [];
    let sort: { k: string; up: boolean } | null = null;
    const answer = () => {
      state.reads++;
      if (state.down && name !== "onboarding_state") return { data: null, error: { message: "down" } };
      if (name === "onboarding_state" && x.finished === "error") return { data: null, error: { message: "down" } };
      const found = table(name).filter((r) => tests.every((t) => t(r)));
      const by = sort;
      if (by) found.sort((a, b) => (Number(value(a, by.k)) - Number(value(b, by.k))) * (by.up ? 1 : -1));
      return { data: found, error: null };
    };
    const q = {
      select: () => q,
      not: (k: string, op: string, v: unknown) => { if (op !== "is") throw new Error(`not ${op}`); tests.push((r) => value(r, k) !== v); return q; },
      order: (k: string, by: { ascending: boolean }) => { sort = { k, up: by.ascending }; return q; },
      eq: (k: string, v: string) => { tests.push((r) => value(r, k) === v || (k === "user_id" && r.user_id === "*")); return q; },
      limit: async (n: number) => { const a = answer(); return { ...a, data: a.data?.slice(0, n) ?? null }; },
      maybeSingle: async () => { const a = answer(); return { ...a, data: a.data?.[0] ?? null }; },
      insert: async (row: { user_id: string; props: Record<string, unknown> }) => {
        state.beforeInsert?.(); state.beforeInsert = null;
        if (state.saveFails) return { error: { message: "no" } };
        add(row.user_id, row.props);
        return { error: null };
      },
    };
    return q;
  };
  const auth = { admin: { getUserById: async (id: string) => {
    state.lookups.push(id);
    const user = (x.accounts ?? []).find((a) => a.id === id) ?? null;
    return { data: { user }, error: user ? null : { message: "User not found", status: 404 } };
  } } };
  return { svc: { from, auth } as unknown as import("@supabase/supabase-js").SupabaseClient, rows, state, add };
}
