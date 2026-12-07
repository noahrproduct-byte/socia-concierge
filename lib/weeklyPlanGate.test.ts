// A forced weekly plan run (the admin's ?force=1) builds plans nobody asked for, paid from the customer's
// credits: it asks the active-brand rule (lib/backgroundAi) first. The Sunday run only sends reminders, which
// cost no AI, and never asks.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb, type Q } from "./backgroundAi/fakeDb.test-util";
import type { Decision } from "./backgroundAi/rule";
import type { CheckOpts, Gate, JobBrand } from "./backgroundAi/load";

const asked: { b: JobBrand; opts?: CheckOpts }[] = [];
let decision: Decision = { run: true, why: "in_use" };
const finished = vi.fn();
vi.mock("./backgroundAi/load", () => ({
  openGate: (): Gate => ({
    counts: { considered: 0, ran: 0, skippedInactive: 0, skippedUnchanged: 0, skippedSwitchedOff: 0, skippedPaused: 0, skippedUnreadable: 0 },
    prime: async () => undefined,
    check: async (b: JobBrand, opts?: CheckOpts) => { asked.push({ b, opts }); return decision; },
    finish: async () => { finished(); return { considered: asked.length, ran: 0, skippedInactive: 0, skippedUnchanged: 0, skippedSwitchedOff: 0, skippedPaused: 0, skippedUnreadable: 0 }; },
  }),
}));
// The person's active workspace: their own by default; a test can make it one they were invited into.
let active: { id: string; ownerId: string; isDefault: boolean; suspended: boolean } = { id: "w1", ownerId: "u1", isDefault: false, suspended: false };
vi.mock("./workspaces", async (orig) => ({
  ...(await orig<typeof import("./workspaces")>()),
  getActiveWorkspace: async () => active,
  listWorkspaces: async () => [{ id: "w-own-2", ownerId: "u1", isDefault: false, suspended: false }, { id: "w-own-default", ownerId: "u1", isDefault: true, suspended: false }],
}));
// Past the rule, the next step reads the plan: a skipped owner never gets that far.
const entitlementReads: string[] = [];
vi.mock("./entitlements", () => ({ getEntitlements: async (_c: unknown, owner: string) => { entitlementReads.push(owner); return { plan: "free" }; }, canUseFeature: () => false }));
vi.mock("./alerts", () => ({ alertsEnabled: async () => false, recordAlerts: async () => undefined }));

const { runWeeklyPlans } = await import("./weeklyPlanJob");

// A Sunday evening in UTC, when the reminder is due.
const SUNDAY = new Date("2026-12-06T19:00:00Z");
let db: ReturnType<typeof fakeDb>;

beforeEach(() => {
  asked.length = 0;
  entitlementReads.length = 0;
  finished.mockClear();
  decision = { run: true, why: "in_use" };
  active = { id: "w1", ownerId: "u1", isDefault: false, suspended: false };
  db = fakeDb((q: Q) => (q.table === "workspaces" && q.op === "select" ? { data: [{ owner_id: "u1" }], error: null } : undefined));
});

describe("forced weekly plans", () => {
  it("ask the rule for the owner's active brand before anything paid", async () => {
    await runWeeklyPlans(db, SUNDAY, 280_000, true);
    expect(asked.map((a) => a.b)).toEqual([{ ownerId: "u1", workspaceId: "w1" }]);
    expect(entitlementReads).toEqual(["u1"]);
    expect(finished).toHaveBeenCalled();
  });

  it("skip a brand nobody uses, and say why in the run's counts", async () => {
    decision = { run: false, reason: "inactive" };
    const run = await runWeeklyPlans(db, SUNDAY, 280_000, true);
    expect(entitlementReads).toEqual([]);
    expect(run.skipped.not_in_use).toBe(1);
    expect(run.generated).toBe(0);
  });

  it("leave the Sunday reminders alone: they cost no AI and never ask", async () => {
    decision = { run: false, reason: "inactive" };
    await runWeeklyPlans(db, SUNDAY, 280_000, false);
    expect(asked).toEqual([]);
    expect(finished).not.toHaveBeenCalled();
  });

  it("plan for the owner's own brand when their active workspace is one they were invited into", async () => {
    active = { id: "w-someone-elses", ownerId: "someone-else", isDefault: false, suspended: false };
    await runWeeklyPlans(db, SUNDAY, 280_000, true);
    expect(asked.map((a) => a.b)).toEqual([{ ownerId: "u1", workspaceId: "w-own-default" }]);
  });
});
