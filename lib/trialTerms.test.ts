import { afterEach, describe, expect, it, vi } from "vitest";
import { onOldTrial } from "./trialTerms";

const NOW = Date.parse("2027-01-02T12:00:00Z");
const at = (days: number) => new Date(NOW + days * 86_400_000).toISOString();
/** A stand-in for the service client: billing_events' newest "subscription created". */
function svc(received: string | null | "error") {
  const asked: string[][] = [];
  const q = {
    select: () => q, order: () => q,
    eq: (k: string, v: string) => { asked.push([k, v]); return q; },
    limit: async () => (received === "error" ? { data: null, error: { message: "down" } } : { data: received ? [{ received_at: received }] : [], error: null }),
  };
  return { asked, client: { from: () => q } as unknown as Parameters<typeof onOldTrial>[0] };
}
afterEach(() => { vi.restoreAllMocks(); });

describe("which terms a running trial started under", () => {
  it("reads when the subscription was created: seven days is old, three is not", async () => {
    const old = svc(at(-5));
    expect(await onOldTrial(old.client, "u1", at(2), NOW)).toBe(true);
    expect(old.asked).toEqual([["user_id", "u1"], ["type", "customer.subscription.created"]]);
    expect(await onOldTrial(svc(at(-1)).client, "u1", at(2), NOW)).toBe(false);
  });
  it("asks nothing when more than today's trial is still to run, or there is no trial", async () => {
    const s = svc(at(0));
    expect(await onOldTrial(s.client, "u1", at(6), NOW)).toBe(true);
    expect(await onOldTrial(s.client, "u1", null, NOW)).toBe(false);
    expect(s.asked).toEqual([]);
  });
  it("is today's terms before the webhook has arrived, or when it can't be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await onOldTrial(svc(null).client, "u1", at(3), NOW)).toBe(false);
    expect(await onOldTrial(svc("error").client, "u1", at(2), NOW)).toBe(false);
    expect(await onOldTrial(null, "u1", at(2), NOW)).toBe(false);
  });
});
