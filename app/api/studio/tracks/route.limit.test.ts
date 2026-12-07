// The playlist limit counts every ready record as main always has, whether or not each can be shown and whether or
// not the team could be read: at the limit an upload is refused and nothing in either store is touched.
import { beforeEach, describe, expect, it, vi } from "vitest";

const OWNER = "aaaaaaaa-0000-4000-8000-000000000001";
const MEMBER = "dddddddd-0000-4000-8000-000000000004";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const recs = Array.from({ length: 200 }, (_, n) => ({
  id: id(n), user_id: OWNER, workspace_id: null, name: `s${n}`, source_name: null,
  path: `${n < 10 ? MEMBER : OWNER}/library/music/${id(n)}.m4a`, duration_s: 10, bytes: 1, ready: true, created_at: "2026-12-01", last_used_at: null,
}));
const stored = recs.map((r) => ({ id: r.id, name: r.name, sourceName: null, path: r.path, durationSec: 10, bytes: 1, ready: true, createdAt: r.created_at, lastUsedAt: null }));
const state = { tableMissing: false, writes: [] as string[] };

function client() {
  return {
    from(table: string) {
      const q: Record<string, unknown> = {};
      let op = "select";
      for (const o of ["select", "eq", "in", "order", "limit", "maybeSingle"]) q[o] = () => q;
      for (const o of ["insert", "update", "upsert", "delete"]) q[o] = () => { op = o; state.writes.push(`${table}:${o}`); return q; };
      q.then = (res: (v: unknown) => unknown) => {
        if (table === "studio_tracks" && state.tableMissing) return Promise.resolve({ data: null, error: { message: "relation \"studio_tracks\" does not exist" } }).then(res);
        if (table === "workspaces" || table === "workspace_members") return Promise.resolve({ data: null, error: { message: "timeout" } }).then(res);
        const data = table === "studio_tracks" ? recs : table === "profiles" && op === "select" ? { brand_detail: { music: { tracks: stored } } } : null;
        return Promise.resolve({ data, error: null }).then(res);
      };
      return q;
    },
  };
}
const ctx = { client: client(), ownerId: OWNER, viewerId: OWNER, workspace: null, role: "owner", isOwner: true };
vi.mock("@/lib/studioClips/auth", () => ({ studioRequest: async () => ({ ok: true, ctx, viewerId: OWNER }), requireMutate: () => null, isMissingTable: () => false }));
vi.mock("@/lib/planGuard", () => ({ requireFeature: async () => ({ denied: null }) }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => client() }));

const { POST } = await import("./route");
const { countTracks, listTracks } = await import("@/lib/music/tracks");
const upload = () => POST(new Request("https://sociaos.com/api/studio/tracks", { method: "POST", body: JSON.stringify({ name: "New", durationSec: 20, ext: "m4a" }) }));

beforeEach(() => { state.tableMissing = false; state.writes = []; vi.spyOn(console, "error").mockImplementation(() => undefined); });

describe("the playlist limit with 200 records, 10 of them a member's, and a failed team read", () => {
  for (const store of ["studio_tracks", "the brand row"] as const) {
    it(`${store}: every record counts, the upload is refused, nothing is written or dropped`, async () => {
      state.tableMissing = store === "the brand row";
      expect((await listTracks(ctx.client as never, OWNER, null, { isOwner: true })).length).toBe(190);
      expect(await countTracks(ctx.client as never, OWNER, null)).toBe(200);
      const res = await upload();
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe("Your playlist holds 200 sounds. Remove one to add another.");
      expect(state.writes).toEqual([]);
    });
  }
});
