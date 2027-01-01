// /signup is told by the server which offer runs, on every visit, and the form follows it.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LAUNCH_ENDS_AT } from "@/lib/launch";

const useLaunch = vi.fn(() => false);
vi.mock("@/components/pricing/visitOfferClock", async (orig) => ({ ...(await orig<typeof import("@/components/pricing/visitOfferClock")>()), useLaunch: () => useLaunch() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, replace() {}, refresh() {} }), redirect: () => { throw new Error("redirected"); } }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ auth: {} }) }));
const { default: Layout, dynamic } = await import("./layout");
const { default: Page } = await import("./page");
const { OfferPeriod } = await import("@/components/pricing/visitOfferClock");

afterEach(() => { vi.useRealTimers(); });
describe("/signup", () => {
  it("carries the launch offer's time left at the moment it is drawn, not at the build", () => {
    expect(dynamic).toBe("force-dynamic");
    vi.useFakeTimers({ toFake: ["Date"] });
    for (const [at, left] of [[LAUNCH_ENDS_AT - 5000, 5000], [LAUNCH_ENDS_AT + 5000, 0]]) {
      vi.setSystemTime(at);
      const el = Layout({ children: "x" }) as ReactElement<{ launchLeftMs: number }>;
      expect(el.type).toBe(OfferPeriod);
      expect(el.props.launchLeftMs).toBe(left);
    }
  });
  it("reads it in the form", () => {
    renderToStaticMarkup(createElement(Page));
    expect(useLaunch).toHaveBeenCalled();
  });
});
