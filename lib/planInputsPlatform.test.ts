// Every plan SOCIA starts by itself (from the Manager, after onboarding, a forced weekly run) is for the brand's
// biggest connected audience, not the first platform in the account-wide list.
import { beforeEach, describe, expect, it, vi } from "vitest";

const loadSources = vi.fn();
const platformSummaries = vi.fn();
vi.mock("./api/sources", () => ({ loadSources: (...a: unknown[]) => loadSources(...a) }));
vi.mock("./api/read", () => ({ platformSummaries: (...a: unknown[]) => platformSummaries(...a) }));
vi.mock("./entitlements", () => ({ getEntitlements: async () => ({ plan: "growth" }), canUseFeature: () => true }));
vi.mock("./profile", () => ({ getProfile: async () => ({ brand_name: "Corner Bakery", niche: "Bakery", platforms: ["YouTube", "Instagram"], goals: "", brand_detail: null }) }));
vi.mock("./planOutcomesLoad", () => ({ recentPlanOutcomes: async () => [] }));
vi.mock("./planEvidence", () => ({ loadEvidence: async () => ({}) }));
vi.mock("./planMixLoad", () => ({ startingMix: async () => null }));
vi.mock("./workspaces", async (orig) => ({ ...(await orig<typeof import("./workspaces")>()), competitorScopeId: async () => null }));
import { planInputsFor } from "./weeklyPlanJob";

const ws = { id: "w2", ownerId: "o1", isDefault: false } as never;
const row = (platform: string, audience: number | null, connected = true) => ({ platform, connected, audience, audienceLabel: "followers" });

describe("the platform a plan is for", () => {
  beforeEach(() => { loadSources.mockReset().mockResolvedValue({}); platformSummaries.mockReset(); vi.spyOn(console, "warn").mockImplementation(() => undefined); });
  it("is the biggest connected audience of the brand it is made for", async () => {
    platformSummaries.mockResolvedValue([row("youtube", 364), row("instagram", 12074)]);
    const r = await planInputsFor({} as never, "o1", ws, null);
    expect(r?.input.platform).toBe("Instagram");
    expect(r?.platform).toMatchObject({ name: "Instagram", why: "biggest", audience: 12074 });
    expect(loadSources.mock.calls[0][0]).toMatchObject({ ownerId: "o1", workspace: { id: "w2" } });
  });
  it("stays the account's choice, with no reason given, when the counts can't be read", async () => {
    platformSummaries.mockRejectedValue(new Error("down"));
    const r = await planInputsFor({} as never, "o1", ws, null);
    expect(r?.input.platform).toBe("YouTube");
    expect(r?.platform).toEqual({ name: "YouTube", why: null, audience: null, audienceLabel: null });
  });
});
