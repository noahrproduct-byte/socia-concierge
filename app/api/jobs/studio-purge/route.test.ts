import { describe, it, expect, vi } from "vitest";

const pruned: unknown[] = [];
const stepsBefore: unknown[] = [];
const svc = {
  from: () => ({ delete: () => ({ lt: async (_c: string, at: string) => { stepsBefore.push(at); return { error: null }; } }), update: () => ({ not: () => ({ is: () => ({ select: async () => ({ data: [{ id: "c1" }], error: null }) }) }) }) }),
};
vi.mock("@/lib/cronAuth", () => ({ isCronRequest: () => true }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => svc }));
vi.mock("@/lib/analysisCache", () => ({ pruneAnalysisCache: async (s: unknown) => { pruned.push(s); return []; } }));

import { POST } from "./route";

describe("the nightly studio-purge job", () => {
  it("deletes expired kept analyses and old step records every night, whatever the traffic", async () => {
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    const res = await POST(new Request("http://x/api/jobs/studio-purge", { method: "POST" }));
    expect(await res.json()).toEqual({ kept: 1, analysesPruned: true, stepsPruned: true });
    expect(pruned).toEqual([svc]);
    // The step record keeps 30 days (lib/studioTrace/record.ts).
    expect(stepsBefore).toHaveLength(1);
    expect(Date.now() - Date.parse(String(stepsBefore[0]))).toBeGreaterThanOrEqual(30 * 86_400_000);
  });
});
