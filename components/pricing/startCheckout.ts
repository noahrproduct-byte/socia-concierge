// Starting a Checkout from a plan card (components/pricing/PlanCta.tsx, components/onboarding/PlanStep.tsx).
// The amount the card shows goes with the request; when checkout would charge another, the server makes no
// session and answers with the amount that applies now, which the cards then show.
import type { BillingInterval, PlanId } from "@/lib/plans";
import { priceCorrected } from "./visitOfferClock";

/** Every checkout that couldn't be started for a reason nobody has a better sentence for: no connection, no answer, not JSON. */
export const CHECKOUT_FAILED = "Checkout couldn't be started. Nothing was charged. Try again.";

/** No address to go to, with the sentence for the person: the server's own, or the one above. */
export class CheckoutProblem extends Error {}

/** What a plan card says when starting a checkout failed: never the browser's own words. */
export const checkoutProblemText = (e: unknown): string => (e instanceof CheckoutProblem ? e.message : CHECKOUT_FAILED);

/** The address to send the browser to. Throws CheckoutProblem when there is none. */
export async function startCheckout(i: { plan: Exclude<PlanId, "free">; interval: BillingInterval; shownCents: number; from?: "onboarding" }): Promise<string> {
  let j: { url?: unknown; error?: unknown; code?: unknown; cents?: unknown; half?: unknown } | null = null;
  let ok = false;
  try {
    const res = await fetch("/api/billing/checkout", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(i) });
    ok = res.ok;
    j = await res.json();
  } catch {
    throw new CheckoutProblem(CHECKOUT_FAILED);
  }
  if (j?.code === "price_changed" && typeof j.cents === "number" && i.interval === "month") await priceCorrected(i.plan, j.cents, j.half === true);
  if (!ok || typeof j?.url !== "string" || !j.url) throw new CheckoutProblem(typeof j?.error === "string" && j.error ? j.error : CHECKOUT_FAILED);
  return j.url;
}
