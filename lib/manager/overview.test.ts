import { describe, expect, it } from "vitest";
import { againstUsual, countsFrom, likeTextFor, performanceFrom, postsFrom, refOf, sinceFrom, strategyFrom, type PostView, type ProgressView, type WeekView } from "./overview";
import { commit, makeChange, undo, type BrandState } from "./changes";
import { managerLines, readMemory, readRef } from "./memory";
import { readChanges } from "./converse";
import { brandContext } from "../prompt";
import type { AccountSample } from "../intel/accountSample";

const NOW = new Date("2026-12-17T12:00:00.000Z");
const DAY = 86_400_000;
const at = (daysAgo: number) => new Date(NOW.getTime() - daysAgo * DAY).toISOString();

const post = (i: number, value: number | null, o: Partial<PostView> = {}): PostView => ({
  platform: "instagram", id: `p${i}`, title: `Post ${i}`, date: at(i * 2), format: "Reel", value, metricName: value == null ? null : "views", thumb: null, url: null, ...o,
});
const base = (): BrandState => ({ niche: "Bakery", brand_name: "Northside", goals: null, detail: {} });

describe("postsFrom", () => {
  it("puts the newest first and adds pictures and links by platform and id", () => {
    const sample: AccountSample = {
      facts: [],
      posts: [
        { platform: "instagram", id: "a", date: at(5), format: "Reel", text: "Old one. Second sentence", metric: { name: "views", value: 10 } },
        { platform: "instagram", id: "b", date: at(1), format: "Photo", text: "", metric: null },
      ],
    };
    const out = postsFrom(sample, new Map([["instagram:a", { thumb: "https://x/a.jpg", url: "https://instagram.com/p/a" }]]));
    expect(out.map((p) => p.id)).toEqual(["b", "a"]);
    expect(out[0]).toMatchObject({ title: "Untitled photo", value: null, metricName: null, thumb: null });
    expect(out[1]).toMatchObject({ title: "Old one", value: 10, thumb: "https://x/a.jpg", url: "https://instagram.com/p/a" });
  });
});

describe("performanceFrom", () => {
  it("is null with fewer than three comparable posts", () => {
    expect(performanceFrom([post(1, 100), post(2, 200), post(3, null)], NOW)).toBeNull();
  });

  it("keeps one platform, one number and one kind, oldest first", () => {
    const ps = [post(1, 300), post(2, 100), post(3, 900), post(4, 200), post(5, 50, { platform: "youtube" }), post(6, 7, { format: "Photo" })];
    const p = performanceFrom(ps, NOW)!;
    expect(p).toMatchObject({ platform: "Instagram", metricName: "views", kind: "video" });
    expect(p.posts.map((x) => x.id)).toEqual(["p4", "p3", "p2", "p1"]);
    expect(p.best.id).toBe("p3");
  });

  // One rule for "your usual" everywhere (lib/reelPace.ts; docs/team/decisions.md 2026-12-29).
  it("states the usual only from posts a week or older, and needs five of them", () => {
    // p1 to p3 are 2, 4 and 6 days old; p4 to p8 are 8 to 16 days old.
    const young = [post(1, 9_000), post(2, 8_000), post(3, 7_000)];
    const old = [post(4, 100), post(5, 200), post(6, 300), post(7, 400), post(8, 500)];
    expect(performanceFrom([...young, ...old.slice(0, 4)], NOW)!.median).toBeNull();
    const p = performanceFrom([...young, ...old], NOW)!;
    expect(p.median).toBe(300);
    // The best post is read against the others: its own number is left out.
    expect(p.best.id).toBe("p1");
    expect(p.bestTimes).toBe(30);
    const settledBest = performanceFrom([...old, post(9, 5_000)], NOW)!;
    expect(settledBest.median).toBe(350);
    expect(settledBest.bestTimes).toBeCloseTo(5_000 / 300);
  });

  it("measures Instagram's ages when its numbers were read, and states no usual without a read time", () => {
    const ps = [post(1, 9_000), post(4, 100), post(5, 200), post(6, 300), post(7, 400), post(8, 500)];
    // Read five days ago: only the posts 12 or more days old today were a week old then (p6, p7, p8).
    expect(performanceFrom(ps, NOW, { instagram: at(5) })!).toMatchObject({ median: null, readAt: at(5) });
    expect(performanceFrom(ps, NOW, { instagram: at(0) })!.median).toBe(300);
    expect(performanceFrom(ps, NOW, { instagram: null })!).toMatchObject({ median: null, bestTimes: null, readAt: null });
    // A platform SOCIA holds no read time for is measured from now.
    expect(performanceFrom(ps, NOW, {})!.median).toBe(300);
  });

  it("never mixes views with interactions", () => {
    const ps = [post(1, 300), post(2, 100), post(3, 5, { metricName: "interactions" }), post(4, 6, { metricName: "interactions" })];
    expect(performanceFrom(ps, NOW)).toBeNull();
  });
});

describe("sinceFrom", () => {
  const old = [post(4, 300), post(5, 400), post(6, 500), post(7, 450), post(8, 350)];
  const ps = [post(0.5, 2_000, { date: at(0.5) }), post(1, 300), ...old];
  const perf = performanceFrom(ps, NOW);

  it("says nothing without a last visit or within six hours of it", () => {
    expect(sinceFrom(null, ps, perf, NOW)).toBeNull();
    expect(sinceFrom(new Date(NOW.getTime() - 3_600_000).toISOString(), ps, perf, NOW)).toBeNull();
  });

  it("counts what went out since and compares the best with the usual", () => {
    const s = sinceFrom(at(2.5), ps, perf, NOW)!;
    expect(s.posts.map((p) => p.id)).toEqual(["p0.5", "p1"]);
    expect(s.lines[0]).toBe("2 posts went out.");
    expect(s.lines[1]).toBe('"Post 0.5" has 2,000 views so far, above your usual 400.');
  });

  it("never calls a post under a week old behind, and states no usual without five older posts", () => {
    const slow = [post(1, 10), ...old];
    expect(sinceFrom(at(3), slow, performanceFrom(slow, NOW), NOW)!.lines[1]).toBe('"Post 1" has 10 views so far.');
    const few = [post(1, 9_000), post(2, 10), post(3, 20)];
    expect(sinceFrom(at(3), few, performanceFrom(few, NOW), NOW)!.lines[1]).toBe('"Post 1" has 9,000 views so far.');
  });

  it("compares a pointed-at post only with its own platform, number and kind", () => {
    const all = [...ps, post(9, 600), post(20, 9, { format: "Photo" }), post(21, 50_000, { platform: "tiktok" })];
    expect(againstUsual(post(20, 9, { format: "Photo" }), all, perf)).toBeNull();
    expect(againstUsual(post(21, 50_000, { platform: "tiktok" }), all, perf)).toBeNull();
    // A week-old post is read against the others, its own number left out; a young one is never read as behind.
    expect(againstUsual(old[0], all, perf)).toMatchObject({ usual: 450, settled: true });
    expect(againstUsual(post(1, 300), all, perf)).toBeNull();
    expect(againstUsual(post(0.5, 2_000, { date: at(0.5) }), all, perf)).toMatchObject({ usual: 425, settled: false });
  });

  it("says when nothing went out", () => {
    expect(sinceFrom(at(0.3), ps, perf, NOW)!.lines).toEqual(["Nothing new has gone out since then."]);
  });
});

describe("countsFrom", () => {
  const week = { waiting: { team: 2, plan: 0 } } as WeekView;
  const progress = { published: null, range: "Last 30 days" } as ProgressView;
  it("leaves out what can't be counted: approvals without an approval step, posts the platforms didn't report", () => {
    expect(countsFrom({ drafts: 3, scheduled: 1, approvals: false, week, progress })).toEqual({ drafts: 3, waiting: null, scheduled: 1, posted: null, postedRange: "Last 30 days" });
    expect(countsFrom({ drafts: null, scheduled: 0, approvals: true, week, progress: { ...progress, published: 9 } })).toMatchObject({ drafts: null, waiting: 2, posted: 9 });
  });
});

describe("a like that keeps a post", () => {
  const p = post(1, 2_140, { title: "The 6am queue", url: "https://www.instagram.com/reel/x", date: "2026-12-14T07:00:00.000Z" });

  it("names the post in plain words when the button is pressed", () => {
    expect(likeTextFor(p)).toBe('More Reels like "The 6am queue"');
    expect(likeTextFor({ ...p, format: "post" })).toBe('More posts like "The 6am queue"');
  });

  it("is saved with the post, read back safely, printed for every writer, and undone", () => {
    const s = base();
    const made = makeChange(s, "like", likeTextFor(p), NOW, "c1", refOf(p));
    expect(made.ok).toBe(true);
    if (!made.ok) return;
    const { state, entry } = commit(s, made, "edit", NOW, "e1");
    const m = readMemory(state.detail.manager);
    expect(m.remembered?.[0].ref).toEqual({ platform: "instagram", id: "p1", title: "The 6am queue", date: "2026-12-14", format: "Reel", url: "https://www.instagram.com/reel/x", metric: "2,140 views" });
    const lines = managerLines(state.detail.manager).join("\n");
    expect(lines).toContain('the example they pointed at: their Instagram Reel "The 6am queue" (Dec 14, 2,140 views)');
    expect(brandContext(state.detail)).toContain('their Instagram Reel "The 6am queue"');
    const back = undo(state, entry.id, NOW);
    expect(back.ok).toBe(true);
    if (back.ok) expect(readMemory(back.state.detail.manager).remembered ?? []).toEqual([]);
  });

  it("the same words about the same post are already saved", () => {
    const s = base();
    const one = makeChange(s, "like", "Reels like this", NOW, "c1", refOf(p));
    if (!one.ok) throw new Error("not saved");
    const saved = commit(s, one, "edit", NOW, "e1").state;
    const again = makeChange(saved, "like", "Reels like this", NOW, "c2", refOf(p));
    expect(again.ok).toBe(false);
  });

  it("drops a stored post that isn't one, and links that aren't web links", () => {
    expect(readRef({ platform: "instagram", id: "x" })).toBeNull();
    expect(readRef({ platform: "instagram", id: "x", title: "T", url: "javascript:alert(1)" })).toMatchObject({ url: null, format: "post" });
  });

  it("a like the model proposes from that message carries the post; other changes don't", () => {
    const reply = { text: "Understood.", changes: [
      { field: "like", value: "Reels of the morning queue", quote: "make more like this", why: "You said so." },
      { field: "posts", value: "4", quote: "", why: "One more day." },
    ] };
    const r = readChanges(reply, base(), "make more like this", NOW, refOf(p));
    const like = [...r.now, ...r.ask].find((c) => c.field === "like")!;
    const posts = [...r.now, ...r.ask].find((c) => c.field === "posts")!;
    expect(like.ref?.id).toBe("p1");
    expect(posts.ref).toBeUndefined();
  });
});

describe("what the strategy says is working", () => {
  const gap = "Your 20 Instagram posts are spread over 2 formats and none has 3 posts yet. A format is compared from 3 posts.";
  it("never says formats lack posts when they were compared and came out level", () => {
    const level = [{ platform: "instagram" as const, format: "Reel", posts: 17, multiple: 1, metric: "views" }];
    expect(strategyFrom(base(), level, gap)).toMatchObject({ working: [], workingGap: "No format beats your usual yet. The closest is Reels on Instagram, at 1x your median views (17 posts)." });
  });
  it("gives the reason when nothing could be compared, and none when a format is ahead", () => {
    expect(strategyFrom(base(), [], gap).workingGap).toBe(gap);
    const ahead = strategyFrom(base(), [{ platform: "instagram", format: "Reel", posts: 5, multiple: 1.4, metric: "views" }], gap);
    expect([ahead.working.length, ahead.workingGap]).toEqual([1, null]);
  });
});
