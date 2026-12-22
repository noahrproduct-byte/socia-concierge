"use client";

// Home (Noah's brief, 2026-12-21): answers "What do I need to do today?" in five seconds, in at most two screens.
// Greeting, today's video, your numbers and the one next best move, this week, what SOCIA has learned, and links to
// everything else. Filming happens on its own page (/dashboard/film). Every number and title arrives from the server,
// read from the account's own rows (lib/dashboardLoad.ts, lib/todayContent.ts); a value that is missing is left out,
// never shown as zero. docs/plans/home-redesign-2026-12-21.md.

import type { Opportunity } from "@/lib/intel/opportunities";
import type { InsightMetric } from "@/lib/intel/insight";
import "@/app/(app)/dashboard/dashboard.css";
import "./home.css";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, BarChart3, CalendarClock, Check, CheckCircle2, Clock, Eye, Flame, Minus, PenLine, Target, Upload, Users, Video, X } from "lucide-react";
import YourTasks from "./YourTasks";
import PlanRows from "./PlanRows";
import { Details } from "./motion";
import { LearningLines } from "./IntelSections";
import ContentDrawer from "@/components/ov/ContentDrawer";
import StyleAutoRead from "@/components/StyleAutoRead";
import { ButtonLink, StatusPill, type PillTone } from "@/components/system";
import type { TodayCardProps } from "@/components/TodayCard";
import type { Candidate } from "@/lib/repurpose";
import type { RepostPick } from "@/lib/smartRepost";
import type { PlatformSummary } from "@/lib/metrics/allPlatforms";
import { fmtNum, type Kpi, type Series, type Insight, type PostCard, type Focus, type Upcoming, type GoalTracker } from "@/lib/overview";
import type { CalPost } from "@/lib/audience";
import type { CalendarItem, Competitors, PlanDayItem, WeekCover } from "@/lib/overviewVisual";
import type { IntelData } from "./IntelSections";
import type { ContentItem, TodayContent } from "@/lib/todayContent";
import { offersFootage, type FootageAccess } from "@/lib/planPermissions";
import type { MyTask } from "@/lib/teamWork";
import { POST_PARAM } from "@/lib/resultsLink";
import type { PlanRow } from "@/lib/planStage";
import { postBuilderHref } from "@/lib/planStage";
import { isPhotoPost, STATUS_LABEL, type ContentStatus } from "@/lib/contentStatus";
import { plainReason } from "@/lib/plainReason";
import { filmHref, metaOf, shortReason } from "@/lib/todayView";
import { shotShares } from "@/lib/filmGuide";
import type { Deliverable } from "@/lib/schema";

export type ScoreData = { score: number; verdict: string; dims: { label: string; value: number; method: string }[]; sampleSize: number };

export type DashboardData = {
  /** Briefing, what's working, next actions, goals and learning (lib/intel/overview.ts). */
  intel: IntelData;
  rangeLabel: string;
  /** Longest window the viewer's plan may look back over; ranges beyond it show as locked. */
  maxDays?: number;
  /** When the reused live platform reads on this page were fetched (null: none were reused). */
  updatedAt?: string | null;
  /** Instagram data is live (daily rows and media). */
  live: boolean;
  handle: string | null;
  /** Set once, right after the Instagram OAuth return. */
  justConnected: boolean;
  /** Where "Connect" goes for a platform that is not connected. */
  connectHref: string;
  kpis: Kpi[] | null;
  series: Record<"views" | "engagement" | "followers", Series> | null;
  summaries: PlatformSummary[];
  insights: Insight[];
  top: PostCard[];
  posts: PostCard[];
  baseline: number | null;
  medianViews: number | null;
  focus: Focus | null;
  upcoming: Upcoming[];
  goals: string[];
  trackers: GoalTracker[];
  timed: (CalPost & { id: string; format: string; cover?: WeekCover | null })[];
  today: TodayCardProps;
  repurpose: Candidate[];
  /** Smart reposting picks (empty unless the brand turned it on). */
  reposts?: RepostPick[];
  /** The person's first name from their sign-in account; null when it carries none. */
  firstName?: string | null;
  /** The most recent published post SOCIA reads, for the priority line. */
  lastPost?: { platform: string; at: string } | null;
  /** Tracked competitors with a cached public read, on the same measures as you; null when unreadable. */
  competitors?: Competitors | null;
  /** The calculated content score (lib/contentScore.ts); null until five dated posts exist. */
  score?: ScoreData | null;
  /** Calendar posts around this week, for the strip. */
  calendar?: CalendarItem[];
  /** The latest plan's week, when that plan is this week's. */
  planWeek?: PlanDayItem[] | null;
  /** Plan posts handed to the viewer to film (lib/teamWorkServer); empty without a team. */
  tasks?: MyTask[];
  /** whether tasks have stages yet (supabase/team-assignments.sql): Send for review and the review need them */
  tasksStaged?: boolean;
  /** Today's planned posts and the coming week (lib/todayContent.ts); null when it couldn't be read. */
  todayPlan?: TodayContent | null;
  /** What a Member may film on today's posts, by plan; null for the owner and admins (lib/planPermissions.ts). */
  todayAccess?: Record<string, FootageAccess> | null;
  /** The viewer may approve and schedule (owner or admin). */
  canApprove?: boolean;
  /** The latest plan's videos still on the way, for the "Your plan" rows; null when there are none. */
  plan?: { id: string; items: unknown[]; rows: PlanRow[] } | null;
  /** Growth opportunities from the accounts the brand learns from (lib/intel/opportunities.ts), best first. */
  opportunities?: Opportunity[];
  /** The strongest active findings, with the latest plan's posts that cite each (lib/dashboardLoad.ts). */
  learned?: Learned[];
};

/** One finding for "What SOCIA has learned": its own words and numbers, and the plan posts it shaped (none: no line). */
export type Learned = {
  id: string;
  title: string;
  observation: string;
  at: string;
  metrics: InsightMetric[];
  action: string | null;
  usedFor: { title: string; day: string }[];
};


type PlanItem = Deliverable["weeklyPlan"][number];

const TONE: Record<ContentStatus, PillTone> = {
  needs_footage: "warning",
  ready_to_create: "accent",
  in_creation: "neutral",
  ready_for_approval: "accent",
  scheduled: "positive",
  published: "positive",
  skipped: "outline",
  failed: "negative",
};
/** The week's status marks. The two the legend names are a filled dot (ready) and an amber ring (needs footage); the
 *  rest carry their own icon, so no state is told by colour alone, and every chip also says its status in words. */
type Dot = "need" | "ready" | "work" | "review" | "sched" | "draft" | "done" | "fail" | "off";
const DOT: Record<ContentStatus, Dot> = {
  needs_footage: "need",
  ready_to_create: "ready",
  in_creation: "work",
  ready_for_approval: "review",
  scheduled: "sched",
  published: "done",
  skipped: "off",
  failed: "fail",
};
const DOT_ICON: Partial<Record<Dot, typeof Check>> = { work: Clock, review: Eye, sched: CalendarClock, draft: PenLine, done: Check, fail: X, off: Minus };
const WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];
const count = (n: number) => WORDS[n] ?? String(n);
const weekday = (date: string, style: "short" | "long" = "short") => new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: style, timeZone: "UTC" });
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
/** The YYYY-MM-DD a moment falls on in the brand's time zone (the week's own days, lib/todayContent.ts). */
const dateIn = (at: string, tz: string | null | undefined) => {
  try { return new Intl.DateTimeFormat("en-CA", { timeZone: tz || undefined, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(at)); } catch { return at.slice(0, 10); }
};
/** "Today", "Tomorrow" or "Dec 23", by the viewer's clock (as the old Home said it). */
function dayLabel(when: Date, clock: Date) {
  const tomorrow = new Date(clock.getTime() + 86400000);
  if (when.toDateString() === clock.toDateString()) return "Today";
  if (when.toDateString() === tomorrow.toDateString()) return "Tomorrow";
  return when.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}
function agoDays(iso: string, clock: Date): string {
  const days = Math.floor((new Date(clock.toDateString()).getTime() - new Date(new Date(iso).toDateString()).getTime()) / 86400000);
  return days <= 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
}
const endSentence = (s: string) => (/[.!?]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`);
const LEGEND: Partial<Record<Dot, string>> = { ready: "Ready to create", need: "Needs footage", work: "Being made", review: "Ready for review", sched: "Scheduled", draft: "Draft", done: "Posted", fail: "Didn't go out" };
/** Today's one post, when nothing about it is the person's to do now. */
const STATUS_SENTENCE: Record<ContentStatus, string> = {
  needs_footage: "Today's post still needs making.",
  ready_to_create: "Today's post still needs making.",
  in_creation: "Today's post is being made.",
  ready_for_approval: "Today's post is ready for review.",
  scheduled: "Today's post is scheduled.",
  published: "Today's post is out.",
  skipped: "You skipped today's post.",
  failed: "Today's post didn't go out.",
};
/** A Calendar post on the week, by its own status (lib/scheduling PostStatus). Cancelled ones are left off. */
const CAL_DOT: Record<string, { dot: Dot; label: string } | undefined> = {
  draft: { dot: "draft", label: "Draft" },
  scheduled: { dot: "sched", label: "Scheduled" },
  publishing: { dot: "sched", label: "Going out now" },
  published: { dot: "done", label: "Posted" },
  failed: { dot: "fail", label: "Didn't go out" },
};

/** A post the person films: a filmed, non-photo post with a shot list, still waiting for footage, and (for a Member on a
 *  plan with hand-outs) one they were given (lib/planPermissions.ts offersFootage, the same rule a save keeps). */
const toFilm = (it: ContentItem, beats: number, access?: Record<string, FootageAccess> | null) =>
  it.kind === "film" && !isPhotoPost(it.format) && beats > 0 && (it.status === "needs_footage" || it.status === "ready_to_create") &&
  offersFootage(access ? access[it.planId] ?? { open: false, mine: [], others: [] } : null, it.id ?? undefined);

/** Where a post's one link goes, for the statuses Home doesn't film itself. */
function actionOf(it: ContentItem, item: PlanItem | undefined): { href: string; label: string } {
  switch (it.status) {
    case "needs_footage":
    case "ready_to_create":
      if (it.kind === "film" && isPhotoPost(it.format)) return item ? { href: postBuilderHref(it.planId, item), label: "Build the post" } : { href: "/plan", label: "Build the post" };
      if (it.kind === "film" && (it.detail?.beats.length ?? it.shots?.total ?? 0) > 0) return { href: filmHref(it), label: "Start filming" };
      if (it.kind === "film") return { href: "/plan", label: "Open in the Planner" };
      return { href: "/plan", label: "Make it" };
    case "in_creation": {
      const project = item?.built?.project ?? item?.autopilot?.project ?? it.detail?.project;
      return project ? { href: `/studio?mode=edit&project=${encodeURIComponent(project)}`, label: "Open in the editor" } : { href: "/plan", label: "Open in the Planner" };
    }
    case "ready_for_approval":
      if (!it.postId && item) return { href: postBuilderHref(it.planId, item), label: "Build the post" };
      return { href: "/plan/calendar", label: "Open on the Calendar" };
    case "scheduled":
    case "published":
    case "failed":
      return { href: "/plan/calendar", label: "Open on the Calendar" };
    default:
      return { href: "/plan", label: "Open in the Planner" };
  }
}

/** The browser's clock, after mount, so server (UTC) and client never disagree on the time of day. */
function useClock() {
  const [clock, setClock] = useState<Date | null>(null);
  useEffect(() => setClock(new Date()), []);
  return clock;
}
const partOfDay = (clock: Date | null) => (!clock ? null : clock.getHours() < 12 ? "Good morning" : clock.getHours() < 18 ? "Good afternoon" : "Good evening");

/** Weeks posting in a row, from the same streak the posting streak card counts (/api/perks); null until read or when off. */
function useStreakWeeks(): number | null {
  const [weeks, setWeeks] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("/api/perks").then((r) => (r.ok ? r.json() : null)).then((j: { off?: boolean; posting?: { weeks: number } | null; streak?: { weeks: number } } | null) => {
      if (!alive || !j || j.off) return;
      const w = j.posting ? j.posting.weeks : j.streak?.weeks;
      if (typeof w === "number") setWeeks(w);
    }).catch(() => { /* left out */ });
    return () => { alive = false; };
  }, []);
  return weeks;
}

const metricText = (m: InsightMetric) => {
  const v = m.value!;
  switch (m.unit) {
    case "multiple": return `${v.toFixed(1)}x`;
    case "percent": return `${Math.round(v * 10) / 10}%`;
    case "per_week": return `${Math.round(v * 10) / 10} a week`;
    case "hours": return `${Math.round(v)} hours`;
    default: return fmtNum(Math.round(v));
  }
};

/** The evidence for one learning: bars when it compares two or more numbers of one kind, else its one number. */
function Evidence({ metrics }: { metrics: InsightMetric[] }) {
  const same = metrics.length >= 2 && metrics.every((m) => (m.unit ?? "count") === (metrics[0].unit ?? "count"));
  if (same) {
    const max = Math.max(...metrics.map((m) => Math.abs(m.value!)), 1e-9);
    return (
      <ul className="s-hm-bars" aria-label="What it is based on">
        {metrics.map((m) => (
          <li key={m.label}>
            <span>{m.label}</span>
            <span className="s-hm-bar" aria-hidden><i style={{ width: `${Math.max(4, (Math.abs(m.value!) / max) * 100)}%` }} /></span>
            <b>{metricText(m)}</b>
          </li>
        ))}
      </ul>
    );
  }
  const m = metrics[0];
  return m ? <p className="s-hm-big"><b>{metricText(m)}</b><span>{m.label}</span></p> : null;
}

export default function Dashboard({ d, look = "auto" }: { d: DashboardData; look?: "dark" | "auto" }) {
  const clock = useClock();
  const streak = useStreakWeeks();
  const t = d.todayPlan ?? null;
  const items = useMemo(() => new Map((t?.plans ?? []).map((p) => [p.id, p.weeklyPlan])), [t]);
  const itemOf = (it: ContentItem) => items.get(it.planId)?.find((x, j) => (it.id ? x.id === it.id : j === it.index));
  const nothingConnected = !d.summaries.some((s) => s.connected);

  // A published post in Plan links here (lib/resultsLink.ts): its breakdown opens over Home.
  const [open, setOpen] = useState<PostCard | null>(null);
  const [postMissing, setPostMissing] = useState(false);
  useEffect(() => {
    const url = new URL(window.location.href);
    const id = url.searchParams.get(POST_PARAM);
    if (!id) return;
    const hit = d.posts.find((p) => p.id === id);
    if (hit) setOpen(hit);
    else setPostMissing(true);
    url.searchParams.delete(POST_PARAM);
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- today -----------------------------------------------------------------------------------------------------
  const live = (t?.todayItems ?? []).filter((it) => it.status !== "skipped");
  const beatsOf = (it: ContentItem) => itemOf(it)?.beats ?? it.detail?.beats ?? [];
  const main = live.find((it) => toFilm(it, beatsOf(it).length, d.todayAccess)) ?? live[0] ?? null;
  const also = live.filter((it) => it !== main);
  // Who makes each of today's posts that still needs making: the person films or builds it, SOCIA animates it, or
  // their own Claude makes it (lib/contentStatus.ts kinds). Posts already made or scheduled count in none.
  const toMake = live.filter((it) => it.status === "needs_footage" || it.status === "ready_to_create");
  // A filmed video is the person's when the plan is open to them or it was handed to them (lib/planPermissions.ts);
  // one with no shot list yet is still theirs to film, from the Planner.
  const isMine = (it: ContentItem) => offersFootage(d.todayAccess ? d.todayAccess[it.planId] ?? { open: false, mine: [], others: [] } : null, it.id ?? undefined);
  const filmable = (it: ContentItem) => it.kind === "film" && !isPhotoPost(it.format);
  const filmN = toMake.filter((it) => filmable(it) && isMine(it)).length;
  const teamN = toMake.filter((it) => filmable(it) && !isMine(it)).length;
  const buildN = toMake.filter((it) => it.kind === "film" && isPhotoPost(it.format)).length;
  const sociaN = toMake.filter((it) => it.kind === "animated").length;
  const claudeN = toMake.filter((it) => it.kind === "claude").length;
  // The Calendar's next post in the coming three days, as the old Home said it (d.upcoming, lib/overview.ts).
  const nextOut = (() => {
    if (!clock) return null;
    const soon = d.upcoming.find((u) => { const at = new Date(u.at).getTime(); return (u.status === "scheduled" || u.status === "publishing") && at >= clock.getTime() && at - clock.getTime() < 3 * 86400000; });
    if (!soon) return null;
    const when = new Date(soon.at);
    const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
    const day = sameDay(when, clock) ? "today" : sameDay(when, new Date(clock.getTime() + 86400000)) ? "tomorrow" : `on ${when.toLocaleDateString("en-US", { weekday: "long" })}`;
    return `Your next post goes out ${day} at ${when.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}: ${endSentence(soon.title)}`;
  })();
  const summary = (() => {
    if (!t || nothingConnected) return null;
    if (!t.hasPlan && !t.todayItems.length) {
      const head = t.week.length ? "Your plan doesn't cover today." : "No plan for this week yet.";
      return nextOut ? `${head} ${nextOut}` : head;
    }
    if (!live.length) {
      if (t.todayItems.length) return t.todayItems.length === 1 ? "You skipped today's post." : "You skipped today's posts.";
      const soon = t.upcoming[0];
      return soon ? `Nothing planned for today. Next up on ${weekday(soon.date, "long")}: ${endSentence(soon.title)}` : nextOut ? `Nothing planned for today. ${nextOut}` : "Nothing planned for today.";
    }
    const yours = filmN + buildN;
    const lines = [
      filmN > 0 && `${count(filmN)} ${filmN === 1 ? "video" : "videos"} to film today.`,
      buildN > 0 && `${count(buildN)} ${buildN === 1 ? "post" : "posts"} to build${filmN ? "" : " today"}.`,
      sociaN > 0 && (yours ? `SOCIA makes ${sociaN === 1 ? "the other one" : `the other ${count(sociaN).toLowerCase()}`} for you.` : `SOCIA makes ${sociaN === 1 ? "today's post" : `today's ${count(sociaN).toLowerCase()} posts`} for you.`),
      claudeN > 0 && `Your Claude makes ${claudeN === 1 ? "one" : count(claudeN).toLowerCase()}.`,
      teamN > 0 && `${count(teamN)} ${teamN === 1 ? "video is" : "videos are"} with your team.`,
    ].filter(Boolean);
    if (lines.length) return lines.join(" ");
    return live.length === 1 ? STATUS_SENTENCE[live[0].status] : "Nothing left for you to make today.";
  })();
  const mainBeats = main ? beatsOf(main) : [];
  const mainFilm = main ? toFilm(main, mainBeats.length, d.todayAccess) : false;
  // A video handed to someone else on the team: the shots are there to read, not to film.
  const mainAction = !main || mainFilm || (main.kind === "claude" && (main.status === "needs_footage" || main.status === "ready_to_create")) ? null
    : main.kind === "film" && !isPhotoPost(main.format) && mainBeats.length > 0 && (main.status === "needs_footage" || main.status === "ready_to_create") ? { href: filmHref(main), label: "See the shots" }
    : actionOf(main, itemOf(main));
  const filmed = mainBeats.filter((b) => b.takes?.chosen).length;
  const shares = shotShares(mainBeats);
  const why = main?.detail ? shortReason(main.detail.observed.length ? plainReason(main.detail.observed[0]) : main.detail.reading ? plainReason(main.detail.reading) : "") : null;
  /** One row under "Also today": SOCIA's and Claude's posts say who makes them; the rest get their own next step. */
  const rowAction = (it: ContentItem): { href: string; label: string } | null => {
    const making = it.status === "needs_footage" || it.status === "ready_to_create";
    if (it.kind === "claude" && making) return null;
    if (it.kind === "film" && !isPhotoPost(it.format) && making && beatsOf(it).length > 0 && !toFilm(it, beatsOf(it).length, d.todayAccess)) return { href: filmHref(it), label: "See the shots" };
    if (it.kind === "animated" && (it.status === "needs_footage" || it.status === "ready_to_create")) return { href: "/plan", label: "Make it" };
    return actionOf(it, itemOf(it));
  };
  const alsoAllSocia = also.length > 0 && also.every((it) => it.kind === "animated" && (it.status === "needs_footage" || it.status === "ready_to_create"));

  // ---- the one next best move: never what the greeting or Today already asks for ---------------------------------
  const move = d.intel.actions.find((a) => !(a.href === "/plan" && t && !t.hasPlan) && !(nothingConnected && a.href.startsWith("/settings#accounts"))) ?? null;

  // ---- numbers -------------------------------------------------------------------------------------------------------
  // The same number the old Home's platform list showed (fmtNum of the platform's audience), Instagram first.
  const fol = d.summaries.find((s) => s.connected && s.platform === "instagram" && s.audience != null) ?? d.summaries.find((s) => s.connected && s.audience != null);
  const followers = fol ? { value: fol.audience!, label: `${fol.label} ${fol.audienceLabel || "audience"}` } : null;
  const best = d.top[0]?.views ?? null;
  const numbers = [
    followers && { label: followers.label, value: fmtNum(followers.value) },
    d.medianViews != null && { label: "Usual views per post", value: fmtNum(Math.round(d.medianViews)) },
    best != null && { label: "Best post views", value: fmtNum(best) },
    streak != null && streak > 0 && { label: streak === 1 ? "Week posting in a row" : "Weeks posting in a row", value: String(streak) },
  ].filter(Boolean) as { label: string; value: string }[];

  // ---- the week ------------------------------------------------------------------------------------------------------
  const days = t?.weekStart ? Array.from({ length: 7 }, (_, k) => addDays(t.weekStart, k)) : [];
  const week = (t?.week ?? []).filter((it) => it.status !== "skipped");
  const weekNoun = week.some((it) => isPhotoPost(it.format)) ? (week.length === 1 ? "post" : "posts") : week.length === 1 ? "video" : "videos";
  const needFootage = week.filter((it) => it.status === "needs_footage").length;
  // The Calendar's posts this week that no plan post stands for, and what went out from the platform's own list: the
  // same three sources the old Home's strip drew (d.calendar, d.timed). A day's posted plan posts are not counted twice.
  // A Calendar post belongs to a plan post when it is that post's own entry, or it came from one of this week's plans
  // (scheduled_posts.plan_id): an empty draft, a skipped post's entry, or the editor's saved video all stay on the plan chip.
  const linked = new Set((t?.week ?? []).map((it) => it.postId).filter(Boolean));
  const planIds = new Set([...(t?.week ?? []).map((it) => it.planId), ...(t?.plans ?? []).map((p) => p.id)]);
  const fromPlan = (c: { id: string; planId?: string | null }) => linked.has(c.id) || (!!c.planId && planIds.has(c.planId));
  const extras = (() => {
    if (!t?.weekStart) return [] as { key: string; date: string; title: string; dot: Dot; label: string; href: string }[];
    const end = addDays(t.weekStart, 7);
    const inWeek = (date: string) => date >= t.weekStart && date < end;
    const out: { key: string; date: string; title: string; dot: Dot; label: string; href: string }[] = [];
    const cal = d.calendar ?? [];
    // What went out from the platform's own list (d.timed), less the posts a plan post became when SOCIA published it.
    const planMedia = new Set(cal.filter((c) => fromPlan(c) && c.mediaId).map((c) => c.mediaId));
    const timedIds = new Set(d.timed.map((p) => p.id));
    const postedOn = new Set<string>();
    for (const p of d.timed) {
      const date = dateIn(p.t, t.timeZone);
      if (!inWeek(date) || planMedia.has(p.id)) continue;
      postedOn.add(date);
      out.push({ key: `p:${p.id}`, date, title: p.format || "Post", dot: "done", label: "Posted", href: "/analytics#content" });
    }
    for (const c of cal) {
      const date = dateIn(c.at, t.timeZone);
      const mark = CAL_DOT[c.status];
      if (!mark || !inWeek(date) || fromPlan(c)) continue;
      // A published Calendar post is already on its day from the platform's list when that list has it.
      if (c.status === "published" && (c.mediaId ? timedIds.has(c.mediaId) : postedOn.has(date))) continue;
      out.push({ key: `c:${c.id}`, date, title: c.title, dot: mark.dot, label: mark.label, href: "/plan/calendar" });
    }
    return out;
  })();
  const scheduledN = extras.filter((x) => x.dot === "sched").length;
  const weekDots = (Object.keys(LEGEND) as Dot[]).filter((k) => (t?.week ?? []).some((it) => DOT[it.status] === k) || extras.some((x) => x.dot === k));
  // What the Calendar sends out next, as the old Home listed it (d.upcoming, lib/overview.ts; drafts never "go out").
  const goingOut = d.upcoming.filter((u) => u.status === "scheduled" || u.status === "publishing");
  const quiet = clock && !goingOut.some((u) => { const at = new Date(u.at).getTime(); return at >= clock.getTime() && at - clock.getTime() < 3 * 86400000; });
  const chipHref = (it: ContentItem) => (it.kind === "film" && !isPhotoPost(it.format) && (it.shots?.total ?? 0) > 0 && (it.status === "needs_footage" || it.status === "ready_to_create") ? filmHref(it) : actionOf(it, itemOf(it)).href);

  // ---- learned -------------------------------------------------------------------------------------------------------
  const learned = (d.learned ?? []).filter((l) => !(move && l.action && l.action === move.title)).slice(0, 3);
  const still = [d.intel.worksGap && `Which formats work. ${d.intel.worksGap}`, d.intel.anglesGap && `Which hooks work. ${d.intel.anglesGap}`].filter(Boolean) as string[];
  const basis = d.intel.postsRead
    ? `From your ${fmtNum(d.intel.postsRead)} ${d.intel.postsRead === 1 ? "post" : "posts"}${d.intel.nicheRead ? ` and ${fmtNum(d.intel.nicheRead.reels)} Reels by ${fmtNum(d.intel.nicheRead.accounts)} accounts in your niche` : ""}`
    : null;

  // Waits for the browser's clock, so it never shows one greeting and then another.
  const greeting = clock ? (d.firstName ? `${partOfDay(clock)}, ${d.firstName}` : partOfDay(clock)) : null;

  return (
    <div className={`s-hm${look === "dark" ? " dark" : ""}`} data-theme={look === "dark" ? "dark" : undefined}>
      {d.live && <StyleAutoRead />}

      {/* ---- greeting ---- */}
      <header className="s-hm-hello">
        <span className="s-hm-label">{clock ? clock.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" }) : " "}</span>
        <h1>{greeting ?? <span className="sr-only">Home</span>}{!greeting && " "}</h1>
        {summary && <p>{summary}</p>}
      </header>
      {postMissing && <p className="s-hm-notice" role="status">SOCIA has no results for that post yet. They show here after the next sync, if it was posted from {d.handle ? `@${d.handle}` : "the connected account"}.</p>}
      {d.justConnected && <p className="s-hm-notice" role="status"><CheckCircle2 aria-hidden /> Instagram connected{d.handle ? ` as @${d.handle}` : ""}. Your numbers fill in as SOCIA syncs; the first sync takes a minute.</p>}

      <div className="s-hm-top">
        {/* ---- today's video ---- */}
        <section className="s-hm-card s-hm-today" aria-labelledby="s-hm-today-h">
          {nothingConnected ? (
            <div className="s-hm-empty">
              <h2 id="s-hm-today-h">Connect a platform to start</h2>
              <p>Instagram, Facebook, YouTube and TikTok each bring their own numbers. SOCIA plans your week from them.</p>
              <ButtonLink href="/settings#accounts" variant="primary">Connect a platform</ButtonLink>
            </div>
          ) : !t ? (
            <div className="s-hm-empty">
              <h2 id="s-hm-today-h">Today&apos;s plan couldn&apos;t be read</h2>
              <p>Your plan is safe. Open the Planner to see this week, or reload Home in a minute.</p>
              <ButtonLink href="/plan" variant="primary">Open the Planner</ButtonLink>
            </div>
          ) : !main ? (
            <div className="s-hm-empty">
              <h2 id="s-hm-today-h">{t.hasPlan ? "Nothing to make today" : "Plan your week"}</h2>
              <p>{t.hasPlan ? "Today is clear. This week's next videos are below." : "SOCIA plans what to post each day from your account, then tells you what to film."}</p>
              {!t.hasPlan && <ButtonLink href="/plan" variant="primary">Make this week&apos;s plan</ButtonLink>}
            </div>
          ) : (
            <>
              <div className="s-hm-today-head">
                <span className="s-hm-label" id="s-hm-today-h">Today&apos;s video</span>
                <StatusPill tone={TONE[main.status]}>{STATUS_LABEL[main.status]}</StatusPill>
              </div>
              <h2 className="s-hm-today-title">{main.title}</h2>
              {metaOf({ platform: main.platform, format: main.format, seconds: main.seconds, shots: mainBeats.length || null }) && (
                <p className="s-hm-meta">{metaOf({ platform: main.platform, format: main.format, seconds: main.seconds, shots: mainBeats.length || null })}</p>
              )}
              {why && <p className="s-hm-why"><b>Why this one:</b> {why}</p>}
              {mainFilm && mainBeats.length > 0 && (
                <div className="s-hm-shots">
                  <ol className="s-hm-shotbar" aria-hidden>
                    {mainBeats.map((b, k) => <li key={k} style={{ flexGrow: shares[k] }} className={b.takes?.chosen ? "is-filmed" : b.takes?.skipped ? "is-skipped" : undefined} />)}
                  </ol>
                  <p role="status">{filmed} of {mainBeats.length} shots filmed{mainBeats.some((b) => b.takes?.skipped) ? `, ${mainBeats.filter((b) => b.takes?.skipped).length} skipped` : ""}</p>
                </div>
              )}
              {!mainFilm && main.next && main.next !== summary && <p className="s-hm-line">{main.next}</p>}
              {main.kind === "claude" && !main.next && (main.status === "needs_footage" || main.status === "ready_to_create") && <p className="s-hm-line">Your own Claude makes this video. It waits for your review in SOCIA.</p>}
              <div className="s-hm-actions">
                {mainFilm ? (
                  <>
                    <ButtonLink href={filmHref(main)} variant="primary"><Video aria-hidden /> Start filming</ButtonLink>
                    <ButtonLink href={filmHref(main, "all")} variant="secondary"><Upload aria-hidden /> Upload footage</ButtonLink>
                  </>
                ) : mainAction && <ButtonLink href={mainAction.href} variant="primary">{mainAction.label}</ButtonLink>}
              </div>
              {also.length > 0 && (
                <div className="s-hm-also">
                  <h3 className="s-hm-label">{alsoAllSocia ? "Also today · SOCIA makes these for you" : "Also today"}</h3>
                  <ul>
                    {also.map((it) => {
                      const a = rowAction(it);
                      return (
                        <li key={`${it.planId}:${it.id ?? it.index}`}>
                          <b>{it.title}</b>
                          <span className="s-hm-muted">{it.kind === "claude" && (it.status === "needs_footage" || it.status === "ready_to_create") ? "Your Claude makes this" : it.label}</span>
                          {a && <Link href={a.href} className="s-link">{a.label}</Link>}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </>
          )}
        </section>

        {/* ---- right column: numbers and the one next best move ---- */}
        <div className="s-hm-side">
          <section className="s-hm-card" aria-labelledby="s-hm-num-h">
            <div className="s-hm-card-head">
              <h2 id="s-hm-num-h">Your numbers</h2>
              <Link href="/analytics" className="s-link">Analytics</Link>
            </div>
            {numbers.length ? (
              <dl className="s-hm-nums">
                {numbers.map((n) => <div key={n.label}><dt>{n.label}</dt><dd>{n.value}</dd></div>)}
              </dl>
            ) : (
              <p className="s-hm-muted">{nothingConnected ? "Your numbers show here once a platform is connected." : "Your numbers show here once SOCIA has read your posts."}</p>
            )}
          </section>
          {move && (
            <section className="s-hm-card" aria-labelledby="s-hm-move-h">
              <h2 id="s-hm-move-h" className="s-hm-label">Next best move</h2>
              <p className="s-hm-move">{move.title.replace(/\.$/, "")}.</p>
              <p className="s-hm-muted">{move.evidence ?? move.reason}</p>
              <Link href={move.href} className="s-link">{move.from === "setup" ? "Do it now" : "Start"} <ArrowRight aria-hidden /></Link>
            </section>
          )}
        </div>
      </div>

      {/* ---- plan posts someone handed to you: today's to-do as much as Today's video ---- */}
      {(d.tasks?.length ?? 0) > 0 && <YourTasks tasks={d.tasks!} staged={Boolean(d.tasksStaged)} />}

      {/* ---- this week ---- */}
      {t && days.length > 0 && !nothingConnected && (t.hasPlan || week.length > 0 || extras.length > 0 || d.focus || d.upcoming.length > 0) && (
        <section className="s-hm-card s-hm-week" aria-labelledby="s-hm-week-h">
          <div className="s-hm-card-head">
            <h2 id="s-hm-week-h">This week</h2>
            <p className="s-hm-muted">{[
              (week.length > 0 || t.hasPlan) && `${week.length} ${weekNoun} planned`,
              (week.length > 0 || t.hasPlan) && `${needFootage} need${needFootage === 1 ? "s" : ""} footage`,
              scheduledN > 0 && (week.length > 0 || t.hasPlan ? `${scheduledN} more scheduled on the Calendar` : `${scheduledN} scheduled on the Calendar`),
            ].filter(Boolean).join(" · ")}</p>
            {/* Every mark the week shows, each with its icon, so no state is told by colour alone. */}
            {weekDots.length > 0 && (
              <ul className="s-hm-legend" aria-label="Key">
                {weekDots.map((k) => { const Icon = DOT_ICON[k]; return <li key={k}><i className={`s-hm-dot is-${k}`} aria-hidden>{Icon && <Icon aria-hidden />}</i>{LEGEND[k]}</li>; })}
              </ul>
            )}
            <Link href="/plan/calendar" className="s-link">Open calendar</Link>
          </div>
          <div className="s-hm-week-scroll">
            <ol className="s-hm-days">
              {days.map((day) => {
                const on = (t.week ?? []).filter((it) => it.date === day);
                const more = extras.filter((x) => x.date === day);
                const said = [...on.map((it) => `${it.title}, ${it.label}`), ...more.map((x) => `${x.title}, ${x.label}`)];
                return (
                  <li key={day} className={day === t.today ? "is-today" : day < t.today ? "is-past" : undefined} aria-label={`${weekday(day, "long")}${day === t.today ? ", today" : ""}: ${said.length ? said.join("; ") : "nothing planned"}`}>
                    <span className="s-hm-day" aria-hidden><small>{weekday(day)}</small><b>{Number(day.slice(8))}</b></span>
                    <ul>
                      {on.map((it) => (
                        <li key={`${it.planId}:${it.id ?? it.index}`}>
                          <Link href={chipHref(it)} className={`s-hm-chip is-${DOT[it.status]}`} title={`${it.title}: ${it.label}`}>
                            {(() => { const Icon = DOT_ICON[DOT[it.status]]; return <i className={`s-hm-dot is-${DOT[it.status]}`} aria-hidden>{Icon && <Icon aria-hidden />}</i>; })()}
                            <span className="s-hm-chip-t">{it.title}</span>
                            <span className="sr-only">, {it.label}</span>
                          </Link>
                        </li>
                      ))}
                      {more.map((x) => (
                        <li key={x.key}>
                          <Link href={x.href} className={`s-hm-chip is-${x.dot}`} title={`${x.title}: ${x.label}`}>
                            {(() => { const Icon = DOT_ICON[x.dot]; return <i className={`s-hm-dot is-${x.dot}`} aria-hidden>{Icon && <Icon aria-hidden />}</i>; })()}
                            <span className="s-hm-chip-t">{x.title}</span>
                            <span className="sr-only">, {x.label}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </li>
                );
              })}
            </ol>
          </div>
          {/* The plan's own read of the week and what goes out next, as the old Home's strip carried them (lib/overview.ts). */}
          {(d.focus || d.upcoming.length > 0 || quiet) && (
            <div className="s-hm-focus">
              {d.focus && <p><Link href="/plan" className="s-link">Plan</Link>: {d.focus.headline}</p>}
              {quiet && <p>Nothing is set to publish in the next 3 days.{d.lastPost && clock ? ` Your last ${d.lastPost.platform} post went out ${agoDays(d.lastPost.at, clock)}.` : ""}</p>}
              {(d.focus || d.upcoming.length > 0) && (
                <Details label="Details" openLabel="Less">
                  {d.focus && (
                    <>
                      {d.focus.outcomeLine && <p className="dash-note">So far: {d.focus.outcomeLine}</p>}
                      <ul className="dash-notes">
                        {d.focus.tiles.map((x, k) => <li key={k}><b>{x.title}</b> {x.detail}</li>)}
                      </ul>
                      <p className="dash-note">From your Content Plan of {new Date(d.focus.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}, built on your performance, goals and competitors.</p>
                    </>
                  )}
                  {d.upcoming.length > 0 && (
                    <>
                      <span className="dash-mini-label">Next up</span>
                      <ul className="dash-notes">
                        {d.upcoming.map((u) => <li key={u.id}><b>{clock ? dayLabel(new Date(u.at), clock) : ""}</b> {u.title} <small>({u.format}{u.status === "draft" ? ", draft" : ""})</small></li>)}
                      </ul>
                    </>
                  )}
                </Details>
              )}
            </div>
          )}
        </section>
      )}

      {/* ---- the latest plan's videos still on the way, when no plan covers today or later (as on the old Home) ---- */}
      {d.plan && t && !t.hasPlan && !nothingConnected && (
        <section className="s-hm-card s-hm-planned" aria-label="Planned videos">
          <Details label="Planned videos" openLabel="Hide planned videos" size="md">
            <PlanRows planId={d.plan.id} items={d.plan.items} rows={d.plan.rows} />
          </Details>
        </section>
      )}

      {/* ---- what SOCIA has learned ---- */}
      {!nothingConnected && (
        <section className="s-hm-learned" aria-labelledby="s-hm-learned-h">
          <div className="s-hm-sec-head">
            <h2 id="s-hm-learned-h">What SOCIA has learned</h2>
            {basis && <p className="s-hm-muted">{basis}</p>}
          </div>
          {learned.length ? (
            <ul className="s-hm-learn-cards">
              {learned.map((l) => (
                <li key={l.id} className="s-hm-card">
                  <span className="s-hm-pill"><Check aria-hidden /> Learned {shortDate(l.at)}</span>
                  <h3>{l.title}</h3>
                  <Evidence metrics={l.metrics} />
                  {l.usedFor.length > 0 && <p className="s-hm-used"><b>Now used for:</b> {l.usedFor.map((u) => `${u.title} (${u.day})`).join(", ")}</p>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="s-hm-muted">{d.intel.worksGap ?? "SOCIA hasn't found a pattern in your posts yet. It looks again after each new post."}</p>
          )}
          {d.intel.learning.length > 0 && (
            <div className="s-hm-still">
              <span className="s-hm-label">This week</span>
              <LearningLines lines={d.intel.learning} storeReady={d.intel.storeReady} />
            </div>
          )}
          {learned.length > 0 && still.length > 0 && (
            <div className="s-hm-still">
              <span className="s-hm-label">Still learning</span>
              <ul>{still.map((x) => <li key={x}>{x}</li>)}</ul>
            </div>
          )}
        </section>
      )}

      {/* ---- more ---- */}
      <nav className="s-hm-more" aria-label="More from your account">
        <Link href="/analytics" className="s-hm-card"><BarChart3 aria-hidden /><b>Top posts and charts</b><span>Views, reach and your best posts over time.</span></Link>
        <Link href="/discover#competitors" className="s-hm-card"><Users aria-hidden /><b>Competitors</b><span>How you compare with accounts you watch.</span></Link>
        <Link href="/discover" className="s-hm-card"><Flame aria-hidden /><b>Viral in your niche</b><span>Reels taking off that you can learn from.</span></Link>
        <Link href="/dashboard/goals" className="s-hm-card"><Target aria-hidden /><b>Goals and platforms</b><span>Your goals, accounts, streak and ideas.</span></Link>
      </nav>

      <ContentDrawer post={open} posts={d.posts} baseline={d.baseline} medianViews={d.medianViews} onClose={() => setOpen(null)} />
    </div>
  );
}
