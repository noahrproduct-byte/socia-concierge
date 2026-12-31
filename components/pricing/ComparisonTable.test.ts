// The comparison table on /pricing says the prices and credits of the cards above it, whatever the device's date and
// whenever the module was loaded, and with the first-visit offer on screen.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LAUNCH_ENDS_AT } from "@/lib/launch";
import type { LiveOffer } from "@/lib/visitOffer";

let offer: LiveOffer | null = null;
vi.mock("./visitOfferClock", async (orig) => {
  const real = await orig<typeof import("./visitOfferClock")>();
  // The period is the real one (OfferPeriod); only the live offer, which a server render never has, is given.
  return { ...real, useShownPrice: () => { const shown = real.useShownPrice(); const launch = real.useLaunch(); return (plan: Parameters<typeof shown>[0], listed?: number) => (offer ? real.priceShown(plan, { launch, offer, corrected: {}, listed: listed ?? 0 }) : shown(plan, listed)); } };
});

const MONTH = 30 * 24 * 60 * 60_000;
const text = (m: string) => m.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
/** The table, loaded and drawn on a device whose date is `device`, with the time left the server said. */
async function table(launchLeftMs: number, device: number) {
  vi.resetModules(); vi.setSystemTime(device);
  const { OfferPeriod } = await import("./visitOfferClock");
  const { default: ComparisonTable } = await import("./ComparisonTable");
  const m = renderToStaticMarkup(createElement(OfferPeriod, { launchLeftMs } as Parameters<typeof OfferPeriod>[0], createElement(ComparisonTable)));
  const head = [...m.split("</thead>")[0].split("<th ").slice(2)].map((c) => text(`<th ${c}`));
  const credits = [...m.split("AI credits a month")[1].split("</tr>")[0].matchAll(/<td.*?<\/td>/g)].map((c) => text(c[0]));
  return { m, head, credits };
}
const LAUNCH = { head: ["Free $0/mo", "Starter $19.99/mo", "Growth $34.99/mo", "Pro $49.99/mo", "Scale $79.99/mo"], credits: ["300", "1,800", "3,300", "4,800", "9,000"] };
const STANDARD = { head: ["Free $0/mo", "Starter $39.99/mo", "Growth $69.99/mo", "Pro $99.99/mo", "Scale $159.99/mo"], credits: ["300", "1,800", "3,300", "7,200", "13,500"] };

beforeEach(() => { offer = null; vi.useFakeTimers({ toFake: ["Date"] }); });
afterEach(() => { vi.useRealTimers(); });

describe("the comparison table", () => {
  it("in the launch period: the launch prices, also with the device a month ahead, and the same markup as the server's", async () => {
    const server = await table(MONTH / 2, LAUNCH_ENDS_AT - MONTH / 2);
    expect(server).toMatchObject(LAUNCH);
    expect((await table(MONTH / 2, LAUNCH_ENDS_AT + MONTH)).m).toBe(server.m);
  });
  it("after it: the standard prices, also with the device a month behind, and the same markup as the server's", async () => {
    const server = await table(0, LAUNCH_ENDS_AT + MONTH);
    expect(server).toMatchObject(STANDARD);
    expect((await table(0, LAUNCH_ENDS_AT - MONTH)).m).toBe(server.m);
  });
  it("with the first-visit offer: Stripe's half price and what follows it, with the credits that go with each", async () => {
    offer = { status: "open", now: 0, endsAt: 300_000, prices: { starter: 2000, growth: 3500, pro: 5000, scale: 8000 } };
    const t = await table(0, LAUNCH_ENDS_AT + MONTH);
    expect(t.head).toEqual(["Free $0/mo", "Starter $20.00/mo for 3 months then $39.99/mo", "Growth $35.00/mo for 3 months then $69.99/mo", "Pro $50.00/mo for 3 months then $99.99/mo", "Scale $80.00/mo for 3 months then $159.99/mo"]);
    expect(t.credits).toEqual(["300", "1,800", "3,300", "4,800 for 3 months, then 7,200", "9,000 for 3 months, then 13,500"]);
  });
});
