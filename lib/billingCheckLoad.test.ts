// What the billing check reads for the two offers: the first-visit coupon with Stripe's own amounts, and, once the
// launch offer is over, which of the portal's prices are launch prices. Reads only; Stripe is a stand-in.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FAKE_HALF, RIGHT_COUPON, fakeStripe, stubPrices } from "./visitOffer.fake";
import { LAUNCH_ENDS_AT } from "./launch";
import { assessBilling } from "./billingCheck";

let coupon: () => unknown = () => RIGHT_COUPON;
const portal = {
  active: true, is_default: true,
  features: {
    subscription_update: { enabled: true, proration_behavior: "none", products: (["starter", "growth", "pro", "scale"] as const).map((p) => ({ product: `prod_${p}`, prices: p === "pro" ? ["price_pro_9999", "price_pro_4999"] : [`price_${p}_${{ starter: 3999, growth: 6999, scale: 15999 }[p]}`] })) },
    subscription_cancel: { enabled: true, mode: "at_period_end" }, payment_method_update: { enabled: true },
  },
};
const base = fakeStripe(() => coupon());
const stripe = {
  ...base,
  products: { retrieve: async (id: string) => ({ id, name: id.slice(5), active: true, tax_code: "txcd_10103001" }) },
  webhookEndpoints: { list: async () => ({ data: [] }) },
  billingPortal: { configurations: { list: async () => ({ data: [portal] }) } },
  promotionCodes: { list: async () => ({ data: [] }) },
};
vi.mock("./stripe", async (orig) => ({ ...(await orig<typeof import("./stripe")>()), getStripe: () => stripe }));
const { loadBillingFacts } = await import("./billingCheckLoad");
const line = async (id: string) => assessBilling(await loadBillingFacts("https://sociaos.com")).find((l) => l.id === id);

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(LAUNCH_ENDS_AT); stubPrices(); coupon = () => RIGHT_COUPON; });
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

describe("the billing check's reading of the offers", () => {
  it("lists what Stripe charges for each plan with the coupon, in both periods", async () => {
    expect((await loadBillingFacts("https://sociaos.com")).visitCoupon?.prices).toEqual(FAKE_HALF);
    expect(await line("visit-offer")).toMatchObject({ state: "ok", detail: expect.stringContaining("Pro $50.00") });
    vi.setSystemTime(LAUNCH_ENDS_AT - 60_000);
    expect((await line("visit-offer"))?.detail).toContain("The offer starts January 21, 2027");
  });
  it("says to fix a coupon Stripe can't preview, or doesn't know", async () => {
    base.invoices.createPreview.mockRejectedValueOnce(new Error("preview refused"));
    expect(await line("visit-offer")).toMatchObject({ state: "fix", detail: expect.stringContaining("preview refused") });
    coupon = () => { throw new Error("No such coupon"); };
    expect(await line("visit-offer")).toMatchObject({ state: "fix", detail: expect.stringContaining("No such coupon") });
  });
  it("finds a launch price left in plan switching once the launch offer is over, and not before", async () => {
    expect(await line("portal-extra")).toMatchObject({ state: "fix", detail: expect.stringContaining("Remove the launch price of Pro") });
    vi.setSystemTime(LAUNCH_ENDS_AT - 60_000);
    expect(await line("portal-extra")).toBeUndefined();
  });
});
