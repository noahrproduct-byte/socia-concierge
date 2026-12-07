import { describe, expect, it, vi } from "vitest";

const recordCost = vi.hoisted(() => vi.fn(async () => null));
vi.mock("@/lib/costLedger/store", () => ({ recordCost }));

import { justSubmitted, recordClipSubmission } from "./cost";
import type { ClipJobRow } from "./server";

const job = (over: Partial<ClipJobRow>): ClipJobRow => ({
  id: "c1", user_id: "11111111-2222-4333-8444-555555555555", workspace_id: null, source_kind: "youtube", source_url: "https://youtu.be/x",
  source_path: null, source_minutes: 10, options: { clipModel: "clip_v1" } as ClipJobRow["options"], provider: "vizard", provider_job_id: null,
  status: "queued", credits_reserved: 75, credits_charged: null, error: null, created_at: "", updated_at: "", last_polled_at: null, finished_at: null, ...over,
});

describe("Vizard submissions in the cost ledger", () => {
  it("records only the call that handed the job to Vizard", async () => {
    expect(justSubmitted(job({}), job({ provider_job_id: "77", status: "processing" }))).toBe(true);
    expect(justSubmitted(null, job({ provider_job_id: "77" }))).toBe(true);
    // Still queued (rate limit), already submitted before, or SOCIA's own clipper (recorded through lib/aiUsage.ts).
    expect(justSubmitted(null, job({}))).toBe(false);
    expect(justSubmitted(job({ provider_job_id: "77" }), job({ provider_job_id: "77", status: "done" }))).toBe(false);
    expect(justSubmitted(null, job({ provider: "socia", provider_job_id: "t1" }))).toBe(false);

    await recordClipSubmission(job({}), job({ provider_job_id: "77", status: "processing" }));
    await recordClipSubmission(job({ provider_job_id: "77" }), job({ provider_job_id: "77" }));
    expect(recordCost).toHaveBeenCalledTimes(1);
    expect(recordCost).toHaveBeenCalledWith(expect.objectContaining({ provider: "vizard", key: "vizard:77", micros: 500_000, units: expect.objectContaining({ clip_minutes: 10, estimated: true }) }), null);
  });
});
