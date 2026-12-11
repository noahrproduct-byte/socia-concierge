// lib/competitorCaches.ts: the one writer of the competitor caches. Who may have the server write them (the owner,
// an Admin or Member of that very workspace, the server's own jobs; never another workspace's people or a session
// for someone else), and the server's mark on a snapshot row: it holds through the database's own way of giving
// the row back, and fails on any edit to what other brands are shown. docs/security/competitor-caches-2026-12-07.md.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb, filterOf, type FakeDb, type Q } from "./backgroundAi/fakeDb.test-util";

const SERVICE = Symbol.for("socia.service-role-client");
let svc: FakeDb;
let members: { workspace_id: string; user_id: string; role: string }[];
let workspaces: { id: string; owner_id: string }[];
vi.mock("./supabase/service", () => ({ createServiceClient: () => svc }));

const { cacheWriter, isServiceClient, markedMedia, saveDiscovery, saveSnapshot, snapshotMarked, unmarked } = await import("./competitorCaches");

const O = "cccccccc-0000-4000-8000-000000000003";
const B = "bbbbbbbb-0000-4000-8000-000000000002";
const AD = "dddddddd-0000-4000-8000-000000000004";
const M = "eeeeeeee-0000-4000-8000-000000000005";
const W1 = "cccccccc-1111-4000-8000-000000000003";
const WB = "bbbbbbbb-1111-4000-8000-000000000002";

const answer = (q: Q) => {
  if (q.table === "workspaces") {
    const hit = workspaces.find((w) => w.id === filterOf(q, "id") && w.owner_id === filterOf(q, "owner_id"));
    return { data: hit ? { id: hit.id } : null, error: null };
  }
  if (q.table === "workspace_members") {
    const hit = members.find((m) => m.workspace_id === filterOf(q, "workspace_id") && m.user_id === filterOf(q, "user_id"));
    return { data: hit ? { role: hit.role } : null, error: null };
  }
  return { data: null, error: null };
};

beforeEach(() => {
  workspaces = [{ id: W1, owner_id: O }, { id: WB, owner_id: B }];
  members = [{ workspace_id: W1, user_id: AD, role: "admin" }, { workspace_id: W1, user_id: M, role: "member" }];
  svc = fakeDb(answer);
  Object.defineProperty(svc, SERVICE, { value: true });
});
afterEach(() => vi.unstubAllEnvs());

const post = (i: number, extra: Record<string, unknown> = {}) => ({
  permalink: `https://www.instagram.com/reel/HON${i}abcd/`, caption: `Our dough, day ${i}`, thumbnail: `https://scontent.cdninstagram.com/c${i}.jpg`,
  likes: 100 + i, comments: 5, timestamp: "2026-12-05T10:00:00+0000", mediaType: "VIDEO", views: 40000 + i, video: `https://scontent.cdninstagram.com/v${i}.mp4`, ...extra,
});
const AT = "2026-12-07T09:00:00.000Z";
const honest = () => {
  const fields = { user_id: O, handle: "rival_pizza", display_name: "Rival Pizza", profile_picture: "https://scontent.cdninstagram.com/p.jpg", followers: 12000, fetched_at: AT };
  return { ...fields, media: markedMedia({ ...fields, media: [post(1), post(2)] })! };
};
/** The row as the database gives it back: keys in its own order, the timestamp in Postgres's format. */
const asStored = (r: ReturnType<typeof honest>) => ({
  fetched_at: "2026-12-07T09:00:00+00:00", followers: r.followers, handle: r.handle, user_id: r.user_id, profile_picture: r.profile_picture, display_name: r.display_name,
  media: r.media.map((m) => Object.fromEntries(Object.entries(m).reverse())),
});

describe("the server's mark on a snapshot row", () => {
  it("verifies on the row as the database gives it back", () => {
    const r = honest();
    expect(r.media[0].sig).toMatch(/^[0-9a-f]{64}$/);
    expect(snapshotMarked(r)).toBe(true);
    expect(snapshotMarked(asStored(r))).toBe(true);
  });

  it("fails on any edit to what other brands are shown, or to whose read it was", () => {
    const r = honest();
    const edits: [string, (x: ReturnType<typeof honest>) => unknown][] = [
      ["owner", (x) => ({ ...x, user_id: B })],
      ["handle", (x) => ({ ...x, handle: "someone_else" })],
      ["name", (x) => ({ ...x, display_name: "Planted" })],
      ["picture", (x) => ({ ...x, profile_picture: "https://scontent.cdninstagram.com/other.jpg" })],
      ["followers", (x) => ({ ...x, followers: 9_000_000 })],
      ["read time", (x) => ({ ...x, fetched_at: "2026-12-07T11:00:00.000Z" })],
      ...(["caption", "views", "likes", "comments", "thumbnail", "video", "permalink", "timestamp", "mediaType"] as const).map((k): [string, (x: ReturnType<typeof honest>) => unknown] => [
        `post ${k}`, (x) => ({ ...x, media: x.media.map((m, i) => (i === 1 ? { ...m, [k]: k === "views" || k === "likes" || k === "comments" ? 9_999_999 : "https://scontent.cdninstagram.com/changed" } : m)) }),
      ]),
      ["a post added", (x) => ({ ...x, media: [...x.media, post(3)] })],
      ["a post removed", (x) => ({ ...x, media: x.media.slice(0, 1) })],
      ["the mark removed", (x) => ({ ...x, media: [{ ...x.media[0], sig: undefined }, ...x.media.slice(1)] })],
      ["a made-up mark", (x) => ({ ...x, media: [{ ...x.media[0], sig: "a".repeat(64) }, ...x.media.slice(1)] })],
      ["a mark of the wrong length", (x) => ({ ...x, media: [{ ...x.media[0], sig: x.media[0].sig!.slice(0, 63) }, ...x.media.slice(1)] })],
    ];
    for (const [what, edit] of edits) expect(snapshotMarked(edit(r) as never), what).toBe(false);
    // The mark of an honest row copied onto the owner's own made-up row.
    const forged = { ...r, handle: "my_own_account", media: [{ ...post(1), views: 5_000_000, sig: r.media[0].sig }] };
    expect(snapshotMarked(forged)).toBe(false);
  });

  it("an account with no posts is marked too, by a lone mark that is never a post", () => {
    const empty = { user_id: O, handle: "quiet_account", display_name: "Quiet", profile_picture: null, followers: 10, fetched_at: AT };
    const media = markedMedia({ ...empty, media: [] })!;
    expect(media).toHaveLength(1);
    expect(Object.keys(media[0])).toEqual(["sig"]);
    expect(snapshotMarked({ ...empty, media })).toBe(true);
    expect(snapshotMarked({ ...empty, followers: 11, media })).toBe(false);
    expect(snapshotMarked({ ...empty, media: [] })).toBe(false);
    expect(unmarked(media)).toEqual([]);
    expect(unmarked(honest().media)[0]).not.toHaveProperty("sig");
    expect(unmarked(honest().media)).toEqual([post(1), post(2)]);
  });

  it("every reader of a row's posts ignores the lone mark", async () => {
    const lone = markedMedia({ user_id: O, handle: "quiet_account", display_name: null, profile_picture: null, followers: 10, fetched_at: AT, media: [] })!;
    const { igPosts } = await import("./trendSignalsLoad");
    const { hasViewsField, hasVideoField, shortRead } = await import("./igCompetitorData");
    const { igSnapLine } = await import("./planEvidence");
    const { selectedCompetitorLines } = await import("./askContext");
    const { competitorsChanged } = await import("./backgroundAi/rule");
    const { cleanSnapRow } = await import("./discoverTrending");
    // lib/igCompetitorData.ts reads the cache through unmarked(): fresh, and no posts.
    expect([hasViewsField(unmarked(lone)), hasVideoField(unmarked(lone)), shortRead(unmarked(lone), 0)]).toEqual([true, true, false]);
    // lib/trendSignalsLoad.ts cachedIgCompetitors -> igPosts: only entries with a link.
    expect(igPosts({ handle: "quiet_account", found: true, media: lone as never })).toEqual([]);
    // lib/planEvidence.ts igSnapLine (plans, Ask): no "(last 1)" post counted.
    expect(igSnapLine({ user_id: O, handle: "quiet_account", display_name: null, followers: 10, posts_per_week: null, median_engagement: 4, media: lone, fetched_at: AT } as never)).not.toMatch(/last 1\b/);
    // lib/askContext.ts: the selected competitor's most-liked posts.
    const snaps = new Map([["quiet_account", { handle: "quiet_account", followers: 10, media: lone, fetched_at: AT } as never]]);
    expect(selectedCompetitorLines(null, [], snaps, ["quiet_account"]).join("\n")).not.toMatch(/recent posts/);
    // lib/nicheScan/run.ts competitorsPostedSince -> competitorsChanged: no post time.
    expect(competitorsChanged(["quiet_account"], [{ handle: "quiet_account", fetched_at: "2026-12-01T00:00:00Z", media: lone }], "2026-12-02T00:00:00Z")).toBeNull();
    // lib/discoverTrending.ts: never a post (and the row itself stays out of the pools).
    expect(cleanSnapRow({ handle: "quiet_account", display_name: null, profile_picture: null, followers: 10, media: lone as never, fetched_at: AT }, new Date("2026-12-07T12:00:00Z"))!.media).toEqual([]);
  });

  it("refuses an oversized row before hashing it", () => {
    const r = honest();
    expect(snapshotMarked({ ...r, media: [...r.media, ...Array.from({ length: 40 }, (_, i) => post(10 + i))] })).toBe(false);
    expect(snapshotMarked({ ...r, media: [{ ...r.media[0], caption: "x".repeat(5000) }, ...r.media.slice(1)] })).toBe(false);
    expect(snapshotMarked({ ...r, media: [{ ...r.media[0], extra: { nested: true } }, ...r.media.slice(1)] })).toBe(false);
  });

  it("fails closed in production without the server's key: nothing marked, nothing trusted", () => {
    const r = honest();
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    expect(snapshotMarked(r)).toBe(false);
    expect(markedMedia({ ...r, media: [post(1)] })).toBeNull();
  });

  it("depends on the key: a row marked under another key does not verify", () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "key-one");
    const r = honest();
    expect(snapshotMarked(r)).toBe(true);
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "key-two");
    expect(snapshotMarked(r)).toBe(false);
  });
});

describe("who may have the server write a brand's caches", () => {
  const ctx = (viewerId: string, ownerId: string, ws: string | null) => ({ viewerId, ownerId, workspace: ws ? { id: ws } : null });

  it("the owner, and an Admin or a Member the owner invited into that very workspace", async () => {
    expect((await cacheWriter(ctx(O, O, W1)))?.role).toBe("owner");
    expect((await cacheWriter(ctx(O, O, null)))?.role).toBe("owner");
    expect((await cacheWriter(ctx(AD, O, W1)))?.role).toBe("admin");
    expect((await cacheWriter(ctx(M, O, W1)))?.role).toBe("member");
    expect((await cacheWriter(ctx(M, O, W1)))?.ownerId).toBe(O);
  });

  it("never another workspace's people, a workspace the owner doesn't own, or a guest with no workspace", async () => {
    expect(await cacheWriter(ctx(B, O, W1))).toBeNull();
    expect(await cacheWriter(ctx(O, O, WB))).toBeNull();
    expect(await cacheWriter(ctx(AD, O, null))).toBeNull();
    expect(await cacheWriter(ctx(AD, B, WB))).toBeNull();
    members = [];
    expect(await cacheWriter(ctx(M, O, W1))).toBeNull();
  });

  it("with no context: a session writes only for its own verified user; the server's own client for the owner it names", async () => {
    const session = (id: string | null) => ({ auth: { getUser: async () => ({ data: { user: id ? { id } : null } }) } });
    expect((await cacheWriter({ client: session(O), ownerId: O }))?.role).toBe("owner");
    expect(await cacheWriter({ client: session(B), ownerId: O })).toBeNull();
    expect(await cacheWriter({ client: session(null), ownerId: O })).toBeNull();
    expect(await cacheWriter({ client: {}, ownerId: O })).toBeNull();
    expect(isServiceClient(svc)).toBe(true);
    expect(isServiceClient({ ...svc })).toBe(false);
    expect((await cacheWriter({ client: svc, ownerId: O }))?.role).toBe("server");
  });

  it("nothing without the service role", async () => {
    svc = null as unknown as FakeDb;
    expect(await cacheWriter(ctx(O, O, W1))).toBeNull();
  });
});

describe("the writes", () => {
  const account = { username: "Rival_Pizza", name: "Rival Pizza", biography: "Wood fired", profilePicture: "https://scontent.cdninstagram.com/p.jpg", followers: 12000, mediaCount: 300 };
  const stats = { postsPerWeek: 3, medianEngagement: 100, engagementRate: 0.01 };

  it("a snapshot goes in with the service role, for the writer's owner, with the server's mark", async () => {
    const w = (await cacheWriter({ viewerId: M, ownerId: O, workspace: { id: W1 } }))!;
    expect(await saveSnapshot(w, { account, media: [post(1)], stats, fetchedAt: AT })).toBe(true);
    const up = svc.log.find((q) => q.op === "upsert")!;
    const row = up.payload as Record<string, unknown> & { media: { sig?: string }[] };
    expect(up.table).toBe("ig_competitor_snapshots");
    expect(row.user_id).toBe(O);
    expect(row.handle).toBe("rival_pizza");
    expect(snapshotMarked(row as never)).toBe(true);
  });

  it("a writer this module did not make writes nothing", async () => {
    const fake = Object.freeze({ ownerId: O, workspaceId: W1, role: "owner" as const });
    expect(await saveSnapshot(fake, { account, media: [post(1)], stats, fetchedAt: AT })).toBe(false);
    expect(await saveDiscovery(fake, { wsId: W1, accounts: [], content: [], ranAt: AT })).toBe(false);
    expect(svc.log.filter((q) => q.op !== "select")).toEqual([]);
  });

  it("a research run's rows go to the writer's owner and a workspace it owns, then the old ones are pruned", async () => {
    const w = (await cacheWriter({ viewerId: AD, ownerId: O, workspace: { id: W1 } }))!;
    const acc = { platform: "youtube", platformAccountId: "UC1", handle: "pizzatube", displayName: "Pizza Tube", profileImage: null, profileUrl: null, followers: 1000, location: null, category: null, classification: "adjacent_competitor", relevanceScore: 80, relevanceReasons: [], dataSource: "youtube_api" };
    const con = { platform: "youtube", contentUrl: "https://www.youtube.com/shorts/abc", accountHandle: "pizzatube", accountName: "Pizza Tube", accountImage: null, thumbnailUrl: null, title: "Dough", publishedAt: null, contentType: "short", views: 10, likes: 1, comments: 0, multiplier: null, relevanceScore: 50, relevanceReasons: [], trendTags: [], why: null, dataSource: "youtube_api" };
    expect(await saveDiscovery(w, { wsId: W1, accounts: [acc as never], content: [con as never], ranAt: AT })).toBe(true);
    const writes = svc.log.filter((q) => q.op !== "select");
    expect(writes.map((q) => `${q.op} ${q.table}`)).toEqual(["upsert discovered_accounts", "upsert discovered_content", "delete discovered_accounts", "delete discovered_content"]);
    for (const q of writes.filter((x) => x.op === "upsert")) for (const r of q.payload as Record<string, unknown>[]) expect([r.user_id, r.workspace_id]).toEqual([O, W1]);
    for (const q of writes.filter((x) => x.op === "delete")) expect([filterOf(q, "user_id"), filterOf(q, "workspace_id")]).toEqual([O, W1]);
  });

  it("never into a workspace the owner doesn't own, or another than the writer's", async () => {
    const w = (await cacheWriter({ viewerId: O, ownerId: O, workspace: { id: W1 } }))!;
    expect(await saveDiscovery(w, { wsId: WB, accounts: [{} as never], content: [], ranAt: AT })).toBe(false);
    const server = (await cacheWriter({ client: svc, ownerId: O }))!;
    expect(await saveDiscovery(server, { wsId: WB, accounts: [{} as never], content: [], ranAt: AT })).toBe(false);
    expect(svc.log.filter((q) => q.op !== "select")).toEqual([]);
  });
});
