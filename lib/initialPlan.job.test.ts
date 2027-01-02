// The first plan's job row (lib/initialPlan.ts runInitialPlan): made before the plan is written and finished after,
// done with what happened or failed, so the welcome says a first plan is being written only while one is. The plan
// writer itself is faked; nothing is paid for.
import { beforeEach, describe, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({ jobs: [] as { kind: string; trigger: string; id: string; result?: unknown }[], finished: [] as { id: string | null; ok: boolean; result?: unknown; error?: string }[], outcome: "generated" as string | Error, order: [] as string[] }));

vi.mock("@/lib/intel/insightStore", () => ({
  startJob: async (_c: unknown, kind: string, trigger: string, opts: { result?: unknown } = {}) => { s.order.push("start"); const id = `job${s.jobs.length + 1}`; s.jobs.push({ kind, trigger, id, ...(opts.result ? { result: opts.result } : {}) }); return id; },
  finishJob: async (_c: unknown, id: string | null, o: { ok: boolean; result?: unknown; error?: string }) => { s.order.push("finish"); s.finished.push({ id, ...o }); },
}));
// Everything generateInitialPlan reaches: the brand needs no plan, nothing refuses, and the plan writer answers s.outcome.
// No first plan given yet (product_events has no initial_plan row).
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({ from: () => { const q: Record<string, unknown> = { select: () => q, eq: () => q, is: () => q, limit: async () => ({ data: [], error: null }) }; return q; } }),
}));
vi.mock("@/lib/planPermissionsServer", () => ({ refuseStart: async () => null }));
vi.mock("@/lib/strategyLoad", () => ({ readStrategy: async () => ({ v: 1 }), generateStrategy: async () => null, saveStrategy: async () => true }));
vi.mock("@/lib/instagramSync", () => ({ getIgSnapshot: async () => null }));
vi.mock("@/lib/weeklyPlanJob", () => ({ planInputsFor: async () => ({ input: {}, brand: null, evidence: null }), comingWeekLabel: () => "the week of January 4" }));
vi.mock("@/lib/events", () => ({ trackEvent: async () => undefined }));
vi.mock("@/lib/alerts", () => ({ alertsEnabled: async () => false, recordAlerts: async () => undefined }));
vi.mock("@/lib/alertDetectors", () => ({ planReadyAlert: () => ({}) }));
vi.mock("@/lib/planGenerate", () => ({
  PlanStartRefused: class extends Error {},
  generatePlan: async () => { s.order.push("write"); if (s.outcome instanceof Error) throw s.outcome; return { data: { headline: "", weeklyPlan: [] }, saved: { id: "p1" } }; },
}));

const { INITIAL_PLAN_KIND, runInitialPlan } = await import("./initialPlan");

/** A brand with no plan yet (needsInitialPlan reads plans through the person's own client). */
const ctx = {
  ownerId: "u1", viewerId: "u1", workspace: null,
  client: { from: () => { const q: Record<string, unknown> = { select: () => q, eq: () => q, is: () => q, then: (r: (v: unknown) => unknown) => Promise.resolve({ count: 0, error: null }).then(r) }; return q; } },
} as never;

beforeEach(() => {
  Object.assign(s, { jobs: [], finished: [], outcome: "generated", order: [] });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("the first plan's job row", () => {
  it("is made before the plan is written and finished as done after it", async () => {
    expect(await runInitialPlan(ctx)).toBe("generated");
    expect(s.jobs).toEqual([{ kind: INITIAL_PLAN_KIND, trigger: "onboarding", id: "job1" }]);
    expect(s.order).toEqual(["start", "write", "finish"]);
    expect(s.finished).toEqual([{ id: "job1", ok: true, result: { outcome: "generated" } }]);
  });

  it("says on the running job when the research starts after the plan, only when the caller says so", async () => {
    await runInitialPlan(ctx, { scanAfter: true });
    expect(s.jobs[0]).toEqual({ kind: INITIAL_PLAN_KIND, trigger: "onboarding", id: "job1", result: { scan_after: true } });
  });

  it("is finished as failed when writing the plan throws, never left running", async () => {
    s.outcome = new Error("overloaded");
    expect(await runInitialPlan(ctx)).toBe("failed: overloaded");
    expect(s.finished).toEqual([{ id: "job1", ok: false, error: "overloaded" }]);
  });
});
