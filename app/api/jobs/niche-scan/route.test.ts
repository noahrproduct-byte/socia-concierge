// The niche scan's scheduled job: the weekly refresh goes through the active-brand rule (refreshDue,
// lib/backgroundAi) inside the job budget; scans a person started keep running their steps as before.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => ({}) }));
const work: Promise<unknown>[] = [];
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => Promise<unknown>) => { work.push(fn()); } }));
const order: string[] = [];
vi.mock("@/lib/jobBudget", () => ({ budgetedJob: async (_job: string, fn: () => Promise<unknown>) => { order.push("budget"); return fn(); } }));
vi.mock("@/lib/nicheScan/run", () => ({
  closeStale: async () => { order.push("closeStale"); },
  refreshDue: async () => { order.push("refreshDue"); return { started: 0 }; },
  waitingJobs: async () => { order.push("waitingJobs"); return ["person-started"]; },
  runSlice: async (_svc: unknown, id: string) => { order.push(`runSlice:${id}`); return "done"; },
}));

const { POST } = await import("./route");
const call = (q = "") => POST(new Request(`https://sociaos.com/api/jobs/niche-scan${q}`, { method: "POST", headers: { authorization: "Bearer test-cron-secret" } }));

beforeEach(() => {
  work.length = 0;
  order.length = 0;
  process.env.CRON_SECRET = "test-cron-secret";
});

describe("the niche scan job", () => {
  it("starts the weekly refresh only through the active-brand rule, inside the job budget, then runs waiting scans", async () => {
    expect((await call()).status).toBe(202);
    await Promise.all(work);
    expect(order).toEqual(["closeStale", "budget", "refreshDue", "waitingJobs", "runSlice:person-started"]);
  });

  it("runs a scan a person started without asking the rule", async () => {
    await call("?job=abc");
    await Promise.all(work);
    expect(order).toEqual(["runSlice:abc"]);
  });
});
