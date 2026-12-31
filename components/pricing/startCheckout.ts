// Starting a Checkout from a plan card (components/pricing/PlanCta.tsx, components/onboarding/PlanStep.tsx).
// The amount the card shows goes with the request; when checkout would charge another, the server makes no
// session and answers with the amount that applies now, which the cards then show.
import type { BillingInterval, PlanId } from "@/lib/plans";
import { priceCorrected } from "./visitOfferClock";

/** The address to send the browser to. Throws the sentence to show when there is none. */
export async function startCheckout(i: { plan: Exclude<PlanId, "free">; interval: BillingInterval; shownCents: number; from?: "onboarding" }): Promise<string> {
  const failed = "Checkout couldn't be started. Nothing was charged. Try again.";
  const res = await fetch("/api/billing/checkout", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(i) });
  const j = (await res.json().catch(() => null)) as { url?: string; error?: string; code?: string; cents?: number } | null;
  if (j?.code === "price_changed" && typeof j.cents === "number" && i.interval === "month") await priceCorrected(i.plan, j.cents);
  if (!res.ok || !j?.url) throw new Error(j?.error || failed);
  return j.url;
}
