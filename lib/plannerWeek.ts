// The Planner's week as a list (docs/plans/planner-redesign.md phase 1): one row per planned post, in the same status
// words as Home (lib/contentStatus.ts), and four counts for the top of the week. The facts come from the same server
// read as Home (lib/todayContent.ts statusFactsFor, through GET /api/plans/[id]/outcomes). Pure.
import { contentStatus, STATUS_LABEL, type ContentStatus, type StatusFacts, type StatusPost, type StatusResult } from "./contentStatus";
import type { PlanItem } from "./planItems";
import type { ItemOutcome } from "./planOutcomes";

export type WeekRow = {
  index: number;
  title: string;
  day: string;
  status: ContentStatus;
  label: string;
  /** "2 of 5 shots filmed"; null when the post has no shot list or nothing is filmed by the person. */
  shots: string | null;
  result: StatusResult;
};

export type WeekCounts = { planned: number; needsFootage: number; inProgress: number; done: number };

/** The Calendar post as lib/contentStatus.ts reads it, from the Planner's outcome read: only where the shared facts
 *  are missing (a plan not saved yet has no Calendar posts at all). */
export function postOf(o: ItemOutcome | null | undefined): StatusPost | null {
  if (!o || o.state === "unscheduled" || o.manual) return null;
  return { state: o.state, hasMedia: Boolean(o.hasMedia), scheduledAt: o.scheduledAt, review: o.review ?? null, readyAt: o.readyAt ?? null };
}

export function weekRows(items: PlanItem[], order: number[], factsOf: (i: number) => StatusFacts): WeekRow[] {
  return order.map((index) => {
    const it = items[index];
    const result = contentStatus(it, factsOf(index));
    // Filming progress only while footage is the job: a shot counts once it has its footage or was marked filmed;
    // a skipped shot was not filmed.
    const beats = it.beats ?? [];
    const filmedShots = beats.filter((b) => b.filmed || b.takes?.chosen).length;
    const filmed = result.kind === "film" && beats.length > 0 && result.status === "needs_footage";
    return {
      index,
      title: it.title || it.hook || it.concept,
      day: it.day,
      status: result.status,
      label: STATUS_LABEL[result.status],
      shots: filmed ? `${filmedShots} of ${beats.length} shot${beats.length === 1 ? "" : "s"} filmed` : null,
      result,
    };
  });
}

export function weekCounts(rows: WeekRow[]): WeekCounts {
  const live = rows.filter((r) => r.status !== "skipped");
  return {
    planned: live.length,
    needsFootage: live.filter((r) => r.status === "needs_footage").length,
    // Being made or waiting for approval: not a post nobody has started, and not one that didn't go out.
    inProgress: live.filter((r) => r.status === "in_creation" || r.status === "ready_for_approval").length,
    done: live.filter((r) => r.status === "scheduled" || r.status === "published").length,
  };
}

/** Most urgent first: a post that didn't go out, then waiting for approval, then needing footage, in week order. */
const URGENCY: ContentStatus[] = ["failed", "ready_for_approval", "in_creation", "needs_footage", "ready_to_create"];
export function mostUrgent(rows: WeekRow[]): WeekRow | null {
  for (const s of URGENCY) {
    const r = rows.find((x) => x.status === s);
    if (r) return r;
  }
  return null;
}
