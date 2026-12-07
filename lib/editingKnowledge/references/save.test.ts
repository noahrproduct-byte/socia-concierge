// The reference writer (./save.ts): it never throws, writes nothing unless the switch is on for the account, saves
// nothing for a workspace that is not the owner's, and returns by its deadline whatever the database does (a stub
// whose queries never answer). Fake clients; the real tables are in supabase/tests/editingKnowledgeReferences.test.ts.

import { describe, expect, it, vi } from "vitest";
import type { WatchedReel } from "@/lib/nicheScan/playbook";
import { SCAN_REFERENCES, deadlineIn, removeStaleScanReferences, saveScanReferences } from "./save";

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
