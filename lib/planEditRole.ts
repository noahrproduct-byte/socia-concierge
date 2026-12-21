// Who may change what in a saved Content Plan (Noah, 2026-12-20, decision D5 of docs/plans/today-content-2026-12-20.md):
// plan edits follow the same rule as the rest of SOCIA (lib/context.ts). The owner and Admins change the plan itself:
// its posts, ideas, days, decisions ("Skip", "On the Calendar") and "Already posted" marks. A Member makes drafts,
// so on the plan they do the making: footage for each shot (Guided Creation takes), the shots' "filmed" ticks, the
// post's footage and video project, and the "filmed" / "edited" marks. Anything else in a Member's save is refused,
// never silently dropped, so their screen never shows a change that wasn't kept. Pure.
import { sanitizePlanItems } from "./planItems";

/** Item fields a Member's save may change. */
const MEMBER_ITEM_FIELDS = new Set(["footage", "built", "made", "id"]);
/** Shot fields a Member's save may change: the footage, the filmed tick, and the storyboard drawing the server keeps. */
const MEMBER_BEAT_FIELDS = new Set(["takes", "filmed", "frame", "frameJob"]);
/** Kept or written by the server, never by a save: Autopilot's draft link, the Studio production guide. */
const SERVER_FIELDS = new Set(["autopilot", "guide"]);

/** A key-order-free copy of a value, for comparing. */
function stable(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(stable);
  if (v && typeof v === "object") return Object.fromEntries(Object.keys(v).sort().flatMap((k) => ((v as Record<string, unknown>)[k] === undefined ? [] : [[k, stable((v as Record<string, unknown>)[k])]])));
  return v;
}

/** The part of a post only the owner and Admins may change. */
function planPart(item: Record<string, unknown>): string {
  const rest = Object.fromEntries(Object.entries(item).filter(([k]) => !MEMBER_ITEM_FIELDS.has(k) && !SERVER_FIELDS.has(k)));
  if (Array.isArray(item.beats)) rest.beats = (item.beats as Record<string, unknown>[]).map((b) => Object.fromEntries(Object.entries(b).filter(([k]) => !MEMBER_BEAT_FIELDS.has(k))));
  return JSON.stringify(stable(rest));
}

export const MEMBER_PLAN_REFUSAL = "Only the workspace owner or an admin can change the plan. You can still film, upload footage and make the videos for its posts.";

/**
 * Whether a Member's save changes more than the making of the plan's posts. Both sides are cleaned the same way
 * (lib/planItems.ts), so only a real change counts. Posts are compared in order: adding, removing or reordering a post
 * is a plan change. Returns the refusal sentence, or null when the save may go ahead.
 */
export function memberPlanChange(incoming: unknown[], stored: unknown[]): string | null {
  const a = sanitizePlanItems(incoming) as unknown as Record<string, unknown>[];
  const b = sanitizePlanItems(stored) as unknown as Record<string, unknown>[];
  if (a.length !== b.length) return MEMBER_PLAN_REFUSAL;
  for (let k = 0; k < a.length; k++) {
    // A post the stored plan holds by id must stay that post.
    if (a[k].id && b[k].id && a[k].id !== b[k].id) return MEMBER_PLAN_REFUSAL;
    if (planPart(a[k]) !== planPart(b[k])) return MEMBER_PLAN_REFUSAL;
  }
  return null;
}
