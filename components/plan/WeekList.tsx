"use client";

// The week, grouped by what each post needs (lib/plannerSections.ts; docs/plans/planner-sections-2026-12-27.md): today's
// priorities, in production, upcoming by day, waiting for someone else, ready and published. A row is its title, when,
// status (Home's words, lib/contentStatus.ts), who has it, filming progress and one action. Opening it shows that post in
// full right under it. Pure presentation: the Content Plan report owns the data and the actions.
import { Fragment, useCallback, useEffect, useState, type ReactNode } from "react";
import { createPortal, flushSync } from "react-dom";
import { ChevronDown, UserCheck, UserRound } from "lucide-react";
import { waitingFor, type WhoHas } from "@/lib/plannerWeek";
import { byDay, doneLine, filmedShots, rowAction, type PlannerSection, type SectionId, type SectionRow } from "@/lib/plannerSections";
import "./week-list.css";

/** "Given to you" on the viewer's own work, else who has which shots (Noah, 2026-12-23). */
function whoText(w: WhoHas): string {
  if (w.mine) return w.wholeMine ? (w.text === "You" ? "Given to you" : `Given to you, ${w.text.replace(/^You, /, "")}`) : `Given to you: ${w.myShots} shot${w.myShots === 1 ? "" : "s"}`;
  return w.text;
}

/** Priorities shown before "Show more": a list of ten is not a priority list. */
const TODAY_SHOWN = 5;
/** Rows of Upcoming shown before "Show more", cut between days. */
const UPCOMING_SHOWN = 8;

export type RowWhen = { day: string; time: string | null; /** SOCIA's suggested time, not a scheduled one. */ suggested: boolean };

/** "Tomorrow", "Thursday, Dec 31", or the plan's own day when its date isn't known. */
function dayTitle(date: string | null, fallback: string, today: string): string {
  if (!date) return fallback;
  const d = new Date(`${date}T12:00:00Z`);
  if (d.getTime() - Date.parse(`${today}T12:00:00Z`) === 86_400_000) return "Tomorrow";
  return d.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });
}

/**
 * The open post lives in one box that is moved to its row, wherever the row goes: a Calendar read, a new day or footage
 * landing can move the row to another section, and the post must not restart (an upload would run on unseen).
 */
function useOpenBox() {
  const [box] = useState<HTMLElement | null>(() => (typeof document === "undefined" ? null : document.createElement("div")));
  const [held] = useState<{ focus: HTMLElement | null }>(() => ({ focus: null }));
  const slot = useCallback((el: HTMLDivElement | null) => {
    if (!box) return;
    // Called with null just before the old row goes, then with the new row's place: moving the box drops focus, so it is given back.
    if (!el) { held.focus = box.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null; return; }
    el.appendChild(box);
    if (held.focus && box.contains(held.focus)) held.focus.focus({ preventScroll: true });
    held.focus = null;
  }, [box, held]);
  return { box, slot };
}

/** True while the page is being printed (Export as PDF): the whole week shows, nothing folded. */
function usePrinting(): boolean {
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    const on = () => flushSync(() => setPrinting(true)), off = () => setPrinting(false);
    window.addEventListener("beforeprint", on); window.addEventListener("afterprint", off);
    return () => { window.removeEventListener("beforeprint", on); window.removeEventListener("afterprint", off); };
  }, []);
  return printing;
}

/** After "Show more": focus goes to the first row it brought, since the button is gone. */
const focusRow = (index: number) => requestAnimationFrame(() => document.getElementById(`wl-row-${index}`)?.focus());

export default function WeekList({ sections, today, statusKnown, open, changedDay, when, who, abilities, onToggle, renderOpen }: {
  sections: PlannerSection[];
  /** Today in the brand's time zone, yyyy-mm-dd. */
  today: string;
  /** The Calendar was read: until then (or if it failed) no status is shown, since it could be wrong. */
  statusKnown: boolean;
  /** The day Ask SOCIA just changed, marked on its row too when the row is closed. */
  changedDay?: string | null;
  /** The plan index of the open post, or -1. */
  open: number;
  when: (index: number) => RowWhen;
  /** Who has the video (team assignments), or null when nothing on it is handed out. */
  who?: (index: number) => WhoHas | null;
  /** What the viewer may do on a post, and whether it is a photo post, for the row's action word. */
  abilities?: (index: number) => { canAct: boolean; canBuild: boolean; photo: boolean };
  onToggle: (index: number) => void;
  renderOpen: (index: number) => ReactNode;
}) {
  const [showDone, setShowDone] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [allToday, setAllToday] = useState(false);
  const { box, slot } = useOpenBox();
  const printing = usePrinting();
  // Ask SOCIA changed a day: its row is brought out of any fold, so the mark is seen.
  const [marked, setMarked] = useState(changedDay ?? null);
  if ((changedDay ?? null) !== marked) {
    setMarked(changedDay ?? null);
    // Several posts can share the day, in different sections: each of those opens.
    const has = (id: SectionId) => Boolean(changedDay) && sections.some((s) => s.id === id && s.rows.some((r) => r.day === changedDay));
    if (has("today")) setAllToday(true);
    if (has("upcoming")) setShowAll(true);
    if (has("done")) setShowDone(true);
  }

  const row = (r: SectionRow, section: SectionId) => {
    const on = r.index === open;
    const w = who?.(r.index) ?? null;
    const id = `wl-${r.index}`;
    const at = when(r.index);
    const handedOff = Boolean(w?.aside && !w.mine);
    const changed = Boolean(changedDay && changedDay === r.day && !on);
    const shots = r.result.shots;
    return (
      <li key={r.index} className={`wl-item${on ? " on" : ""}${r.status === "skipped" ? " off" : ""}${w?.mine ? " is-mine" : handedOff ? " is-handed" : ""}${changed ? " changed" : ""}`}>
        <button type="button" id={`wl-row-${r.index}`} className="wl-row" aria-expanded={on} aria-controls={on ? id : undefined} onClick={() => onToggle(r.index)}>
          <span className="wl-main">
            <span className="wl-title">{r.title}</span>
            {r.note && <span className="wl-note">{r.note}</span>}
            <span className="wl-meta">
              {/* Under a day heading the day is already said. */}
              <span>{section === "upcoming" ? at.time ?? at.day : `${r.date === today ? "Today" : at.day}${at.time ? `, ${at.time}` : ""}`}</span>
              {handedOff ? (
                // Handed off (Noah, 2026-12-25): one badge and who is handling it, so nobody opens the video to find out.
                <span className="wl-handoff">
                  <span className="wl-handoff-badge"><UserCheck size={13} aria-hidden />{w!.handed ? "Handed off" : "Shots handed out"}</span>
                  <span className="wl-handoff-text">
                    {w!.holder ? `${w!.holder} is handling this` : w!.text}
                    {w!.due && <span className={w!.due.late ? "is-late" : undefined}>. {w!.due.text}</span>}
                  </span>
                </span>
              ) : w && (
                <span className={`wl-who${w.mine ? " is-mine" : ""}`}>
                  <UserRound size={13} aria-hidden />
                  <span>{whoText(w)}</span>
                  {w.due && <span className={`wl-due${w.due.late ? " is-late" : ""}`}>{w.due.text}</span>}
                </span>
              )}
              {changed && <span className="wl-changed">Changed by Ask SOCIA</span>}
            </span>
          </span>
          {statusKnown && (
            <span className="wl-side">
              {/* What the status means for this viewer; the video's own status is unchanged (Home and the person filming still read "Needs footage"). */}
              {handedOff && r.status === "needs_footage" ? <span className="wl-status is-waiting">{waitingFor(w!.holder)}</span> : <span className={`wl-status is-${r.status}`}>{r.label}</span>}
              {r.shots && (
                <span className="wl-shots">
                  {section === "making" && shots && <span className="wl-bar" aria-hidden><span style={{ width: `${Math.round((filmedShots(r) / shots.total) * 100)}%` }} /></span>}
                  {r.shots}
                </span>
              )}
            </span>
          )}
          <span className="wl-act">{on ? "Close" : statusKnown ? rowAction(r, w, abilities?.(r.index)) : "Open"} <ChevronDown size={14} aria-hidden /></span>
        </button>
        {on && <div id={id} className="wl-open" ref={slot} />}
      </li>
    );
  };
  const list = (rows: SectionRow[], section: SectionId, labelledby: string) => <ol className="wl" aria-labelledby={labelledby}>{rows.map((r) => row(r, section))}</ol>;

  const priorities = (s: PlannerSection, labelledby: string) => {
    const cut = allToday || printing || s.rows.length < TODAY_SHOWN + 2 ? s.rows : s.rows.filter((r, k) => k < TODAY_SHOWN || r.index === open);
    const hidden = s.rows.length - cut.length;
    return <>{list(cut, "today", labelledby)}{hidden > 0 && <button type="button" className="wls-more" onClick={() => { const next = s.rows.find((r) => !cut.includes(r)); setAllToday(true); if (next) focusRow(next.index); }}>Show {hidden} more</button>}</>;
  };

  const upcoming = (s: PlannerSection) => {
    const days = byDay(s.rows);
    let shown = 0;
    const first = days.filter((d) => { const fits = shown < UPCOMING_SHOWN; if (fits) shown += d.rows.length; return fits; });
    const hidden = s.rows.length - shown;
    // The open post is never the one folded away, and a couple of rows aren't worth a button.
    const all = showAll || printing || hidden < 3 || !first.some((d) => d.rows.some((r) => r.index === open)) && s.rows.some((r) => r.index === open);
    return (
      <>
        {(all ? days : first).map((d) => {
          const id = `wls-day-${d.date ?? d.rows[0].day}`;
          return (
            <div key={id} className="wls-day">
              <h3 id={id}>{dayTitle(d.date, when(d.rows[0].index).day, today)}</h3>
              {list(d.rows, "upcoming", id)}
            </div>
          );
        })}
        {!all && <button type="button" className="wls-more" onClick={() => { const next = days.find((d) => !first.includes(d))?.rows[0]; setShowAll(true); if (next) focusRow(next.index); }}>Show {hidden} more</button>}
      </>
    );
  };

  return (
    <div className="wls">
      {sections.some((s) => s.id !== "done" && s.rows.some((r) => { const t = when(r.index); return t.suggested && t.time; })) && <p className="wls-sub">Times are suggestions until a post is scheduled.</p>}
      {sections.map((s) => {
        const id = `wls-${s.id}`;
        const folds = s.id === "done";
        const holdsOpen = s.rows.some((r) => r.index === open);
        const unfolded = !folds || showDone || printing || holdsOpen;
        return (
          <section key={s.id} className={`wls-sec is-${s.id}`} aria-labelledby={id}>
            {folds ? (
              <h2 id={id}>
                <button type="button" id="wls-fold" className="wls-fold" aria-expanded={unfolded} onClick={() => { setShowDone(!unfolded); /* Folding it closes the post open in it. */ if (unfolded && holdsOpen) onToggle(open); }}>
                  <span>{s.title}</span> <span className="wls-count">{doneLine(s.rows)}</span> <ChevronDown size={16} aria-hidden />
                </button>
              </h2>
            ) : (
              <h2 id={id}>{s.title}{s.title !== "Next up" && <> <span className="wls-count">{s.rows.length}</span></>}</h2>
            )}
            {unfolded && (s.id === "upcoming" ? upcoming(s) : s.id === "today" ? priorities(s, id) : list(s.rows, s.id, id))}
          </section>
        );
      })}
      {box && open >= 0 && createPortal(<Fragment key={open}>{renderOpen(open)}</Fragment>, box)}
    </div>
  );
}
