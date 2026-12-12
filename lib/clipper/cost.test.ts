// The Vizard wrapper (lib/clipper/cost.ts): every project Vizard accepts is
// recorded once, with the job when the caller's scope has it, through the
// cost ledger only (never ai_spend). The end-to-end version against the real
// tables, including the cancel race, is supabase/tests/costLedgerProviders.test.ts.
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ recordCostLater: vi.fn(), addSpend: vi.fn() }));
vi.mock("@/lib/costLedger/store", () => ({ recordCostLater: h.recordCostLater }));
vi.mock("@/lib/aiSpend", () => ({ addSpend: h.addSpend }));

import { clipCostScope, recordAccepted, withCostRecording } from "./cost";
import { ClipperError, type ClipperOptions, type ClipperProvider } from "./provider";
import type { ClipJobRow } from "./server";

const job = {
  id: "c1", user_id: "11111111-2222-4333-8444-555555555555", workspace_id: null, source_minutes: 10,
  options: { clipModel: "clip_v1" } as ClipJobRow["options"], credits_reserved: 75,
};
const OPTS = { clipModel: "clip_v2" } as ClipperOptions;

function provider(ids: string[]): ClipperProvider & { submitted: number } {
  const p = {
    name: "vizard", submitted: 0,
    submitJob: async () => {
      const id = ids[p.submitted++];
      if (!id) throw new ClipperError("busy", "4003", true);
      return { providerJobId: id };
    },
    getJobStatus: async () => ({ status: "processing" as const }),
    getClips: async () => [],
  };
  return p;
}
const recorded = () => h.recordCostLater.mock.calls.map((c) => c[0] as { key: string; ownerId: string | null; micros: number | null });

beforeEach(() => { h.recordCostLater.mockClear(); h.addSpend.mockClear(); });

describe("Vizard submissions in the cost ledger", () => {
  it("records each accepted project at once when the scope has the job (the poller)", async () => {
    const p = withCostRecording(provider(["vz-1", "vz-2"]));
    const { accepted } = await clipCostScope(job, async () => {
      await p.submitJob({ kind: "youtube", url: "u" }, OPTS);
      await p.submitJob({ kind: "youtube", url: "u" }, OPTS); // a second accepted project is a second bill
    });
    expect(accepted).toEqual(["vz-1", "vz-2"]);
    expect(recorded().map((e) => [e.key, e.ownerId, e.micros])).toEqual([
      ["vizard:vz-1", job.user_id, 500_000],
      ["vizard:vz-2", job.user_id, 500_000],
    ]);
  });

  it("collects projects for the create route, which records them with the job it gets back", async () => {
    const p = withCostRecording(provider(["vz-3"]));
    const { accepted } = await clipCostScope(null, () => p.submitJob({ kind: "youtube", url: "u" }, OPTS));
    expect(recorded()).toEqual([]);
    recordAccepted(job, accepted);
    expect(recorded().map((e) => e.key)).toEqual(["vizard:vz-3"]);
  });

  it("records a project accepted outside any scope as unknown, and a refused submit not at all", async () => {
    const p = withCostRecording(provider(["vz-4"]));
    await p.submitJob({ kind: "youtube", url: "u" }, OPTS);
    expect(recorded()[0]).toMatchObject({ key: "vizard:vz-4", ownerId: null, micros: null });
    await expect(p.submitJob({ kind: "youtube", url: "u" }, OPTS)).rejects.toThrow("busy");
    expect(recorded()).toHaveLength(1);
  });

  it("still records a project when the work after the submit throws", async () => {
    const p = withCostRecording(provider(["vz-5"]));
    // The create route passes the signed-in owner, so the bill is still theirs.
    await expect(clipCostScope(null, async () => {
      await p.submitJob({ kind: "youtube", url: "u" }, OPTS);
      throw new Error("db down");
    }, null, { ownerId: job.user_id })).rejects.toThrow("db down");
    expect(recorded()[0]).toMatchObject({ key: "vizard:vz-5", ownerId: job.user_id, micros: null });
  });

  it("never touches ai_spend", async () => {
    const p = withCostRecording(provider(["vz-6"]));
    await clipCostScope(job, () => p.submitJob({ kind: "youtube", url: "u" }, OPTS));
    expect(h.addSpend).not.toHaveBeenCalled();
  });
});
