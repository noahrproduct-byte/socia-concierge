// What finished experiments taught reaches Autopilot's discovery, and a failed read changes nothing (plan section 7d, item 6).
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DiscoveryInput } from "./discover";
import type { Lesson } from "../growthEngine/lessons";

const { discover, loadLessons } = vi.hoisted(() => ({ discover: vi.fn(), loadLessons: vi.fn() }));
vi.mock("./discover", async (real) => ({ ...(await real<object>()), discover }));
vi.mock("../growthEngine/store", async (real) => ({ ...(await real<object>()), loadLessons }));
vi.mock("@/lib/entitlements", async (real) => ({ ...(await real<object>()), getEntitlements: async () => ({}), canUseFeature: () => true }));
vi.mock("@/lib/aiSpend", async (real) => ({ ...(await real<object>()), aiBudgetDenied: async () => null }));
vi.mock("@/lib/workspaces", async (real) => ({ ...(await real<object>()), getWorkspace: async () => null }));
vi.mock("@/lib/studioClips/server", async (real) => ({ ...(await real<object>()), accountContext: async () => ({ brand: { strategy: { experiments: [] } } }) }));
vi.mock("./server", async (real) => ({ ...(await real<object>()), readLibrary: async () => ({ observations: [{ clipId: "c1", usedIn: [] }] }), readOpportunities: async () => [], latestPlan: async () => null }));
vi.mock("./learning", async (real) => ({ ...(await real<object>()), readLearning: async () => null }));

import { discoverBrand, type Brand } from "./run";
import { cleanMemory } from "./types";

const svc = { from: () => { const q = { update: () => q, eq: () => q, then: (ok: (v: unknown) => void) => ok({ error: null }) }; return q; } };
const brand = { settingsId: "s", ownerId: "owner1", wsId: "ws1", settings: { memory: cleanMemory({}), contentTypes: [], platforms: [], reuse: "never", notify: {}, mode: "suggest" } } as unknown as Brand;
const NOW = new Date("2026-12-23T12:00:00Z");
const lesson: Lesson = { id: "e1abc", hypothesis: "Faces first", verdict: "supported", measured: 5, line: "Supported by 5 test posts: Faces first.", at: "2026-12-10T00:00:00Z", recheck: false, since: null };
const learned = async () => { await discoverBrand(svc, brand, NOW); return (discover.mock.calls[0][0] as DiscoveryInput).learned; };

describe("lessons in Autopilot's discovery", () => {
  beforeEach(() => { discover.mockReset(); discover.mockResolvedValue({ proposals: [], memory: [], model: "m" }); loadLessons.mockReset(); });

  it("passes this brand's lessons to the model", async () => {
    loadLessons.mockResolvedValue([lesson]);
    expect((await learned()).join(" ")).toContain("Supported by 5 test posts: Faces first.");
    expect(loadLessons.mock.calls[0].slice(1, 3)).toEqual(["owner1", "ws1"]);
  });
  it("runs as before when there are none, the read failed, or it threw", async () => {
    for (const none of [() => loadLessons.mockResolvedValue([]), () => loadLessons.mockResolvedValue(null), () => loadLessons.mockRejectedValue(new Error("down"))]) {
      discover.mockClear();
      none();
      expect(await learned()).toEqual([]);
    }
  });
});
