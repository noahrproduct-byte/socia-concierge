// Automatic trend discovery asks the active-brand rule (lib/backgroundAi) before it reads or watches anything for
// a brand: the owner turned it on, so it is kept while the brand is in use and paused while nobody opens it.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb, type Q } from "./backgroundAi/fakeDb.test-util";
import type { Decision } from "./backgroundAi/rule";
import type { CheckOpts, Gate, JobBrand } from "./backgroundAi/load";

let db: ReturnType<typeof fakeDb>;
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => db }));
// The first thing a discovery run does for a brand is read its plan; a brand that never gets that far paid for nothing.
const served: string[] = [];
vi.mock("@/lib/entitlements", () => ({ getEntitlements: async (_c: unknown, owner: string) => { served.push(owner); return { plan: "free" }; }, canUseFeature: () => false }));

const { runAutoDiscovery } = await import("./trendWatchServer");

const NOW = new Date("2026-12-06T12:00:00Z");
const rows = [
  { owner_id: "u1", brand_key: "default", seen_at: "2026-12-05T00:00:00Z", refreshed_at: "2026-12-04T00:00:00Z", auto_at: null },
  { owner_id: "u2", brand_key: "w2", seen_at: "2026-11-20T00:00:00Z", refreshed_at: "2026-11-19T00:00:00Z", auto_at: null },
];

function fakeGate(decide: (b: JobBrand) => Decision) {
  const asked: { b: JobBrand; opts?: CheckOpts }[] = [];
  const gate: Gate = {
    counts: { considered: 0, ran: 0, skippedInactive: 0, skippedUnchanged: 0, skippedSwitchedOff: 0, skippedPaused: 0, skippedUnreadable: 0 },
    prime: async () => undefined,
    check: async (b, opts) => { asked.push({ b, opts }); return decide(b); },
    finish: async () => gate.counts,
  };
  return { gate, asked };
}

beforeEach(() => {
  served.length = 0;
  db = fakeDb((q: Q) => {
    if (q.table === "trend_discovery" && q.op === "select") return { data: rows, error: null };
    if (q.table === "workspaces") return { data: [{ id: "w2", owner_id: "u2", name: "w2", is_default: false, plan_suspended_at: null, created_at: "2026-01-01" }], error: null };
    return undefined;
  });
});

describe("automatic trend discovery", () => {
  it("asks for every brand as a promise the owner made, with when its trends were last updated", async () => {
    const { gate, asked } = fakeGate(() => ({ run: true, why: "in_use" }));
    await runAutoDiscovery(db, NOW, 240_000, gate);
    expect(asked.map((a) => [a.b.ownerId, a.b.workspaceId, a.opts?.promised, a.opts?.resultAt])).toEqual([
      ["u1", null, true, "2026-12-04T00:00:00Z"],
      ["u2", "w2", true, "2026-11-19T00:00:00Z"],
    ]);
    expect(served).toEqual(["u1", "u2"]);
  });

  it("does nothing for a brand the rule pauses", async () => {
    const { gate } = fakeGate((b) => (b.ownerId === "u1" ? { run: true, why: "in_use" } : { run: false, reason: "inactive" }));
    const out = await runAutoDiscovery(db, NOW, 240_000, gate);
    expect(served).toEqual(["u1"]);
    expect(out).toMatchObject({ brands: 1, skipped: 1 });
  });
});
