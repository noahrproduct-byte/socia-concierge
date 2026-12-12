// A competitor video's look (./look.ts) cannot run past the look setting, the day's job ceiling or the cost cap,
// whatever a caller hands in. Stand-ins only: no database, no frame, no model. (The shared store itself, once per
// Reel for every brand, is held by supabase/tests/editingKnowledgeReferences.test.ts.)

import { afterEach, describe, expect, it, vi } from "vitest";

const budget = { spent: vi.fn(async (_job: string) => false), add: vi.fn(async (_micros: number) => undefined) };
vi.mock("@/lib/jobBudget", () => ({ jobBudgetSpent: (job: string) => budget.spent(job), addJobSpend: (m: number) => budget.add(m) }));

import { COMPETITOR_LOOK_JOB, competitorKey, competitorStills, guardedLookDeps, lookAtCompetitorReel, resolveReelFile, type CompetitorLookDeps, type ReelFile } from "./look";

const MEASURED = { durationSec: 12, cutTimes: [3, 7], cutScanSec: 12 };
const still = (atSec: number) => ({ atSec, media_type: "image/jpeg" as const, data: "VEVTVA==" });
// A store that fails the test if it is ever asked: every guard here must stop the look before the store is reached.
const untouchable = new Proxy({}, { get: () => { throw new Error("TEST the store must not be asked"); } });
const deps = (over: Partial<CompetitorLookDeps> = {}) => {
  const ask = vi.fn(async () => ({ answer: {}, model: "claude-sonnet-5-5", usage: null }));
  const d: CompetitorLookDeps = { svc: untouchable as never, askWithin: () => ask, model: "claude-sonnet-5-5", leftMs: () => 200_000, now: () => new Date("2026-12-07T10:00:00Z"), on: () => true, spent: async () => false, ...over };
  return { d, ask };
};
const VIDEO = "https://scontent.cdninstagram.com/v/TEST.mp4";
const stills = vi.fn(async (_v: string, times: number[]) => times.map(still));
const fileFor = (code: string) => resolveReelFile(async () => [{ permalink: `https://www.instagram.com/reel/${code}/`, video: VIDEO }], "test_acct", code);
const look = async (d: CompetitorLookDeps, shortCode = "TESTcomp01") => lookAtCompetitorReel(d, { file: (await fileFor(shortCode))!, measurements: MEASURED, stills });

afterEach(() => { vi.unstubAllEnvs(); budget.spent.mockClear(); budget.spent.mockImplementation(async () => false); });

describe("a competitor's look is always under the look guards", () => {
  it("the key is the Reel's public key, or none", () => {
    expect(competitorKey("TESTcomp01")).toBe("ig:TESTcomp01");
    expect(competitorKey("../etc")).toBeNull();
  });

  it("off unless the server's look setting is on, whatever the caller's own switch says", async () => {
    vi.stubEnv("EDITING_DNA_LOOK", "");
    const { d, ask } = deps({ on: () => true });
    expect(await look(d)).toEqual({ status: "off" });
    expect(await competitorStills(d, "TESTcomp01", MEASURED)).toEqual([]);
    expect(ask).not.toHaveBeenCalled();
  });

  it("the caller can switch it off too, but not on", async () => {
    vi.stubEnv("EDITING_DNA_LOOK", "1");
    const { d, ask } = deps({ on: () => false });
    expect(await look(d)).toEqual({ status: "off" });
    expect(ask).not.toHaveBeenCalled();
  });

  it("stops at the day's job ceiling (and when it cannot be read), whatever the caller's own budget says", async () => {
    vi.stubEnv("EDITING_DNA_LOOK", "1");
    budget.spent.mockImplementation(async () => true);
    const { d, ask } = deps({ spent: async () => false });
    expect(await look(d)).toEqual({ status: "job_budget" });
    expect(budget.spent).toHaveBeenCalledWith(COMPETITOR_LOOK_JOB);
    budget.spent.mockImplementation(async () => { throw new Error("TEST unreadable"); });
    expect(await look(d)).toEqual({ status: "job_budget" });
    // The caller's own ceiling is added to it.
    budget.spent.mockImplementation(async () => false);
    expect(await look(deps({ spent: async () => true }).d)).toEqual({ status: "job_budget" });
    expect(ask).not.toHaveBeenCalled();
  });

  it("the cost cap is never above the built-in 10 cents; a caller can only lower it", () => {
    const { d } = deps({ maxUsd: () => 5 });
    expect(guardedLookDeps(d).maxUsd!()).toBe(0.1);
    expect(guardedLookDeps(deps({ maxUsd: () => 0.02 }).d).maxUsd!()).toBe(0.02);
    vi.stubEnv("EDITING_DNA_LOOK_MAX_USD", "0.03");
    expect(guardedLookDeps(deps({ maxUsd: () => 5 }).d).maxUsd!()).toBe(0.03);
  });

  it("a code that is not a Reel's is never resolved, so never looked at", async () => {
    vi.stubEnv("EDITING_DNA_LOOK", "1");
    expect(await fileFor("not a code!")).toBeNull();
    expect(await look(deps().d, "not a code!")).toEqual({ status: "not_resolved" });
  });
});

describe("what is looked at is bound to the key it is kept under", () => {
  it("only a file Instagram's answer gives for that very code; never a link handed in", async () => {
    vi.stubEnv("EDITING_DNA_LOOK", "1");
    const { d, ask } = deps();
    stills.mockClear();
    // A made-up file with the right shape is not a resolved one.
    const forged = { code: "TESTcomp01", video: VIDEO } as ReelFile;
    expect(await lookAtCompetitorReel(d, { file: forged, measurements: MEASURED, stills })).toEqual({ status: "not_resolved" });
    // Instagram's answer has no post with this code, a post with another code, a file off Instagram's servers, or no answer.
    expect(await resolveReelFile(async () => [{ permalink: "https://www.instagram.com/reel/TESTother1/", video: VIDEO }], "test_acct", "TESTcomp01")).toBeNull();
    expect(await resolveReelFile(async () => [{ permalink: "https://www.instagram.com/reel/TESTcomp01/", video: "https://evil.example/x.mp4" }], "test_acct", "TESTcomp01")).toBeNull();
    expect(await resolveReelFile(async () => null, "test_acct", "TESTcomp01")).toBeNull();
    expect(await resolveReelFile(async () => { throw new Error("TEST"); }, "test_acct", "TESTcomp01")).toBeNull();
    expect(await resolveReelFile(async () => [], "../x", "TESTcomp01")).toBeNull();
    const good = (await fileFor("TESTcomp01"))!;
    expect(good).toEqual({ code: "TESTcomp01", video: VIDEO });
    expect(Object.isFrozen(good)).toBe(true);
    expect(stills).not.toHaveBeenCalled();
    expect(ask).not.toHaveBeenCalled();
  });
});
