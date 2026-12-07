import { describe, expect, it, vi } from "vitest";

vi.mock("next/server", () => ({ after: () => { throw new Error("outside a request"); }, NextResponse: { json: () => null } }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => null }));

import { loadGuardFacts, summarizeGuard } from "./admin";

const NOW = new Date("2026-12-07T12:00:00Z");

describe("summarizeGuard", () => {
  it("counts open and uncertain reservations, shadow refusals by reason and spend by source", () => {
    const s = summarizeGuard({
      pending: [
        { status: "reserved", reserved_micro_usd: "300", provider: "anthropic" },
        { status: "uncertain", reserved_micro_usd: 700, provider: "vizard" },
        { status: "uncertain", reserved_micro_usd: 100, provider: "anthropic" },
      ],
      wouldRefuse: [
        { would_refuse: "account_source_ceiling", reserved_micro_usd: 50, source: "user" },
        { would_refuse: "account_source_ceiling", reserved_micro_usd: 25, source: "background" },
        { would_refuse: "duplicate", reserved_micro_usd: 10, source: "user" },
      ],
      totals: [
        { scope: "system:user", bucket: "month:2026-12", micros: 1000 }, { scope: "system:user", bucket: "month:2026-12", micros: "500" },
        { scope: "system:user", bucket: "pending", micros: 300 }, { scope: "system:background", bucket: "month:2026-11", micros: 9999 },
      ],
    }, NOW, "shadow");
    expect(s.mode).toBe("shadow");
    expect(s.reserved).toEqual({ count: 1, micros: 300 });
    expect(s.uncertain).toEqual({ count: 2, micros: 800, byProvider: [{ provider: "vizard", count: 1, micros: 700 }, { provider: "anthropic", count: 1, micros: 100 }] });
    expect(s.wouldRefuse[0]).toEqual({ reason: "account_source_ceiling", count: 2, micros: 75, bySource: { user: 1, background: 1 } });
    expect(s.bySource).toEqual([
      { source: "user", settledMicros: 1500, pendingMicros: 300 },
      { source: "background", settledMicros: 0, pendingMicros: 0 },
      { source: "free", settledMicros: 0, pendingMicros: 0 },
    ]);
  });

  it("is null, never zero, when the ledger can't be read", async () => {
    expect(await loadGuardFacts(null, NOW)).toBeNull();
    const failing = { from: () => { const q = { select: () => q, in: () => q, not: () => q, gte: () => q, limit: () => q, then: (r: (v: unknown) => void) => r({ data: null, error: { message: "missing" } }) }; return q; } };
    expect(await loadGuardFacts(failing, NOW)).toBeNull();
  });
});
