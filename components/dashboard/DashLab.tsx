"use client";

// The Dashboard on made-up numbers, for looking at its layout without an
// account. Development only (app/dev/dash-lab). Nothing here is real data.
import { useEffect, useState } from "react";
import Dashboard, { type DashboardData } from "./Dashboard";
import type { PostCard, Series, SeriesPoint } from "@/lib/overview";
import { homeWeek } from "@/lib/homeWeek";

const DAY = 86400000;
const now = Date.now();
const iso = (daysAgo: number) => new Date(now - daysAgo * DAY).toISOString();
const post = (id: string, daysAgo: number, views: number, eng: number, caption: string): PostCard => ({
  id, title: caption.slice(0, 48), caption, published: iso(daysAgo), format: "Reel", platform: "instagram", isVideo: true,
  views, reach: Math.round(views * 0.8), likes: Math.round(eng * 0.7), comments: Math.round(eng * 0.1), saves: Math.round(eng * 0.1), shares: Math.round(eng * 0.1),
  engagements: eng, multiplier: eng / 400, thumb: null, permalink: null,
});
const posts: PostCard[] = [
  post("p1", 0.5, 4200, 380, "Three things I check before I post"),
  post("p2", 2, 48200, 2900, "I bought a warehouse. Comment WAREHOUSE for the breakdown"),
  post("p3", 3, 2100, 120, "Monday reset"),
  post("p4", 5, 9100, 610, "What would you do with 500 dollars?"),
  post("p5", 6, 6400, 400, "Behind the edit"),
  post("p6", 9, 5200, 410, "Old one"), post("p7", 12, 4800, 390, "Older one"), post("p8", 15, 5100, 420, "Oldest one"), post("p9", 18, 5600, 430, "Kitchen tour"), post("p10", 21, 4900, 380, "Opening night"),
];
const points = (f: (i: number) => number): SeriesPoint[] => Array.from({ length: 30 }, (_, i) => ({ day: iso(29 - i).slice(0, 10), value: Math.round(f(i)), postIds: [] }));
const series = (metric: Series["metric"], label: string, f: (i: number) => number): Series => {
  const current = points(f);
  return { metric, label, provenance: "instagram_daily", note: "Made-up numbers for the lab.", current, previous: [], total: current.reduce((n, p) => n + (p.value ?? 0), 0), prevTotal: null };
};
const kpi = (id: string, label: string, value: string, raw: number, deltaText: string, positive: boolean) => ({ id, label, value, raw, deltaPct: null, deltaText, positive, note: "", status: "ok", source: "lab" });

const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const beat = (label: string, from: number, to: number, show: string) => ({ label, from, to, show });
const soon = (n: number, title: string, status: string, label: string, format = "Reel") => ({ planId: "lab-plan", index: n, id: `lab-${n}`, date: day(n), day: "", title, hook: "", platform: "instagram", format, seconds: 15, kind: "film", status, label, next: "", shots: null, postId: null, scheduledAt: null });
const TODAY_BEATS = [{ ...beat("Preparation", 0, 5, "Flour and water going into the mixer."), how: "Phone upright at bench height, an arm's length away; hold still for 5 seconds; window light from the side; keep the sink out of frame." }, beat("Process", 5, 12, "Hands kneading the dough, close, window light from the side."), beat("Finished", 12, 20, "The finished pizza coming out of the oven.")];
const TODAY = {
  timeZone: "America/Chicago", today: day(0), hasPlan: true,
  plans: [{ id: "lab-plan", weeklyPlan: [{ id: "lab-0", day: "Monday", concept: "Show how your dough is made", hook: "Three things nobody tells you about our dough", format: "Reel", rationale: "", evidence: "", predictedPerformance: "", beats: TODAY_BEATS }] }],
  todayItems: [{ ...soon(0, "Show how your dough is made", "needs_footage", "Needs footage"), hook: "Three things nobody tells you about our dough", seconds: 20, shots: { ready: 0, total: 3 }, next: "Upload your 3 clips to start creating this video.",
    detail: { beats: TODAY_BEATS, footage: null, built: null, project: null, direction: null, editing: null, words: null, observed: ["Your behind-the-scenes Reels got 2.1x your usual views (P3, P7)."] } }],
  upcoming: [soon(1, "Customer favourite of the week", "needs_footage", "Needs footage"), soon(2, "Quick tip: reheating pizza", "ready_to_create", "Ready to create"), soon(3, "Friday special", "scheduled", "Scheduled", "Post"), soon(4, "Meet the team", "ready_for_approval", "Ready for approval")],
};
// A second post today that SOCIA animates, and the whole week from Monday (lib/todayContent.ts week/weekStart).
const ALSO = { ...soon(0, "Three ways to reheat a slice", "ready_to_create", "Ready to create"), index: 9, id: "lab-9", kind: "animated" };
const MONDAY = (() => { const t = new Date(`${day(0)}T00:00:00Z`); return new Date(t.getTime() - ((t.getUTCDay() + 6) % 7) * 86400000).toISOString().slice(0, 10); })();
Object.assign(TODAY, {
  todayItems: [...TODAY.todayItems, ALSO],
  weekStart: MONDAY,
  week: [...TODAY.todayItems, ALSO, ...TODAY.upcoming].filter((it) => it.date < new Date(Date.parse(`${MONDAY}T00:00:00Z`) + 7 * 86400000).toISOString().slice(0, 10)),
});

// Made-up Calendar posts no plan post stands for, on Sunday: they join the week's days.
const SUNDAY = day(6 - ((new Date(`${day(0)}T00:00:00Z`).getUTCDay() + 6) % 7));
const LAB_CAL = [
  { id: "lab-c1", at: `${SUNDAY}T17:00:00Z`, status: "scheduled", title: "Holiday hours", mediaId: null },
  { id: "lab-c2", at: `${SUNDAY}T19:00:00Z`, status: "draft", title: "New year menu teaser", mediaId: null },
];
// A scheduled plan post has its own Calendar entry, as on the real Calendar (lib/todayContent.ts postIds).
for (const it of (TODAY as unknown as { week: { id: string | null; date: string; status: string; title: string; postIds?: string[] }[] }).week) {
  if (it.status !== "scheduled") continue;
  it.postIds = [`cal-${it.id}`];
  LAB_CAL.push({ id: `cal-${it.id}`, at: `${it.date}T17:00:00Z`, status: "scheduled", title: it.title, mediaId: null });
}

const d = {
  rangeLabel: "Last 30 days", live: true, handle: "socia.appmedia", justConnected: false, connectHref: "/settings#accounts",
  kpis: [kpi("views", "Views", "84.2K", 84200, "+18% vs. previous", true), kpi("reach", "Reach", "61.0K", 61000, "+9% vs. previous", true), kpi("engagement_rate", "Engagement rate", "6.1%", 6.1, "-0.4 pts", false), kpi("followers", "Followers", "3,412", 3412, "+212", true)],
  series: {
    views: series("views", "Views", (i) => 1800 + 900 * Math.sin(i / 3) + (i === 27 ? 30000 : 0)),
    engagement: series("engagement", "Engagement", (i) => 160 + 60 * Math.cos(i / 4)),
    followers: series("followers", "Followers", (i) => 3200 + i * 7),
  },
  summaries: [{ platform: "instagram", connected: true, label: "Instagram", audience: 3412, audienceLabel: "followers", views: 84200, viewsNote: null, engagement: 5230, contentPublished: 8 }],
  insights: [], top: [...posts].sort((a, b) => (b.views ?? 0) - (a.views ?? 0)), posts, baseline: 400, usualViews: { value: 5150, kind: "Reel" }, mediaReadAt: iso(0.2),
  // The old Home's plan line, and Calendar posts no plan post stands for (made up): they join the week's days.
  focus: { planId: "lab-plan", headline: "Show the kitchen more: your behind-the-scenes Reels beat everything else.", createdAt: iso(1), outcomeLine: "1 of 6 posted · best: Monday at 2.1x your median",
    tiles: [{ icon: "video", label: "Format", title: "More kitchen Reels.", detail: "They got 2.1x your usual views." }, { icon: "users", label: "People", title: "Put the team on camera.", detail: "Faces got more comments." }] },
  upcoming: [...LAB_CAL].filter((c) => Date.parse(c.at) >= Date.now()).sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).slice(0, 4).map((c) => ({ id: c.id, at: c.at, title: c.title, status: c.status, format: c.status === "draft" ? "Reel" : "Post", thumb: null, platform: "instagram" })),
  goals: [], trackers: [], timed: [], today: { locked: { planName: "Growth", href: "/pricing" } }, repurpose: [],
  // Today (lib/todayContent.ts) on made-up posts: one to film today, then the coming days in each status. ?today=none
  // shows the no-plan state. The upload shots are the real GuidedShots; saving needs a signed-in plan, so it fails here.
  todayPlan: TODAY, canApprove: true,
  learned: [
    { id: "lab-l1", title: "Behind-the-scenes Reels get more views", observation: "", at: iso(2), metrics: [{ label: "Behind the scenes", value: 10800, unit: "count", basis: "" }, { label: "Your other Reels", value: 5150, unit: "count", basis: "" }], action: null, usedFor: [{ title: "Show how your dough is made", day: "Monday" }] },
    { id: "lab-l2", title: "Videos with an ask get more comments", observation: "", at: iso(5), metrics: [{ label: "more comments", value: 1.8, unit: "multiple", basis: "" }], action: null, usedFor: [] },
  ],
  firstName: "Umar", lastPost: { platform: "Instagram", at: iso(0.5) }, competitors: { tracked: 0, rows: [], you: { engagement: null, followers: 3412 } }, calendar: LAB_CAL.map((c) => ({ ...c, mediaType: c.status === "draft" ? "REELS" : "IMAGE" })),
  // The same server step the real Home runs (lib/homeWeek.ts), on the made-up Calendar.
  homeWeek: homeWeek({ weekStart: MONDAY, timeZone: "UTC", now: new Date(), chips: (TODAY as unknown as { week: never }).week, calendar: LAB_CAL, timed: [] }), planWeek: null, tasks: [],
  intel: {
    briefing: { lines: [], missing: [] }, works: [], angles: [], nicheToTry: [], nicheRead: null, nicheOn: false, themes: [], postsRead: 8,
    actions: [
      { title: "Make a second warehouse video", reason: "It got 9 times your usual views.", evidence: null, learning: null, href: "/create", from: "finding" },
      { title: "End every video with one ask", reason: "Posts with an ask got more comments.", evidence: null, learning: null, href: "/plan", from: "finding" },
      { title: "Post on Tuesday and Thursday evenings", reason: "Your best two posts went out then.", evidence: null, learning: null, href: "/plan/calendar", from: "finding" },
    ],
    goals: [], goalsReady: true, learning: [{ text: "Last week's plan: 4 of 6 posted, best was Monday's kitchen Reel at 2.1x your median.", when: iso(1), kind: "plan" }, { text: "No longer showing: carousels beat Reels.", when: iso(3), kind: "ended" }], storeReady: true,
  },
} as unknown as DashboardData;

export default function DashLab() {
  // ?look=dark shows the always-dark panel; by default the page follows the app's appearance.
  const [look, setLook] = useState<"dark" | "auto">("auto");
  const [noPlan, setNoPlan] = useState(false);
  useEffect(() => { const q = new URLSearchParams(window.location.search); if (q.get("look") === "dark") setLook("dark"); if (q.get("today") === "none") setNoPlan(true); }, []);
  return <div className="s-page"><Dashboard d={noPlan ? { ...d, todayPlan: { ...TODAY, hasPlan: false, todayItems: [], upcoming: [], plans: [] } as unknown as DashboardData["todayPlan"] } : d} look={look} /></div>;
}
