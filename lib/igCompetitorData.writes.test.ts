// lib/igCompetitorData.ts igCompetitorRows: the snapshot cache's only app writer. A fresh Business Discovery read is
// saved through lib/competitorCaches.ts, with the service role, for the owner, with the server's mark, and only when
// the person asking may have it saved (the owner, an Admin or a Member of that workspace; on paths with no context,
// the owner's own session or the server). The client the caller passed never writes. A saved row without the mark
// is the brand's own to see, but is read again from Meta rather than reused as fresh.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb, filterOf, type FakeDb, type Q } from "./backgroundAi/fakeDb.test-util";

const SERVICE = Symbol.for("socia.service-role-client");
let svc: FakeDb;
let reads: string[];
let noPosts = false;
vi.mock("./supabase/service", () => ({ createServiceClient: () => svc }));
vi.mock("./igResearch", () => ({ researchConnection: async () => ({ igUserId: "socia-research", pageToken: "TEST" }) }));
vi.mock("./reelObservations", () => ({ recordObservations: async () => 0 }));
vi.mock("./igBusinessDiscovery", () => ({
  IG_DISCOVERY_REASON: { not_connected: "not connected", failed: "failed", not_found: "not found" },
  discoveryStats: () => ({ postsPerWeek: 2, medianEngagement: 10, engagementRate: 0.01 }),
  businessDiscovery: async (_id: string, _t: string, handle: string) => {
    reads.push(handle);
    return { ok: true, account: { username: handle, name: `Name of ${handle}`, biography: null, profilePicture: null, followers: 500, mediaCount: noPosts ? 0 : 40, media: noPosts ? [] : [
      { id: "1", caption: "Fresh dough", mediaType: "VIDEO", mediaUrl: "https://scontent.cdninstagram.com/v.mp4", thumbnailUrl: "https://scontent.cdninstagram.com/t.jpg", permalink: "https://www.instagram.com/reel/ABCD1234/", timestamp: "2026-12-05T10:00:00+0000", likes: 10, comments: 1, views: 900 },
    ] } };
  },
}));

const { igCompetitorRows } = await import("./igCompetitorData");
const { markedMedia } = await import("./competitorCaches");

const O = "cccccccc-0000-4000-8000-000000000003";
const B = "bbbbbbbb-0000-4000-8000-000000000002";
const AD = "dddddddd-0000-4000-8000-000000000004";
const M = "eeeeeeee-0000-4000-8000-000000000005";
const W1 = "cccccccc-1111-4000-8000-000000000003";

const svcAnswer = (q: Q) => {
  if (q.table === "workspaces") return { data: filterOf(q, "id") === W1 && filterOf(q, "owner_id") === O ? { id: W1 } : null, error: null };
  if (q.table === "workspace_members") {
    const role = filterOf(q, "workspace_id") === W1 ? ({ [AD]: "admin", [M]: "member" } as Record<string, string>)[String(filterOf(q, "user_id"))] : undefined;
    return { data: role ? { role } : null, error: null };
  }
  return { data: null, error: null };
};
/** The caller's client (a person's session, or the service role a guest's context carries): answers reads, records writes. */
const sessionOf = (uid: string | null, saved: unknown[] = []) => Object.assign(fakeDb((q) => (q.table === "ig_competitor_snapshots" && q.op === "select" ? { data: saved, error: null } : { data: [], error: null })), {
  auth: { getUser: async () => ({ data: { user: uid ? { id: uid } : null } }) },
});
const saved = () => svc.log.filter((q) => q.table === "ig_competitor_snapshots" && q.op === "upsert").map((q) => q.payload as { user_id: string; handle: string; media: { sig?: string }[] });

beforeEach(() => {
  reads = [];
  noPosts = false;
  svc = fakeDb(svcAnswer);
  Object.defineProperty(svc, SERVICE, { value: true });
});

describe("a fresh read is saved through the one writer", () => {
  const ctx = (viewerId: string, ownerId: string, ws: string | null) => ({ viewerId, ownerId, workspace: ws ? { id: ws } : null });

  it("for the owner, an Admin and a Member of the workspace: by the service role, for the owner, marked", async () => {
    for (const viewer of [O, AD, M]) {
      svc.log.length = 0;
      const client = sessionOf(viewer);
      const res = await igCompetitorRows(client, O, ["rival_pizza"], true, { by: ctx(viewer, O, W1) });
      expect(res.competitors[0].found).toBe(true);
      expect(saved().map((r) => [r.user_id, r.handle]), viewer).toEqual([[O, "rival_pizza"]]);
      expect(saved()[0].media[0].sig).toMatch(/^[0-9a-f]{64}$/);
      expect(client.log.filter((q) => q.op !== "select")).toEqual([]);
    }
  });

  it("never for another workspace's user, nor for a context that names another owner", async () => {
    const asB = await igCompetitorRows(sessionOf(B), O, ["rival_pizza"], true, { by: ctx(B, O, W1) });
    expect(asB.competitors[0].found).toBe(true);
    expect(await igCompetitorRows(sessionOf(O), O, ["rival_pizza"], true, { by: ctx(O, B, null) })).toBeTruthy();
    expect(saved()).toEqual([]);
  });

  it("with no context: the owner's own session, or the server's own client; never a session for someone else", async () => {
    await igCompetitorRows(sessionOf(O), O, ["a_one"], true);
    expect(saved().map((r) => r.user_id)).toEqual([O]);
    svc.log.length = 0;
    await igCompetitorRows(sessionOf(B), O, ["a_two"], true);
    expect(saved()).toEqual([]);
    await igCompetitorRows(svc, O, ["a_three"], true);
    expect(saved().map((r) => [r.user_id, r.handle])).toEqual([[O, "a_three"]]);
  });
});

describe("a saved read without the server's mark", () => {
  const fields = { user_id: O, handle: "rival_pizza", display_name: "Rival", profile_picture: null, followers: 500, fetched_at: new Date(Date.now() - 60_000).toISOString() };
  const post = { permalink: "https://www.instagram.com/reel/ABCD1234/", caption: "x", thumbnail: null, likes: 1, comments: 0, timestamp: "2026-12-05T10:00:00+0000", mediaType: "VIDEO", views: 5_000_000, video: null };

  it("is read again from Meta instead of reused as fresh; a marked one is reused, without its mark", async () => {
    await igCompetitorRows(sessionOf(O, [{ ...fields, media: [post] }]), O, ["rival_pizza"], false, { by: { viewerId: O, ownerId: O, workspace: null } });
    expect(reads).toEqual(["rival_pizza"]);
    reads = [];
    const res = await igCompetitorRows(sessionOf(O, [{ ...fields, media: markedMedia({ ...fields, media: [post] }) }]), O, ["rival_pizza"], false, { by: { viewerId: O, ownerId: O, workspace: null } });
    expect(reads).toEqual([]);
    expect(res.competitors[0].media?.[0]).not.toHaveProperty("sig");
  });

  it("is still the brand's own to see on a cached-only read", async () => {
    const res = await igCompetitorRows(sessionOf(O, [{ ...fields, media: [post] }]), O, ["rival_pizza"], false, { cacheOnly: true });
    expect(reads).toEqual([]);
    expect(res.competitors[0]).toMatchObject({ found: true, handle: "rival_pizza" });
  });
});

describe("an account with no posts", () => {
  it("is read from Meta once and its saved read reused for six hours, like any other", async () => {
    noPosts = true;
    const by = { viewerId: O, ownerId: O, workspace: null };
    await igCompetitorRows(sessionOf(O), O, ["quiet_account"], false, { by });
    expect(reads).toEqual(["quiet_account"]);
    const row = saved()[0] as unknown as Record<string, unknown>;
    expect(row.media).toEqual([{ sig: expect.stringMatching(/^[0-9a-f]{64}$/) }]);
    // The saved row as the database gives it back, on every later call within six hours: no read of Meta.
    const stored = { ...row, fetched_at: String(row.fetched_at).replace("Z", "+00:00") };
    for (let i = 0; i < 5; i++) {
      const res = await igCompetitorRows(sessionOf(O, [stored]), O, ["quiet_account"], false, { by });
      expect(res.competitors[0]).toMatchObject({ found: true, handle: "quiet_account", media: [] });
    }
    expect(reads).toEqual(["quiet_account"]);
    // Past six hours it is read again.
    const old = { ...stored, fetched_at: new Date(Date.now() - 7 * 3_600_000).toISOString() };
    await igCompetitorRows(sessionOf(O, [old]), O, ["quiet_account"], false, { by });
    expect(reads).toEqual(["quiet_account", "quiet_account"]);
  });
});
