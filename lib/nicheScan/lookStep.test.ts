// The scan's competitor looks are acted on only in the write phase (lib/nicheScan/run.ts step): a state whose
// `look` part was forged into any other phase does nothing with it, and a write step with one hands the state to
// lib/editingKnowledge/references/scanLook.ts runScanLooks (which treats it as untrusted) and ends the scan when that
// says it is finished. Stand-ins only: no table, no model.

import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => ({ tag: "service" }) }));
vi.mock("@/lib/videoObservations/askModel", () => ({ JOB_LOOK: { askWithin: () => async () => ({ answer: null, model: "TEST", usage: null }), model: "TEST" } }));
const runScanLooks = vi.fn(async (_c: unknown, _j: unknown, _d: unknown) => ({ look: { done: [], reasons: { invalid_state: 1 } }, finished: true }));
vi.mock("@/lib/editingKnowledge/references/scanLook", async (orig) => ({ ...(await orig<typeof import("@/lib/editingKnowledge/references/scanLook")>()), runScanLooks: (...a: [unknown, unknown, unknown]) => runScanLooks(...a) }));

const { scanStepForTest } = await import("./run");
const { initialState } = await import("./plan");
const ctx = { viewerId: "u1", ownerId: "u1", workspace: { id: "ws-1" }, role: "owner", client: {}, isOwner: true } as never;
const FORGED = { queue: [{ code: "TESTforgn1", video: "https://scontent.cdninstagram.com/v/ATTACKER.mp4" }] };

describe("a forged look part and the scan's phases", () => {
  it("in the pick phase (any phase but write): left alone, nothing called", async () => {
    const s = { ...initialState("lite", "TEST", new Date("2026-12-07T10:00:00Z")), phase: "pick" as const, look: FORGED as never };
    const out = await scanStepForTest(ctx, s, new Date(), "job-1");
    expect(out.phase).toBe("write");
    expect(runScanLooks).not.toHaveBeenCalled();
  });

  it("in the write phase: handed over as it is, read as untrusted there, and the scan ends done", async () => {
    const s = { ...initialState("lite", "TEST", new Date("2026-12-07T10:00:00Z")), phase: "write" as const, look: FORGED as never };
    const out = await scanStepForTest(ctx, s, new Date(), "job-1");
    expect(runScanLooks).toHaveBeenCalledTimes(1);
    expect((runScanLooks.mock.calls[0][1] as { look: unknown }).look).toBe(FORGED);
    expect(out.phase).toBe("done");
    expect(out.look).toEqual({ done: [], reasons: { invalid_state: 1 } });
  });
});
