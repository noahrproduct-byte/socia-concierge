// The Planner and the Calendar in step, as pure rules (no database, no network):
//  - which "Already posted" marks are new in a save, and whether one must be refused because SOCIA is still set to
//    publish that video (never cancelled, changed or published from here);
//  - what the Calendar shows for videos posted outside SOCIA, without a second entry for one it already holds;
//  - the one link record per planned video (idea, brief, project, post) the learning and analytics code reads.
// app/api/plans/route.ts and app/(app)/plan/calendar/page.tsx use these; lib/planCalendar.test.ts holds the
// "never publish, never duplicate, never cancel" tests.

import type { Deliverable } from "./schema";
import type { ScheduledPost } from "./scheduling";
import { postForItem, publishedDestinations, stateOf, type DestinationLite } from "./planOutcomes";
import { weekMade } from "./planWeek";
import { cleanPosted, plannedDateOf, PLATFORM_WORD, postKey, type PlanPosted, type PostPlatform } from "./planPosted";
import { planStatus, type PlanStatus } from "./planStage";

type PlanItem = Deliverable["weeklyPlan"][number];
type Item = Pick<PlanItem, "day" | "title" | "hook" | "concept"> & Partial<PlanItem>;
type Row = Pick<ScheduledPost, "id" | "plan_id" | "plan_day" | "status" | "created_at"> & Partial<ScheduledPost>;

/** A Calendar entry that still counts for a planned video: a cancelled one is history, not the video's place. */
const liveRows = <R extends Row>(rows: R[]) => rows.filter((r) => r.status !== "cancelled");

/** The Calendar entry of one planned video in one plan (the newest decision wins), or null. */
export function calendarEntry<R extends Row>(planId: string, item: { day: string }, rows: R[]): R | null {
  return postForItem(item, liveRows(rows).filter((r) => r.plan_id === planId) as unknown as ScheduledPost[]) as unknown as R | null;
}

/**
 * The state of a Calendar entry, read the way the Planner and Dashboard read it (lib/planOutcomes.ts stateOf): from
 * its destinations when it has them, so a post that went out on one platform and failed on another counts as out.
 */
export function entryState(r: Row | null, dests: DestinationLite[] = []): string | null {
  return r ? stateOf(r as ScheduledPost, dests.filter((d) => d.postId === r.id)) : null;
}

/** The status of a planned video from its plan and the Calendar: the same planStatus + stateOf the Planner and Dashboard use. */
export function itemStatus(planId: string, item: Item, rows: Row[], dests: DestinationLite[] = []): PlanStatus {
  return planStatus(item, entryState(calendarEntry(planId, item, rows), dests));
}

const markKey = (m: PlanPosted) => `${m.at}|${m.mediaId ?? ""}|${m.url ?? ""}`;

/** The items of a save whose "Already posted" mark the stored plan doesn't already hold. */
export function newMarks<T extends { posted?: PlanPosted }>(incoming: T[], stored: { posted?: PlanPosted }[]): T[] {
  const had = new Set(stored.flatMap((s) => (s.posted ? [markKey(s.posted)] : [])));
  return incoming.filter((it) => it.posted && !had.has(markKey(it.posted)));
}

/**
 * The first newly marked video SOCIA is still set to publish (scheduled or publishing), or null. Such a mark is
 * refused, not resolved: the Calendar entry is never cancelled, moved or published from the Planner.
 */
export function postedConflict<T extends { day: string }>(planId: string, newlyPosted: T[], rows: Row[]): T | null {
  const live = rows.filter((r) => r.status === "scheduled" || r.status === "publishing");
  return newlyPosted.find((it) => calendarEntry(planId, it, live)) ?? null;
}

export type OutsideEntry = { key: string; at: string; title: string; url: string | null; platform: string | null; verified: boolean };

/**
 * What the Calendar shows for videos marked posted outside SOCIA. A Calendar draft (or failed entry) for one is only
 * labelled (`labelled`, its id); one SOCIA scheduled or published already shows as itself; only a video with no
 * Calendar entry gets a read-only card. Nothing here creates, changes or removes a Calendar entry.
 */
export function outsideEntries(plans: { id: string; created_at: string; data: { weeklyPlan?: Item[]; weekOf?: string } | null }[], rows: Row[], dests: DestinationLite[] = []): { outside: OutsideEntry[]; labelled: Set<string> } {
  const outside: OutsideEntry[] = [];
  const labelled = new Set<string>();
  const seen = new Set<string>();
  for (const pl of plans) {
    for (const it of pl.data?.weeklyPlan ?? []) {
      const mark = cleanPosted(it.posted);
      if (!mark) continue;
      const cal = calendarEntry(pl.id, it, rows);
      const state = entryState(cal, dests);
      if (cal && (state === "draft" || state === "failed")) { labelled.add(cal.id); continue; }
      if (cal) continue;
      // One linked post shows once, however many planned videos point at it.
      if (mark.mediaId) {
        const k = postKey({ platform: mark.platform, mediaId: mark.mediaId });
        if (seen.has(k)) continue;
        seen.add(k);
      }
      // The platform's date when there is one; a mark with no date sits on its planned day, not the day it was marked.
      const planned = plannedDateOf(weekMade(pl), it.day);
      outside.push({
        key: `${pl.id}:${it.id ?? it.day}`,
        at: mark.publishedAt ?? (planned && planned.getTime() <= Date.parse(mark.at) ? planned.toISOString() : mark.at),
        title: it.title ?? it.hook ?? it.concept,
        url: mark.url ?? null,
        platform: mark.platform ? PLATFORM_WORD[mark.platform] : null,
        verified: mark.source === "platform",
      });
    }
  }
  return { outside, labelled };
}

/**
 * The link record of one planned video, for learning and analytics: which idea and brief it came from, the video
 * project it was made in, and the post it became. `post.verified` is true only when the platform (SOCIA's own
 * publish, or a post picked from the brand's own list) confirms it; a video the person reported with no post has no
 * result to learn from.
 */
export type PlanLink = {
  planId: string;
  itemId: string | null;
  day: string;
  title: string;
  /** The brief the video was made from: the plan item's hook, concept and direction. */
  brief: { hook: string; concept: string; direction: string | null };
  status: PlanStatus;
  /** The video project: the cut Build My Video made, else the Guided Creation footage project, else Autopilot's draft. */
  project: { id: string; by: "person" | "autopilot" } | null;
  calendarPostId: string | null;
  /** The posts it became: one per platform SOCIA published it on, or the person's own mark. Empty when not posted. */
  posts: { platform: PostPlatform | null; mediaId: string | null; url: string | null; publishedAt: string | null; via: "socia" | "linked" | "reported"; verified: boolean; /** Deleted from the platform through SOCIA: its last result is frozen. */ deletedAt?: string | null }[];
};

export function planLinks(plans: { id: string; data: { weeklyPlan?: Item[] } | null }[], rows: Row[], dests: DestinationLite[] = []): PlanLink[] {
  return plans.flatMap((pl) => (pl.data?.weeklyPlan ?? []).map((it): PlanLink => {
    const cal = calendarEntry(pl.id, it, rows);
    const state = entryState(cal, dests);
    const mark = cleanPosted(it.posted);
    const project = it.built?.project ? { id: it.built.project, by: "person" as const } : it.footage ? { id: it.footage, by: "person" as const } : it.autopilot?.project ? { id: it.autopilot.project, by: "autopilot" as const } : null;
    // SOCIA's own publications, per platform (a legacy Instagram-only row counts as one).
    const out = cal && state === "published" ? publishedDestinations(cal as ScheduledPost, dests.filter((d) => d.postId === cal.id)) : [];
    const posts: PlanLink["posts"] = out.length
      ? out.map((d) => ({ platform: d.platform as PostPlatform, mediaId: d.externalPostId, url: d.permalink, publishedAt: d.publishedAt, via: "socia" as const, verified: true, deletedAt: d.deletedAt ?? null }))
      : mark
        ? [{ platform: mark.platform ?? null, mediaId: mark.mediaId ?? null, url: mark.url ?? null, publishedAt: mark.publishedAt ?? null, via: mark.source === "platform" ? "linked" as const : "reported" as const, verified: mark.source === "platform" }]
        : [];
    return {
      planId: pl.id,
      itemId: it.id ?? null,
      day: it.day,
      title: it.title ?? it.hook ?? it.concept,
      brief: { hook: it.hook, concept: it.concept, direction: it.direction ?? null },
      status: planStatus(it, state),
      project,
      calendarPostId: cal?.id ?? null,
      posts,
    };
  }));
}
