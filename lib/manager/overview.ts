// SOCIA Manager's briefing, from what SOCIA holds for the brand: the strategy in force, this week's plan and posts,
// what went out and how it did, and what to do next. Every line is a saved value, a count of real rows or a number a
// platform reported; what isn't known is left out or said to be missing. Pure and client-safe; lib/manager/load.ts reads.
import { FIELDS, SECTION_LABEL, fieldSpec, postsNow, valueOf, type BrandState, type FieldId, type SectionId } from "./changes";
import { readMemory, type LogEntry, type Remembered } from "./memory";
import { running, type GrowthStrategy } from "../strategy";
import type { WorkRow, NextAction, LearningLine } from "../intel/overview";
import { GOAL_PLATFORM_NAME } from "../growth";
import type { PlatformSummary } from "../metrics/allPlatforms";
import type { Deliverable } from "../schema";
import type { PlanOutcome } from "../planOutcomes";
import { planStatus, type PlanStatus } from "../planStage";
import { weekMade } from "../planWeek";
import { planWeekStart, type Rec } from "../dailyRecs";
import { weekdayIndex } from "../scheduling";

const DAY = 86_400_000;

export type KnownField = { id: FieldId; section: SectionId; label: string; value: string | null; empty: string; kind: string; max: number; options: { id: string; label: string }[] | null; selected: string[] };
export type Knows = { sections: { id: SectionId; label: string; fields: KnownField[] }[]; remembered: Remembered[]; log: Omit<LogEntry, "patches">[]; undoable: string[] };

export type StrategyView = {
  /** A strategy SOCIA wrote is saved. Without one the rows still show what the customer told SOCIA. */
  saved: boolean;
  rows: { label: string; value: string; why: string | null; field: FieldId }[];
  pillars: { name: string; why: string }[];
  priorities: string[];
  working: string[];
  workingGap: string | null;
  /** What may change: experiments under way. */
  testing: { title: string; how: string; measure: string }[];
  basedOn: string[];
  updatedAt: string | null;
};

export type WeekPost = { day: string; date: string | null; title: string; hook: string; format: string; film: string | null; purpose: string | null; status: PlanStatus | "Being written" | "Your call"; index: number | null };
export type WeekView = {
  planId: string | null;
  /** The week the plan is for, as its Monday, and whether it is ahead, now or over. */
  monday: string | null;
  when: "now" | "next" | "later" | "past" | null;
  building: { approved: number; total: number } | null;
  posts: WeekPost[];
  done: number;
  total: number;
  upcoming: { id: string; title: string; at: string; status: string }[];
  waiting: { team: number; plan: number };
};

export type ProgressView = {
  range: string;
  platforms: { name: string; audience: number | null; audienceLabel: string; views: number | null; published: number | null; engagement: number | null }[];
  published: number | null;
  planned: number | null;
  planLine: string | null;
  goal: { label: string; current: string | null; target: string; share: number | null; remaining: string | null; due: string | null; note: string | null } | null;
  learning: { text: string; when: string | null }[];
};

export type Recommendation = { title: string; why: string; evidence: string | null; href: string; cta: string };

export type ManagerData = {
  brand: string | null;
  firstName: string | null;
  canEdit: boolean;
  connected: string[];
  today: string;
  focus: string | null;
  strategy: StrategyView;
  week: WeekView;
  progress: ProgressView;
  recommendations: Recommendation[];
  knows: Knows;
};

/** What SOCIA knows, as the editable fields, each with its saved value or the words for an empty one. */
export function knowsFrom(s: BrandState): Knows {
  const m = readMemory(s.detail.manager);
  const order: SectionId[] = ["business", "goals", "brand", "content", "strategy"];
  const selectedOf = (id: FieldId): string[] =>
    id === "main_goal" ? (s.detail.growth?.main_goal ? [s.detail.growth.main_goal] : []) : id === "video_kinds" ? s.detail.growth?.routine?.formats ?? [] : id === "post_types" ? s.detail.strategist?.formats ?? [] : [];
  return {
    sections: order.map((id) => ({
      id, label: SECTION_LABEL[id],
      fields: FIELDS.filter((f) => f.section === id).map((f) => ({ id: f.id, section: f.section, label: f.label, value: valueOf(s, f.id), empty: f.empty, kind: f.kind, max: f.max, options: f.options?.(s) ?? null, selected: selectedOf(f.id) })),
    })),
    remembered: [...(m.remembered ?? [])].reverse(),
    log: [...(m.log ?? [])].reverse().map(({ patches: _p, ...l }) => { void _p; return l; }),
    undoable: (m.log ?? []).filter((l) => l.patches?.length && !l.undone).map((l) => l.id),
  };
}

export function strategyFrom(s: BrandState, works: WorkRow[], gap: string | null): StrategyView {
  const st: GrowthStrategy | null = s.detail.strategy?.v === 1 ? s.detail.strategy : null;
  const n = postsNow(s.detail);
  const row = (field: FieldId, label = fieldSpec(field).label, why: string | null = null, value = valueOf(s, field)) => (value ? [{ label, value: value.replace(/\n/g, ", "), why, field }] : []);
  const goalWhy = st?.secondary_objectives.length ? `Also: ${st.secondary_objectives.join("; ")}` : null;
  return {
    saved: Boolean(st),
    rows: [
      ...row("main_goal", "Goal", goalWhy, valueOf(s, "main_goal") ?? st?.primary_objective ?? null),
      ...row("audience"),
      ...row("positioning"),
      ...row("direction"),
      ...row("posts", "Posting", st?.frequency?.why || null, n ? `${n} ${n === 1 ? "day" : "days"} a week` : null),
      ...row("voice"),
      ...row("creative"),
    ],
    pillars: st?.pillars ?? [],
    priorities: st?.priorities ?? [],
    working: works.filter((w) => w.multiple > 1).slice(0, 3).map((w) => `${w.format}s get ${w.multiple}x your median ${w.metric} on ${GOAL_PLATFORM_NAME[w.platform]} (${w.posts} posts)`),
    workingGap: works.some((w) => w.multiple > 1) ? null : gap,
    testing: st ? running(st).map((e) => ({ title: e.hypothesis, how: e.test, measure: e.measure })) : [],
    basedOn: st?.based_on ?? [],
    updatedAt: st ? st.edited_at ?? st.generated_at : null,
  };
}

type PlanRow = { id: string; created_at: string; data: Deliverable };

const dayIso = (n: number) => new Date(n * DAY).toISOString().slice(0, 10);

/** The latest plan as the Planner holds it, day by day, with where each post really stands. */
export function weekFrom(input: { plan: PlanRow | null; outcome: PlanOutcome | null; upcoming: WeekView["upcoming"]; teamWaiting: number; now: Date; tz: string }): WeekView {
  const none: WeekView = { planId: null, monday: null, when: null, building: null, posts: [], done: 0, total: 0, upcoming: input.upcoming, waiting: { team: input.teamWaiting, plan: 0 } };
  const p = input.plan;
  if (!p) return none;
  const start = planWeekStart(weekMade(p), input.tz), thisWeek = planWeekStart(mondayMade(input.now, input.tz), input.tz);
  const dateOf = (day: string) => { const wd = weekdayIndex(day); return wd == null ? null : dayIso(start + ((wd + 6) % 7)); };
  const items = p.data.weeklyPlan ?? [];
  const build = p.data.build ?? null;
  const stateOf = (i: number) => input.outcome?.items[i]?.state ?? null;
  const post = (i: number): WeekPost => {
    const it = items[i];
    return { day: it.day, date: dateOf(it.day), title: it.title || it.concept, hook: it.hook, format: it.format, film: it.direction || it.production || null, purpose: it.purpose || it.rationale || null, status: planStatus(it as never, stateOf(i)), index: i };
  };
  const byId = new Map(items.map((it, i) => [(it as { id?: string }).id, i] as const));
  const building = build?.status === "building";
  const posts: WeekPost[] = building
    ? build!.slots.flatMap((s): WeekPost[] => {
        const i = s.itemId ? byId.get(s.itemId) : undefined;
        if (i != null) return [post(i)];
        return s.idea ? [{ day: s.key, date: dateOf(s.key), title: s.idea.title, hook: s.idea.hook ?? "", format: s.idea.format, film: null, purpose: s.idea.pillar || null, status: s.state === "reviewing" ? "Your call" : "Being written", index: null }] : [];
      })
    : items.map((_, i) => post(i));
  const closed = new Set<WeekPost["status"]>(["Ready to post", "Scheduled", "Posted"]);
  const live = posts.filter((x) => x.status !== "Skipped");
  return {
    planId: p.id, monday: dayIso(start),
    when: start < thisWeek ? "past" : start === thisWeek ? "now" : start === thisWeek + 7 ? "next" : "later",
    building: building ? { approved: build!.slots.filter((s) => s.state === "done" || s.state === "writing").length, total: build!.slots.length } : null,
    posts, done: live.filter((x) => closed.has(x.status)).length, total: live.length,
    upcoming: input.upcoming,
    waiting: {
      team: input.teamWaiting,
      // Planned posts nobody has said yes or no to, that are not on the Calendar yet.
      plan: start < thisWeek ? 0 : items.filter((it, i) => !(it as { decision?: unknown }).decision && !(it as { posted?: unknown }).posted && !(it as { animated?: boolean }).animated && ![ "draft", "scheduled", "publishing", "published" ].includes(stateOf(i) ?? "")).length,
    },
  };
}

/** A moment whose plan week is the week it falls in: that week's Monday, at noon. */
function mondayMade(now: Date, tz: string): string {
  const local = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  const d = new Date(`${local}T12:00:00.000Z`);
  return new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * DAY).toISOString();
}

export function progressFrom(input: { rows: PlatformSummary[]; range: string; outcome: PlanOutcome | null; goal: ProgressView["goal"]; learning: LearningLine[] }): ProgressView {
  const on = input.rows.filter((r) => r.connected);
  const counts = on.map((r) => r.contentPublished).filter((n): n is number => n != null);
  return {
    range: input.range,
    platforms: on.map((r) => ({ name: GOAL_PLATFORM_NAME[r.platform], audience: r.audience, audienceLabel: r.audienceLabel, views: r.views, published: r.contentPublished, engagement: r.engagement })),
    published: counts.length ? counts.reduce((a, b) => a + b, 0) : null,
    planned: input.outcome?.summary.total ?? null,
    planLine: input.outcome?.summary.line ?? null,
    goal: input.goal,
    learning: input.learning.filter((l) => l.kind !== "plan").slice(0, 3).map((l) => ({ text: l.text, when: l.when })),
  };
}

/** Today's work first, then what the findings suggest: at most four, never the same one twice. */
export function recommendationsFrom(today: Rec[], next: NextAction[], week: WeekView): Recommendation[] {
  const out: Recommendation[] = [];
  const add = (r: Recommendation) => { if (out.length < 4 && !out.some((x) => x.title === r.title || x.href + x.cta === r.href + r.cta)) out.push(r); };
  for (const r of today.filter((x) => x.tone !== "ok")) add({ title: r.title, why: r.detail, evidence: null, href: r.href, cta: r.cta });
  for (const a of next) {
    // A plan being built, or made for this week or a later one, is a plan.
    if (a.href === "/plan" && week.when && week.when !== "past") continue;
    add({ title: a.title, why: a.reason, evidence: a.evidence, href: a.href, cta: a.href.startsWith("/settings") ? "Connect" : a.href === "/plan" ? "Make the plan" : "Open" });
  }
  return out;
}

/** The one sentence under the greeting: what this week is about, from what is saved. */
export function focusFrom(week: WeekView, strategy: StrategyView, connected: number): string {
  if (week.building) return `Your plan is being made: ${week.building.approved} of ${week.building.total} days are done.`;
  if (week.waiting.team) return `${week.waiting.team} ${week.waiting.team === 1 ? "post is" : "posts are"} waiting for approval.`;
  if (week.when === "now" && week.total) {
    const left = week.total - week.done;
    return left ? `${left} of this week's ${week.total} planned ${week.total === 1 ? "post" : "posts"} ${left === 1 ? "is" : "are"} still to make.` : `All ${week.total} of this week's planned posts are made.`;
  }
  if (week.when === "next" && week.total) return `Next week is planned: ${week.total} ${week.total === 1 ? "post" : "posts"}.`;
  if (strategy.priorities[0]) return `Our first priority: ${strategy.priorities[0].replace(/[.\s]+$/, "")}.`;
  if (!connected) return "Connect an account and SOCIA can work from your real numbers.";
  return "There's no plan for this week yet. Ask for one whenever you're ready.";
}
