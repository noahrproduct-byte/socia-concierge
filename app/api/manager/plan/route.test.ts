import { beforeEach, describe, expect, it, vi } from "vitest";

const startStepPlan = vi.fn();
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) } }) }));
vi.mock("@/lib/context", () => ({ resolveContext: async () => ({ client: {}, ownerId: "o1", viewerId: "u1", workspace: null }) }));
vi.mock("@/lib/crossSite", () => ({ refuseCrossSite: () => null }));
vi.mock("@/lib/rateLimit", () => ({ perUserLimit: async () => null }));
vi.mock("@/lib/planStepsServer", () => ({ startStepPlan: (...a: unknown[]) => startStepPlan(...a) }));
const platform = { name: "Instagram", why: "biggest", audience: 12074, audienceLabel: "followers" };
vi.mock("@/lib/weeklyPlanJob", () => ({ isTimeZone: () => true, planInputsFor: async () => ({ input: { clientHandle: "Corner Bakery", niche: "Bakery", platform: "Instagram" }, platform }) }));
vi.mock("@/lib/instagramSync", () => ({ getIgSnapshot: async () => null }));
// Who may start a plan is tested in app/api/plans.permissions.test.ts; here the owner starts one.
vi.mock("@/lib/planPermissionsServer", () => ({ refuseStart: async () => null }));
import { POST } from "./route";

describe("a plan started from the Manager", () => {
  beforeEach(() => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test");
    startStepPlan.mockReset().mockResolvedValue({ plan: { id: "p1", data: { weekOf: "2026-12-21" }, created_at: "2026-12-20T19:00:00Z" }, usage: null });
  });
  it("is for the platform its inputs name, and says which and why", async () => {
    const res = await POST(new Request("http://localhost/api/manager/plan", { method: "POST", body: JSON.stringify({ week: "next", today: "2026-12-20", tz: "UTC", force: true }) }));
    expect(res.status).toBe(200);
    expect(startStepPlan.mock.calls[0][1]).toMatchObject({ platform: "Instagram", weekOf: "2026-12-21" });
    expect((await res.json()).platform).toEqual(platform);
  });
});
