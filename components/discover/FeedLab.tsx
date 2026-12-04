"use client";

// Discover's feeds on made-up Reels, for looking at the layout, the adaptation panel and Trending's niche ranking
// without an account or the AI. Development only (app/dev/discover-lab). Trending here runs the real ranking
// (lib/trendNiche.ts rankNiche) on made-up Reels, readings and niche verdicts for three businesses; nothing is
// real data.
import { useEffect, useMemo, useState } from "react";
import ReelFeed from "./ReelFeed";
import type { FeedReel, FeedSource } from "@/lib/discoverFeed";
import { NICHE_VERSION, rankNiche, type NicheJudgment, type TrendNicheStore } from "@/lib/trendNiche";
import type { Observation } from "@/lib/trendMomentum";
import type { Watch } from "@/lib/trendWatch";

const PICS = ["beans", "cold-brew", "espresso", "iced-latte", "open", "pastry", "pour-over", "regulars", "roast", "storefront"];
const DAY = 86_400_000;
const make = (i: number, source: FeedSource, handle: string): FeedReel => ({
  url: `https://www.instagram.com/reel/LAB${i}abcd/`, platform: "instagram", accountName: handle, accountHandle: handle, accountAvatar: null,
  title: ["Three outfits for three moods", "The 6 AM dough nobody sees", "POV: your order is ready before you sit", "What 400 slices a day looks like", "We tried the viral cheese pull"][i % 5],
  thumb: `/landing/cafe/${PICS[i % PICS.length]}.jpg`, publishedAt: new Date(Date.now() - (i % 9) * DAY).toISOString(),
  views: 18000 + i * 7300, likes: 900 + i * 40, comments: 30 + i, multiplier: 1.5 + (i % 7) * 1.7, basis: "views", format: "Reel",
  id: `L${i}`, proven: true, line: null, structures: ["Listicle hook"], topics: ["Behind the scenes"], source,
} as FeedReel);

const SOURCES: FeedSource[] = ["competitor", "niche", "similar", "copy", "related"];
const recommended = Array.from({ length: 20 }, (_, i) => make(i, SOURCES[i % SOURCES.length], `account_${i}`));

type Niche = "pizza" | "saas" | "fitness";
const NICHES: { id: Niche; label: string }[] = [{ id: "pizza", label: "Pizza restaurant" }, { id: "saas", label: "SaaS app" }, { id: "fitness", label: "Fitness studio" }];
const WORDS: Record<Niche, { handle: string; lines: string[]; hook: string; why: string; adapt: string }> = {
  pizza: { handle: "pizzeria", lines: ["The 6 AM dough nobody sees", "Wood fired in 90 seconds", "Rating every slice on our street", "Our dough after 72 hours", "Folding a New York slice", "Pizza oven at full heat"], hook: "POV", why: "A pizzeria showing its dough and oven, like yours.", adapt: "Film your own dough from mixing to the first slice, in one take." },
  saas: { handle: "buildsaas", lines: ["Day 1 of 30 scaling my app", "We hit $10K MRR, here is the dashboard", "3 features users actually asked for", "Our onboarding before and after", "Shipping a feature in one day", "The churn email that worked"], hook: "Day count", why: "A founder sharing an app's numbers in a series, like yours.", adapt: "Start your own day count with this week's real signups on screen." },
  fitness: { handle: "studiofit", lines: ["5 moves for a stronger back", "Our 6 AM class in 30 seconds", "Members' first pull up", "Form check: the deadlift", "The 10 minute finisher", "Before class vs after class"], hook: "Listicle", why: "A studio teaching moves to its members, like yours.", adapt: "Film three of your members doing the same finisher, cut on the beat." },
};
const OFF = ["Celebrity red carpet moment", "Crypto bot made me rich", "Cat reacts to cucumber"];

/** One business's made-up pool, readings and verdicts: in-niche Reels at each stage, old viral ones, unrelated viral ones. */
function fixture(niche: Niche, now: number): { pool: FeedReel[]; obs: Map<string, Observation[]>; nicheHandles: Set<string>; store: TrendNicheStore } {
  const w = WORDS[niche];
  const reels: FeedReel[] = [];
  const obs = new Map<string, Observation[]>();
  const judged: Record<string, NicheJudgment> = {};
  const at = new Date(now).toISOString();
  const add = (code: string, handle: string, title: string, ageDays: number, views: number, mult: number | null, hook: string, inNiche: boolean, readings?: [number, number][]) => {
    const url = `https://www.instagram.com/reel/${code}/`;
    reels.push({
      url, platform: "instagram", accountName: handle, accountHandle: handle, accountAvatar: null, title,
      thumb: `/landing/cafe/${PICS[reels.length % PICS.length]}.jpg`, publishedAt: new Date(now - ageDays * DAY).toISOString(),
      views, likes: Math.round(views / 25), comments: Math.round(views / 600), multiplier: mult, basis: "views", format: "Reel",
      id: code, proven: true, line: title, structures: [hook], topics: [], source: "trending",
    } as FeedReel);
    if (readings) obs.set(code, readings.map(([hoursAgo, v]) => ({ at: new Date(now - hoursAgo * 3_600_000).toISOString(), views: v, likes: null, comments: null })));
    judged[code] = inNiche ? { niche: true, why: w.why, adapt: w.adapt, at } : { niche: false, why: "", adapt: "", at };
  };
  const h = (n: number) => `${w.handle}_${n}`;
  add(`${niche}Emerg01`, h(1), w.lines[0], 1, 42_000, 3.4, w.hook, true);
  add(`${niche}Rise002`, h(2), w.lines[1], 4, 160_000, 2.1, "Question", true, [[60, 60_000], [36, 90_000], [6, 160_000]]);
  add(`${niche}Trend03`, h(3), w.lines[2], 5, 510_000, 6.2, "Listicle", true);
  add(`${niche}Decl004`, h(4), w.lines[3], 6, 230_000, 2.4, "How to", true, [[70, 120_000], [40, 200_000], [8, 230_000]]);
  for (let k = 0; k < 5; k++) add(`${niche}Sat0${k}5`, h(10 + k), `${w.lines[4]} ${k + 1}`, 2 + k * 0.8, 9_000 + k * 500, 0.9, "Before and after", true);
  add(`${niche}Old0006`, h(5), w.lines[5], 24, 2_400_000, 14, "POV", true);
  add(`${niche}Tiny007`, h(6), w.lines[0], 1, 1_200, 2, w.hook, true);
  OFF.forEach((t, k) => add(`${niche}Off00${k}8`, `viral_${k}`, t, 1, 3_000_000 + k * 400_000, 9 + k, "POV", false));
  // Every in-niche account counts as one SOCIA reads for this business, read back further than two weeks.
  const nicheHandles = new Set(reels.filter((r) => judged[r.id]?.niche).map((r) => r.accountHandle!.toLowerCase()));
  return { pool: reels, obs, nicheHandles, store: { v: NICHE_VERSION, profile: niche, terms: [], termsAt: at, reels: judged } };
}

export default function FeedLab() {
  const [niche, setNiche] = useState<Niche>("pizza");
  const now = useMemo(() => Date.now(), []);
  const trending = useMemo(() => {
    const f = fixture(niche, now);
    // Made-up watches: two Reels in the same format, so the format line shows.
    const cam: Watch = { format: "Camcorder REC overlay", opening: "A plate sits alone on a steel kitchen counter, filmed through a fake camcorder frame with REC and a timer.", editing: "One continuous handheld shot with the camcorder overlay throughout.", onScreen: ["REC"], people: "no people" };
    const watches = new Map<string, Watch>([[`${niche}Emerg01`, cam], [`${niche}Trend03`, { ...cam, opening: "The camcorder frame opens on the kitchen pass." }]]);
    return rankNiche(f.pool, f.obs, { store: f.store, profile: niche, terms: [], nicheHandles: f.nicheHandles, covered: new Map([...f.nicheHandles].map((h) => [h, 0])), watches }, new Date(now)).reels;
  }, [niche, now]);
  useEffect(() => {
    const real = window.fetch.bind(window);
    window.fetch = async (url, init) => {
      const u = String(url);
      const json = (o: unknown) => new Response(JSON.stringify(o), { status: 200, headers: { "Content-Type": "application/json" } });
      if (u.includes("/api/discover/trending/settings")) {
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        return json({ auto: body.auto === true });
      }
      if (u.includes("/api/discover/trending/refresh")) {
        await new Promise((r) => setTimeout(r, 1500));
        return new Response(JSON.stringify({ error: "Trends were refreshed a moment ago. You can refresh again in 28 minutes." }), { status: 429, headers: { "Content-Type": "application/json" } });
      }
      if (u.includes("/api/discover/trending")) {
        await new Promise((r) => setTimeout(r, 900));
        return json({ reels: [], next: null });
      }
      if (u.includes("/api/discover/adapt")) {
        await new Promise((r) => setTimeout(r, 1200));
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        const one = (k: number) => ({
          concept: k === 1 ? "Three pizzas for three moods, cut on the beat" : `Version ${k}: three regulars, three orders`,
          hook: "Your mood decides your pizza tonight", keeps: "Three quick options from one camera spot, revealed one after another",
          steps: ["Put the phone on a stand above the counter, pointing straight down.", "Film each pizza for two seconds as it lands on the board.", "Say the mood out loud before each one.", "Film one last shot of all three side by side."],
          shots: ["Top down, close on the board", "Side angle at counter height for the last shot"], editing: "Cut on each beat of the audio; no transitions between pizzas.",
          onScreenText: ["Tired", "Celebrating", "Hungry"], cta: "Which one are you choosing?", durationSec: 15, why: "It keeps the original's fast reveal and curiosity, with your own pizzas.", at: new Date().toISOString(),
        });
        const have = body.have ?? 0;
        return json({ adaptations: Array.from({ length: body.again ? have + 1 : Math.max(1, have) }, (_, k) => one(k + 1)) });
      }
      return real(url, init);
    };
    return () => { window.fetch = real; };
  }, []);
  return (
    <div className="s-page cx cx2 dsc">
      <p className="rf-lead">Development page with made-up Reels. Trending runs SOCIA&apos;s real ranking on made-up numbers; nothing here is real data.</p>
      <div className="rf-row" role="group" aria-label="Business">
        {NICHES.map((x) => (
          <button key={x.id} type="button" className={`ov-btn small ${niche === x.id ? "primary" : "ghost"}`} aria-pressed={niche === x.id} onClick={() => setNiche(x.id)}>{x.label}</button>
        ))}
      </div>
      <ReelFeed key={niche} recommended={recommended} trending={trending} trendingNext={null} trendingWaiting={0} trendAuto={false} trendUpdatedAt={new Date(now - 3 * 3_600_000).toISOString()} trendCanManage adapted={[]} now={new Date(now).toISOString()} nicheAccess nicheUpgrade={null} emptyWhy="" />
    </div>
  );
}
