// The niche scan's competitor looks (./scanLook.ts) with stand-ins: off with the look setting off (nothing queued,
// read, taken or asked), off with the knowledge switch off, never thrown into the scan, and never begun without the
// time for one. The shared store, the pay-once rule and the brand isolation are in
// supabase/tests/editingKnowledgeReferences.test.ts.

import { afterEach, describe, expect, it, vi } from "vitest";

const budget = { spent: vi.fn(async (_job: string) => false), add: vi.fn(async (_micros: number) => undefined) };
vi.mock("@/lib/jobBudget", () => ({ jobBudgetSpent: (job: string) => budget.spent(job), addJobSpend: (m: number) => budget.add(m) }));

import type { WatchedReel } from "@/lib/nicheScan/playbook";
import { SCAN_LOOKS, plannedOf, runScanLooks, scanLookQueue, type ScanLookDeps, type ScanLookState } from "./scanLook";

const VIDEO = "https://scontent.cdninstagram.com/v/TEST.mp4";
const EDIT = { durationSec: 12, measuredSec: 12, cuts: [3, 7], cutsPer10s: 1.7, medianShotSec: 4, firstCutSec: 3 };
const reel = (code: string, over: Partial<WatchedReel> = {}): WatchedReel => ({
  id: code, url: `https://www.instagram.com/reel/${code}/`, platform: "instagram", account: "TEST", handle: null, thumb: null, caption: null, publishedAt: null,
  views: 10, likes: 1, comments: 0, multiplier: null, basis: "views", proven: true, format: "process", onScreenText: null, textSeen: false, hook: null,
  cta: { kind: "none", text: null }, textStyle: null, framing: null, read: "frames", editing: EDIT, video: VIDEO, ...over,
});
const ids = (...codes: string[]) => new Map(codes.map((c) => [`https://www.instagram.com/reel/${c}/`, `ref-${c}`]));
// A store and a database that fail the test if they are ever asked.
const untouchable = new Proxy({}, { get: () => { throw new Error("TEST must not be asked"); } });
const ctx = { client: untouchable, ownerId: "owner", workspace: { id: "ws" } };
const state = (): ScanLookState => ({ queue: scanLookQueue([reel("TESTq00001"), reel("TESTq00002")], ids("TESTq00001", "TESTq00002"), () => true)!, reasons: {} });
const deps = (over: Partial<ScanLookDeps> = {}) => {
  const ask = vi.fn(async () => ({ answer: {}, model: "claude-sonnet-5-5", usage: null }));
  const stills = vi.fn(async (_v: string, times: number[]) => times.map((atSec) => ({ atSec, media_type: "image/jpeg" as const, data: "VEVTVA==" })));
  const d: ScanLookDeps = {
    access: async () => true,
    look: { svc: untouchable as never, askWithin: () => ask, model: "claude-sonnet-5-5", leftMs: () => 65_000, now: () => new Date("2026-12-07T10:00:00Z") },
    stills, ...over,
  };
  return { d, ask, stills };
};

afterEach(() => { vi.unstubAllEnvs(); budget.spent.mockClear(); budget.add.mockClear(); });

describe("what a scan queues", () => {
  it("nothing at all with the look setting off (every server today)", () => {
    vi.stubEnv("EDITING_DNA_LOOK", "");
    expect(scanLookQueue([reel("TESTq00001")], ids("TESTq00001"))).toBeNull();
  });

  it("with it on: Instagram Reels with a saved reference, a file on Instagram's servers and a measured length, each once, at most SCAN_LOOKS.max", () => {
    vi.stubEnv("EDITING_DNA_LOOK", "1");
    const watched = [
      reel("TESTq00001"), reel("TESTq00001"),
      reel("TESTq00002", { video: "https://evil.example/x.mp4" }),
      reel("TESTq00003", { editing: null }),
      reel("TESTq00004", { editing: { ...EDIT, durationSec: null } }),
      reel("TESTq00005", { platform: "youtube", url: "https://www.youtube.com/shorts/TESTq00005" }),
      reel("TESTq00006"),
      ...Array.from({ length: 10 }, (_, i) => reel(`TESTr0000${i}`)),
    ];
    const q = scanLookQueue(watched, ids("TESTq00001", "TESTq00002", "TESTq00003", "TESTq00004", "TESTq00005", ...Array.from({ length: 10 }, (_, i) => `TESTr0000${i}`)))!;
    // TESTq00006 has no reference (its save failed, or the switch was off): no look.
    expect(q.map((x) => x.code)).toEqual(["TESTq00001", "TESTr00000", "TESTr00001", "TESTr00002", "TESTr00003", "TESTr00004"]);
    expect(q).toHaveLength(SCAN_LOOKS.max);
    expect(q[0]).toEqual({ ref: "ref-TESTq00001", code: "TESTq00001", video: VIDEO, planned: { durationSec: 12, cutTimes: [3, 7], cutScanSec: 12 } });
    expect(plannedOf({ ...EDIT, durationSec: 40, measuredSec: 30, cuts: [5, 29.9, 31] })).toEqual({ durationSec: 40, cutTimes: [5, 29.9], cutScanSec: 30 });
  });
});

describe("a step of the scan's looks", () => {
  it("the look setting off: the queue is dropped and counted; nothing is read, taken, asked or written", async () => {
    vi.stubEnv("EDITING_DNA_LOOK", "");
    const { d, ask, stills } = deps();
    const access = vi.fn(async () => true);
    const st = await runScanLooks(ctx as never, state(), { ...d, access });
    expect(st).toEqual({ queue: [], reasons: { setting_off: 2 } });
    for (const f of [ask, stills, access, budget.spent, budget.add]) expect(f).not.toHaveBeenCalled();
  });

  it("the knowledge switch off (or unreadable): the queue is dropped and counted; nothing is read or asked", async () => {
    vi.stubEnv("EDITING_DNA_LOOK", "1");
    for (const access of [async () => false, async () => { throw new Error("TEST"); }]) {
      const { d, ask, stills } = deps({ access });
      expect(await runScanLooks(ctx as never, state(), d)).toEqual({ queue: [], reasons: { switch_off: 2 } });
      expect(ask).not.toHaveBeenCalled();
      expect(stills).not.toHaveBeenCalled();
    }
  });

  it("without time for stills and a look, nothing is begun and the queue waits for the next step", async () => {
    vi.stubEnv("EDITING_DNA_LOOK", "1");
    const { d, stills } = deps();
    const st = await runScanLooks(ctx as never, state(), { ...d, look: { ...d.look, leftMs: () => 30_000 } });
    expect([st.queue.length, st.reasons]).toEqual([2, {}]);
    expect(stills).not.toHaveBeenCalled();
  });

  it("a store or a database that fails: each Reel counted as failed, nothing thrown, nothing asked", async () => {
    vi.stubEnv("EDITING_DNA_LOOK", "1");
    const { d, ask } = deps();
    const st = await runScanLooks(ctx as never, state(), d);
    expect(st.queue).toEqual([]);
    expect(st.reasons).toEqual({ failed: 2 });
    expect(ask).not.toHaveBeenCalled();
  });
});
