// Stand-ins for the first-visit offer's tests: Stripe with the right coupon, and the database as the few calls
// lib/visitOfferServer.ts makes. Nothing is sent anywhere.
import { AsyncLocalStorage } from "node:async_hooks";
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
  const rows: { id: number; user_id: string | null; name: string; props: Record<string, unknown> }[] = [];
  const state = { down: false, saveFails: false, /** waited for before and after each call: tests decide there which request goes on (interleave) */ step: async () => {}, reads: 0, lookups: [] as string[], /** runs once just before a row is stored: another account getting there first */ beforeInsert: null as null | (() => void) };
  let last = 0;
  const add = (user_id: string | null, props: Record<string, unknown>, name = "visit_offer_claimed") => { rows.push({ id: ++last, user_id, name, props }); };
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
      limit: async (n: number) => { await state.step(); const a = answer(); await state.step(); return { ...a, data: a.data?.slice(0, n) ?? null }; },
      maybeSingle: async () => { const a = answer(); return { ...a, data: a.data?.[0] ?? null }; },
      insert: async (row: { user_id: string | null; name: string; props: Record<string, unknown> }) => {
        await state.step();
        const first = state.beforeInsert; state.beforeInsert = null; first?.();
        const saved = !state.saveFails;
        if (saved) add(row.user_id, row.props, row.name);
        await state.step();
        return { error: saved ? null : { message: "no" } };
      },
    };
    return q;
  };
  const auth = { admin: { getUserById: async (id: string) => {
    await state.step();
    state.lookups.push(id);
    const found = (x.accounts ?? []).find((a) => a.id === id);
    const user = found ? { ...found } : null;
    await state.step();
    return { data: { user }, error: user ? null : { message: "User not found", status: 404 } };
  } } };
  return { svc: { from, auth } as unknown as import("@supabase/supabase-js").SupabaseClient, rows, state, add };
}

/**
 * Runs requests side by side, one step at a time: `pick` says which of the waiting ones (by their place in the list)
 * goes on to its next step. Give `step` to fakeDb's state. An answer is there for each request, in order.
 */
export async function interleave<T>(db: { state: { step: () => Promise<void> } }, requests: (() => Promise<T>)[], pick: (waiting: number[]) => number): Promise<T[]> {
  const waiting: { i: number; go: () => void }[] = [];
  const me = new AsyncLocalStorage<number>();
  const before = db.state.step;
  db.state.step = () => { const i = me.getStore(); return i === undefined ? Promise.resolve() : new Promise<void>((go) => { waiting.push({ i, go }); }); };
  let running = requests.length;
  const all = Promise.all(requests.map((r, i) => me.run(i, async () => { await db.state.step(); return r().finally(() => { running--; }); })));
  all.catch(() => {});
  while (running) {
    await new Promise((r) => setImmediate(r));
    if (!waiting.length) continue;
    // One request can wait for several calls it made together: they go on in the order they were made.
    const i = pick([...new Set(waiting.map((w) => w.i))].sort());
    waiting.splice(waiting.findIndex((w) => w.i === i), 1)[0].go();
  }
  db.state.step = before;
  return all;
}
/**
 * Orders for interleave with two requests: each stopped after every one of its steps while the other runs to its end,
 * and `random` more that change over at any step, the same ones every time.
 */
export function orders(steps: number, random: number): ((waiting: number[]) => number)[] {
  const out: ((w: number[]) => number)[] = [];
  for (const first of [0, 1]) for (let k = 0; k <= steps; k++) { let n = 0; out.push((w) => { const mine = n < k || !w.includes(1 - first); if (mine) n++; return mine && w.includes(first) ? first : w.includes(1 - first) ? 1 - first : w[0]; }); }
  // Each of these favours one request by its own amount, so a slow one and a quick one meet too.
  for (let r = 1; r <= random; r++) { let x = (r * 2654435761) % 4294967296; const share = ((r % 19) + 0.5) / 19; out.push((w) => { x = (x * 1664525 + 1013904223) % 4294967296; return w.length === 1 ? w[0] : x / 4294967296 < share ? 0 : 1; }); }
  return out;
}
