// The niche scan's competitor looks (./scanLook.ts) with stand-ins: the job's state is untrusted (read strictly, and
// nothing in it chooses a video, a key or a count), off with the look setting or the switch off, the paid-look cap
// held in the server's own counters, never thrown into the scan, and never begun without the time for one. The real
// tables, a forged state end to end and the pay-once rule across brands are in
// supabase/tests/editingKnowledgeReferences.test.ts.

import { afterEach, describe, expect, it, vi } from "vitest";

const budget = { spent: vi.fn(async (_job: string) => false), add: vi.fn(async (_micros: number) => undefined) };
vi.mock("@/lib/jobBudget", () => ({ jobBudgetSpent: (job: string) => budget.spent(job), addJobSpend: (m: number) => budget.add(m) }));
const counters = new Map<string, number>();
const rate = { fail: false };
vi.mock("@/lib/oauth/runtime", () => ({
  rateHit: async (key: string, _w: number, limit: number) => {
    if (rate.fail) return "unavailable";
    const n = (counters.get(key) ?? 0) + 1;
    if (n > limit) return "limited";
    counters.set(key, n);
    return "ok";
  },
}));

import { SCAN_LOOKS, newLookState, plannedOf, reserveLook, runScanLooks, studiedFacts, type ScanLookDeps } from "./scanLook";

const VIDEO = "https://scontent.cdninstagram.com/v/TEST.mp4";
const EDIT = { durationSec: 12, measuredSec: 12, cuts: [3, 7], cutsPer10s: 1.7, medianShotSec: 4, firstCutSec: 3 };
const watched = (code: string, over: Record<string, unknown> = {}) => ({ id: code, url: `https://www.instagram.com/reel/${code}/`, platform: "instagram", handle: "test_acct", video: VIDEO, editing: EDIT, ...over });
// A store and a database that fail the test if they are ever asked.
const untouchable = new Proxy({}, { get: () => { throw new Error("TEST must not be asked"); } });
const ctx = { client: untouchable, ownerId: "owner", workspace: { id: "ws" } };
const deps = (over: Partial<ScanLookDeps> = {}) => {
  const ask = vi.fn(async () => ({ answer: {}, model: "claude-sonnet-5-5", usage: null }));
  const stills = vi.fn(async (_v: string, times: number[]) => times.map((atSec) => ({ atSec, media_type: "image/jpeg" as const, data: "VEVTVA==" })));
  const read = vi.fn(async () => [{ permalink: "https://www.instagram.com/reel/TESTq00001/", video: VIDEO }]);
  const reserve = vi.fn(async () => true);
  const d: ScanLookDeps = {
    access: async () => true,
    look: { svc: untouchable as never, askWithin: () => ask, model: "claude-sonnet-5-5", leftMs: () => 65_000, now: () => new Date("2026-12-07T10:00:00Z") },
    read, stills, reserve, ...over,
  };
  return { d, ask, stills, read, reserve };
};
const job = (look: unknown = newLookState()) => ({ look, watched: { R1: watched("TESTq00001") } });

afterEach(() => { vi.unstubAllEnvs(); budget.spent.mockClear(); budget.add.mockClear(); counters.clear(); rate.fail = false; });

describe("what a step may take from the job's state", () => {
  it("only the account and the measurement of a studied Instagram Reel, each to its shape; never a link", () => {
    const facts = studiedFacts({
      a: watched("TESTq00001"),
      b: watched("TESTq00002", { handle: "../evil" }),
      c: watched("TESTq00003", { editing: { durationSec: -1, measuredSec: 1, cuts: [] } }),
      d: watched("TESTq00004", { platform: "youtube" }),
      e: "not a reel",
    });
    expect([...facts.keys()]).toEqual(["TESTq00001"]);
    expect(facts.get("TESTq00001")).toEqual({ handle: "test_acct", planned: { durationSec: 12, cutTimes: [3, 7], cutScanSec: 12 } });
    expect(JSON.stringify([...facts.values()])).not.toContain("cdninstagram");
    expect(studiedFacts(null).size).toBe(0);
    expect(plannedOf({ durationSec: 40, measuredSec: 30, cuts: [5, 29.9, 31] })).toEqual({ durationSec: 40, cutTimes: [5, 29.9], cutScanSec: 30 });
  });

  it("a look part that is not exactly its shape (a forged queue, extra fields, a wrong type) ends the looks: nothing is read, taken or asked", async () => {
    vi.stubEnv("EDITING_DNA_LOOK", "1");
    for (const forged of [
      { queue: [{ ref: "x", code: "TESTq00001", video: "https://scontent.cdninstagram.com/v/ATTACKER.mp4", planned: {} }], reasons: {} },
      { done: [], reasons: {}, extra: 1 },
      { done: ["../x"], reasons: {} },
      { done: [], reasons: { ok: -1 } },
      "look",
      null,
    ]) {
      const { d, ask, stills, read, reserve } = deps();
      expect(await runScanLooks(ctx as never, job(forged), d)).toEqual({ look: { done: [], reasons: { invalid_state: 1 } }, finished: true });
      for (const f of [ask, stills, read, reserve, budget.add]) expect(f).not.toHaveBeenCalled();
    }
  });
});

describe("a step of the scan's looks", () => {
  it("the look setting off: finished at once; nothing is read, taken, asked or written", async () => {
    vi.stubEnv("EDITING_DNA_LOOK", "");
    const { d, ask, stills, read, reserve } = deps();
    const access = vi.fn(async () => true);
    expect(await runScanLooks(ctx as never, job(), { ...d, access })).toEqual({ look: { done: [], reasons: { setting_off: 1 } }, finished: true });
    for (const f of [ask, stills, read, reserve, access, budget.spent, budget.add]) expect(f).not.toHaveBeenCalled();
  });

  it("the knowledge switch off (or unreadable): finished; nothing is read or asked", async () => {
    vi.stubEnv("EDITING_DNA_LOOK", "1");
    for (const access of [async () => false, async () => { throw new Error("TEST"); }]) {
      const { d, ask, stills, read } = deps({ access });
      expect(await runScanLooks(ctx as never, job(), d)).toEqual({ look: { done: [], reasons: { switch_off: 1 } }, finished: true });
      for (const f of [ask, stills, read]) expect(f).not.toHaveBeenCalled();
    }
  });

  it("a database that fails: counted, finished, nothing thrown, nothing asked", async () => {
    vi.stubEnv("EDITING_DNA_LOOK", "1");
    const { d, ask } = deps();
    const r = await runScanLooks(ctx as never, job(), d);
    expect([r.finished, r.look.reasons]).toEqual([true, { failed: 1 }]);
    expect(ask).not.toHaveBeenCalled();
  });

  it("without time for Instagram's answer, stills and a look, nothing is begun and the step is not finished", async () => {
    vi.stubEnv("EDITING_DNA_LOOK", "1");
    const refs = { from: () => { const c = { select: () => c, eq: () => c, then: (a: (v: unknown) => unknown) => Promise.resolve({ data: [{ id: "r1", content_url: "https://www.instagram.com/reel/TESTq00001/" }], error: null }).then(a) }; return c; } };
    const { d, stills, read } = deps();
    const r = await runScanLooks({ ...ctx, client: refs } as never, job(), { ...d, look: { ...d.look, leftMs: () => SCAN_LOOKS.metaMs + SCAN_LOOKS.stillsMs + 20_000 } });
    expect([r.finished, r.look]).toEqual([false, { done: [], reasons: {} }]);
    expect(stills).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
  });
});

describe("the cap on paid looks lives in the server's own counters", () => {
  const s = { jobId: "job-1", wsId: "ws-1", ownerId: "owner-1" };
  const NOW = new Date("2026-12-07T10:00:00Z");

  it("at most SCAN_LOOKS.max a job, perWorkspaceDay a brand and perOwnerDay an account; an unreadable counter refuses", async () => {
    const got: boolean[] = [];
    for (let i = 0; i < SCAN_LOOKS.max + 2; i++) got.push(await reserveLook(s, NOW));
    expect(got.filter(Boolean)).toHaveLength(SCAN_LOOKS.max);
    // A new job (which the owner's session could insert) is still held by the brand's day.
    let more = 0;
    for (let j = 0; j < 10; j++) for (let i = 0; i < SCAN_LOOKS.max; i++) if (await reserveLook({ ...s, jobId: `job-${j + 2}` }, NOW)) more++;
    expect(more + SCAN_LOOKS.max).toBe(SCAN_LOOKS.perWorkspaceDay);
    // Another brand of the same account: held by the account's day.
    let other = 0;
    for (let w = 0; w < 10; w++) for (let i = 0; i < SCAN_LOOKS.max; i++) if (await reserveLook({ ...s, wsId: `ws-${w + 2}`, jobId: `job-w${w}-${i}` }, NOW)) other++;
    expect(other + SCAN_LOOKS.perWorkspaceDay).toBe(SCAN_LOOKS.perOwnerDay);
    rate.fail = true;
    expect(await reserveLook({ jobId: "job-x", wsId: "ws-x", ownerId: "owner-x" }, NOW)).toBe(false);
  });
});
