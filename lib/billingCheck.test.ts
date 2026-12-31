import { describe, expect, it } from "vitest";
import { assessBilling, readyToSell, SAAS_TAX_CODE, WEBHOOK_EVENTS, type BillingFacts, type PriceFacts } from "./billingCheck";

// During the 50% launch offer (lib/launch.ts): checkout charges the launch price, and the standard price waits on the product.
const NOW = Date.parse("2027-01-05T12:00:00-06:00");
const AFTER = Date.parse("2027-01-21T00:00:00-06:00");
const STD: Record<string, number> = { starter: 3999, growth: 6999, pro: 9999, scale: 15999 };
const price = (plan: PriceFacts["plan"], cents: number, extra: Partial<PriceFacts> = {}): PriceFacts => ({
  plan, configured: "product", error: null,
  price: { id: `price_${plan}`, active: true, currency: "usd", unitAmount: cents, interval: "month", taxBehavior: "exclusive" },
  standard: { id: `price_${plan}_std`, active: true, currency: "usd", unitAmount: STD[plan], interval: "month", taxBehavior: "exclusive" },
  product: { id: `prod_${plan}`, name: plan, active: true, taxCode: SAAS_TAX_CODE },
  ...extra,
});
const good: BillingFacts = {
  keyMode: "test", checkoutSwitch: true, webhookSecretSet: true, appUrl: "https://sociaos.com",
  prices: [price("starter", 1999), price("growth", 3499), price("pro", 4999)],
  webhooks: [{ url: "https://sociaos.com/api/stripe/webhook", status: "enabled", events: WEBHOOK_EVENTS }],
  portal: { active: true, isDefault: true, updateEnabled: true, productIds: ["prod_starter", "prod_growth", "prod_pro"], updateProration: "none", cancelEnabled: true, cancelMode: "at_period_end", cardUpdate: true },
  errors: [],
};
const fixes = (f: BillingFacts, now = NOW) => assessBilling(f, now).filter((l) => l.state === "fix").map((l) => l.id);

describe("is Stripe ready to take a payment", () => {
  it("passes a complete setup", () => {
    expect(fixes(good)).toEqual([]);
    expect(readyToSell(assessBilling(good, NOW))).toBe(true);
  });
  it("flags the checkout switch, a wrong amount and a missing tax code", () => {
    const f = { ...good, checkoutSwitch: false, prices: [price("starter", 1500), price("growth", 3499, { product: { id: "prod_growth", name: "Growth", active: true, taxCode: null } }), price("pro", 4999)] };
    expect(fixes(f)).toEqual(["switch", "price-starter", "tax-growth"]);
    expect(assessBilling(f, NOW).find((l) => l.id === "price-starter")?.detail).toContain("$15");
  });
  it("flags a price that includes tax or doesn't say, since prices are shown before tax", () => {
    const withTax = (plan: PriceFacts["plan"], cents: number, taxBehavior: string | null) => price(plan, cents, { price: { id: `price_${plan}`, active: true, currency: "usd", unitAmount: cents, interval: "month", taxBehavior } });
    const f = { ...good, prices: [withTax("starter", 1999, "inclusive"), withTax("growth", 3499, null), price("pro", 4999)] };
    expect(fixes(f)).toEqual(["taxmode-starter", "taxmode-growth"]);
    expect(assessBilling(f, NOW).find((l) => l.id === "taxmode-starter")?.detail).toContain("add a new $19.99 monthly price");
    expect(assessBilling(good, NOW).find((l) => l.id === "taxmode-pro")?.detail).toContain("plus any sales tax");
  });
  it("says when yearly plans are not set up, and checks each yearly price once they are", () => {
    expect(assessBilling(good, NOW).find((l) => l.id === "yearly")).toMatchObject({ state: "info" });
    const y = (plan: PriceFacts["plan"], cents: number, extra: Partial<NonNullable<PriceFacts["price"]>> = {}): PriceFacts =>
      price(plan, cents, { price: { id: `price_${plan}_y`, active: true, currency: "usd", unitAmount: cents, interval: "year", taxBehavior: "exclusive", ...extra } });
    const right = { ...good, yearly: [y("starter", 23988), y("growth", 41988), y("pro", 59988), y("scale", 95988)] };
    expect(fixes(right)).toEqual([]);
    expect(assessBilling(right, NOW).find((l) => l.id === "yearly-pro")?.detail).toContain("$599.88 a year");
    const wrong = { ...good, yearly: [y("starter", 29990), y("growth", 41988, { interval: "month" }), y("pro", 59988, { taxBehavior: "inclusive" }), { plan: "scale" as const, configured: "missing" as const, price: null, product: null, error: null }] };
    expect(fixes(wrong)).toEqual(["yearly-starter", "yearly-growth", "yearly-pro", "yearly-scale"]);
    expect(assessBilling(wrong, NOW).find((l) => l.id === "yearly-starter")?.detail).toContain("$239.88 a year");
  });
  it("flags a webhook missing events and a portal that cancels at once", () => {
    const f = { ...good, webhooks: [{ url: "https://sociaos.com/api/stripe/webhook/", status: "enabled", events: ["checkout.session.completed"] }], portal: { ...good.portal!, cancelMode: "immediately" } };
    expect(fixes(f)).toEqual(["webhook", "portal"]);
  });
  it("during the offer, needs the standard price on each product too, so checkout keeps working after it ends", () => {
    const f = { ...good, prices: [price("starter", 1999, { standard: null }), price("growth", 3499, { standard: { id: "p", active: true, currency: "usd", unitAmount: 5999, interval: "month", taxBehavior: "exclusive" } }), price("pro", 4999)] };
    expect(fixes(f)).toEqual(["standard-starter", "standard-growth"]);
    expect(assessBilling(f, NOW).find((l) => l.id === "standard-starter")?.detail).toContain("Add a $39.99 monthly price");
    expect(assessBilling(good, NOW).find((l) => l.id === "standard-pro")?.detail).toContain("$99.99 a month");
  });
  it("after the offer, checks the standard price and drops the standard lines", () => {
    const after = { ...good, prices: [price("starter", 3999), price("growth", 6999), price("pro", 9999)] };
    expect(fixes(after, AFTER)).toEqual([]);
    expect(assessBilling(after, AFTER).some((l) => l.id.startsWith("standard-"))).toBe(false);
    expect(fixes(good, AFTER)).toEqual(["price-starter", "price-growth", "price-pro"]);
  });
  it("flags plan switching that offers a price new members don't pay", () => {
    const f = { ...good, portal: { ...good.portal!, productPrices: { prod_starter: ["price_starter"], prod_growth: ["price_old"], prod_pro: ["price_pro"] } } };
    expect(fixes(f)).toEqual(["portal"]);
    expect(assessBilling(f, NOW).find((l) => l.id === "portal")?.detail).toContain("Growth at $34.99");
    const right = { ...good, portal: { ...good.portal!, productPrices: { prod_starter: ["price_starter"], prod_growth: ["price_growth"], prod_pro: ["price_pro"] } } };
    expect(fixes(right)).toEqual([]);
  });
  it("during the offer, reminds that plan switching moves to the standard prices on January 21 and that codes wait", () => {
    const f = { ...good, promos: [{ code: "SAVE10", percentOff: 10, amountOff: null, duration: "once", durationMonths: null, expiresAt: null, maxRedemptions: null, timesRedeemed: 0, couponValid: true, appliesTo: [], firstTimeOnly: false }] } as unknown as BillingFacts;
    const lines = assessBilling(f, NOW);
    expect(lines.find((l) => l.id === "portal-switch")).toMatchObject({ state: "info" });
    expect(lines.find((l) => l.id === "portal-switch")?.detail).toContain("Starter $39.99");
    expect(lines.find((l) => l.id === "portal-switch")?.detail).toContain("Scale $159.99) and remove the launch prices from it.");
    expect(lines.find((l) => l.id === "promos-offer")).toMatchObject({ state: "info" });
    expect(assessBilling(f, AFTER).some((l) => l.id === "portal-switch" || l.id === "promos-offer")).toBe(false);
  });
  it("tells Noah to put the product id in Vercel when a plan variable holds a price id that can't be used", () => {
    const f = { ...good, prices: [price("starter", 1999), { ...price("growth", 3499), configured: "price" as const, price: null, standard: null }, price("pro", 4999)] };
    const growth = assessBilling(f, NOW).find((l) => l.id === "price-growth")?.detail ?? "";
    expect(growth).toContain("isn't exactly the advertised price (active, monthly, USD, $34.99, tax not included)");
    expect(growth).toContain("Put the Growth product id (prod_...) in STRIPE_PRICE_GROWTH");
    expect(growth).toContain("active $34.99 monthly USD price with \"Include tax in price\" set to No");
    const launchId = { ...good, prices: [price("starter", 1999), { ...price("growth", 3499), configured: "price" as const, standard: null }, price("pro", 4999)] };
    const std = assessBilling(launchId, NOW).find((l) => l.id === "standard-growth")?.detail ?? "";
    expect(std).toContain("holds a price id");
    expect(std).toContain("active $69.99 monthly USD price");
    expect(std).toContain("Keep the $34.99 price active");
  });
  it("after the offer, a launch price left in plan switching is to fix; another extra price is a note", () => {
    const after = (launchPriceIds: string[] | null) => ({ ...good, prices: [price("starter", 3999), price("growth", 6999), price("pro", 9999)], portal: { ...good.portal!, launchPriceIds, productPrices: { prod_starter: ["price_starter", "price_launch_old"], prod_growth: ["price_growth"], prod_pro: ["price_pro"] } } });
    const line = (ids: string[] | null) => assessBilling(after(ids), AFTER).find((l) => l.id === "portal-extra");
    expect(fixes(after(["price_launch_old"]), AFTER)).toEqual(["portal-extra"]);
    expect(line(["price_launch_old"])?.detail).toContain("Remove the launch price of Starter");
    expect(line(["price_launch_old"])?.detail).toContain("After January 20, 2027");
    expect(line(["price_launch_old"])?.detail).toContain("pay half of half");
    // The only price listed, and it is the launch one: both lines say so.
    const only = { ...after(["price_l"]), portal: { ...after(["price_l"]).portal, productPrices: { prod_starter: ["price_l"], prod_growth: ["price_growth"], prod_pro: ["price_pro"] } } };
    expect(fixes(only, AFTER)).toEqual(["portal-extra", "portal"]);
    // Couldn't be read: not assumed to be fine.
    expect(line(null)).toMatchObject({ state: "fix" });
    expect(line([])).toMatchObject({ state: "info", detail: expect.stringContaining("Starter") });
    expect(assessBilling(good, NOW).some((l) => l.id === "portal-extra")).toBe(false);
    // Before the end the launch price is the one plan switching must offer.
    expect(assessBilling(after(["price_launch_old"]), NOW).some((l) => l.id === "portal-extra")).toBe(false);
  });
  it("judges the first-visit offer's coupon: missing is off, anything but 50% for 3 months is to fix", () => {
    const right = { valid: true, percentOff: 50, amountOff: null, duration: "repeating", durationMonths: 3, appliesTo: [], redeemBy: null, maxRedemptions: null };
    const prices = { starter: 1999, growth: 3500, pro: 5000, scale: 7999 };
    const line = (visitCoupon: BillingFacts["visitCoupon"], now = AFTER) => assessBilling({ ...good, visitCoupon }, now).find((l) => l.id === "visit-offer");
    expect(line(undefined)).toBeUndefined();
    expect(line(null)).toMatchObject({ state: "info" });
    expect(line(null)?.detail).toContain("VISIT_OFFER_COUPON_ID");
    expect(line({ coupon: right, error: null, prices })).toMatchObject({ state: "ok", detail: expect.stringContaining("Starter $19.99, Growth $35.00, Pro $50.00, Scale $79.99") });
    expect(line({ coupon: right, error: null, prices })?.detail).not.toContain("starts");
    expect(line({ coupon: right, error: null, prices }, NOW)?.detail).toContain("The offer starts January 21, 2027");
    expect(line({ coupon: right, error: null, prices: null, pricesError: "scale has no active standard price in Stripe" })).toMatchObject({ state: "fix", detail: expect.stringContaining("scale has no active standard price") });
    expect(line({ coupon: { ...right, percentOff: 40 }, error: null })).toMatchObject({ state: "fix", detail: expect.stringContaining("40% off, not 50%") });
    expect(line({ coupon: { ...right, duration: "forever", durationMonths: null }, error: null })).toMatchObject({ state: "fix", detail: expect.stringContaining('"forever"') });
    expect(line({ coupon: { ...right, durationMonths: 6 }, error: null })).toMatchObject({ state: "fix", detail: expect.stringContaining("6 months, not 3") });
    expect(line({ coupon: null, error: "No such coupon" })).toMatchObject({ state: "fix", detail: expect.stringContaining("No such coupon") });
    expect(line({ coupon: { ...right, maxRedemptions: 100 }, error: null, prices })).toMatchObject({ state: "ok", detail: expect.stringContaining("100 times") });
  });
  it("flags no webhook for this site and no portal", () => {
    expect(fixes({ ...good, webhooks: [{ url: "https://old.example.com/api/stripe/webhook", status: "enabled", events: ["*"] }], portal: null })).toEqual(["webhook", "portal"]);
  });
});
