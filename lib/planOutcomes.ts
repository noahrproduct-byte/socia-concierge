// What became of a Content Plan: for each planned post, whether it was put on
// the Calendar, scheduled, published, and how it did against the account's own
// median. Pure functions over rows SOCIA already stores, plus one loader that
// gathers those rows. This is the "did it work?" half of the loop; the next
// plan reads these outcomes as evidence.
import { cleanPatterns } from "./library/planPatterns";
import { isAnimatedDay } from "./animated/day";
import type { Deliverable } from "./schema";
import type { ScheduledPost } from "./scheduling";
import { weekdayIndex } from "./scheduling";
import type { Platform } from "./publishing/types";
import { destinationLine, type Measurement, type MeasureSources, type ResultLine } from "./postResults";
import { deletedResultFromJson } from "./platformDelete/frozen";
import { planLinks, type PlanLink } from "./planCalendar";

export type ItemState = "unscheduled" | "draft" | "scheduled" | "publishing" | "published" | "failed";

export type DestinationLite = {
  postId: string;
  platform: Platform;
  /** The connected account SOCIA published it to. */
  accountId?: string | null;
  status: string;
  externalPostId: string | null;
  publishedAt: string | null;
  permalink: string | null;
  /** Deleted from the platform through SOCIA (lib/platformDelete): the result is frozen. */
  deletedAt?: string | null;
  deletedResult?: (Measurement & { measuredAt?: string }) | null;
};

/**
 * Where a published post came from, read from the Planner's one link record (lib/planCalendar.ts planLinks) rather than
 * joined again here: the idea, whether the brief has anything in it, and the editor project made for it. A post made
 * without a Planner idea has no origin; any link that doesn't exist is null, never guessed.
 */
export type ItemOrigin = { itemId: string | null; idea: string; briefed: boolean; project: string | null; projectBy: "person" | "autopilot" | null };

export function originOf(link: PlanLink): ItemOrigin {
  const b = link.brief;
  return { itemId: link.itemId, idea: link.title, briefed: Boolean(b.direction?.trim() || b.hook?.trim() || b.concept?.trim()), project: link.project?.id ?? null, projectBy: link.project?.by ?? null };
}

export type ItemOutcome = {
  index: number;
  day: string;
  concept: string;
  format: string;
  predicted: string;
  /** The library patterns the planned post was built on (lib/library/planPatterns.ts); absent when it had none. */
  patterns?: string[];
  /** The idea, brief and editor project this post came from (see originOf). */
  origin?: ItemOrigin;
  state: ItemState;
  postId: string | null;
  scheduledAt: string | null;
  publishedAt: string | null;
  permalink: string | null;
  /** Per published destination, the measurement (empty until something is published). */
  results: Array<ResultLine & { platform: Platform; /** The platform's own id for the post, and when it went out there. */ externalId?: string; publishedAt?: string | null; /** Whose numbers they are, and when SOCIA read them. */ account?: string | null; readAt?: string | null }>;
  /** The headline result: the best measured multiplier, else the first measured line, else null. */
  result: (ResultLine & { platform: Platform }) | null;
  /** Posted outside SOCIA and marked by the person: "platform" when linked to the account's own post, else "manual". */
  manual?: "platform" | "manual";
  /** Linked to a post already counted for another planned video: posted, but learned from there, not here. */
  duplicate?: true;
  /** The Calendar post holds its video or photos, and its review marks: what lib/contentStatus.ts reads. */
  hasMedia?: boolean;
  review?: "waiting" | "approved" | "rejected" | null;
  readyAt?: string | null;
};

export type PlanOutcome = {
  planId: string;
  createdAt: string;
  items: ItemOutcome[];
  summary: {
    total: number;
    onCalendar: number;
    published: number;
    measured: number;
    /** Days whose item never made it to the Calendar. */
    skipped: string[];
    best: ItemOutcome | null;
    /** One line for the dashboard / history list, or null when nothing has happened yet. */
    line: string | null;
  };
};

const isLive = (p: Pick<ScheduledPost, "status">) => p.status !== "cancelled";

/**
 * The post created for a plan item: same plan, same day (free-text day matched
 * by weekday, else exact). An animated post ("Monday (animated)") matches only
 * its own day exactly, and never stands in for that day's filmed post.
 */
export function postForItem(item: { day: string }, posts: ScheduledPost[]): ScheduledPost | null {
  const want = item.day.trim().toLowerCase();
  const wd = weekdayIndex(item.day);
  const animated = isAnimatedDay(item.day);
  const matches = posts.filter((p) => {
    const have = (p.plan_day ?? "").trim().toLowerCase();
    if (!have) return false;
    if (have === want) return true;
    if (animated || isAnimatedDay(have)) return false;
    const pw = weekdayIndex(p.plan_day);
    return wd != null && pw != null && pw === wd;
  });
  // Newest decision wins: a re-scheduled day replaces the earlier draft.
  return matches.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0] ?? null;
}

export function stateOf(post: ScheduledPost, dests: DestinationLite[]): ItemState {
  const live = dests.filter((d) => d.status !== "cancelled");
  if (live.length) {
    if (live.some((d) => d.status === "uploading" || d.status === "processing")) return "publishing";
    if (live.every((d) => d.status === "published")) return "published";
    if (live.some((d) => d.status === "published")) return "published"; // partly published counts as out
    if (live.some((d) => d.status === "failed")) return "failed";
    if (live.some((d) => d.status === "scheduled" || d.status === "ready")) return "scheduled";
    return "draft";
  }
  if (post.status === "published") return "published";
  if (post.status === "publishing") return "publishing";
  if (post.status === "failed") return "failed";
  if (post.status === "scheduled") return "scheduled";
  return "draft";
}

/** Published destinations of a post; a legacy Instagram row (no destination rows) counts as one. */
export function publishedDestinations(post: ScheduledPost, dests: DestinationLite[]): DestinationLite[] {
  const out = dests.filter((d) => d.status === "published" && d.externalPostId);
  if (!out.length && post.status === "published" && post.published_media_id) {
    out.push({ postId: post.id, platform: "instagram", status: "published", externalPostId: post.published_media_id, publishedAt: post.updated_at, permalink: post.permalink, deletedAt: post.deleted_at ?? null, deletedResult: deletedResultFromJson(post.deleted_result) });
  }
  return out;
}

/** Whose number it is and when it was read. YouTube answers for any public video, so one that isn't known to be this account's gets no date, and is never kept. */
function readFrom(p: Platform, s: MeasureSources, id: string, accountId?: string | null) {
  const from = s.from?.[p];
  if (!from) return {};
  if (p !== "youtube") return { account: from.account, readAt: from.at };
  return { account: accountId ?? null, readAt: accountId || s.youtubeRecent?.some((v) => v.videoId === id) ? from.at : null };
}

export function buildPlanOutcome(
  plan: { id: string; data: Deliverable; created_at: string },
  posts: ScheduledPost[],
  destinations: DestinationLite[],
  sources: MeasureSources,
  now: Date = new Date(),
  /** Posts already learned from by older plans (lib/planOutcomesLoad.ts passes one set across plans, oldest first). */
  learned: Set<string> = new Set(),
): PlanOutcome {
  const livePosts = posts.filter((p) => p.plan_id === plan.id && isLive(p));
  const byPost = new Map<string, DestinationLite[]>();
  for (const d of destinations) byPost.set(d.postId, [...(byPost.get(d.postId) ?? []), d]);

  // One post is learned from once: a post SOCIA published, or a second plan post linked to the same post, is not
  // counted again through an "Already posted" link.
  const seen = learned;
  for (const d of destinations) if (d.externalPostId && !d.postId.startsWith("posted:")) seen.add(`${d.platform}:${d.externalPostId}`);
  for (const p of livePosts) if (p.published_media_id) seen.add(`instagram:${p.published_media_id}`);
  const links = planLinks([plan], posts, destinations); // one per planned video, in the plan's order
  const items: ItemOutcome[] = (plan.data.weeklyPlan ?? []).map((it, index) => {
    // A Calendar entry that never went out (a draft, or one that failed) gives way to the person's own "Already
    // posted" mark: the video went out elsewhere. A scheduled or published entry is the Calendar's to report.
    const found = postForItem(it, livePosts);
    const post = found && it.posted && (found.status === "draft" || found.status === "failed") ? null : found;
    const base = { index, day: it.day, concept: it.concept, format: it.format, predicted: it.predictedPerformance ?? "", origin: links[index] ? originOf(links[index]) : undefined, ...(cleanPatterns(it.patterns).length ? { patterns: cleanPatterns(it.patterns) } : {}) };
    if (!post) {
      // Posted outside SOCIA and marked by the person (lib/planPosted.ts). Measured only when it was linked to a post
      // read from the account; a link pasted by hand or no link is posted with no result, never an invented one.
      const mark = it.posted;
      if (!mark) return { ...base, state: "unscheduled" as const, postId: null, scheduledAt: null, publishedAt: null, permalink: null, results: [], result: null };
      const at = mark.publishedAt ?? mark.at;
      const plat: Platform = mark.platform ?? "instagram";
      const linkKey = mark.mediaId ? `${plat}:${mark.mediaId}` : null;
      const fresh = linkKey ? !seen.has(linkKey) : false;
      if (linkKey) seen.add(linkKey);
      const results = mark.source === "platform" && mark.mediaId && fresh ? [{ platform: plat, externalId: mark.mediaId, publishedAt: at, ...readFrom(plat, sources, mark.mediaId), ...destinationLine({ platform: plat, externalPostId: mark.mediaId, publishedAt: at }, sources, now) }] : [];
      return { ...base, state: "published" as const, manual: mark.source, ...(linkKey && !fresh ? { duplicate: true } : {}), postId: null, scheduledAt: null, publishedAt: at, permalink: mark.url ?? null, results, result: results.find((r) => r.measured) ?? null };
    }
    const dests = byPost.get(post.id) ?? [];
    const state = stateOf(post, dests);
    const published = publishedDestinations(post, dests);
    const results = published.map((d) => ({ platform: d.platform, externalId: d.externalPostId!, publishedAt: d.publishedAt, ...readFrom(d.platform, sources, d.externalPostId!, d.accountId), ...destinationLine({ ...d, externalPostId: d.externalPostId! }, sources, now) }));
    const measured = results.filter((r) => r.measured);
    const best = measured.filter((r) => r.multiplier != null).sort((a, b) => (b.multiplier ?? 0) - (a.multiplier ?? 0))[0] ?? measured[0] ?? results[0] ?? null;
    const publishedAt = published.map((d) => d.publishedAt).filter((x): x is string => Boolean(x)).sort()[0] ?? (post.status === "published" ? post.updated_at : null);
    // Loaded with select("*"): review_status and ready_at are there when their columns exist.
    const marks = post as ScheduledPost & { review_status?: "waiting" | "approved" | "rejected" | null; ready_at?: string | null };
    return { ...base, state, postId: post.id, scheduledAt: post.scheduled_at, publishedAt, permalink: published.find((d) => d.permalink)?.permalink ?? post.permalink, results, result: best, hasMedia: Boolean(post.media_path || post.media_url), review: marks.review_status ?? null, readyAt: marks.ready_at ?? null };
  });

  // Posted outside SOCIA counts as posted, not as on the Calendar.
  const onCalendar = items.filter((i) => i.state !== "unscheduled" && !i.manual).length;
  const publishedItems = items.filter((i) => i.state === "published");
  const measuredItems = publishedItems.filter((i) => i.result?.measured);
  const best = measuredItems.filter((i) => i.result?.multiplier != null).sort((a, b) => (b.result!.multiplier ?? 0) - (a.result!.multiplier ?? 0))[0] ?? null;
  const skipped = items.filter((i) => i.state === "unscheduled").map((i) => i.day);
  const total = items.length;

  let line: string | null = null;
  if (total && (onCalendar || publishedItems.length)) {
    const parts = [`${publishedItems.length} of ${total} posted`];
    if (best?.result?.multiplier != null) parts.push(`best: ${best.day} at ${best.result.short.replace(" your median", "")} your median`);
    else if (publishedItems.length && !measuredItems.length) parts.push("results still arriving");
    if (skipped.length && skipped.length < total) parts.push(`${skipped.length} skipped`);
    line = parts.join(" · ");
  }

  return { planId: plan.id, createdAt: plan.created_at, items, summary: { total, onCalendar, published: publishedItems.length, measured: measuredItems.length, skipped, best, line } };
}

/** The compact shape sent with the plans list (history) and the dashboard. */
export type PlanOutcomeSummary = PlanOutcome["summary"] & { planId: string };
export const summaryOf = (o: PlanOutcome): PlanOutcomeSummary => ({ planId: o.planId, ...o.summary });
