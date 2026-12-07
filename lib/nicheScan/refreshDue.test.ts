// The weekly niche research asks the active-brand rule (lib/backgroundAi) before it starts a scan for a brand,
// so a brand nobody uses gets no paid research; scans a person starts never come through here.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb, filterOf, type Q } from "../backgroundAi/fakeDb.test-util";
import type { Decision } from "../backgroundAi/rule";
import type { CheckOpts, Gate, JobBrand } from "../backgroundAi/load";

let db: ReturnType<typeof fakeDb>;
vi.mock("../supabase/service", () => ({ createServiceClient: () => db }));
vi.mock("../entitlements", () => ({ getEntitlements: async () => ({ plan: "growth" }), canUseFeature: () => true }));

const { refreshDue } = await import("./run");

const NOW = new Date("2026-12-06T12:00:00Z");
const U = "11111111-1111-1111-1111-111111111111";
const due = ["wA", "wB", "wC"].map((w, i) => ({ niche: `${U}:${w}:playbook:v1`, updated_at: `2026-11-1${i}T00:00:00Z` }));

function fakeGate(decide: (b: JobBrand) => Decision) {
  const asked: { b: JobBrand; opts?: CheckOpts }[] = [];
  const gate: Gate = {
    counts: { considered: 0, ran: 0, skippedInactive: 0, skippedUnchanged: 0, skippedSwitchedOff: 0, skippedPaused: 0, skippedUnreadable: 0 },
    prime: async () => undefined,
    check: async (b, opts) => { asked.push({ b, opts }); return decide(b); },
    finish: vi.fn(async () => gate.counts),
  };
  return { gate, asked };
}

const scansStarted = () => db.log.filter((q) => q.table === "intelligence_jobs" && q.op === "insert").map((q) => (q.payload as { workspace_id: string }).workspace_id);

beforeEach(() => {
  db = fakeDb((q: Q) => {
    if (q.table === "niche_trends" && q.op === "select" && filterOf(q, "niche", "like")) return { data: q.range?.[0] === 0 ? due : [], error: null };
    if (q.table === "workspaces") return { data: ["wA", "wB", "wC"].map((id) => ({ id, owner_id: U, name: id, is_default: false, plan_suspended_at: null, created_at: "2026-01-01" })), error: null };
    if (q.table === "intelligence_jobs" && q.op === "insert") return { data: { id: `job-${(q.payload as { workspace_id: string }).workspace_id}` }, error: null };
    return undefined;
  });
});

describe("the weekly niche research", () => {
  it("asks the rule for every due brand, with the playbook's age and a way to tell whether anything is new", async () => {
    const { gate, asked } = fakeGate(() => ({ run: false, reason: "inactive" }));
    const out = await refreshDue(db, NOW, 2, gate);
    expect(asked.map((a) => a.b.workspaceId)).toEqual(["wA", "wB", "wC"]);
    expect(asked[0].opts?.resultAt).toBe("2026-11-10T00:00:00Z");
    expect(typeof asked[0].opts?.changed).toBe("function");
    expect(out.started).toBe(0);
    expect(gate.finish).toHaveBeenCalled();
  });

  it("starts paid research only for brands the rule lets through, up to the run's limit", async () => {
    const { gate } = fakeGate((b) => (b.workspaceId === "wB" ? { run: false, reason: "inactive" } : { run: true, why: "in_use" }));
    const out = await refreshDue(db, NOW, 2, gate);
    expect(scansStarted()).toEqual(["wA", "wC"]);
    expect(out.started).toBe(2);
  });

  it("never starts anything for a brand that was skipped", async () => {
    const { gate } = fakeGate(() => ({ run: false, reason: "switched_off" }));
    await refreshDue(db, NOW, 2, gate);
    expect(scansStarted()).toEqual([]);
  });

  it("stops at once when it can't see which brands are in use", async () => {
    const { gate, asked } = fakeGate(() => ({ run: false, reason: "unreadable" }));
    await refreshDue(db, NOW, 2, gate);
    expect(asked).toHaveLength(1);
    expect(scansStarted()).toEqual([]);
  });
});
