import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tiktokFreshness } from "./tiktokFreshness";
import { fetchMyVideos } from "./tiktokAuth";
import { tiktokAccessToken, syncTikTok } from "./tiktokData";
import { dueTikTok, reconnectAlert, type TtSyncRow } from "./tiktokSync";
import { buildTikTokAnalytics } from "./metrics/tiktok";

const NOW = new Date("2026-12-27T20:30:00Z");
const ago = (h: number) => new Date(NOW.getTime() - h * 3600_000).toISOString();

describe("tiktokFreshness", () => {
  it("is fresh within a few missed runs, with the next read's time", () => {
    const f = tiktokFreshness({ last_synced_at: ago(0.25), refresh_expires_at: ago(-10) }, NOW);
    expect(f.state).toBe("fresh");
    expect(Date.parse(f.nextRead!) - NOW.getTime()).toBe(25 * 60_000);
  });
  it("says ended only once the renewal was refused or ran out", () => {
    expect(tiktokFreshness({ last_synced_at: ago(3), refresh_expires_at: ago(2) }, NOW)).toMatchObject({ state: "reconnect", nextRead: null });
    expect(tiktokFreshness({ last_synced_at: ago(500), refresh_expires_at: ago(-300) }, NOW).state).toBe("late");
    expect(tiktokFreshness({}, NOW)).toMatchObject({ state: "late", lastRead: null });
  });
  it("a refusal shows at once, even over numbers read minutes ago", () => {
    expect(tiktokFreshness({ last_synced_at: ago(0.1), refresh_expires_at: ago(0) }, NOW).state).toBe("reconnect");
  });
  it("a paused account is paused, not ended", () => {
    expect(tiktokFreshness({ last_synced_at: ago(50), plan_suspended_at: ago(49), refresh_expires_at: ago(1) }, NOW).state).toBe("paused");
  });
  it("is as old as the videos when only the account was read lately", () => {
    expect(tiktokFreshness({ last_synced_at: ago(0.1), videos: [{ id: "a", readAt: ago(120) }] }, NOW)).toMatchObject({ state: "late", lastRead: ago(120) });
  });
});

const row = (over: Partial<TtSyncRow>): TtSyncRow => ({ user_id: "u", workspace_id: "w", open_id: "o", access_token: "t", last_synced_at: ago(2), refresh_expires_at: ago(-500), connected_at: ago(900), ...over });
describe("the sync's order", () => {
  const dead = row({ user_id: "dead", last_synced_at: ago(500), refresh_expires_at: ago(480) });
  it("reads working accounts first, longest unread first, and a dead one once an hour", () => {
    const rows = [dead, row({ user_id: "b", last_synced_at: ago(1) }), row({ user_id: "a", last_synced_at: ago(3) }), row({ user_id: "new", last_synced_at: ago(0.1) })];
    expect(dueTikTok(rows, NOW, 30 * 60_000).map((r) => r.user_id)).toEqual(["a", "b"]);
    expect(dueTikTok(rows, new Date("2026-12-27T21:03:00Z"), 30 * 60_000).map((r) => r.user_id)).toEqual(["a", "b", "new", "dead"]);
  });
  it("tells the workspace once per break, not once per try", () => {
    expect(reconnectAlert(dead).fingerprint).toBe(reconnectAlert({ ...dead, last_synced_at: null }).fingerprint);
    expect(reconnectAlert(dead).fingerprint).not.toBe(reconnectAlert({ ...dead, connected_at: ago(1) }).fingerprint);
  });
});

/** A one-row table. `reads` lets a later read see another run's renewal; `failWrites` fails that many updates. */
function table(rows: Record<string, unknown>[], failWrites = 0) {
  const writes: Record<string, unknown>[] = [];
  let n = 0;
  const db = { from: () => ({
    select: () => { const q = { eq: () => q, limit: async () => ({ data: [rows[Math.min(n++, rows.length - 1)]], error: null }) }; return q; },
    update: (patch: Record<string, unknown>) => { const q = { eq: () => q, then: (ok: (v: unknown) => unknown) => { writes.push(patch); return Promise.resolve({ error: writes.length <= failWrites ? { message: "x" } : null }).then(ok); } }; return q; },
  }) } as never;
  return { db, writes };
}
const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let seq = 0;
const expiredRow = () => ({ open_id: "o", access_token: "old", refresh_token: `r1-${seq++}`, token_expires_at: "2020-01-01T00:00:00Z", scopes: ["video.list"] });
let expired = expiredRow();

describe("with TikTok's answers", () => {
  const net = vi.fn();
  beforeEach(() => { expired = expiredRow(); vi.stubGlobal("fetch", net); vi.stubEnv("TIKTOK_CLIENT_KEY", "k"); vi.stubEnv("TIKTOK_CLIENT_SECRET", "s"); vi.spyOn(console, "error").mockImplementation(() => {}); });
  afterEach(() => { net.mockReset(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

  it("marks a refused renewal, and the sync then asks TikTok nothing more", async () => {
    net.mockImplementation(async () => answer({ error: "invalid_grant", error_description: "Refresh token is invalid or expired." }));
    const { db, writes } = table([expired]);
    expect(await syncTikTok(db, "u", null)).toMatchObject({ refused: true, profile: null });
    expect(net).toHaveBeenCalledTimes(1);
    // Recorded on the row, so Settings, Analytics and the bell say the same.
    expect(writes).toHaveLength(1);
    expect(tiktokFreshness({ last_synced_at: new Date().toISOString(), ...writes[0] }).state).toBe("reconnect");
  });
  it("uses the token another run just renewed instead of calling the connection dead", async () => {
    net.mockImplementation(async () => answer({ error: "invalid_grant" }));
    const { db } = table([expired, { ...expired, access_token: "new", refresh_token: "r2" }]);
    expect(await tiktokAccessToken(db, "u", null)).toMatchObject({ token: "new" });
  });
  it("waits for another server's renewal that isn't saved yet", async () => {
    net.mockImplementation(async () => answer({ error: "invalid_grant" }));
    const { db, writes } = table([expired, expired, { ...expired, access_token: "new", refresh_token: "r2" }]);
    expect(await tiktokAccessToken(db, "u", null)).toMatchObject({ token: "new" });
    expect(writes).toEqual([]);
  });
  it("two callers in one process ask TikTok once", async () => {
    net.mockImplementation(async () => answer({ access_token: "new", refresh_token: "r9", open_id: "o", expires_in: 86400 }));
    const row = { ...expired, refresh_token: "shared" };
    const both = await Promise.all([tiktokAccessToken(table([row]).db, "u", "w1"), tiktokAccessToken(table([row]).db, "u", "w2")]);
    expect(both.map((b) => [b?.token, b?.refused])).toEqual([["new", undefined], ["new", undefined]]);
    expect(net).toHaveBeenCalledTimes(1);
  });
  it("doesn't blame the connection when TikTok or SOCIA's own key is at fault", async () => {
    for (const res of [() => answer({ error: "invalid_client" }), () => answer({}, 500)]) {
      net.mockImplementation(async () => res());
      expired = expiredRow();
      expect((await tiktokAccessToken(table([expired]).db, "u", null))?.refused).toBeUndefined();
    }
  });
  it("saves a renewed token again when the first save fails", async () => {
    net.mockImplementation(async () => answer({ access_token: "new", refresh_token: "r2", open_id: "o", expires_in: 86400 }));
    const { db, writes } = table([expired], 1);
    expect(await tiktokAccessToken(db, "u", null)).toMatchObject({ token: "new" });
    expect(writes).toHaveLength(2);
    expect(writes[1]).toMatchObject({ refresh_token: "r2" });
  });

  const page = (ids: string[], more?: number) => answer({ data: { videos: ids.map((id) => ({ id })), has_more: more != null, cursor: more }, error: { code: "ok" } });
  it("reads a second page of videos, and gives none when that page fails", async () => {
    net.mockResolvedValueOnce(page(["a", "b"], 5)).mockResolvedValueOnce(page(["c"]));
    expect((await fetchMyVideos("t", 40))?.map((v) => v.id)).toEqual(["a", "b", "c"]);
    expect(JSON.parse(net.mock.calls[1][1].body)).toMatchObject({ cursor: 5 });
    net.mockResolvedValueOnce(page(["a"], 5)).mockResolvedValueOnce(answer({}, 500));
    expect(await fetchMyVideos("t", 40)).toBeNull();
  });
  it("never loops on a page that repeats", async () => {
    net.mockImplementation(async () => page(["a"], 5));
    expect(await fetchMyVideos("t", 40)).toHaveLength(1);
    expect(net).toHaveBeenCalledTimes(2);
  });
});

describe("what the page says", () => {
  const vid = (i: number, views: number, eng = 10) => ({ id: `v${i}`, createdAt: ago(24 * (3 + i)), cover: null, url: null, caption: `Video ${i}`, durationSec: 9, views, likes: eng, comments: 0, shares: 0 });
  const build = (videos: unknown[], over = {}, snapshots: { day: string; followers: number | null; views?: number; source?: string }[] = []) =>
    buildTikTokAnalytics({ row: { follower_count: 19, likes_count: 680, videos, last_synced_at: ago(0.2), ...over }, days: 30, rangeLabel: "Last 30 days", now: NOW, snapshots });
  const stat = (d: ReturnType<typeof build>, k: string) => d.stats.find((s) => s.key === k)!;

  it("takes the middle of the last 20 settled videos, not older ones", () => {
    const d = build([...Array.from({ length: 20 }, (_, i) => vid(i, 100)), ...Array.from({ length: 20 }, (_, i) => vid(20 + i, 9000, 900))]);
    expect(stat(d, "typical").value).toBe("100");
    expect(stat(d, "avg").value).toBe("10");
    expect(d.topVideos[0].views).toBe(9000);
  });
  it("gives no typical figure or observation from too few videos", () => {
    const d = build([vid(1, 100), vid(2, 5000)]);
    expect(stat(d, "typical")).toMatchObject({ value: "—", status: "unavailable" });
    expect(d.observations).toEqual([]);
  });
  it("states a standout as a comparison of the counts shown", () => {
    const d = build([vid(1, 2300), vid(2, 600), vid(3, 600), vid(4, 500), vid(5, 500, 200)]);
    expect(d.observations[0]).toBe('"Video 1" has 2.3K views, 3.8 times your typical video.');
    expect(d.observations[1]).toContain('"Video 5" got the most response for its views: 40.0%');
  });
  it("doesn't count what went out while it couldn't read, and dates the followers", () => {
    const d = build([vid(1, 100)], { last_synced_at: ago(22 * 24), refresh_expires_at: ago(20) });
    expect(d.videosInRange).toBeNull();
    expect(d.audienceLabel).toBe("followers on Dec 5");
    expect(build([vid(1, 100)])).toMatchObject({ videosInRange: 1, audienceLabel: "followers" });
  });
  it("explains a missing chart by what is true for this account", () => {
    expect(build([], { last_synced_at: "2026-12-05T10:00:00Z", refresh_expires_at: "2026-12-06T10:00:00Z" }).history.title).toBe("Stopped on Dec 5");
    expect(build([]).history.title).toBe("Not measured yet");
    expect(build([], {}, [{ day: "2026-10-01", followers: 5, views: 5, source: "tiktok_observed" }]).history.title).toBe("No measured days in this period");
  });
});
