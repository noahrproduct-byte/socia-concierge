// The daily run's experiment steps, in the order they depend on each other (growth engine plan, sections 7d and 7e).
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ calls: [] as string[], stored: {} as Record<string, { title: string }[]>, loadLessons: vi.fn(), recordSince: vi.fn(), readStrategy: vi.fn(), loadExperiments: vi.fn() }));
vi.mock("../entitlements", async (real) => ({ ...(await real<object>()), getEntitlements: async () => ({}) }));
vi.mock("../api/sources", async (real) => ({ ...(await real<object>()), loadSources: async () => ({ ig: null, yt: null, profile: null, now: new Date("2026-12-23T12:00:00Z") }) }));
vi.mock("../strategyLoad", async (real) => ({ ...(await real<object>()), readStrategy: m.readStrategy }));
vi.mock("./insightStore", () => ({ startJob: async () => null, finishJob: async () => undefined, storeInsights: async (_c: unknown, [p]: string[], d: { title: string }[]) => { m.calls.push(`store ${p}`); m.stored[p] = d; return { added: 0, updated: 0, superseded: 0 }; } }));
const result = { verdict: "supported", interpretation: "3 test posts measured. Good.", nextAction: "Make it a regular part of your plan.", tests: [], planned: 3, published: 3, measured: 3, beat: 3, medianMultiplier: 1.5 };
vi.mock("../experimentsLoad", () => ({ loadExperiments: m.loadExperiments }));
const experiments = ({ posts: [], rows: [{ id: "e1done", hypothesis: "Done one", status: "done", result }, { id: "e2run", hypothesis: "Running one", status: "running", result }] });
vi.mock("../growthEngine/store", async (real) => ({ ...(await real<object>()), recordExperiments: async () => { m.calls.push("record"); return true; }, loadLessons: m.loadLessons }));
vi.mock("../growthEngine/since", () => ({ recordSince: m.recordSince }));

import { runInsights } from "./runIntel";

const ctx = { client: {}, ownerId: "o", workspace: { id: "w" } } as never;
const lesson = { id: "e1done", hypothesis: "Done one", verdict: "supported", measured: 3, line: "Supported.", at: "2026-12-10T00:00:00Z", recheck: "stopped", since: null };
const titles = (p: string) => m.stored[p]?.map((d) => d.title);

describe("the daily run's experiment steps", () => {
  beforeEach(() => {
    m.calls.length = 0; m.stored = {};
    m.readStrategy.mockReset().mockResolvedValue({ experiments: [] });
    m.loadExperiments.mockReset().mockResolvedValue(experiments);
    m.recordSince.mockReset().mockImplementation(async () => { m.calls.push("since"); return 0; });
    m.loadLessons.mockReset().mockImplementation(async () => { m.calls.push("lessons"); return [lesson]; });
  });
  it("records the results, then how regular posts did, then reads the lessons", async () => {
    await runInsights(ctx, "cron");
    expect(m.calls.filter((c) => !c.startsWith("store"))).toEqual(["record", "since", "lessons"]);
    expect(m.recordSince.mock.calls[0].slice(1, 3)).toEqual(["o", "w"]);
  });
  it("makes one finding of each experiment: the lesson once it has ended", async () => {
    await runInsights(ctx, "cron");
    expect(titles("experiments")).toEqual(["Experiment supported: Running one"]);
    expect(titles("experiment_lessons")).toEqual(["Worth testing again: Done one"]);
  });
  it("leaves the kept findings alone when the lessons can't be read, and goes on when the regular posts can't", async () => {
    m.recordSince.mockRejectedValue(new Error("down"));
    m.loadLessons.mockResolvedValue(null);
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await runInsights(ctx, "cron");
    quiet.mockRestore();
    expect(titles("experiment_lessons")).toBeUndefined();
    expect(titles("experiments")).toBeUndefined();
  });
  it("leaves the experiments' findings alone when their test posts can't be read", async () => {
    m.loadExperiments.mockRejectedValueOnce(new Error("down"));
    await runInsights(ctx, "cron");
    expect(titles("experiments")).toBeUndefined();
    expect(titles("experiment_lessons")).toHaveLength(1);
  });
  it("reads no lessons without the strategy", async () => {
    m.readStrategy.mockRejectedValue(new Error("down"));
    await runInsights(ctx, "cron");
    expect(m.loadLessons).not.toHaveBeenCalled();
  });
});
