"use client";

// The plan at a glance, above the week (docs/plans/plan-approval.md): SOCIA's line about where the plan stands, what
// it holds, how far along it is, the pieces that need the person and why, and one action. Every number and reason
// comes from lib/planReview.ts, which reads only stored state. Approve plan puts the filmed pieces on the Calendar as
// drafts and, when the plan has animated pieces, opens the animated maker with its price shown before anything is made.
// Nothing publishes from here.
import { AlertTriangle, Check, CalendarDays } from "lucide-react";
import { Button } from "@/components/system";
import { kindsLine, managerLine, type PlanReview } from "@/lib/planReview";
import type { WeekCounts } from "@/lib/plannerWeek";
import "./week-list.css";
import { readableDay } from "@/lib/animated/day";

export default function PlanSummary({ review, counts, read, busy, animatedCredits, canAnimate, onApprove, onOpen }: {
  review: PlanReview;
  /** The week in four numbers (lib/plannerWeek.ts), in Home's status words. */
  counts?: WeekCounts | null;
  /** Whether the plan's Calendar posts were read: until then no piece is counted as waiting. */
  read: "loading" | "ok" | "failed";
  busy: boolean;
  /** Credits for one animated video, shown before the maker opens. */
  animatedCredits: number;
  /** This plan can make animated videos (plan feature on). */
  canAnimate: boolean;
  /** absent for someone who may not change the plan (a member on the owner's plan): the summary still reads */
  onApprove?: () => void;
  onOpen: (index: number) => void;
}) {
  const filmed = review.toApprove.filmed.length;
  const animated = canAnimate ? review.toApprove.animated.length : 0;
  const price = animated * animatedCredits;
  const complete = review.live > 0 && review.done === review.live && !review.attention.length;
  const label =
    filmed && animated ? `Approve plan and make ${animated} animated video${animated === 1 ? "" : "s"}`
    : animated ? `Make ${animated} animated video${animated === 1 ? "" : "s"}`
    : filmed ? "Approve plan"
    : complete ? "Plan approved" : "Nothing to approve";
  if (read !== "ok") {
    return (
      <section className="cpl-sum" aria-live="polite">
        <p className="cpl-sum-meta">{read === "loading" ? "Checking which pieces are already on your Calendar." : "SOCIA couldn't read your Calendar just now, so it can't say which pieces are approved. Reload the page to try again."}</p>
      </section>
    );
  }
  return (
    <section className="cpl-sum" aria-labelledby="cpl-sum-h">
      <h2 id="cpl-sum-h" className="cpl-sum-line">{managerLine(review, canAnimate)}</h2>
      {counts ? (
        <dl className="cpl-counts">
          <div><dt>Planned</dt><dd>{counts.planned}</dd></div>
          <div><dt>Need footage</dt><dd>{counts.needsFootage}</dd></div>
          <div><dt>In progress</dt><dd>{counts.inProgress}</dd></div>
          <div><dt>Scheduled or posted</dt><dd>{counts.done}</dd></div>
        </dl>
      ) : (
        <p className="cpl-sum-meta">{kindsLine(review)}{review.live > 0 && `. ${review.done} of ${review.live} approved.`}</p>
      )}
      {review.attention.length > 0 && (
        <ul className="cpl-sum-att">
          {review.attention.map((p) => (
            <li key={p.index}>
              <AlertTriangle size={13} aria-hidden />
              <span><b>{readableDay(p.day)}, {p.title}.</b> {p.reason}</span>
              <button type="button" className="ov-btn ghost small" onClick={() => onOpen(p.index)}>Open</button>
            </li>
          ))}
        </ul>
      )}
      {onApprove && <div className="cpl-sum-act">
        <Button variant="primary" size="sm" busy={busy} disabled={busy || (!filmed && !animated)} onClick={onApprove}>
          {complete ? <Check size={14} aria-hidden /> : <CalendarDays size={14} aria-hidden />} {label}
        </Button>
        {(filmed > 0 || animated > 0) && (
          <small className="cpl-sum-note">
            {[
              filmed ? `Approving saves ${filmed === 1 ? "1 piece" : `${filmed} pieces`} as drafts on your Calendar, free.` : null,
              animated ? `${filmed ? "Then " : ""}SOCIA makes ${animated === 1 ? "the animated video" : `the ${animated} animated videos`}: ${price} credits, after you confirm the days. You review them before anything is scheduled.` : null,
              "Nothing posts by itself.",
            ].filter(Boolean).join(" ")}
          </small>
        )}
      </div>}
    </section>
  );
}
