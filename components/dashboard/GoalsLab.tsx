"use client";

// The Goals and platforms page on made-up data, for looking at its layout without an account. Development only
// (app/dev/goals-lab). The page data and the streak are made up. Two things still reach the signed-in account: the
// streak's break buttons write a real break (/api/streak/break), and "Posts that beat your usual" reads real wins.
// ?goals=1 adds two goals; ?new=1 shows a brand-new account's state.
import { useEffect, useState } from "react";
import GoalsPage from "./GoalsPage";
import type { MomentumData } from "./Momentum";
import type { DashboardData } from "./Dashboard";

const DAY = 86400000;
const iso = (daysAgo: number) => new Date(Date.now() - daysAgo * DAY).toISOString();
const dayIso = (n: number) => new Date(Date.now() + n * DAY).toISOString().slice(0, 10);
const MONDAY = (() => { const t = new Date(`${dayIso(0)}T00:00:00Z`); return new Date(t.getTime() - ((t.getUTCDay() + 6) % 7) * DAY).toISOString().slice(0, 10); })();
const weekAgo = (n: number) => new Date(Date.parse(`${MONDAY}T00:00:00Z`) - n * 7 * DAY).toISOString().slice(0, 10);

const summaries = [
  { platform: "instagram", connected: true, label: "@salvoshermitage", audience: 1200, audienceLabel: "followers", views: 84200, viewsNote: null, engagement: 5230, contentPublished: 8 },
  { platform: "youtube", connected: true, label: "Salvo's Pizza", audience: 364, audienceLabel: "subscribers", views: 9100, viewsNote: null, engagement: 310, contentPublished: 4 },
  { platform: "tiktok", connected: true, label: "@salvospizzaofficial", audience: 3900, audienceLabel: "followers", views: null, viewsNote: "TikTok reports views per video only", engagement: 880, contentPublished: 5 },
  { platform: "facebook", connected: false, label: "Facebook", audience: null, audienceLabel: "followers", views: null, viewsNote: null, engagement: null, contentPublished: null },
];

const facts = {
  plan: { id: "lab-plan", createdAt: iso(2), items: [{ day: new Date().toLocaleDateString("en-US", { weekday: "long" }), concept: "A team member packs one real catering order at the counter", format: "Reel" }] },
  posts: [{ id: "lab-p1", at: iso(0.1), status: "failed", planId: null, planDay: null, title: "Six Salvo's locations, one big Christmas wish", hasMedia: true, image: false, wentOutOn: ["Instagram"], failedOn: ["TikTok", "YouTube"] }],
  timed: null,
  comments: { waiting: 30, oldestAt: iso(59) },
  breakout: null,
  studio: { projectId: "lab-proj", title: "Finishing a tray of garlic knots", found: 4, notStarted: 4, next: "Finishing a tray of garlic knots" },
};

const intel = {
  briefing: {
    lines: [
      { text: "Salvo's Pizza (Food & Restaurant) on Instagram, YouTube and TikTok, posting about 2.6 times a week lately.", source: "Your connected accounts" },
      { text: "Needs a look: your last 5 posts earned 31% fewer median interactions than the 5 before.", source: "SOCIA finding from your Instagram posts" },
      { text: "In your niche, \"Pizza maker comparison challenge\" posts are doing best: a median 7x their creators' usual across 6 examples.", source: "Discover, from other accounts' public posts" },
    ],
    missing: ["Not enough posts in different formats yet to say which works best. No main goal is set, so recommendations aren't weighted toward one."],
  },
  works: [{ platform: "instagram", format: "Reel", posts: 12, multiple: 1, metric: "views" }],
  angles: [
    { platform: "instagram", kind: "hook", label: "Question", posts: 6, multiple: 0.7, metric: "views", niche: { leads: false, multiple: null, posts: 9, accounts: 4 } },
    { platform: "instagram", kind: "topic", label: "Catering / large orders", posts: 4, multiple: 1.2, metric: "views", niche: null },
    { platform: "instagram", kind: "topic", label: "Local / location language", posts: 18, multiple: 1.1, metric: "views", niche: null },
    { platform: "tiktok", kind: "topic", label: "Catering / large orders", posts: 15, multiple: 1.1, metric: "views", niche: null },
  ],
  nicheToTry: [], nicheRead: { reels: 45, accounts: 6 }, nicheOn: true, themes: [], postsRead: 30,
  actions: [], goals: [] as unknown[], goalsReady: true, learning: [], storeReady: true,
};
const GOALS = [
  { id: "g1", primary: true, label: "Instagram followers", current: "1,200", target: "2,000", start: "900", share: 0.27, remaining: "800", due: "Mar 31", daysLeft: 98, reached: false, note: null },
  { id: "g2", primary: false, label: "Posts a week", current: "2.6", target: "4", start: null, share: 0.65, remaining: "1.4", due: null, daysLeft: null, reached: false, note: null },
];

const perks = {
  off: false,
  firstWeek: { show: false, steps: [], done: true, left: 0, rewarded: true },
  streak: { weeks: 0, strip: [], thisWeek: true, goal: 4, rewarded: false },
  perk: { words: "100 extra AI credits", buys: "about 10 videos" },
  posting: {
    weeks: 0, longest: 8, goal: 4, rewarded: false, line: "You're at 1 of your 6 posting days this week.",
    strip: [
      { week_start: weekAgo(7), state: "hit" }, { week_start: weekAgo(6), state: "miss" }, { week_start: weekAgo(5), state: "hit" }, { week_start: weekAgo(4), state: "miss" },
      { week_start: weekAgo(3), state: "miss" }, { week_start: weekAgo(2), state: "miss" }, { week_start: weekAgo(1), state: "miss" }, { week_start: weekAgo(0), state: "open" },
    ],
    thisWeek: { days: 1, target: 6, qualified: false, is_break: false },
    week: { start: MONDAY, today: dayIso(0), posted: [dayIso(0)] },
    next: null, platforms: ["Instagram", "YouTube", "TikTok"],
    breaks: { thisWeek: false, nextWeek: false, canPlanThis: true, canPlanNext: true },
  },
} as unknown as MomentumData;

const d = {
  rangeLabel: "Last 30 days", maxDays: 90, connectHref: "/settings#accounts", summaries,
  today: { facts }, intel, reposts: [], repurpose: [],
} as unknown as DashboardData;

export default function GoalsLab() {
  const [q, setQ] = useState({ goals: false, fresh: false });
  useEffect(() => { const s = new URLSearchParams(window.location.search); setQ({ goals: s.get("goals") === "1", fresh: s.get("new") === "1" }); }, []);
  const data = q.fresh
    ? ({ ...d, summaries: summaries.map((s) => ({ ...s, connected: false, audience: null })), intel: { ...intel, briefing: { lines: [], missing: [] }, works: [], angles: [] } } as unknown as DashboardData)
    : q.goals ? ({ ...d, intel: { ...intel, goals: GOALS } } as unknown as DashboardData) : d;
  return <div className="s-page"><GoalsPage d={data} perks={q.fresh ? undefined : perks} /></div>;
}
