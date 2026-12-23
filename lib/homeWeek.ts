/**
 * Home's This week, beyond the plan's own posts: the Calendar's posts and what went out on Instagram, each real post
 * shown once, and what the Calendar sends out next. Pure; lib/dashboardLoad.ts runs it on the server.
 *
 * A post can be linked to its plan post in four ways, and each one keeps it off the week as a separate post:
 *  1. the plan post's own Calendar entry and the post the editor saved its video as (ContentItem.postIds,
 *     lib/todayContent.ts statusFactsFor);
 *  2. a Calendar post published to Instagram carries the platform's post id (scheduled_posts.published_media_id);
 *  3. the person's "Already posted" mark carries the platform's post id when it was picked from the account
 *     (lib/planPosted.ts mediaId);
 *  4. an "Already posted" mark without an id (a pasted link, or none) on an Instagram plan post stands for one
 *     Instagram post on the day it went out (the mark's publishedAt), else its plan day.
 * A Calendar post that carries an Instagram id went out on Instagram, whatever its own status says: a post that went
 * out on Instagram and failed on another platform is "failed" as a whole (lib/publishing/status.ts).
 * A skipped plan post keeps only its drafts: a Calendar post of it that is scheduled or went out anyway is shown.
 */
import type { ContentItem } from "./todayContent";

export type WeekCalRow = { id: string; at: string; status: string; title: string; mediaId: string | null };
export type WeekTimed = { id: string; t: string; format: string };
/** "stuck": still marked publishing more than six hours after its time, so it is neither going out now nor out. */
export type WeekExtraStatus = "posted" | "scheduled" | "publishing" | "stuck" | "draft" | "failed";
export type WeekExtra = { key: string; date: string; title: string; status: WeekExtraStatus; href: string };
export type HomeWeek = {
  /** Posts this week that no plan post stands for, by day. */
  extras: WeekExtra[];
  /** The Calendar's next scheduled post in the coming three days (drafts never go out), or null. */
  soon: { at: string; title: string } | null;
};
export type WeekChip = Pick<ContentItem, "status" | "date" | "postIds" | "posted" | "platform">;

const DAY = 86_400_000;
const CAL_STATUS: Record<string, WeekExtraStatus | undefined> = { published: "posted", scheduled: "scheduled", publishing: "publishing", draft: "draft", failed: "failed" };

/** The YYYY-MM-DD a moment falls on in a time zone. */
export function dayIn(at: string, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(at));
  } catch {
    return at.slice(0, 10);
  }
}
/** How long a post can sit in "publishing" and still be going out now; older is stuck, not going out. */
const PUBLISHING_FRESH = 6 * 3_600_000;
/** Calendar posts going out in the coming three days, soonest first: scheduled ones, and any going out right now
 *  (a post turns "publishing" once its time has come). Drafts never go out, and a post already on Instagram (it has
 *  an Instagram id) is out, not going out. */
export function goingOutSoon<T extends { at: string; status: string; mediaId?: string | null }>(calendar: T[], now: Date): T[] {
  const t = now.getTime();
  return calendar
    .filter((r) => {
      if (r.mediaId) return false;
      const at = Date.parse(r.at);
      if (r.status === "publishing") return at >= t - PUBLISHING_FRESH && at - t < 3 * DAY;
      return r.status === "scheduled" && at >= t && at - t < 3 * DAY;
    })
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);

export function homeWeek(input: {
  weekStart: string | null;
  timeZone: string;
  now: Date;
  chips: WeekChip[];
  /** Every Calendar post read for Home (not cancelled), not cut to a few. */
  calendar: WeekCalRow[];
  /** Instagram's own list of posts (DashboardData.timed). */
  timed: WeekTimed[];
}): HomeWeek {
  const { weekStart, timeZone, now, chips, calendar, timed } = input;
  const live = calendar.filter((r) => r.status !== "cancelled");
  const soonRow = goingOutSoon(live, now)[0];
  const soon = soonRow ? { at: soonRow.at, title: soonRow.title } : null;
  if (!weekStart) return { extras: [], soon };

  const end = addDays(weekStart, 7);
  const inWeek = (date: string) => date >= weekStart && date < end;
  const byId = new Map(live.map((r) => [r.id, r]));
  const covered = new Set<string>();
  const hiddenMedia = new Set<string>();
  const unmatchedDays: string[] = [];

  for (const chip of chips) {
    const rows = (chip.postIds ?? []).map((id) => byId.get(id)).filter((r): r is WeekCalRow => Boolean(r));
    if (chip.status === "skipped") {
      // A failed post with an Instagram id went out there, so it is not covered (it shows below as posted).
      for (const r of rows) if (r.status === "draft" || (r.status === "failed" && !r.mediaId)) covered.add(r.id);
      continue;
    }
    for (const r of rows) {
      covered.add(r.id);
      if (r.mediaId) hiddenMedia.add(r.mediaId);
    }
    if (chip.status !== "published" || !chip.posted) continue;
    if (chip.posted.mediaId) hiddenMedia.add(chip.posted.mediaId);
    else if (!rows.some((r) => r.mediaId || r.status === "published") && (chip.posted.platform ?? chip.platform ?? "").toLowerCase().includes("instagram")) {
      unmatchedDays.push(chip.posted.at ? dayIn(chip.posted.at, timeZone) : chip.date);
    }
  }

  const extras: WeekExtra[] = [];
  const posted = timed
    .map((p) => ({ p, date: dayIn(p.t, timeZone) }))
    .filter(({ p, date }) => inWeek(date) && !hiddenMedia.has(p.id))
    .sort((a, b) => Date.parse(a.p.t) - Date.parse(b.p.t));
  for (const day of unmatchedDays) {
    const k = posted.findIndex((x) => x.date === day);
    if (k >= 0) posted.splice(k, 1);
  }
  for (const { p, date } of posted) extras.push({ key: `p:${p.id}`, date, title: p.format || "Post", status: "posted", href: "/analytics#content" });

  const timedIds = new Set(timed.map((p) => p.id));
  for (const r of live) {
    // A post with an Instagram id went out on Instagram even when another platform failed (lib/planOutcomes.ts reads
    // a partly published post as out), so it is never shown as "Didn't go out".
    const raw = r.mediaId ? "posted" : CAL_STATUS[r.status];
    // Past six hours a "publishing" post is stuck: never "Going out now" (the same limit goingOutSoon uses).
    const status = raw === "publishing" && Date.parse(r.at) < now.getTime() - PUBLISHING_FRESH ? "stuck" : raw;
    const date = dayIn(r.at, timeZone);
    if (!status || covered.has(r.id) || !inWeek(date)) continue;
    // Instagram's own list already has it (even when another platform failed); a post that went out anywhere else
    // (no Instagram id) shows from here.
    if (r.mediaId && timedIds.has(r.mediaId)) continue;
    extras.push({ key: `c:${r.id}`, date, title: r.title, status, href: "/plan/calendar" });
  }
  return { extras, soon };
}
