// The pools as the server reads them: the places are shared out before the row limit, the chosen reads are fetched
// in a few batched queries, and an owner's own niche pool always holds every account that owner read.
import { beforeEach, describe, expect, it, vi } from "vitest";

const NOW = new Date("2026-12-07T12:00:00Z");
const ago = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();
const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const FLOOD = uid(999_999);
const ME = uid(777_777);
const reel = (code: string, at: string) => ({ permalink: `https://www.instagram.com/reel/${code}/`, caption: null, thumbnail: null, likes: 900, comments: 50, timestamp: new Date(Date.parse(at) - 3_600_000).toISOString(), mediaType: "VIDEO", views: 900_000 });
type R = { user_id: string; handle: string; display_name: string; profile_picture: null; followers: number; media: unknown[]; fetched_at: string };
const mk = (owner: string, handle: string, at: string): R => ({ user_id: owner, handle, display_name: handle, profile_picture: null, followers: 1000, media: [reel(`${handle.toUpperCase()}XX`, at)], fetched_at: at });

let DATA: R[] = [];
const calls = { full: 0, index: 0, own: 0 };

/** The (owner, accounts) pairs of an or() filter as fullRows writes it. */
const pairsOf = (filter: string): [string, string[]][] =>
  [...filter.matchAll(/and\(user_id\.eq\.([^,]+),handle\.in\.\(([^)]*)\)\)/g)].map((m) => [m[1], m[2].split(",").map((h) => h.replace(/"/g, ""))]);

function svc() {
  return {
    from: () => {
      let cols = "";
      const f: { eq?: string; or?: [string, string[]][]; range?: [number, number]; limit?: number } = {};
      const q: Record<string, unknown> = {};
      q.select = (c: string) => { cols = c; return q; };
      for (const op of ["gte", "lte", "order"]) q[op] = () => q;
      q.eq = (_c: string, v: string) => { f.eq = v; return q; };
      q.or = (v: string) => { f.or = pairsOf(v); return q; };
      q.range = (a: number, b: number) => { f.range = [a, b]; return q; };
      q.limit = (n: number) => { f.limit = n; return q; };
      q.then = (res: (v: unknown) => unknown) => {
        if (f.or) calls.full++; else if (f.eq) calls.own++; else calls.index++;
        let rows = [...DATA].sort((a, b) => Date.parse(b.fetched_at) - Date.parse(a.fetched_at));
        if (f.eq) rows = rows.filter((r) => r.user_id === f.eq);
        if (f.or) rows = rows.filter((r) => f.or!.some(([o, hs]) => o === r.user_id && hs.includes(r.handle)));
        if (f.range) rows = rows.slice(f.range[0], f.range[1] + 1);
        if (f.limit) rows = rows.slice(0, f.limit);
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

beforeEach(() => { calls.full = 0; calls.index = 0; calls.own = 0; });

describe("recentPool read with the 800-place limit", () => {
  it("shares the places in the query step, and fetches the 800 chosen reads in at most 8 queries", async () => {
    DATA = [
      ...Array.from({ length: 2000 }, (_, i) => mk(FLOOD, `flood${i}`, ago(i * 0.001))),
      ...Array.from({ length: 40 }, (_, i) => mk(uid(i), `other${i}`, ago(10 + i * 0.01))),
    ];
    const pool = await recentPool(NOW, { fresh: true });
    const handles = new Set(pool.reels.map((r) => r.accountHandle));
    for (let i = 0; i < 40; i++) expect(handles.has(`other${i}`)).toBe(true);
    // The flood is capped at PER_OWNER_MAX (600) even with places free: 640 reads chosen, fetched in 7 queries.
    expect([...handles].filter((h) => h?.startsWith("flood")).length).toBe(600);
    expect(calls.index).toBe(3);
    expect(calls.full).toBe(7);
  });

  it("an owner's own pool holds every account it read, even ones the shared places left out, read once per five minutes", async () => {
    // 800 owners with one newer read each take every shared place in the first turn.
    DATA = [...Array.from({ length: 800 }, (_, i) => mk(uid(i), `one${i}`, ago(10 + i * 0.01))), mk(ME, "mine1", ago(400)), mk(ME, "mine2", ago(401)), mk(ME, "mine3", ago(402))];
    const shared = await recentPool(NOW, { fresh: true });
    expect(shared.reels.some((r) => r.accountHandle?.startsWith("mine"))).toBe(false);
    const mine = await recentPool(NOW, { ownerId: ME });
    for (const h of ["mine1", "mine2", "mine3"]) expect(mine.reels.some((r) => r.accountHandle === h)).toBe(true);
    // The shared pool itself is unchanged by one owner's call.
    expect(await recentPool(NOW)).toBe(shared);
    calls.own = 0;
    await recentPool(NOW, { ownerId: ME });
    expect(calls.own).toBe(0);
    await recentPool(new Date(NOW.getTime() + 6 * 60_000), { ownerId: ME });
    expect(calls.own).toBe(1);
  });
});
