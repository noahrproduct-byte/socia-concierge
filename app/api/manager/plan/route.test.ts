import { beforeEach, describe, expect, it, vi } from "vitest";

const startStepPlan = vi.fn();
const readNow = vi.fn();
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) } }) }));
vi.mock("@/lib/context", () => ({ resolveContext: async () => ({ client: {}, ownerId: "o1", viewerId: "u1", workspace: null }) }));
vi.mock("@/lib/crossSite", () => ({ refuseCrossSite: () => null }));
vi.mock("@/lib/rateLimit", () => ({ perUserLimit: async () => null }));
vi.mock("@/lib/planStepsServer", () => ({ startStepPlan: (...a: unknown[]) => startStepPlan(...a) }));
vi.mock("@/lib/weeklyPlanJob", () => ({ isTimeZone: () => true, planInputsFor: async () => ({ input: { clientHandle: "Corner Bakery", niche: "Bakery", platform: "YouTube" } }) }));
vi.mock("@/lib/instagramSync", () => ({ getIgSnapshot: async () => null }));
vi.mock("@/lib/entitlements", () => ({ getEntitlements: async () => ({}) }));
vi.mock("@/lib/briefingLoad", () => ({ readNow: (...a: unknown[]) => readNow(...a) }));
import { POST } from "./route";

const ask = () => POST(new Request("http://localhost/api/manager/plan", { method: "POST", body: JSON.stringify({ week: "next", today: "2026-12-20", tz: "UTC", force: true }) }));
const planned = () => (startStepPlan.mock.calls[0][1] as { platform: string }).platform;

describe("which platform a plan from the Manager is for", () => {
  beforeEach(() => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test");
    startStepPlan.mockReset().mockResolvedValue({ plan: { id: "p1", data: { weekOf: "2026-12-21" }, created_at: "2026-12-20T19:00:00Z" }, usage: null });
    readNow.mockReset();
  });
  it("is the brand's biggest connected audience, not the first one chosen for the account", async () => {
    readNow.mockResolvedValue({ rows: [{ platform: "youtube", connected: true, audience: 364, audienceLabel: "subscribers" }, { platform: "instagram", connected: true, audience: 12074, audienceLabel: "followers" }] });
    const res = await ask();
    expect(res.status).toBe(200);
    expect(planned()).toBe("Instagram");
    expect((await res.json()).platform).toEqual({ name: "Instagram", why: "biggest", audience: 12074, audienceLabel: "followers" });
  });
  it("stays the account's choice, with no reason given, when the counts can't be read", async () => {
    readNow.mockRejectedValue(new Error("down"));
    expect((await (await ask()).json()).platform).toEqual({ name: "YouTube", why: null, audience: null, audienceLabel: null });
    expect(planned()).toBe("YouTube");
  });
});
