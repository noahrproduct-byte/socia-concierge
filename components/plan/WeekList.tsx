"use client";

// The week as a list (docs/plans/planner-redesign.md phase 1): one row per planned post with its title, day and time,
// status (Home's words, lib/contentStatus.ts), filming progress and one action. Opening a row shows that post in full
// right under it; the rest stay one line each. Replaces the horizontal day strip. Pure presentation: the Content Plan
// report owns the data and the actions.
import type { ReactNode } from "react";
import { ChevronDown, UserRound } from "lucide-react";
import type { WeekRow } from "@/lib/plannerWeek";
import "./week-list.css";

export default function WeekList({ rows, statusKnown, open, changedDay, when, who, onToggle, renderOpen }: {
  rows: WeekRow[];
  /** The Calendar was read: until then (or if it failed) no status is shown, since it could be wrong. */
  statusKnown: boolean;
  /** The day Ask SOCIA just changed, marked on its row too when the row is closed. */
  changedDay?: string | null;
  /** The plan index of the open post, or -1. */
  open: number;
  /** "Tuesday, 12 PM" for a post. */
  when: (index: number) => string;
  /** Who has the video (team assignments), or null when nothing on it is handed out. */
  who?: (index: number) => { text: string; mine: boolean } | null;
  onToggle: (index: number) => void;
  renderOpen: (index: number) => ReactNode;
}) {
  return (
    <ol className="wl" aria-label="This week's posts">
      {rows.map((r) => {
        const on = r.index === open;
        const w = who?.(r.index) ?? null;
        const id = `wl-${r.index}`;
        return (
          <li key={r.index} className={`wl-item${on ? " on" : ""}${r.status === "skipped" ? " off" : ""}${changedDay && changedDay === r.day && !on ? " changed" : ""}`}>
            <button type="button" id={`wl-row-${r.index}`} className="wl-row" aria-expanded={on} aria-controls={on ? id : undefined} onClick={() => onToggle(r.index)}>
              <span className="wl-main">
                <span className="wl-title">{r.title}</span>
                {w && <span className={`wl-who${w.mine ? " is-mine" : ""}`}><UserRound size={13} aria-hidden /><span className="sr-only">Who has it: </span>{w.text}</span>}
                <span className="wl-meta">{when(r.index)}{changedDay && changedDay === r.day && !on ? <span className="wl-changed"> Changed by Ask SOCIA</span> : null}</span>
              </span>
              {statusKnown && (
                <span className="wl-side">
                  <span className={`wl-status is-${r.status}`}>{r.label}</span>
                  {r.shots && <span className="wl-shots">{r.shots}</span>}
                </span>
              )}
              <span className="wl-act">{on ? "Close" : "Open"} <ChevronDown size={14} aria-hidden /></span>
            </button>
            {on && <div id={id} className="wl-open">{renderOpen(r.index)}</div>}
          </li>
        );
      })}
    </ol>
  );
}
