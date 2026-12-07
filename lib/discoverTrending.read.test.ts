// The pools as the server reads them: the places are shared out before the row limit, and an owner's own niche pool
// always holds every account that owner read.
import { describe, expect, it, vi } from "vitest";

const NOW = new Date("2026-12-07T12:00:00Z");
const ago = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();
const reel = (code: string, at: string) => ({ permalink: `https://www.instagram.com/reel/${code}/`, caption: null, thumbnail: null, likes: 900, comments: 50, timestamp: new Date(Date.parse(at) - 3_600_000).toISOString(), mediaType: "VIDEO", views: 900_000 });
type R = { user_id: string; handle: string; display_name: string; profile_picture: null; followers: number; media: unknown[]; fetched_at: string };
const mk = (owner: string, handle: string, at: string): R => ({ user_id: owner, handle, display_name: handle, profile_picture: null, followers: 1000, media: [reel(`${handle.toUpperCase()}XX`, at)], fetched_at: at });

// One owner with 2,000 newer reads, and the owner asking, whose three reads are the oldest.
let DATA: R[] = [
  ...Array.from({ length: 2000 }, (_, i) => mk("flood", `flood${i}`, ago(i * 0.001))),
  ...Array.from({ length: 40 }, (_, i) => mk(`other${i}`, `other${i}`, ago(10 + i * 0.01))),
  mk("me", "mine1", ago(400)), mk("me", "mine2", ago(401)), mk("me", "mine3", ago(402)),
];
const fullAsks: string[] = [];

function svc() {
  return {
    from: () => {
      let cols = "";
      const f: { eq?: string; in?: string[]; range?: [number, number]; limit?: number } = {};
      const q: Record<string, unknown> = {};
      q.select = (c: string) => { cols = c; return q; };
      for (const op of ["gte", "lte", "order"]) q[op] = () => q;
      q.eq = (_c: string, v: string) => { f.eq = v; return q; };
      q.in = (_c: string, v: string[]) => { f.in = v; return q; };
      q.range = (a: number, b: number) => { f.range = [a, b]; return q; };
      q.limit = (n: number) => { f.limit = n; return q; };
      q.then = (res: (v: unknown) => unknown) => {
        let rows = [...DATA].sort((a, b) => Date.parse(b.fetched_at) - Date.parse(a.fetched_at));
        if (f.eq) rows = rows.filter((r) => r.user_id === f.eq);
        if (f.in) rows = rows.filter((r) => f.in!.includes(r.handle));
        if (f.range) rows = rows.slice(f.range[0], f.range[1] + 1);
        if (f.limit) rows = rows.slice(0, f.limit);
        if (cols.includes("media")) fullAsks.push(...rows.map((r) => r.handle));
        const out = cols.includes("media") ? rows : rows.map((r) => ({ user_id: r.user_id, handle: r.handle, fetched_at: r.fetched_at }));
        return Promise.resolve({ data: out, error: null }).then(res);
      };
      return q;
    },
  };
}
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => svc() }));
vi.mock("@/lib/reelObservations", () => ({ recentObservations: async () => new Map() }));

const { recentPool } = await import("./discoverTrending");

describe("recentPool read with the 800-place limit", () => {
  it("shares the places in the query step: every other owner's account is in, the flood fills only what is left", async () => {
    const pool = await recentPool(NOW, { fresh: true });
    const handles = new Set(pool.reels.map((r) => r.accountHandle));
    for (let i = 0; i < 40; i++) expect(handles.has(`other${i}`)).toBe(true);
    expect([...handles].filter((h) => h?.startsWith("flood")).length).toBeLessThanOrEqual(800 - 43);
    // Only the chosen reads were fetched in full.
    expect(fullAsks.length).toBeLessThanOrEqual(800);
  });

  it("an owner's own pool holds every account it read, even ones the shared places left out", async () => {
    // 800 owners with one newer read each take every shared place in the first turn.
    DATA = [...Array.from({ length: 800 }, (_, i) => mk(`one${i}`, `one${i}`, ago(10 + i * 0.01))), mk("me", "mine1", ago(400)), mk("me", "mine2", ago(401)), mk("me", "mine3", ago(402))];
    const shared = await recentPool(NOW, { fresh: true });
    expect(shared.reels.some((r) => r.accountHandle?.startsWith("mine"))).toBe(false);
    const mine = await recentPool(NOW, { ownerId: "me" });
    const has = (p: typeof shared, h: string) => p.reels.some((r) => r.accountHandle === h);
    for (const h of ["mine1", "mine2", "mine3"]) expect(has(mine, h)).toBe(true);
    // The shared pool itself is unchanged by one owner's call.
    expect(await recentPool(NOW)).toBe(shared);
  });
});
