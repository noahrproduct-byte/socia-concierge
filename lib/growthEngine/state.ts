// Growth engine, stage 1 (docs/plans/growth-engine-2026-12-18.md): whether the account is growing, read from its own
// posts against its own earlier posts, by the numbers that fit the brand's goal. Every line is arithmetic over numbers
// a platform reported. Posts are compared at the same age where SOCIA kept a Reel's daily numbers (lib/reelHistory.ts);
// with running totals only, an older post has had longer to collect views, so a fall is never called one. Pure.
import { GOAL_PLATFORM_NAME, type GoalPlatform, type MainGoalId } from "../growth";
import type { FbPost } from "../facebookSync";
import type { IgMediaItem } from "../instagramSync";
import { SETTLE_HOURS, median } from "../metrics";
import type { TtVideo } from "../tiktokAuth";
import type { YtVideo } from "../youtube";

const DAY = 86_400_000;
/** Days each of the two compared periods covers. */
export const PERIOD_DAYS = 28;
/** Posts each period needs before the two are compared. */
export const MIN_POSTS = 5;
/** A typical number below this is too small for a rise or fall to mean anything (2 shares to 3 is noise). */
export const MIN_TYPICAL = 5;
/** The same lines an experiment is judged by (lib/experiments.ts): the size of the move, and two posts in three agreeing. */
export const UP_AT = 1.2;
export const DOWN_AT = 0.8;
/** Reels are compared a week after posting, from the day's reading nearest to it. */
export const AGE_DAYS = 7;
const AGE_FROM = 6, AGE_TO = 8.5;

export type NumberId = "views" | "reach" | "shares" | "saves" | "comments" | "interactions";
export const NUMBER_NAME: Record<NumberId, string> = { views: "views", reach: "reach", shares: "shares", saves: "saves", comments: "comments", interactions: "interactions" };

/** One post's numbers as its platform reported them; null is "not reported", never zero. */
export type PostNumbers = { platform: GoalPlatform; id: string; at: string | null; reel: boolean; numbers: Partial<Record<NumberId, number | null>> };
/** One day's reading of a Reel (table reel_history). */
export type ReelReading = { media_id: string; posted_at: string; retrieved_at: string; views: number | null; reach: number | null; comments: number | null; saved: number | null; shares: number | null };

/** What to watch for each main goal, and what no platform tells SOCIA about it. */
export const GOAL_WATCH: Record<MainGoalId, { watch: NumberId[]; limit: string | null }> = {
  views: { watch: ["views", "reach"], limit: null },
  followers: { watch: ["views", "shares"], limit: "Instagram doesn't say which Reel brought a follower, so SOCIA watches views and shares beside your follower count." },
  local_customers: { watch: ["views", "shares", "saves", "comments"], limit: "SOCIA can't see who visited or got in touch because of a post. Shares, saves and comments stand in for interest." },
  bookings_orders: { watch: ["views", "shares", "saves", "comments"], limit: "SOCIA can't see bookings or sales. Shares, saves and comments stand in for interest." },
  engagement: { watch: ["comments", "shares", "saves", "interactions"], limit: null },
};

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);

/** Every connected account's posts with their numbers. Collab posts are another account's, and Trial Reels were shown to a different audience: neither is part of the usual. */
export function postNumbers(src: { ig?: IgMediaItem[] | null; fb?: FbPost[] | null; yt?: YtVideo[] | null; tt?: TtVideo[] | null }, trials: ReadonlySet<string> = new Set()): PostNumbers[] {
  const out: PostNumbers[] = [];
  for (const m of src.ig ?? []) {
    if (!m.id || m.collab_owner || trials.has(m.id)) continue;
    out.push({
      platform: "instagram", id: m.id, at: m.timestamp ?? null, reel: m.media_product_type === "REELS" || m.media_type === "VIDEO",
      numbers: { views: num(m.insights?.views), reach: num(m.insights?.reach), shares: num(m.insights?.shares), saves: num(m.insights?.saved), comments: num(m.comments_count), interactions: num(m.insights?.total_interactions) },
    });
  }
  for (const p of src.fb ?? []) {
    if (!p.id) continue;
    const parts = [num(p.reactions), num(p.comments), num(p.shares)];
    out.push({ platform: "facebook", id: p.id, at: p.created_time ?? null, reel: false, numbers: { comments: parts[1], shares: parts[2], interactions: parts.every((x) => x == null) ? null : parts.reduce<number>((a, x) => a + (x ?? 0), 0) } });
  }
  for (const v of src.yt ?? []) out.push({ platform: "youtube", id: v.videoId, at: v.publishedAt, reel: false, numbers: { views: num(v.views), comments: num(v.comments) } });
  for (const v of src.tt ?? []) out.push({ platform: "tiktok", id: v.id, at: v.createdAt, reel: false, numbers: { views: num(v.views), comments: num(v.comments), shares: num(v.shares) } });
  return out;
}

/** Each Reel's numbers about a week after it went out, from the reading nearest to that age. */
export function atOneWeek(readings: ReelReading[]): Map<string, PostNumbers> {
  const best = new Map<string, { off: number; r: ReelReading }>();
  for (const r of readings) {
    const age = (Date.parse(r.retrieved_at) - Date.parse(r.posted_at)) / DAY;
    if (!(age >= AGE_FROM && age <= AGE_TO)) continue;
    const off = Math.abs(age - AGE_DAYS), had = best.get(r.media_id);
    if (!had || off < had.off) best.set(r.media_id, { off, r });
  }
  return new Map([...best].map(([id, { r }]) => [id, { platform: "instagram" as const, id, at: r.posted_at, reel: true, numbers: { views: num(r.views), reach: num(r.reach), shares: num(r.shares), saves: num(r.saved), comments: num(r.comments) } }]));
}

export type Direction = "up" | "down" | "steady" | "unclear";
export type Trend = {
  platform: GoalPlatform; number: NumberId;
  /** same_age: each Reel a week after posting. total: each post's number as it stands today. */
  basis: "same_age" | "total";
  recent: number; before: number; recentPosts: number; beforePosts: number;
  direction: Direction; line: string;
};

function compare(posts: PostNumbers[], number: NumberId, basis: Trend["basis"], now: Date): Trend | null {
  // The newest posts wait until their number has settled, or until they are old enough to have a one-week reading.
  const skip = basis === "same_age" ? AGE_TO * DAY : SETTLE_HOURS * 3_600_000;
  const recent: number[] = [], before: number[] = [];
  for (const p of posts) {
    const v = p.numbers[number], age = p.at ? now.getTime() - Date.parse(p.at) - skip : NaN;
    if (v == null || Number.isNaN(age) || age < 0) continue;
    if (age < PERIOD_DAYS * DAY) recent.push(v); else if (age < 2 * PERIOD_DAYS * DAY) before.push(v);
  }
  if (recent.length < MIN_POSTS || before.length < MIN_POSTS) return null;
  const a = median(recent)!, b = median(before)!;
  if (b < MIN_TYPICAL) return null;
  const most = (n: number) => n * 3 >= recent.length * 2;
  const up = a / b >= UP_AT && most(recent.filter((v) => v > b).length);
  const lower = a / b <= DOWN_AT && most(recent.filter((v) => v < b).length);
  // Between "steady" and a clear move: the typical number moved, but the posts disagree.
  const moved = a / b >= UP_AT || a / b <= DOWN_AT;
  const direction: Direction = up ? "up" : lower ? (basis === "same_age" ? "down" : "unclear") : moved ? "unclear" : "steady";
  const platform = posts[0].platform, f = (n: number) => Math.round(n).toLocaleString("en-US");
  const why = direction !== "unclear" ? "" : lower ? " The earlier posts have had longer to collect them, so this may not be a fall." : " The posts vary too much to call it.";
  const name = NUMBER_NAME[number], where = GOAL_PLATFORM_NAME[platform];
  const what = `${name[0].toUpperCase()}${name.slice(1)} on a typical ${where} ${basis === "same_age" ? "Reel, a week after posting" : "post"}`;
  return {
    platform, number, basis, recent: a, before: b, recentPosts: recent.length, beforePosts: before.length, direction,
    line: `${what}: ${f(a)} lately, ${f(b)} in the four weeks before that (${recent.length} and ${before.length} posts).${why}`,
  };
}

/** How far the two periods are from being comparable, for the platform closest to it. */
function gapFor(posts: PostNumbers[], now: Date): string {
  if (!posts.length) return "SOCIA hasn't read any posts yet, so there's nothing to compare.";
  const by = new Map<GoalPlatform, [number, number]>();
  for (const p of posts) {
    const age = p.at ? now.getTime() - Date.parse(p.at) - SETTLE_HOURS * 3_600_000 : NaN;
    if (Number.isNaN(age) || age < 0 || age >= 2 * PERIOD_DAYS * DAY) continue;
    const c = by.get(p.platform) ?? [0, 0];
    c[age < PERIOD_DAYS * DAY ? 0 : 1]++;
    by.set(p.platform, c);
  }
  const [platform, c] = [...by].sort((a, b) => Math.min(...b[1]) - Math.min(...a[1]) || b[1][0] - a[1][0])[0] ?? [];
  if (!platform || !c) return "Nothing was posted in the last eight weeks, so there's nothing to compare.";
  if (c[0] >= MIN_POSTS && c[1] >= MIN_POSTS) return `The numbers on ${GOAL_PLATFORM_NAME[platform]} are still too small to compare one month with another.`;
  return `SOCIA compares the last four weeks with the four before, from ${MIN_POSTS} posts in each. ${GOAL_PLATFORM_NAME[platform]} has ${c[0]} and ${c[1]}.`;
}

export type FollowerChange = { platform: GoalPlatform; from: number; to: number; since: string; days: number };
/** The follower count's move over the days SOCIA has a count for; null under a week of them. */
export function followerChange(platform: GoalPlatform, days: { day: string; followers: number | null }[]): FollowerChange | null {
  const known = days.filter((d): d is { day: string; followers: number } => d.followers != null).sort((a, b) => a.day.localeCompare(b.day));
  const first = known[0], last = known[known.length - 1];
  if (!first || !last) return null;
  const span = Math.round((Date.parse(last.day) - Date.parse(first.day)) / DAY);
  return span >= 7 ? { platform, from: first.followers, to: last.followers, since: first.day, days: span } : null;
}

export type GrowthState = { trends: Trend[]; followers: FollowerChange | null; limit: string | null; gap: string | null };

/** At most this many numbers per platform, the goal's own first. */
const PER_PLATFORM = 3;

export function growthState(input: { goal: MainGoalId | null; posts: PostNumbers[]; readings: ReelReading[]; followers: FollowerChange | null; now: Date;
  /** Days of analytics the plan includes: the two periods are only compared inside it. */
  historyDays: number }): GrowthState {
  const { watch, limit } = input.goal ? GOAL_WATCH[input.goal] : { watch: ["views", "shares", "saves"] as NumberId[], limit: null };
  if (input.historyDays < 2 * PERIOD_DAYS) {
    return { trends: [], followers: input.followers, limit, gap: `Comparing the last four weeks with the four before takes 56 days of analytics history. Your plan includes ${input.historyDays}.` };
  }
  const week = atOneWeek(input.readings), own = new Set(input.posts.map((p) => p.id));
  // Only readings of posts that are this account's own and not trials (postNumbers decides).
  const aged = [...week.values()].filter((p) => own.has(p.id));
  const trends: Trend[] = [];
  for (const platform of ["instagram", "youtube", "tiktok", "facebook"] as const) {
    const posts = input.posts.filter((p) => p.platform === platform);
    const numbers: NumberId[] = platform === "facebook" ? [...new Set<NumberId>(["interactions", ...watch])] : watch;
    const rows = numbers.flatMap((n) => {
      const t = (platform === "instagram" ? compare(aged, n, "same_age", input.now) : null) ?? compare(posts, n, "total", input.now);
      return t ? [t] : [];
    });
    trends.push(...rows.slice(0, PER_PLATFORM));
  }
  return { trends, followers: input.followers, limit, gap: trends.length ? null : gapFor(input.posts, input.now) };
}

export function followerLine(f: FollowerChange): string {
  const d = f.to - f.from, n = (x: number) => x.toLocaleString("en-US");
  const move = d === 0 ? "no change" : `${n(Math.abs(d))} ${d > 0 ? "more" : "fewer"}`;
  return `${GOAL_PLATFORM_NAME[f.platform]} followers: ${n(f.to)}, ${move} in ${f.days} days.`;
}
