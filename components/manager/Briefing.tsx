"use client";

// The parts of SOCIA Manager's briefing, each drawn only from what is saved or measured (lib/manager/overview.ts).
// The same parts appear under an answer in the conversation when SOCIA points to them. Nothing here is estimated:
// a number that wasn't reported is left out, and an empty part says what would fill it.
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { ManagerData, Recommendation } from "@/lib/manager/overview";
import { dayDate, weekLabel } from "./PlanRun";
import { CountsRow, PerformanceChart, type SaveLike } from "./Performance";

const fmt = (n: number) => n.toLocaleString("en-US");
const when = (iso: string) => new Date(iso).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

const STATUS_TONE: Record<string, string> = { Posted: "done", Scheduled: "set", "Ready to post": "set", Skipped: "off", "Your call": "ask", "Being written": "ask" };

export function WeekPart({ data, onPlan }: { data: ManagerData; onPlan?: (week: "this" | "next") => void }) {
  const w = data.week;
  const label = w.monday ? weekLabel(w.monday) : null;
  const heading = w.when === "now" ? "This week" : w.when === "next" ? "Next week" : "This week";
  const current = w.when === "now" || w.when === "next";
  return (
    <section className="mg-part" aria-labelledby="mg-week">
      <header className="mg-part-head">
        <h2 id="mg-week">{heading}</h2>
        {current && label && <p>Week of {label}. {w.total ? `${w.done} of ${w.total} ${w.total === 1 ? "post" : "posts"} made.` : ""}</p>}
      </header>
      {current && w.posts.length > 0 ? (
        <ol className="mg-days">
          {w.posts.map((p, i) => (
            <li key={`${p.day}-${i}`} className="mg-day">
              <span className="mg-day-when">{dayDate(w.monday ?? undefined, p.day) ?? p.day}</span>
              <span className="mg-day-title">{p.title}<small>{p.format}</small></span>
              <span className={`mg-status is-${STATUS_TONE[p.status] ?? "todo"}`}>{p.status}</span>
            </li>
          ))}
        </ol>
      ) : (
        <div className="mg-empty">
          <p>{w.planId && w.when === "past" ? "Your last plan was for an earlier week. There's no plan for this week yet." : "There's no plan for this week yet."}</p>
          {onPlan && <button type="button" className="s-btn s-btn--secondary s-btn--sm" onClick={() => onPlan("this")}>Make this week&apos;s plan</button>}
        </div>
      )}
      {(w.waiting.team > 0 || w.upcoming.length > 0) && (
        <ul className="mg-facts">
          {w.waiting.team > 0 && <li><Link href="/plan/calendar?view=approvals">{w.waiting.team} {w.waiting.team === 1 ? "post is" : "posts are"} waiting for approval</Link></li>}
          {w.upcoming.slice(0, 3).map((u) => <li key={u.id}>Scheduled for <span className="mg-k">{when(u.at)}</span>: {u.title}</li>)}
        </ul>
      )}
      {current && w.planId && <Link className="mg-more" href={`/plan?plan=${w.planId}`}>Open the plan <ArrowRight size={13} aria-hidden /></Link>}
    </section>
  );
}

export function RecommendationsPart({ items, title = "My recommendations" }: { items: (Recommendation | { title: string; why: string; next?: string; href: string | null; cta: string | null; evidence?: string | null })[]; title?: string }) {
  return (
    <section className="mg-part" aria-labelledby="mg-recs">
      <header className="mg-part-head"><h2 id="mg-recs">{title}</h2></header>
      {items.length ? (
        <ol className="mg-recs">
          {items.map((r, i) => (
            <li key={r.title} className={i === 0 && items.length > 1 ? "is-first" : undefined}>
              <span className="mg-rec-n" aria-hidden>{i + 1}</span>
              <div>
                {i === 0 && items.length > 1 && <span className="mg-priority">Most important</span>}
                <h3>{r.title}</h3>
                <p>{r.why}</p>
                {"next" in r && r.next && <p className="mg-next">{r.next}</p>}
                {"evidence" in r && r.evidence && <p className="mg-evidence">{r.evidence}</p>}
                {r.href && r.cta && <Link className="mg-more" href={r.href}>{r.cta} <ArrowRight size={13} aria-hidden /></Link>}
              </div>
            </li>
          ))}
        </ol>
      ) : <div className="mg-empty"><p>Nothing needs doing right now. SOCIA says so here when something does.</p></div>}
    </section>
  );
}

export function StrategyPart({ data, full = true }: { data: ManagerData; full?: boolean }) {
  const s = data.strategy;
  const updated = s.updatedAt ? new Date(s.updatedAt).toLocaleDateString("en-US", { month: "long", day: "numeric" }) : null;
  return (
    <section className="mg-part" aria-labelledby="mg-strategy">
      <header className="mg-part-head">
        <h2 id="mg-strategy">Our strategy</h2>
        <p>{s.saved ? `What we agreed${updated ? `, last changed ${updated}` : ""}.` : "No written strategy yet. These are the things you've told SOCIA."}</p>
      </header>
      {s.rows.length ? (
        <table className="mg-table">
          <thead><tr><th scope="col">Category</th><th scope="col">Current strategy</th></tr></thead>
          <tbody>
            {s.rows.map((r) => (
              <tr key={r.field}>
                <th scope="row">{r.label}</th>
                <td>{r.value}{full && r.why && <small>{r.why}</small>}</td>
              </tr>
            ))}
            {s.pillars.length > 0 && (
              <tr><th scope="row">Content pillars</th><td><ul>{s.pillars.map((p) => <li key={p.name}><b>{p.name}</b>{full && p.why && <small>{p.why}</small>}</li>)}</ul></td></tr>
            )}
            {full && s.priorities.length > 0 && (
              <tr><th scope="row">Priorities</th><td><ul>{s.priorities.map((p) => <li key={p}>{p}</li>)}</ul></td></tr>
            )}
          </tbody>
        </table>
      ) : <div className="mg-empty"><p>Tell SOCIA your goal, who you want to reach and how often you can post, and it appears here.</p></div>}
      {full && (
        <div className="mg-strategy-notes">
          <div>
            <h3>What&apos;s working</h3>
            {s.working.length ? <ul>{s.working.map((w) => <li key={w}>{w}</li>)}</ul> : <p>{s.workingGap ?? "Connect an account and SOCIA compares your posts with your own usual."}</p>}
          </div>
          {s.testing.length > 0 && (
            <div>
              <h3>What we&apos;re testing</h3>
              <ul>{s.testing.map((t) => <li key={t.title}>{t.title}<small>{t.how.replace(/\.?\s*$/, ".")} Measured by {t.measure.replace(/\.$/, "")}.</small></li>)}</ul>
            </div>
          )}
          {s.basedOn.length > 0 && <p className="mg-source">Written from: {s.basedOn.join("; ")}.</p>}
        </div>
      )}
      <Link className="mg-more" href="/plan/strategy">{s.saved ? "Open the full strategy" : "Write our strategy"} <ArrowRight size={13} aria-hidden /></Link>
    </section>
  );
}

export function ProgressPart({ data, onMore, onUndo, chart = true }: { data: ManagerData; onMore?: SaveLike; onUndo?: (id: string) => Promise<string | null>; chart?: boolean }) {
  const p = data.progress;
  const g = p.goal;
  return (
    <section className="mg-part" aria-labelledby="mg-progress">
      <header className="mg-part-head">
        <h2 id="mg-progress">Our progress</h2>
        <p>{p.platforms.length ? `The work in hand, and ${p.range.toLowerCase()} as your accounts report it.` : "The work in hand. Connect an account and your real numbers appear here too."}</p>
      </header>
      <CountsRow c={data.counts} />
      {chart && data.performance && <PerformanceChart p={data.performance} canEdit={data.canEdit} onMore={onMore} onUndo={onUndo} />}
      {g && (
        <div className="mg-goal">
          <p><b>{g.label}</b>{g.current ? `: ${g.current} of ${g.target}` : `: target ${g.target}`}{g.due ? ` by ${g.due}` : ""}</p>
          {g.share != null && (
            <div className="mg-meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.min(1, g.share) * 100)} aria-label={`${g.label} progress`}>
              <span style={{ width: `${Math.round(Math.min(1, Math.max(0, g.share)) * 100)}%` }} />
            </div>
          )}
          {g.remaining && <small>{g.remaining} to go.</small>}
          {!g.current && g.note && <small>{g.note}</small>}
        </div>
      )}
      {p.platforms.length > 0 && (
        <div className="mg-table-wrap">
          <table className="mg-table mg-nums">
            <thead><tr><th scope="col">Account</th><th scope="col">Audience</th><th scope="col">Views</th><th scope="col">Posts</th></tr></thead>
            <tbody>
              {p.platforms.map((x) => (
                <tr key={x.name}>
                  <th scope="row">{x.name}</th>
                  <td>{x.audience != null ? <>{fmt(x.audience)} <small>{x.audienceLabel}</small></> : <span className="mg-na">Not reported</span>}</td>
                  <td>{x.views != null ? fmt(x.views) : <span className="mg-na">Not reported</span>}</td>
                  <td>{x.published != null ? fmt(x.published) : <span className="mg-na">Not reported</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {(p.planLine || p.learning.length > 0) && (
        <ul className="mg-facts">
          {p.planLine && <li>Last plan so far: {p.planLine}</li>}
          {p.learning.map((l) => <li key={l.text}>{l.text}</li>)}
        </ul>
      )}
      {p.platforms.length > 0 ? <Link className="mg-more" href="/analytics">Open Analytics <ArrowRight size={13} aria-hidden /></Link> : <Link className="mg-more" href="/settings#accounts">Connect an account <ArrowRight size={13} aria-hidden /></Link>}
    </section>
  );
}

/** The chart on its own, as a card under an answer. */
export function PerformancePart({ data, onMore, onUndo }: { data: ManagerData; onMore?: SaveLike; onUndo?: (id: string) => Promise<string | null> }) {
  return data.performance
    ? <PerformanceChart p={data.performance} canEdit={data.canEdit} onMore={onMore} onUndo={onUndo} />
    : <div className="mg-empty"><p>{data.connected.length ? "SOCIA needs at least three recent posts with numbers to compare them." : "Connect an account and your posts' numbers appear here."}</p></div>;
}
