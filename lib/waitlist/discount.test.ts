// The first 100's discount at checkout, with Stripe and the database stood in for.
import { beforeEach, describe, expect, it, vi } from "vitest";

const flags = vi.hoisted(() => ({ open: true }));
vi.mock("@/lib/signups", () => ({ get SIGNUPS_OPEN() { return flags.open; } }));

import { couponOk, discountReady, supporterPromotionCode, usable } from "./discount";

type Row = { id: string; email: string; position: number; promo_code: string | null; stripe_promotion_code_id: string | null };
let rows: Row[];
const svc = {
  from: () => ({
    select: () => ({ eq: (_c: string, email: string) => ({ maybeSingle: async () => ({ data: rows.find((r) => r.email === email) ?? null, error: null }) }) }),
    update: (patch: Partial<Row>) => ({ eq: (_c: string, id: string) => ({ is: async () => { const r = rows.find((x) => x.id === id); if (r && !r.stripe_promotion_code_id) Object.assign(r, patch); return { error: null }; } }) }),
  }),
};

type PC = { id: string; code: string; customer: string; active: boolean; times_redeemed: number; max_redemptions: number };
let codes: PC[];
let coupon: { valid: boolean; percent_off: number | null; amount_off: number | null } | null;
const created: unknown[] = [];
const stripe = {
  coupons: { retrieve: async () => { if (!coupon) throw new Error("No such coupon"); return coupon; } },
  promotionCodes: {
    create: async (p: { code: string; customer: string; max_redemptions: number }) => {
      if (codes.some((c) => c.code === p.code)) throw new Error("already exists");
      created.push(p);
      const pc = { id: `promo_${codes.length + 1}`, code: p.code, customer: p.customer, active: true, times_redeemed: 0, max_redemptions: p.max_redemptions };
      codes.push(pc);
      return pc;
    },
    retrieve: async (id: string) => codes.find((c) => c.id === id)!,
    list: async ({ code }: { code: string }) => ({ data: codes.filter((c) => c.code === code) }),
  },
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const run = (email: string | null, customer = "cus_A") => supporterPromotionCode(stripe as any, svc as any, { id: "u1", email }, customer);

beforeEach(() => {
  flags.open = true;
  vi.stubEnv("WAITLIST_COUPON_ID", "coupon_first100");
  rows = [
    { id: "r68", email: "fan@example.com", position: 68, promo_code: "SOCIA-068-7F3A9C", stripe_promotion_code_id: null },
    { id: "r101", email: "late@example.com", position: 101, promo_code: null, stripe_promotion_code_id: null },
  ];
  codes = [];
  coupon = { valid: true, percent_off: 25, amount_off: null };
  created.length = 0;
});

describe("supporterPromotionCode", () => {
  it("makes the person's own code for their Stripe customer only, usable once, and remembers it", async () => {
    expect(await run("Fan@Example.com")).toBe("promo_1");
    expect(created).toEqual([expect.objectContaining({ code: "SOCIA-068-7F3A9C", customer: "cus_A", max_redemptions: 1, promotion: { type: "coupon", coupon: "coupon_first100" } })]);
    expect(rows[0].stripe_promotion_code_id).toBe("promo_1");
    expect(await run("fan@example.com")).toBe("promo_1");
    expect(created).toHaveLength(1);
  });

  it("gives nothing before launch, without the coupon, or to anyone past 100 or not on the list", async () => {
    flags.open = false;
    expect(await run("fan@example.com")).toBeNull();
    flags.open = true;
    vi.stubEnv("WAITLIST_COUPON_ID", "");
    expect(await run("fan@example.com")).toBeNull();
    vi.stubEnv("WAITLIST_COUPON_ID", "coupon_first100");
    expect(await run("late@example.com")).toBeNull();
    expect(await run("stranger@example.com")).toBeNull();
    expect(await run(null)).toBeNull();
    expect(created).toHaveLength(0);
  });

  it("refuses a coupon that isn't the approved 25% off", async () => {
    coupon = { valid: true, percent_off: 50, amount_off: null };
    expect(await run("fan@example.com")).toBeNull();
    coupon = { valid: false, percent_off: 25, amount_off: null };
    expect(await run("fan@example.com")).toBeNull();
    coupon = null;
    expect(await run("fan@example.com")).toBeNull();
    expect(created).toHaveLength(0);
  });

  it("won't hand a code made for one customer to another, or a used one again", async () => {
    expect(await run("fan@example.com", "cus_A")).toBe("promo_1");
    expect(await run("fan@example.com", "cus_B")).toBeNull();
    codes[0].times_redeemed = 1;
    expect(await run("fan@example.com", "cus_A")).toBeNull();
  });

  it("uses the code another checkout made a moment ago, if it is this customer's", async () => {
    codes.push({ id: "promo_x", code: "SOCIA-068-7F3A9C", customer: "cus_A", active: true, times_redeemed: 0, max_redemptions: 1 });
    expect(await run("fan@example.com", "cus_A")).toBe("promo_x");
    rows[0].stripe_promotion_code_id = null;
    expect(await run("fan@example.com", "cus_B")).toBeNull();
  });
});

describe("couponOk and usable", () => {
  it("checks the coupon and the code", () => {
    expect(couponOk({ valid: true, percent_off: 25, amount_off: null })).toBe(true);
    expect(couponOk({ valid: true, percent_off: 25, amount_off: 500 })).toBe(false);
    expect(usable({ active: true, customer: "cus_A", times_redeemed: 0, max_redemptions: 1 }, "cus_A")).toBe(true);
    expect(usable({ active: false, customer: "cus_A", times_redeemed: 0, max_redemptions: 1 }, "cus_A")).toBe(false);
    expect(usable({ active: true, customer: null, times_redeemed: 0, max_redemptions: 1 }, "cus_A")).toBe(false);
  });
});

describe("discountReady", () => {
  it("is ready only with a valid 25% coupon in Stripe", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(await discountReady(stripe as any)).toBe(true);
    coupon = { valid: true, percent_off: 20, amount_off: null };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(await discountReady(stripe as any)).toBe(false);
    expect(await discountReady(null)).toBe(false);
    vi.stubEnv("WAITLIST_COUPON_ID", "");
    coupon = { valid: true, percent_off: 25, amount_off: null };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(await discountReady(stripe as any)).toBe(false);
  });
});
