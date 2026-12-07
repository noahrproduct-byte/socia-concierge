// The Trending pools read every customer's saved Instagram reads. A second
// line behind the database rule (supabase/competitor-snapshots-server-only.sql):
// reads stamped in the future or too long ago are ignored, posts dated after
// their read are dropped, and no one owner can fill the pool.
import { describe, expect, it } from "vitest";
import { PER_OWNER_MAX, recentFromRows, trustedSnapshotRows } from "./discoverTrending";

const NOW = new Date("2026-12-07T12:00:00Z");
const ago = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();
const post = (code: string, at: string, views = 50_000) => ({
  permalink: `https://www.instagram.com/reel/${code}/`, caption: null, thumbnail: null, likes: 100, comments: 5, timestamp: at, mediaType: "VIDEO", views,
});
const row = (owner: string, handle: string, fetched_at: string, media = [post(`${handle.toUpperCase()}12`, ago(48))]) => ({
  user_id: owner, handle, display_name: handle, profile_picture: null, followers: 1000, media, fetched_at,
});

describe("trustedSnapshotRows", () => {
  it("ignores a read stamped in the future, beyond a few minutes of clock drift", () => {
    const out = trustedSnapshotRows([row("a", "future", "2099-01-01T00:00:00Z"), row("a", "drift", new Date(NOW.getTime() + 60_000).toISOString()), row("b", "real", ago(1))], NOW);
    expect(out.map((r) => r.handle)).toEqual(["drift", "real"]);
  });

  it("ignores a read older than three weeks, or with no readable time", () => {
    const out = trustedSnapshotRows([row("a", "old", ago(22 * 24)), row("a", "bad", "not a date"), row("a", "ok", ago(20 * 24))], NOW);
    expect(out.map((r) => r.handle)).toEqual(["ok"]);
  });

  it("drops posts dated after the read that returned them", () => {
    const [r] = trustedSnapshotRows([row("a", "acct", ago(10), [post("PAST1234", ago(30)), post("LATER123", ago(1))])], NOW);
    expect(r.media!.map((m) => m.permalink)).toEqual(["https://www.instagram.com/reel/PAST1234/"]);
  });

  it("keeps at most PER_OWNER_MAX reads per owner, the newest, so one customer cannot fill the pool", () => {
    const flood = Array.from({ length: PER_OWNER_MAX + 50 }, (_, i) => row("attacker", `fake${i}`, ago(i * 0.01)));
    const honest = [row("b", "real_b", ago(5)), row("c", "real_c", ago(6))];
    const out = trustedSnapshotRows([...flood, ...honest], NOW);
    expect(out.filter((r) => r.user_id === "attacker")).toHaveLength(PER_OWNER_MAX);
    expect(out.filter((r) => r.user_id === "attacker").map((r) => r.handle)).toContain("fake0");
    expect(out.map((r) => r.handle)).toEqual(expect.arrayContaining(["real_b", "real_c"]));
  });

  it("feeds the pools only what it kept", () => {
    const pool = recentFromRows(trustedSnapshotRows([row("a", "future", "2099-01-01T00:00:00Z"), row("b", "real", ago(2))], NOW), new Map(), NOW);
    expect(pool.reels.map((r) => r.accountHandle)).toEqual(["real"]);
  });
});
