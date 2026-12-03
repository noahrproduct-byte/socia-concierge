import { describe, expect, it } from "vitest";
import { NICHE_VERSION, judgmentsFrom, namesNiche, nicheInput, nicheTerms, rankNiche, sanitizeNiche, termsDue, termsFrom, toJudge, withJudgments, withTerms, type NicheJudgment } from "./trendNiche";
import type { FeedReel } from "./discoverFeed";

const NOW = new Date("2026-12-02T12:00:00Z");
const DAY = 86_400_000;
let n = 0;
const reel = (handle: string, title: string, over: Partial<FeedReel> = {}): FeedReel => {
  n++;
  return {
    url: `https://www.instagram.com/reel/NIC${n}abcd/`, platform: "instagram", accountName: handle, accountHandle: handle, accountAvatar: null,
    title, thumb: null, publishedAt: new Date(NOW.getTime() - DAY).toISOString(), views: 50_000, likes: 2000, comments: 40, multiplier: 3,
    basis: "views", format: "Reel", id: `N${n}`, proven: true, line: title, structures: [], topics: [], source: "trending", ...over,
  } as FeedReel;
};
const code = (r: FeedReel) => /reel\/([^/]+)/.exec(r.url)![1];
const yes = (why = "A pizzeria's dough, like yours."): NicheJudgment => ({ niche: true, why, adapt: "Film your own dough.", at: NOW.toISOString() });
const no: NicheJudgment = { niche: false, why: "", adapt: "", at: NOW.toISOString() };

/** Three businesses on one pool: each sees only its niche, however viral the rest. */
describe("Trending is strictly the brand's niche", () => {
  const pizza = reel("joespizzeria", "Wood fired pizza in 90 seconds", { views: 40_000, multiplier: 2.5 });
  const saas = reel("buildsaas", "Day 1 of 30 scaling my SaaS app", { views: 30_000, multiplier: 2 });
  const gym = reel("studiofit", "5 moves for a stronger back", { views: 25_000, multiplier: 2 });
  const celeb = reel("celebnews", "Red carpet moment everyone is talking about", { views: 9_000_000, multiplier: 40 });
  const pool = [pizza, saas, gym, celeb];
  const verdicts: Record<string, FeedReel> = { pizza, saas, fitness: gym };
  for (const niche of ["pizza", "saas", "fitness"]) {
    it(`${niche}: shows its own niche's Reel and none of the others, even the one with 200 times the views`, () => {
      const mine = verdicts[niche];
      const store = withJudgments(null, niche, Object.fromEntries(pool.map((r) => [code(r), r === mine ? yes() : no])));
      const out = rankNiche(pool, new Map(), { store, profile: niche, terms: [], nicheHandles: new Set() }, NOW);
      expect(out.reels.map((r) => r.url)).toEqual([mine.url]);
      expect(out.reels[0].trend).toMatchObject({ status: "emerging", why: "A pizzeria's dough, like yours." });
    });
  }
  it("shows nothing that hasn't been checked, and fewer rather than unrelated", () => {
    expect(rankNiche(pool, new Map(), { store: null, profile: "pizza", terms: ["pizza"], nicheHandles: new Set() }, NOW).reels).toEqual([]);
    const store = withJudgments(null, "pizza", { [code(celeb)]: no });
    expect(rankNiche(pool, new Map(), { store, profile: "pizza", terms: [], nicheHandles: new Set() }, NOW).reels).toEqual([]);
  });
  it("a verdict for another business profile doesn't count", () => {
    const store = withJudgments(null, "pizza", { [code(pizza)]: yes() });
    expect(rankNiche(pool, new Map(), { store, profile: "pizza2", terms: [], nicheHandles: new Set() }, NOW).reels).toEqual([]);
  });
  it("shows a niche Reel only with a lifecycle status, and two per account at most", () => {
    const flat = reel("joespizzeria", "Pizza night", { multiplier: 1 });
    const more = [reel("joespizzeria", "Pizza a", { multiplier: 3 }), reel("joespizzeria", "Pizza b", { multiplier: 3 })];
    const all = [pizza, flat, ...more];
    const store = withJudgments(null, "p", Object.fromEntries(all.map((r) => [code(r), yes()])));
    const out = rankNiche(all, new Map(), { store, profile: "p", terms: [], nicheHandles: new Set() }, NOW);
    expect(out.reels).toHaveLength(2);
    expect(out.reels.some((r) => r.url === flat.url)).toBe(false);
  });
});

describe("What gets judged", () => {
  it("judges the niche's own accounts first, then Reels naming the niche's words, never the rest", () => {
    const tracked = reel("rival", "Friday night service", { publishedAt: new Date(NOW.getTime() - 3 * DAY).toISOString() });
    const named = reel("someone", "Best #pizza in town");
    const handleOnly = reel("napolipizzaco", "Friday vibes");
    const unrelated = reel("memes", "You won't believe this");
    const old = reel("pizzaplace", "Pizza", { publishedAt: new Date(NOW.getTime() - 20 * DAY).toISOString() });
    const small = reel("pizzaplace", "Pizza", { views: 900 });
    const got = toJudge([unrelated, named, tracked, handleOnly, old, small], new Map(), { store: null, profile: "p", terms: ["pizza"], nicheHandles: new Set(["rival"]) }, NOW);
    expect(got.map((r) => r.accountHandle)).toEqual(["rival", "someone", "napolipizzaco"]);
  });
  it("matches whole words only", () => {
    expect(namesNiche({ title: "Pineapple on pizza?", accountName: "x", accountHandle: null }, ["apple"])).toBe(false);
    expect(namesNiche({ title: "Apple pie", accountName: "x", accountHandle: null }, ["apple"])).toBe(true);
  });
  it("uses the model's word list for this profile, else the niche's own words", () => {
    const store = withTerms(null, "p", ["pizza", "pizzeria", "dough"], NOW);
    expect(nicheTerms(store, "p", "Pizza restaurant")).toEqual(["pizza", "pizzeria", "dough"]);
    expect(nicheTerms(store, "q", "Pizza restaurant for local business")).toEqual(["pizza", "restaurant"]);
    expect(termsDue(store, "p", NOW)).toBe(false);
    expect(termsDue(store, "p", new Date(NOW.getTime() + 31 * DAY))).toBe(true);
    expect(termsFrom({ terms: ["#Pizza", "pizza", "business", "wood fired", "ab"] })).toEqual(["pizza", "wood fired"]);
  });
});

describe("The judging call", () => {
  it("reads verdicts by id; a yes without a reason counts as no; unknown ids are dropped", () => {
    const list = [reel("a", "A"), reel("b", "B"), reel("c", "C")];
    const got = judgmentsFrom({ reels: [
      { id: "T1", in_niche: true, why: "Pizza — wood fired", adapt: "Film yours" },
      { id: "T2", in_niche: true, why: "", adapt: "x" },
      { id: "T3", in_niche: false, why: "no", adapt: "no" },
      { id: "T9", in_niche: true, why: "x", adapt: "x" },
    ] }, list, NOW);
    expect(got[code(list[0])]).toEqual({ niche: true, why: "Pizza, wood fired", adapt: "Film yours", at: NOW.toISOString() });
    expect(got[code(list[1])].niche).toBe(false);
    expect(got[code(list[2])]).toEqual(no);
    expect(Object.keys(got)).toHaveLength(3);
  });
  it("tells the model which accounts the business follows", () => {
    expect(nicheInput(["Niche: pizza"], [reel("rival", "Pizza")], new Set(["rival"]))).toMatch(/T1: @rival \(an account the business follows in its niche\) \| Pizza/);
  });
  it("drops stores from the old adaptability version and bad keys", () => {
    expect(sanitizeNiche({ profile: "p", reels: {} })).toBeNull();
    expect(sanitizeNiche({ v: NICHE_VERSION, profile: "p", reels: { "bad key!": yes() } })!.reels).toEqual({});
  });
});

describe("Late trends stay few", () => {
  it("shows one Reel per saturated hook and at most three saturated or declining, after the early ones", () => {
    const sat = Array.from({ length: 6 }, (_, k) => reel(`s${k}`, `Pizza before and after ${k}`, { multiplier: 0.9, views: 9000, structures: ["Before and after"] }));
    const early = reel("fresh", "Pizza in 90 seconds", { multiplier: 3 });
    const all = [...sat, early];
    const store = withJudgments(null, "p", Object.fromEntries(all.map((r) => [code(r), yes()])));
    const out = rankNiche(all, new Map(), { store, profile: "p", terms: [], nicheHandles: new Set() }, NOW);
    expect(out.reels.map((r) => r.trend.status)).toEqual(["emerging", "saturated"]);
    expect(out.reels[1].trend.evidence[0]).toMatch(/6 accounts in your niche used the "Before and after" hook/);
  });
});

describe("Review round 1: last week must be checked before it's compared", () => {
  it("drops the week-before count while last week's Reels in reach are unchecked, and judges this week's first", () => {
    const now7 = (d: number) => new Date(NOW.getTime() - d * DAY).toISOString();
    const fresh = ["a", "b", "c"].map((h) => reel(h, `Pizza POV ${h}`, { publishedAt: now7(2), multiplier: 1.6, structures: ["POV"] }));
    const lastWeek = ["a", "b", "c"].map((h) => reel(h, `Pizza POV old ${h}`, { publishedAt: now7(10), multiplier: 1, structures: ["POV"] }));
    const store = withJudgments(null, "p", Object.fromEntries(fresh.map((r) => [code(r), yes()])));
    const input = { store, profile: "p", terms: ["pizza"], nicheHandles: new Set<string>() };
    const out = rankNiche([...fresh, ...lastWeek], new Map(), input, NOW);
    expect(out.reels.every((r) => !/week before/.test(r.trend.evidence.join(" ")))).toBe(true);
    expect(out.waiting).toBe(3);
    // Once last week is checked, it is counted: these accounts used it then too, so it isn't new.
    const all = withJudgments(store, "p", Object.fromEntries(lastWeek.map((r) => [code(r), yes()])));
    const after = rankNiche([...fresh, ...lastWeek], new Map(), { ...input, store: all }, NOW);
    expect(after.reels.some((r) => /3 the week before/.test(r.trend.evidence.join(" ")))).toBe(true);
    const order = toJudge([...lastWeek, fresh[0]], new Map(), { ...input, store: null }, NOW);
    expect(order[0].url).toBe(fresh[0].url);
  });
  it("counts a Reel the model left out as not in the niche", () => {
    const list = [reel("a", "A"), reel("b", "B")];
    const got = judgmentsFrom({ reels: [{ id: "T1", in_niche: true, why: "Pizza", adapt: "x" }] }, list, NOW);
    expect(got[code(list[1])].niche).toBe(false);
    expect(judgmentsFrom(null, list, NOW)).toEqual({});
  });
});
