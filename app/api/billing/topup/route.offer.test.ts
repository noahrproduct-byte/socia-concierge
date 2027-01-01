// A half-price Checkout page that can't be closed stops a credit top-up, with a sentence that is true even when that
// page was just paid. Stripe is a stand-in.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LAUNCH_ENDS_AT } from "@/lib/launch";
import { PAGES_LEFT_TEXT } from "@/lib/visitOffer";

const create = vi.fn(async () => ({ url: "https://checkout.stripe.com/x" }));
let left: "closed" | "open" | "unchecked" = "closed";
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "u1", created_at: new Date().toISOString() } } }) } }) }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { stripe_customer_id: "cus_1" } }) }) }) }) }) }));
vi.mock("@/lib/stripe", () => ({ getStripe: () => ({ checkout: { sessions: { create } } }) }));
vi.mock("@/lib/entitlements", () => ({ getEntitlements: async () => ({}), canUseFeature: () => true }));
vi.mock("@/lib/billing", () => ({ saveCustomerId: async () => {} }));
vi.mock("@/lib/planGuard", () => ({ recordEvent: () => {} }));
vi.mock("@/lib/credits/topups", () => ({ topupsOpen: () => true, topupPriceId: () => "price_1" }));
vi.mock("@/lib/visitOfferServer", () => ({ closeOfferPages: async () => left }));
const { POST } = await import("./route");
const { TOPUP_PACKS } = await import("@/lib/credits/config");
const buy = () => POST(new Request("https://sociaos.com/api/billing/topup", { method: "POST", body: JSON.stringify({ pack: TOPUP_PACKS[0].key }) }));

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(LAUNCH_ENDS_AT + 60_000); vi.spyOn(console, "error").mockImplementation(() => {}); create.mockClear(); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

it("makes no page when a half-price page won't close, or Stripe can't say if there is one, each with its own sentence", async () => {
  for (const why of ["open", "unchecked"] as const) {
    left = why;
    const r = await buy();
    expect(r.status).toBe(503);
    expect((await r.json()).error).toBe(PAGES_LEFT_TEXT[why]);
  }
  expect(create).not.toHaveBeenCalled();
});
it("sells the top-up once it is closed", async () => {
  left = "closed";
  expect((await buy()).status).toBe(200);
});
