// The plan at a glance (docs/plans/plan-approval.md steps 1 and 2): what a weekly plan holds, where each piece stands,
// which need the person, and one line saying so in SOCIA's voice. Every word comes from stored state: a piece is
// "ready" only when it is approved or on the Calendar, never because nothing has gone wrong yet. Pure.
import type { PlanItem } from "./planItems";
import type { ItemState } from "./planOutcomes";

export type PieceKind = "filmed" | "animated" | "other";
export type PieceStatus =
  | "waiting" // not decided yet
  | "approved" // approved: a filmed day waits for its footage; an animated day for its video
  | "scheduled" // on the Calendar with a time
  | "posted"
  | "turned_down"
  | "attention";

export type Piece = { index: number; day: string; title: string; kind: PieceKind; status: PieceStatus; reason: string | null };

export type PlanReview = {
  total: number;
  kinds: Record<PieceKind, number>;
  pieces: Piece[];
  /** Pieces approved, scheduled or posted, out of those not turned down. */
  done: number;
  live: number;
  attention: Piece[];
  /** Pieces Approve plan would act on: waiting and not past. */
  toApprove: { filmed: number[]; animated: number[] };
};

const VIDEO = /reel|video|short|tiktok/i;
export const kindOf = (it: Pick<PlanItem, "animated" | "format">): PieceKind => (it.animated ? "animated" : VIDEO.test(it.format ?? "") || !it.format ? "filmed" : "other");

/**
 * `state` is the post's state on the Calendar (lib/planOutcomes.ts), null when it has none; `upcoming` says whether
 * the day can still be placed this week or next (ContentPlanClient whenFor).
 */
export function reviewPlan(items: PlanItem[], state: (i: number) => ItemState | null, upcoming: (i: number) => boolean): PlanReview {
  const pieces: Piece[] = items.map((it, index) => {
    const kind = kindOf(it);
    const s = state(index);
    const base = { index, day: it.day, title: it.title || it.concept, kind };
    if (it.decision?.status === "rejected") return { ...base, status: "turned_down", reason: null };
    if (s === "published" || it.posted) return { ...base, status: "posted", reason: null };
    if (s === "failed") return { ...base, status: "attention", reason: "It didn't post. Open it on the Calendar to see why and try again." };
    if (s === "scheduled" || s === "publishing") return { ...base, status: "scheduled", reason: null };
    if (it.decision?.status === "approved" || s === "draft") return { ...base, status: "approved", reason: null };
    if (!upcoming(index)) return { ...base, status: "attention", reason: "Its day has passed. Move it to another day or turn it down." };
    return { ...base, status: "waiting", reason: null };
  });
  const live = pieces.filter((p) => p.status !== "turned_down");
  const kinds = { filmed: 0, animated: 0, other: 0 };
  for (const p of pieces) kinds[p.kind]++;
  const waiting = pieces.filter((p) => p.status === "waiting");
  return {
    total: pieces.length,
    kinds,
    pieces,
    live: live.length,
    done: live.filter((p) => p.status === "approved" || p.status === "scheduled" || p.status === "posted").length,
    attention: pieces.filter((p) => p.status === "attention"),
    toApprove: { filmed: waiting.filter((p) => p.kind !== "animated").map((p) => p.index), animated: waiting.filter((p) => p.kind === "animated").map((p) => p.index) },
  };
}

const n = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;

/** The kinds line: "7 filmed videos, 5 animated videos, 4 other posts". */
export const kindsLine = (r: PlanReview): string =>
  [r.kinds.filmed && n(r.kinds.filmed, "filmed video"), r.kinds.animated && n(r.kinds.animated, "animated video"), r.kinds.other && n(r.kinds.other, "other post")].filter(Boolean).join(", ");

/** SOCIA's one line about where the plan stands. Says only what `reviewPlan` found; never "ready" before approval. */
export function managerLine(r: PlanReview, canAnimate = true): string {
  if (!r.total) return "This plan has no posts yet.";
  if (!r.live) return "You turned down every piece of this plan. Make a new plan when you're ready.";
  const att = r.attention.length;
  const film = r.toApprove.filmed.length, anim = canAnimate ? r.toApprove.animated.length : 0, waiting = film + r.toApprove.animated.length;
  const need = att ? ` ${n(att, "piece needs", "pieces need")} your attention.` : "";
  if (waiting === r.live && !att) {
    const does = [film && `save ${film === waiting ? (film === 1 ? "it as a draft" : "them as drafts") : `the ${n(film, "piece")} to film or post as ${film === 1 ? "a draft" : "drafts"}`} on your Calendar`, anim && `make the ${n(anim, "animated video")}`].filter(Boolean).join(" and ");
    return does ? `I've prepared ${n(r.live, "piece")} for your plan. Approve it and I'll ${does}.` : `I've prepared ${n(r.live, "piece")} for your plan.`;
  }
  if (!waiting && !att) return `Every piece of your plan is approved, scheduled or posted.`;
  const asks = `${n(waiting, "piece waits", "pieces wait")} for your approval.`;
  if (!waiting) return `${n(r.done, "piece")} approved.${need}`;
  return r.done ? `${n(r.done, "piece")} approved. ${asks}${need}` : `${asks}${need}`;
}
