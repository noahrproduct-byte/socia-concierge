// Where one planned post is, in the words a business owner reads on Today and in Upcoming (Noah, 2026-12-20,
// docs/plans/today-content-2026-12-20.md): Needs footage, Ready to create, In creation, Ready for approval, Scheduled,
// Published (plus Skipped, Didn't go out and Not out yet). And the one line that says what to do next.
//
// Read only from what is stored, never guessed: the plan post itself (its shots' footage, the person's marks, the
// video project made for it), its Calendar entry (state, video, review, approval) and the post the editor saved from
// that video project (studio_builds.post_id). So the status moves by itself when footage is uploaded, a video is made,
// approved, scheduled or published. It extends lib/planStage.ts planStatus (which the Planner's own chip still uses)
// and replaces nothing. Pure and browser-safe.
import type { PlanMade } from "./schema";
import { canBuild, progressOf, type ShotTakes } from "./guidedCreation";
import type { ItemState } from "./planOutcomes";
import { formatClock, zonedParts } from "./publishing/timing";

export type ContentStatus =
  | "needs_footage"
  | "ready_to_create"
  | "in_creation"
  | "ready_for_approval"
  | "scheduled"
  | "published"
  | "skipped"
  | "failed"
  | "stuck";

/** The word on the chip. */
export const STATUS_LABEL: Record<ContentStatus, string> = {
  needs_footage: "Needs footage",
  ready_to_create: "Ready to create",
  in_creation: "In creation",
  ready_for_approval: "Ready for approval",
  scheduled: "Scheduled",
  published: "Published",
  skipped: "Skipped",
  failed: "Didn't go out",
  stuck: "Not out yet",
};

/** How the post gets made: filmed by the person, animated by SOCIA, or made by the person's own Claude. */
export type ContentKind = "film" | "animated" | "claude";

/** The plan post fields the status reads (lib/schema.ts weeklyPlan item). */
export type StatusItem = {
  format?: string | null;
  animated?: boolean | null;
  maker?: "you" | "claude" | null;
  made?: PlanMade | null;
  posted?: unknown;
  decision?: { status?: string } | null;
  footage?: string | null;
  built?: { project: string } | null;
  autopilot?: { project: string } | null;
  beats?: { takes?: ShotTakes | null }[] | null;
};

/** A post on the Calendar, as far as the status needs it. */
export type StatusPost = {
  state: ItemState;
  /** It holds its video or photos. */
  hasMedia: boolean;
  scheduledAt: string | null;
  /** Your-Claude review (scheduled_posts.review_status). */
  review?: "waiting" | "approved" | "rejected" | null;
  /** The team approval (post_approvals), when one is open or was sent back. */
  approval?: "pending" | "changes_requested" | null;
  /** A team member marked it ready for review (scheduled_posts.ready_at). */
  readyAt?: string | null;
  /** Its Instagram id (scheduled_posts.published_media_id): set once it went out on Instagram, even while another
   *  platform is still sending or failed. Such a post is out (lib/homeWeek.ts reads it the same way). */
  mediaId?: string | null;
};

export type StatusFacts = {
  /** The post's Calendar entry (plan_id + plan_day, lib/planCalendar.ts calendarEntry), or null. */
  calendar?: StatusPost | null;
  /** The post the editor saved the video project made for it as (studio_builds.post_id of item.built.project or
   *  item.autopilot.project): those drafts carry no plan link of their own. */
  buildPost?: StatusPost | null;
};

export type StatusResult = {
  status: ContentStatus;
  kind: ContentKind;
  /** Shots with footage (a chosen take, or skipped) out of all shots; null when the post has no shot list. */
  shots: { ready: number; total: number } | null;
  /** The Calendar post the status was read from, when there is one. */
  post: StatusPost | null;
  /** Why, in a word, for the line: the video was sent back for changes, is open in the editor, or was marked by hand. */
  why?: "changes" | "in_editor" | "marked_filmed" | "marked_edited";
};

const LIVE: ItemState[] = ["scheduled", "publishing"];

/** How long a post can sit in "publishing" after its time and still be going out; older is stuck, neither going out
 *  nor out. One limit for every surface (Home's week, the next-post line, the plan post's own status). */
export const PUBLISHING_FRESH = 6 * 3_600_000;
export const isStuckPublishing = (state: string, at: string | null | undefined, now: Date): boolean =>
  state === "publishing" && Boolean(at) && Date.parse(at as string) < now.getTime() - PUBLISHING_FRESH;

export function kindOf(item: Pick<StatusItem, "animated" | "maker">): ContentKind {
  if (item.maker === "claude") return "claude";
  return item.animated ? "animated" : "film";
}

/** A photo post (carousel, single image): its shots are photos, not clips. */
export const isPhotoPost = (format: string | null | undefined): boolean => /carousel|photo|image|static|single post/i.test(format ?? "");

/** The furthest along of the Calendar entry and the editor's saved post: published beats scheduled beats a draft. */
function furthest(a: StatusPost | null | undefined, b: StatusPost | null | undefined): StatusPost | null {
  const rank = (p: StatusPost | null | undefined) =>
    !p ? -1 : p.state === "published" || p.mediaId ? 5 : LIVE.includes(p.state) ? 4 : p.state === "failed" ? 3 : p.hasMedia ? 2 : 1;
  return rank(b) > rank(a) ? b ?? null : a ?? null;
}

/** `now`: when given, a Calendar post stuck in publishing (lib/contentStatus.ts PUBLISHING_FRESH) reads "stuck",
 *  not "scheduled". Without it, publishing reads scheduled as before. */
export function contentStatus(item: StatusItem, facts: StatusFacts = {}, now?: Date): StatusResult {
  const kind = kindOf(item);
  const beats = item.beats ?? [];
  const shots = beats.length ? progressOf(beats) : null;
  const shotsOut = shots ? { ready: shots.done, total: shots.total } : null;
  const post = furthest(facts.calendar, facts.buildPost);
  const out = (status: ContentStatus, why?: StatusResult["why"]): StatusResult => ({ status, kind, shots: shotsOut, post, ...(why ? { why } : {}) });

  if (item.decision?.status === "rejected") return out("skipped");
  if (item.posted || post?.state === "published" || post?.mediaId) return out("published");
  if (post && now && isStuckPublishing(post.state, post.scheduledAt, now)) return out("stuck");
  if (post && LIVE.includes(post.state)) return out("scheduled");
  if (post?.state === "failed") return out("failed");

  // A made video waiting for someone: its draft holds the video. Sent back for changes, it is in creation again.
  if (post?.hasMedia) {
    if (post.review === "rejected" || post.approval === "changes_requested") return out("in_creation", "changes");
    return out("ready_for_approval");
  }
  if (item.made?.step === "edited") return out("ready_for_approval", "marked_edited");

  // A video is being made: a cut is open in the editor (Build My Video, or Autopilot's draft).
  if (item.built?.project || item.autopilot?.project) return out("in_creation", "in_editor");

  // Nothing to film: SOCIA animates it, or the person's Claude makes it.
  if (kind !== "film") return out("ready_to_create");

  if (item.made?.step === "filmed") return out("ready_to_create", "marked_filmed");
  if (beats.length && canBuild(beats)) return out("ready_to_create");
  return out("needs_footage");
}

const DAY = 86_400_000;
const dayNum = (d: Date, tz: string) => {
  const p = zonedParts(d, tz);
  return Math.floor(Date.UTC(p.year, p.month - 1, p.day) / DAY);
};

/** "today at 6:00 PM", "tomorrow at 6:00 PM", "Friday at 6:00 PM", "Mon, Jan 4 at 6:00 PM". */
export function whenWords(iso: string, now: Date, tz: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const diff = dayNum(d, tz) - dayNum(now, tz);
  const clock = formatClock(iso, tz);
  if (diff === 0) return `today at ${clock}`;
  if (diff === 1) return `tomorrow at ${clock}`;
  if (diff > 1 && diff < 7) return `${d.toLocaleDateString("en-US", { weekday: "long", timeZone: tz })} at ${clock}`;
  return `${d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: tz })} at ${clock}`;
}

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/**
 * The one thing to do next, in the owner's words. `canApprove`: the viewer may approve and schedule (owner or
 * admin, lib/context.ts "publish"); a team member is told it is waiting instead.
 */
export function nextAction(r: StatusResult, opts: { now: Date; timeZone: string; canApprove: boolean; format?: string | null }): string {
  const noun = isPhotoPost(opts.format) ? "photo" : "clip";
  // Shots take video only until photo uploads land (plan phase 4): a photo post's photos go in when the post is built.
  if (noun === "photo" && r.kind === "film" && (r.status === "needs_footage" || r.status === "ready_to_create")) return "Take the photos for this post, then add them when you build the post.";
  switch (r.status) {
    case "needs_footage": {
      if (!r.shots) return `Film this ${noun === "photo" ? "post" : "video"}, then upload your ${noun === "photo" ? "photos" : "footage"}.`;
      const missing = r.shots.total - r.shots.ready;
      const what = noun === "photo" ? "post" : "video";
      if (r.shots.ready === 0) return missing === 1 ? `Upload your ${noun} to start creating this ${what}.` : `Upload your ${count(missing, noun)} to start creating this ${what}.`;
      return `Upload ${missing === 1 ? `1 more ${noun}` : `${missing} more ${noun}s`} to finish your footage.`;
    }
    case "ready_to_create":
      if (r.kind === "animated") return "Let SOCIA make this animated video.";
      if (r.kind === "claude") return "Your Claude makes this video. SOCIA shows it here when it's handed in.";
      return noun === "photo" ? "Your photos are ready. Let SOCIA create your post." : "Your footage is ready. Let SOCIA create your video.";
    case "in_creation":
      if (r.why === "changes") return "Changes were asked for. Update the video and send it again.";
      return "Your video is in the editor. Finish it and save it.";
    case "ready_for_approval":
      // Marked edited outside SOCIA: the post (or the Calendar's empty draft for the idea) doesn't hold the video yet.
      if (r.why === "marked_edited" && !r.post?.hasMedia) return "Your video is ready. Build the post and pick a day.";
      if (!opts.canApprove && (r.post?.approval === "pending" || r.post?.readyAt)) return "Your video is waiting for approval.";
      return "Your video is ready for approval.";
    case "scheduled":
      return r.post?.scheduledAt ? `Your post is scheduled for ${whenWords(r.post.scheduledAt, opts.now, opts.timeZone)}.` : "Your post is scheduled.";
    case "published":
      return "Your post is out.";
    case "failed":
      return "This post didn't go out. Open it to try again.";
    case "stuck":
      return "This post hasn't gone out yet. Check it on the Calendar.";
    case "skipped":
      return "You skipped this one.";
  }
}
