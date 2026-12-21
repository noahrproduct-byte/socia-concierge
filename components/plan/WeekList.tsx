"use client";

// The week as a list (docs/plans/planner-redesign.md phase 1): one row per planned post with its title, day and time,
// status (Home's words, lib/contentStatus.ts), filming progress and one action. Opening a row shows that post in full
// right under it; the rest stay one line each. Replaces the horizontal day strip. Pure presentation: the Content Plan
// report owns the data and the actions.
import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import type { WeekRow } from "@/lib/plannerWeek";
import "./week-list.css";

export default function WeekList({ rows, open, when, onToggle, renderOpen }: {
  rows: WeekRow[];
  /** The plan index of the open post, or -1. */
  open: number;
  /** "Tuesday, 12 PM" for a post. */
  when: (index: number) => string;
  onToggle: (index: number) => void;
  renderOpen: (index: number) => ReactNode;
}) {
  return (
    <ol className="wl" aria-label="This week's posts">
      {rows.map((r) => {
        const on = r.index === open;
        const id = `wl-${r.index}`;
        return (
          <li key={r.index} className={`wl-item${on ? " on" : ""}${r.status === "skipped" ? " off" : ""}`}>
            <button type="button" className="wl-row" aria-expanded={on} aria-controls={id} onClick={() => onToggle(r.index)}>
              <span className="wl-main">
                <span className="wl-title">{r.title}</span>
                <span className="wl-meta">{when(r.index)}</span>
              </span>
              <span className="wl-side">
                <span className={`wl-status is-${r.status}`}>{r.label}</span>
                {r.shots && <span className="wl-shots">{r.shots}</span>}
              </span>
              <span className="wl-act">{on ? "Close" : "Open"} <ChevronDown size={14} aria-hidden /></span>
            </button>
            {on && <div id={id} className="wl-open">{renderOpen(r.index)}</div>}
          </li>
        );
      })}
    </ol>
  );
}
