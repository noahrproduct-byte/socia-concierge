// The reference writer (./save.ts): it never throws, writes nothing unless the switch is on for the account, saves
// nothing for a workspace that is not the owner's, and returns by its deadline whatever the database does (a stub
// whose queries never answer). Fake clients; the real tables are in supabase/tests/editingKnowledgeReferences.test.ts.

import { describe, expect, it, vi } from "vitest";
import type { WatchedReel } from "@/lib/nicheScan/playbook";
import type { Watch } from "@/lib/trendWatch";
import { RETENTION, SCAN_REFERENCES, deadlineIn, removeStaleScanReferences, saveScanReferences, saveStartedReference, saveWatchReferences, staleOf } from "./save";

const reel = (id: string): WatchedReel => ({
  id, url: `https://www.instagram.com/reel/TEST${id}/`, platform: "instagram", account: "TEST", handle: "test", thumb: null, caption: null, publishedAt: null,
  views: 10, likes: 1, comments: 0, multiplier: null, basis: "views", proven: true, format: "process", onScreenText: null, textSeen: false, hook: null,
  cta: { kind: "none", text: null }, textStyle: null, framing: null, read: "caption", editing: null,
});
const NOW = new Date("2026-12-07T10:00:00Z");
const on = async () => true;
/** Every query, of any table, is a chain whose end is the answer given (or never answers). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const client = (answer: (table: string) => Promise<unknown>, touched: string[] = []): any => ({
  from: (t: string) => {
    touched.push(t);
    const end = () => answer(t);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const chain: any = { select: () => chain, eq: () => chain, insert: () => chain, single: end, maybeSingle: end, then: (a: (v: unknown) => unknown, b: (e: unknown) => unknown) => end().then(a, b) };
    return chain;
  },
  rpc: () => answer("rpc"),
});
const never = () => new Promise<never>(() => undefined);
const ctx = (c: unknown, ws: string | null = "ws") => ({ client: c, ownerId: "owner", workspace: ws ? { id: ws } : null });

describe("the switch", () => {
  it("off (or unreadable, or not answered in time): nothing is written and no table is touched", async () => {
    const touched: string[] = [];
    const c = client(async () => ({ data: { id: "ws" }, error: null }), touched);
    for (const access of [async () => false, async () => { throw new Error("TEST"); }, never]) {
      const r = await saveScanReferences(ctx(c), [reel("a1")], null, NOW, { access, deadline: deadlineIn(200) });
      expect([r.on, r.created, r.ids.size, r.keep]).toEqual([false, 0, 0, []]);
    }
    expect(touched).toEqual([]);
  });

  it("read the way a cut reads it: with EDITING_KNOWLEDGE not 1 it is off before any table is asked", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "");
    const touched: string[] = [];
    const r = await saveScanReferences(ctx(client(async () => ({ data: { id: "ws" }, error: null }), touched)), [reel("a1")], null, NOW);
    vi.unstubAllEnvs();
    expect(r.on).toBe(false);
    expect(touched).toEqual([]);
  });
});

describe("saving references never fails the caller", () => {
  it("a database that throws or refuses: nothing saved, nothing thrown", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const throwing: any = { from: () => { throw new Error("TEST outage"); } };
    expect(await saveScanReferences(ctx(throwing), [reel("a1"), reel("b1")], null, NOW, { access: on })).toMatchObject({ created: 0, skipped: 2 });
    const failing = client(async (t) => (t === "workspaces" ? { data: { id: "ws" }, error: null } : { data: null, error: { message: "TEST refused" } }));
    const r = await saveScanReferences(ctx(failing), [reel("a1"), reel("b1")], null, NOW, { access: on });
    expect([r.ids.size, r.failed, r.created]).toEqual([0, 2, 0]);
  });

  it("no brand, or a workspace that is not the owner's: nothing is tried", async () => {
    const mine = (m: boolean) => client(async () => ({ data: m ? { id: "ws" } : null, error: null }));
    expect(await saveScanReferences(ctx(mine(true), null), [reel("a1")], null, NOW, { access: on })).toMatchObject({ skipped: 1, failed: 0 });
    expect(await saveScanReferences(ctx(mine(false)), [reel("a1")], null, NOW, { access: on })).toMatchObject({ skipped: 1, failed: 0 });
  });
});

describe("the deadline holds whatever the database does", () => {
  const within = async <T,>(ms: number, f: () => Promise<T>) => { const t0 = Date.now(); const out = await f(); return { out, took: Date.now() - t0 }; };

  it("an owner check that never answers: back by the deadline, nothing saved", async () => {
    const { out, took } = await within(300, () => saveScanReferences(ctx(client(never)), [reel("a1"), reel("b1")], null, NOW, { access: on, deadline: deadlineIn(300) }));
    expect(took).toBeLessThan(1000);
    expect(out).toMatchObject({ created: 0, skipped: 2 });
  });

  it("saves that never answer: back by the deadline, each one skipped and never awaited", async () => {
    const c = client(async (t) => (t === "workspaces" ? { data: { id: "ws" }, error: null } : never()));
    const { out, took } = await within(300, () => saveScanReferences(ctx(c), ["a1", "b1", "c1", "d1", "e1", "f1"].map(reel), null, NOW, { access: on, deadline: deadlineIn(300) }));
    expect(took).toBeLessThan(1000);
    expect(out.created + out.existing + out.failed).toBe(0);
    expect(out.skipped).toBe(6);
  });

  it("a switch check, a list and a removal that never answer: back by the deadline", async () => {
    expect((await within(300, () => saveScanReferences(ctx(client(never)), [reel("a1")], null, NOW, { access: never, deadline: deadlineIn(300) }))).took).toBeLessThan(1000);
    const { out, took } = await within(300, () => removeStaleScanReferences(ctx(client(never)), [], deadlineIn(300)));
    expect(took).toBeLessThan(1000);
    expect(out).toEqual({ removed: 0, failed: 0, left: 0 });
    const listed = client(async (t) => (t === "reference_videos" ? { data: [{ id: "x", content_url: "u1" }, { id: "y", content_url: "u2" }], error: null } : never()));
    const r = await within(300, () => removeStaleScanReferences(ctx(listed), ["u2"], deadlineIn(300)));
    expect(r.took).toBeLessThan(1000);
    expect(r.out).toEqual({ removed: 0, failed: 0, left: 1 });
  });

  it("the budget fits in the scan's write step with room for its own work", async () => {
    const { STEP_MS } = await import("@/lib/nicheScan/plan");
    expect(SCAN_REFERENCES.budgetMs).toBeLessThanOrEqual(STEP_MS.write / 4);
  });
});

describe("the trend watch and a started Reel write references only with the switch on, and never fail the caller", () => {
  const watch: Watch = { format: "TEST", opening: "TEST", editing: "TEST", onScreen: ["MARKERSCREEN"], people: "hands only" };
  const watches = async () => new Map([["TESTw00001", watch], ["TESTw00002", watch]]);

  it("off (or unreadable): nothing is loaded, written or removed, and no table is touched", async () => {
    const touched: string[] = [];
    const c = client(async () => ({ data: { id: "ws" }, error: null }), touched);
    const load = vi.fn(watches);
    for (const access of [async () => false, async () => { throw new Error("TEST"); }, never]) {
      const w = await saveWatchReferences(ctx(c), load, null, NOW, { access, deadline: deadlineIn(200) });
      expect([w.on, w.created, w.reason]).toEqual([false, 0, "off"]);
      const s = await saveStartedReference(ctx(c), "TESTs00001", NOW, { access, deadline: deadlineIn(200) });
      expect([s.on, s.created, s.reason]).toEqual([false, 0, "off"]);
    }
    expect(load).not.toHaveBeenCalled();
    expect(touched).toEqual([]);
  });

  it("with EDITING_KNOWLEDGE not 1 it is off before any table is asked", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "");
    const touched: string[] = [];
    const c = client(async () => ({ data: { id: "ws" }, error: null }), touched);
    expect((await saveWatchReferences(ctx(c), watches, null, NOW)).on).toBe(false);
    expect((await saveStartedReference(ctx(c), "TESTs00001", NOW)).on).toBe(false);
    vi.unstubAllEnvs();
    expect(touched).toEqual([]);
  });

  it("a database that throws, refuses or never answers: nothing thrown, back by the deadline, the failure counted", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const throwing: any = { from: () => { throw new Error("TEST outage"); } };
    expect(await saveWatchReferences(ctx(throwing), watches, null, NOW, { access: on })).toMatchObject({ created: 0, skipped: 2 });
    expect(await saveStartedReference(ctx(throwing), "TESTs00001", NOW, { access: on })).toMatchObject({ created: 0, skipped: 1 });
    const failing = client(async (t) => (t === "workspaces" ? { data: { id: "ws" }, error: null } : { data: null, error: { message: "TEST refused" } }));
    expect(await saveWatchReferences(ctx(failing), watches, null, NOW, { access: on })).toMatchObject({ failed: 2, created: 0, removed: 0 });
    const t0 = Date.now();
    const slow = await saveWatchReferences(ctx(client(never)), watches, null, NOW, { access: on, deadline: deadlineIn(300) });
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(slow.created).toBe(0);
    const late = await saveWatchReferences(ctx(client(never)), never, null, NOW, { access: on, deadline: deadlineIn(300) });
    expect([late.on, late.reason]).toEqual([true, "failed"]);
    expect(await saveWatchReferences(ctx(client(never)), async () => { throw new Error("TEST"); }, null, NOW, { access: on })).toMatchObject({ reason: "failed", created: 0 });
  });

  it("a started Reel needs a Reel code; anything else writes nothing", async () => {
    const touched: string[] = [];
    const c = client(async () => ({ data: { id: "ws" }, error: null }), touched);
    for (const code of [null, "", "../etc/passwd", "a b"]) expect((await saveStartedReference(ctx(c), code, NOW, { access: on })).reason).toBe("none");
    expect(touched).toEqual([]);
  });
});

describe("retention (RETENTION, staleOf)", () => {
  const row = (id: string, daysAgo: number) => ({ id, content_url: `https://www.instagram.com/reel/${id}/`, discovered_at: new Date(NOW.getTime() - daysAgo * 86_400_000).toISOString() });

  it("a scan's or a trend watch's: everything of that source not in this run", () => {
    expect(staleOf([row("TESTa", 1), row("TESTb", 1)], { source: "discover", keep: ["https://www.instagram.com/reel/TESTa/"] }).map((r) => r.id)).toEqual(["TESTb"]);
    expect(staleOf([row("TESTa", 1)], { source: "competitor", keep: [] }).map((r) => r.id)).toEqual(["TESTa"]);
  });

  it("a started Reel: none older than 30 days and only the newest 10, the one just started always kept", () => {
    expect(RETENTION).toEqual({ startedDays: 30, startedKeep: 10 });
    const rows = [row("TESTold", 31), ...Array.from({ length: 11 }, (_, i) => row(`TESTn${i}`, i))];
    expect(staleOf(rows, { source: "user_selected", keep: [], now: NOW }).map((r) => r.id).sort()).toEqual(["TESTn10", "TESTold"]);
    expect(staleOf(rows, { source: "user_selected", keep: ["https://www.instagram.com/reel/TESTold/"], now: NOW }).map((r) => r.id)).toEqual(["TESTn10"]);
    expect(staleOf([row("TESTx", 29)], { source: "user_selected", keep: [], now: NOW })).toEqual([]);
  });
});
