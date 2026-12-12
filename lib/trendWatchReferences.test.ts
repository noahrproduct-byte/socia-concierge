// A trend watch run leaves the brand's reference videos (Phase 5, item 5a; lib/trendWatchServer.ts keepAsReferences):
// only with EDITING_KNOWLEDGE=1 and a brand, from watches already on record, in the brand's ranking order, for the
// run's own brand; never thrown into the run. Stand-ins only: the reference writer is held by
// lib/editingKnowledge/references/save.test.ts and supabase/tests/editingKnowledgeReferences.test.ts.

import { afterEach, describe, expect, it, vi } from "vitest";
import type { Watch } from "./trendWatch";

const watch: Watch = { format: "TEST", opening: "TEST", editing: "TEST", onScreen: [], people: "unclear" };
// reel_watches as the service role reads it: one finished watch, one failed one.
const reads: string[] = [];
const db = {
  from: (t: string) => {
    reads.push(t);
    const chain = { select: () => chain, in: async () => ({ data: [{ reel_key: "TESTk00002", status: "ok", attempts: 1, observations: watch, claimed_at: "x", cost_micros: 0 }, { reel_key: "TESTk00001", status: "failed", attempts: 1, observations: null, claimed_at: "x", cost_micros: 0 }], error: null }) };
    return chain;
  },
};
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => db }));
const saveWatchReferences = vi.fn(async (_c: unknown, load: () => Promise<Map<string, Watch>>) => ({ on: true, created: (await load()).size, existing: 0, failed: 0, skipped: 0, removed: 0, ids: new Map() }));
vi.mock("@/lib/editingKnowledge/references/save", () => ({ saveWatchReferences: (...a: Parameters<typeof saveWatchReferences>) => saveWatchReferences(...a) }));

const { keepAsReferences } = await import("./trendWatchServer");
const NOW = new Date("2026-12-07T10:00:00Z");
const ctx = (ws: string | null) => ({ viewerId: "u1", ownerId: "u1", workspace: ws ? { id: ws } : null, role: "owner", client: db, isOwner: true }) as never;

afterEach(() => { vi.unstubAllEnvs(); saveWatchReferences.mockClear(); reads.length = 0; });

describe("a trend watch run and the brand's references", () => {
  it("off on the server (every server today): nothing is read or written", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "");
    expect(await keepAsReferences(db as never, ctx("ws-1"), ["TESTk00001"], "TEST", NOW)).toBe("off");
    expect(saveWatchReferences).not.toHaveBeenCalled();
    expect(reads).toEqual([]);
  });

  it("no workspace: nothing", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    expect(await keepAsReferences(db as never, ctx(null), ["TESTk00001"], "TEST", NOW)).toBe("off");
    expect(saveWatchReferences).not.toHaveBeenCalled();
  });

  it("on: the run's own brand, only finished watches, in the brand's ranking order", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    const out = await keepAsReferences(db as never, ctx("ws-1"), ["TESTk00001", "TESTk00002", "TESTk00003"], "TEST pizza", NOW);
    expect(out).toBe("created=1 existing=0 failed=0 skipped=0 removed=0");
    const [refCtx, load, niche] = saveWatchReferences.mock.calls[0] as unknown as [Record<string, unknown>, () => Promise<Map<string, Watch>>, string];
    expect(refCtx).toEqual({ client: db, ownerId: "u1", workspace: { id: "ws-1" } });
    expect([...(await load()).keys()]).toEqual(["TESTk00002"]);
    expect(niche).toBe("TEST pizza");
  });

  it("a writer that throws never reaches the run", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    saveWatchReferences.mockRejectedValueOnce(new Error("TEST outage"));
    expect(await keepAsReferences(db as never, ctx("ws-1"), ["TESTk00001"], "TEST", NOW)).toBe("failed");
  });
});
