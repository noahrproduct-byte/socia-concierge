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

type Row = { id: number; user_id: string; name: string; props: Record<string, unknown> };
/** product_events in memory; onboarding_state and profiles as given. */
export function fakeDb(x: { finished?: string[] | "error"; subscription?: string | null; customer?: string } = {}) {
  const rows: Row[] = [];
  const state = { down: false, saveFails: false, reads: 0, /** runs once just before a row is stored: another account getting there first */ beforeInsert: null as null | (() => void) };
  const add = (user_id: string, props: Record<string, unknown>) => { rows.push({ id: rows.length + 1, user_id, name: "visit_offer_claimed", props }); };
  const from = (table: string) => {
    const eq: [string, string][] = [];
    const answer = () => {
      state.reads++;
      if (table === "onboarding_state") {
        if (x.finished === "error") return { data: null, error: { message: "down" } };
        return { data: (x.finished ?? []).includes(eq.find(([k]) => k === "user_id")?.[1] ?? "") ? [{ id: "s" }] : [], error: null };
      }
      if (state.down) return { data: null, error: { message: "down" } };
      const value = (r: Row, k: string) => (k === "props->>window" ? r.props.window : (r as unknown as Record<string, unknown>)[k]);
      return { data: rows.filter((r) => eq.every(([k, v]) => value(r, k) === v)), error: null };
    };
    const q = {
      select: () => q, not: () => q, order: () => q,
      eq: (k: string, v: string) => { eq.push([k, v]); return q; },
      limit: async (n: number) => { const a = answer(); return { ...a, data: a.data?.slice(0, n) ?? null }; },
      maybeSingle: async () => ({ data: { stripe_subscription_id: x.subscription ?? null, stripe_customer_id: x.customer ?? "cus_1" }, error: null }),
      insert: async (row: { user_id: string; props: Record<string, unknown> }) => {
        state.beforeInsert?.(); state.beforeInsert = null;
        if (state.saveFails) return { error: { message: "no" } };
        add(row.user_id, row.props);
        return { error: null };
      },
    };
    return q;
  };
  return { svc: { from } as unknown as import("@supabase/supabase-js").SupabaseClient, rows, state, add };
}
