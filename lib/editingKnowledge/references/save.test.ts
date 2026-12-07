// The reference writer (./save.ts) is best effort: it never throws, a brandless context or a workspace that is not
// the owner's saves nothing, and it stops starting saves when its time is up. Fake clients; the real tables are in
// supabase/tests/editingKnowledgeReferences.test.ts.

import { describe, expect, it } from "vitest";
import type { WatchedReel } from "@/lib/nicheScan/playbook";
import { saveReferences, saveScanReferences } from "./save";

const reel = (id: string): WatchedReel => ({
  id, url: `https://www.instagram.com/reel/TEST${id}/`, platform: "instagram", account: "TEST", handle: "test", thumb: null, caption: null, publishedAt: null,
  views: 10, likes: 1, comments: 0, multiplier: null, basis: "views", proven: true, format: "process", onScreenText: null, textSeen: false, hook: null,
  cta: { kind: "none", text: null }, textStyle: null, framing: null, read: "caption", editing: null,
});
const NOW = new Date("2026-12-07T10:00:00Z");
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const throwing: any = { from: () => { throw new Error("TEST outage"); } };
/** The workspace is the owner's (or not); every reference save throws. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const owned = (mine: boolean): any => ({
  from: (t: string) => {
    if (t !== "workspaces") throw new Error("TEST outage");
    const chain = { select: () => chain, eq: () => chain, maybeSingle: async () => ({ data: mine ? { id: "ws" } : null, error: null }) };
    return chain;
  },
});
const ctx = (client: unknown, ws: string | null = "ws") => ({ client, ownerId: "owner", workspace: ws ? { id: ws } : null });

describe("saving references never fails the caller", () => {
  it("a database that throws: nothing saved, nothing thrown", async () => {
    expect(await saveScanReferences(ctx(throwing), [reel("a1"), reel("b1")], null, NOW)).toMatchObject({ created: 0, skipped: 2 });
    const r = await saveScanReferences(ctx(owned(true)), [reel("a1"), reel("b1")], null, NOW);
    expect([r.ids.size, r.failed, r.created]).toEqual([0, 2, 0]);
  });

  it("no brand, or a workspace that is not the owner's: nothing is tried", async () => {
    expect(await saveScanReferences(ctx(owned(true), null), [reel("a1")], null, NOW)).toMatchObject({ skipped: 1, failed: 0 });
    expect(await saveScanReferences(ctx(owned(false)), [reel("a1")], null, NOW)).toMatchObject({ skipped: 1, failed: 0 });
  });

  it("out of time: the rest are not started", async () => {
    let t = 0;
    // The clock moves a second per look at it: the first saves start, the rest are past the 1.5 s allowed.
    const inputs = [1, 2, 3, 4, 5, 6].map((i) => ({ platform: "instagram" as const, contentUrl: `https://www.instagram.com/reel/TESTt${i}/`, availability: { metadata: true, thumbnail: false, footage: false, audio: false, transcript: false }, source: "competitor" as const }));
    const r = await saveReferences(ctx(owned(true)), inputs, "TEST", { now: () => (t += 1000), maxMs: 1500 });
    expect(r.failed + r.skipped).toBe(6);
    expect(r.skipped).toBeGreaterThan(0);
  });
});
