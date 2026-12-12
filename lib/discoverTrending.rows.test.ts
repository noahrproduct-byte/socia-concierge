// Every brand's Trending is built from every brand's saved Instagram reads, and a brand's own session can write its
// own rows. Until those rows are server-written only, a row is taken only in Instagram's shape: no read time in the
// future (it would sit at the top of every brand's pool), links only to a Reel on instagram.com, pictures and videos
// only on Instagram's own servers, counts that are counts. What stays possible is in
// docs/security/intelligence-jobs-2026-12-07.md.
import { describe, expect, it } from "vitest";
import { cleanSnapRow, poolFromRows, recentFromRows } from "./discoverTrending";

const NOW = new Date("2026-11-24T12:00:00Z");
const media = (views: number, i: number, extra: Record<string, unknown> = {}) => ({
  permalink: `https://www.instagram.com/reel/T${i}abcd/`, caption: `Reel ${i}`, thumbnail: `https://scontent.cdninstagram.com/t${i}.jpg`,
  likes: 10, comments: 1, timestamp: "2026-11-20T00:00:00Z", mediaType: "VIDEO", views, video: `https://scontent.cdninstagram.com/v${i}.mp4`, ...extra,
});
const row = (handle: string, fetched_at: string, m: ReturnType<typeof media>[]) => ({ handle, display_name: handle, profile_picture: null, followers: 1000, media: m, fetched_at });

describe("saved reads in other brands' Trending", () => {
  it("a read dated in the future is left out of both pools", () => {
    const rows = [row("planted", "2999-01-01T00:00:00Z", [media(900000, 1), media(10, 2), media(10, 3)]), row("real", "2026-11-23T00:00:00Z", [media(90000, 4), media(500, 5), media(400, 6)])];
    expect(poolFromRows(rows as never, NOW).map((r) => r.accountHandle)).toEqual(["real"]);
    expect(recentFromRows(rows as never, new Map(), NOW).reels.every((r) => r.accountHandle === "real")).toBe(true);
    expect(cleanSnapRow(rows[0] as never, NOW)).toBeNull();
  });

  it("links leave Instagram nowhere: a post that isn't a Reel link is dropped, files off Instagram's servers are emptied", () => {
    const r = cleanSnapRow(row("acct", "2026-11-23T00:00:00Z", [
      media(100, 1, { permalink: "https://evil.example/reel/ABCDE/" }),
      media(100, 2, { thumbnail: "https://evil.example/x.jpg", video: "http://scontent.cdninstagram.com/v.mp4" }),
      media(100, 3, { views: -5, likes: Number.NaN, comments: "9" }),
    ]) as never, NOW)!;
    expect(r.media!.map((m) => m.permalink)).toEqual(["https://www.instagram.com/reel/T2abcd/", "https://www.instagram.com/reel/T3abcd/"]);
    expect(r.media![0]).toMatchObject({ thumbnail: null, video: null });
    expect(r.media![1]).toMatchObject({ views: null, likes: null, comments: null });
    expect(cleanSnapRow({ ...row("x", "2026-11-23T00:00:00Z", []), handle: "not a handle!" } as never, NOW)).toBeNull();
    expect(cleanSnapRow({ ...row("x", "2026-11-23T00:00:00Z", []), profile_picture: "javascript:alert(1)" } as never, NOW)!.profile_picture).toBeNull();
  });
});
