// SOCIA Manager's briefing, from what SOCIA holds for the brand: the strategy in force, this week's plan and posts,
// what went out and how it did, and what to do next. Every line is a saved value, a count of real rows or a number a
// platform reported; what isn't known is left out or said to be missing. Pure and client-safe; lib/manager/load.ts reads.
import { plainReason } from "../plainReason";
import { FIELDS, SECTION_LABEL, fieldSpec, postsNow, valueOf, type BrandState, type FieldId, type SectionId } from "./changes";
import { readMemory, type LogEntry, type PostRef, type Remembered } from "./memory";
import type { GrowthStrategy } from "../strategy";
import type { WorkRow, NextAction, LearningLine } from "../intel/overview";
import { GOAL_PLATFORM_NAME, type GoalPlatform } from "../growth";
import { MIN_OTHERS, SETTLED_DAYS } from "../reelPace";
import type { AccountSample } from "../intel/accountSample";
import type { PlatformSummary } from "../metrics/allPlatforms";
import type { Deliverable } from "../schema";
import type { PlanOutcome } from "../planOutcomes";
import { planStatus, type PlanStatus } from "../planStage";
import { weekMade } from "../planWeek";
import { planWeekStart, type Rec } from "../dailyRecs";
import { weekdayIndex } from "../scheduling";
import type { GrowthState } from "../growthEngine/state";
import type { TestsView } from "../growthEngine/tests";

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

/** One of the brand's own posts as its platform reported it. `value` is the platform's headline number for it. */
export type PostView = { platform: GoalPlatform; id: string; title: string; date: string | null; format: string; value: number | null; metricName: string | null; thumb: string | null; url: string | null };
/**
 * The latest posts of one kind on the brand's busiest platform against its own usual. Null with fewer than three.
 * `median` is the usual by the one rule (lib/reelPace.ts; docs/team/decisions.md 2026-12-29): the middle of that
 * kind's posts a week or older, null with fewer than MIN_OTHERS of them. `bestTimes` is the best post against the
 * usual of the others (its own number left out); null when that can't be said.
 */
export type PerformanceView = { platform: string; metricName: string; kind: "video" | "post"; posts: PostView[]; median: number | null; best: PostView; bestTimes: number | null; /** When the platform's numbers were read: ages are measured then. Null when unknown, and then no usual is stated. */ readAt: string | null } | null;
/** When each platform's numbers were read (Instagram: its snapshot's media_read_at). A platform with no entry is
 *  measured from now, because SOCIA holds no read time for it; an entry that is null means unknown. */
export type ReadTimes = Partial<Record<string, string | null>>;
/** The work in hand, every one a count of real rows; null where it can't be read. */
/** `waiting` is null when the brand has no approval step (the workflow is off or not in the plan). */
export type CountsView = { drafts: number | null; waiting: number | null; scheduled: number; posted: number | null; postedRange: string };
/** What happened since the customer last talked to their manager. */
export type SinceView = { at: string; posts: PostView[]; lines: string[] } | null;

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
  /** The brand's latest posts, newest first, for pointing SOCIA at one. */
  posts: PostView[];
  performance: PerformanceView;
  counts: CountsView;
  since: SinceView;
  /** Whether the account is growing and what is being tested (lib/growthEngine). Null when it couldn't be read. */
  growth: (GrowthState & TestsView) | null;
  /**
   * What SOCIA's niche research found in other accounts' public Reels, as the text every writer reads
   * (lib/nicheScan/run.ts playbookText). This brand's own playbook only. Absent or empty when there is none, or with LIBRARY_READ off.
   */
  nicheResearch?: string | null;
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

/** What the comparison says when no format is ahead of the account's own usual. */
function noneAhead(works: WorkRow[]): string {
  const w = works[0], name = GOAL_PLATFORM_NAME[w.platform];
  return `No format beats your usual yet. The closest is ${w.format}s on ${name}, at ${w.multiple}x your median ${w.metric} (${w.posts} posts).`;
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
    // Formats that were compared and came out level are an answer, not a lack of posts.
    workingGap: works.some((w) => w.multiple > 1) ? null : works.length ? noneAhead(works) : gap,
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
    return { day: it.day, date: dateOf(it.day), title: it.title || it.concept, hook: it.hook, format: it.format, film: it.direction || it.production || null, purpose: plainReason(it.purpose || it.rationale || "") || null, status: planStatus(it as never, stateOf(i)), index: i };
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

const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The sample's posts with their pictures and links, newest first. `extra` is keyed "platform:id". */
export function postsFrom(sample: AccountSample, extra: Map<string, { thumb: string | null; url: string | null }>): PostView[] {
  return [...sample.posts]
    .sort((a, b) => (b.date ? Date.parse(b.date) : 0) - (a.date ? Date.parse(a.date) : 0))
    .map((p) => {
      const e = extra.get(`${p.platform}:${p.id}`);
      return { platform: p.platform, id: p.id, title: p.text ? p.text.split(/[.!?\n]/)[0].slice(0, 80).trim() || p.text.slice(0, 80) : `Untitled ${p.format.toLowerCase()}`, date: p.date, format: p.format, value: p.metric?.value ?? null, metricName: p.metric?.name ?? null, thumb: e?.thumb ?? null, url: e?.url ?? null };
    });
}

const middle = (xs: number[]) => { const a = [...xs].sort((x, y) => x - y), m = Math.floor(a.length / 2); return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };

/** Videos are compared with videos and other posts with other posts, as on Home (lib/reelPace.ts sameKind). */
const kindOf = (p: PostView): "video" | "post" => (/reel|video|short|clip/i.test(p.format) ? "video" : "post");
const groupOf = (p: PostView) => `${p.platform}|${p.metricName}|${kindOf(p)}`;
const settledAt = (p: PostView, readMs: number | null) => readMs != null && !!p.date && readMs - Date.parse(p.date) >= SETTLED_DAYS * DAY;
const same = (a: PostView, b: PostView) => a.id === b.id && a.platform === b.platform;
const readMsOf = (iso: string | null) => { const ms = iso ? Date.parse(iso) : NaN; return Number.isFinite(ms) ? ms : null; };

/** The usual for `p` among `group` (posts of its platform, number and kind): the middle of the others that were a
 *  week or older when read; null with fewer than MIN_OTHERS. Pass `p` null for one number for the whole group. */
function usualAmong(p: PostView | null, group: PostView[], readMs: number | null): number | null {
  const others = group.filter((o) => !(p && same(o, p)) && o.value != null && settledAt(o, readMs)).map((o) => o.value!);
  return others.length >= MIN_OTHERS ? middle(others) : null;
}

/** The busiest platform's last twelve posts of one kind that report the same number, oldest first, against the usual. */
export function performanceFrom(posts: PostView[], now: Date, read?: ReadTimes): PerformanceView {
  const by = new Map<string, PostView[]>();
  for (const p of posts) if (p.value != null && p.metricName) by.set(groupOf(p), [...(by.get(groupOf(p)) ?? []), p]);
  const [key, list] = [...by.entries()].sort((a, b) => b[1].length - a[1].length)[0] ?? [];
  if (!key || !list || list.length < 3) return null;
  const [platform, metricName, kind] = key.split("|");
  const readAt = read && platform in read ? (readMsOf(read[platform] ?? null) != null ? read[platform]! : null) : now.toISOString();
  const readMs = readMsOf(readAt);
  const last = list.slice(0, 12).reverse();
  const best = [...last].sort((a, b) => b.value! - a.value!)[0];
  const bestUsual = usualAmong(best, list, readMs);
  return {
    platform: GOAL_PLATFORM_NAME[platform as GoalPlatform] ?? platform, metricName, kind: kind as "video" | "post", posts: last,
    median: usualAmong(null, list, readMs), best, bestTimes: bestUsual != null && bestUsual > 0 ? best.value! / bestUsual : null, readAt,
  };
}

const inChart = (p: PostView, perf: NonNullable<PerformanceView>) => p.value != null && p.metricName === perf.metricName && GOAL_PLATFORM_NAME[p.platform] === perf.platform && kindOf(p) === perf.kind;

/**
 * `p` against its usual by the one rule (lib/reelPace.ts), or null when that can't be said: it is not the chart's
 * platform, number and kind; fewer than MIN_OTHERS others a week or older; no read time; or it was under a week old
 * when read and is not already ahead (it can read as ahead, never as behind).
 */
export function againstUsual(p: PostView, posts: PostView[], perf: PerformanceView): { usual: number; times: number; settled: boolean } | null {
  if (!perf || !inChart(p, perf)) return null;
  const readMs = readMsOf(perf.readAt);
  const usual = usualAmong(p, posts.filter((o) => inChart(o, perf)), readMs);
  if (usual == null || !(usual > 0)) return null;
  const times = p.value! / usual, settled = settledAt(p, readMs);
  return settled || times >= 1.25 ? { usual, times, settled } : null;
}

/** Posts that went out after `lastSeen`, and one line on how the best of them is doing against the usual. */
export function sinceFrom(lastSeen: string | null, posts: PostView[], perf: PerformanceView, now: Date): SinceView {
  if (!lastSeen || Number.isNaN(Date.parse(lastSeen)) || now.getTime() - Date.parse(lastSeen) < 6 * 3_600_000) return null;
  const after = posts.filter((p) => p.date && Date.parse(p.date) > Date.parse(lastSeen));
  const lines: string[] = [];
  if (!after.length) lines.push("Nothing new has gone out since then.");
  else {
    lines.push(`${plural(after.length, "post")} went out.`);
    const top = perf ? after.filter((p) => inChart(p, perf)).sort((a, b) => b.value! - a.value!)[0] : undefined;
    if (top && perf) {
      // The same reading as Home's latest Reels (lib/reelPace.ts): against the others a week or older, its own number
      // left out; a post under a week old can read as ahead, never as behind.
      const a = againstUsual(top, posts, perf);
      const vs = !a ? "" : a.times >= 1.25 ? `, above your usual ${fmt(a.usual)}` : a.times > 0.8 ? ", about your usual" : `, below your usual ${fmt(a.usual)}`;
      lines.push(`"${top.title}" has ${fmt(top.value!)} ${perf.metricName}${perf.readAt == null || settledAt(top, readMsOf(perf.readAt)) ? "" : " so far"}${vs}.`);
    }
  }
  return { at: lastSeen, posts: after.slice(0, 4), lines };
}

/** Drafts, approvals, scheduled and posted, from rows SOCIA holds and what the platforms report. */
export function countsFrom(input: { drafts: number | null; scheduled: number; approvals: boolean; week: WeekView; progress: ProgressView }): CountsView {
  return { drafts: input.drafts, waiting: input.approvals ? input.week.waiting.team : null, scheduled: input.scheduled, posted: input.progress.published, postedRange: input.progress.range };
}

/** A post as a like or dislike keeps it: what it was and how it did when the customer pointed at it. */
export function refOf(p: PostView): PostRef {
  return { platform: p.platform, id: p.id, title: p.title, date: p.date ? p.date.slice(0, 10) : null, format: p.format, url: p.url, metric: p.value != null && p.metricName ? `${fmt(p.value)} ${p.metricName}` : null };
}

/** The words saved for "more like this" on a post, when the customer pressed the button instead of writing them. */
export function likeTextFor(p: PostView): string {
  const kind = p.format.toLowerCase() === "post" ? "posts" : `${p.format}s`;
  return `More ${kind} like "${p.title.slice(0, 100)}"`;
}
