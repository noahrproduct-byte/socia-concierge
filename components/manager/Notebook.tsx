"use client";

// The manager's notebook: the strategy and everything the customer told SOCIA, always open beside the conversation.
// It is drawn from what is saved (lib/manager/overview.ts), so when a change is saved from the conversation it lands
// here in front of the customer, marked for a moment. Editing opens "What SOCIA knows", which saves the same fields.
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import type { ManagerData } from "@/lib/manager/overview";
import type { PostRef, Remembered, RememberedKind } from "@/lib/manager/memory";

const GROUPS: { kind: RememberedKind; label: string }[] = [
  { kind: "rule", label: "Always" },
  { kind: "dislike", label: "Never" },
  { kind: "like", label: "More of" },
];
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

/** Every value the notebook shows, keyed, so a value that changed can be marked. */
function valuesOf(d: ManagerData): Map<string, string> {
  const m = new Map<string, string>();
  for (const r of d.strategy.rows) m.set(`row:${r.field}`, r.value);
  if (d.strategy.pillars.length) m.set("pillars", d.strategy.pillars.map((p) => p.name).join("|"));
  for (const r of d.knows.remembered) m.set(`told:${r.id}`, r.text);
  return m;
}

/** Keys whose value is new or different since the last data, held for a moment. */
function useFresh(d: ManagerData): Set<string> {
  const values = useMemo(() => valuesOf(d), [d]);
  const prev = useRef<Map<string, string> | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  useEffect(() => {
    const before = prev.current;
    prev.current = values;
    if (!before) return;
    const changed = new Set([...values].filter(([k, v]) => before.get(k) !== v).map(([k]) => k));
    if (!changed.size) return;
    setFresh(changed);
    const t = setTimeout(() => setFresh(new Set()), 2400);
    return () => clearTimeout(t);
  }, [values]);
  return fresh;
}

/** The post a like or dislike keeps. `named`: the saved words already name it, so only what it was is shown. */
export function RefLine({ r, named = false }: { r: PostRef; named?: boolean }) {
  const what = [r.format, r.date ? day(`${r.date}T12:00:00Z`) : null, r.metric].filter(Boolean).join(", ");
  const link = (label: string) => r.url ? <a href={r.url} target="_blank" rel="noreferrer">{label}<ArrowUpRight size={12} aria-hidden /><span className="mg-visually-hidden"> (opens the post)</span></a> : null;
  if (named) return <span className="mg-ref">{what}{r.url && <>{what ? ". " : ""}{link("Open the post")}</>}</span>;
  return (
    <span className="mg-ref">
      Example: {link(r.title) ?? <span>{r.title}</span>}
      {what && <small>{what}</small>}
    </span>
  );
}
const names = (r: Remembered) => Boolean(r.ref && r.text.toLowerCase().includes(r.ref.title.toLowerCase()));

export default function Notebook({ data, onEdit }: { data: ManagerData; onEdit: () => void }) {
  const s = data.strategy, k = data.knows;
  const fresh = useFresh(data);
  const updated = s.updatedAt ? day(s.updatedAt) : null;
  const told = (kind: RememberedKind): Remembered[] => k.remembered.filter((r) => r.kind === kind);
  const recent = k.log.filter((l) => !l.undone).slice(0, 3);
  const empty = !s.rows.length && !s.pillars.length && !k.remembered.length;
  return (
    <aside className="mg-book" aria-labelledby="mg-book-h">
      <header className="mg-book-head">
        <h2 id="mg-book-h">Our strategy</h2>
        <p>{s.saved ? `What we agreed${updated ? `, last changed ${updated}` : ""}.` : "What you've told SOCIA so far."} {data.canEdit ? "Tell me what to change, or edit it here." : "Only the owner or an admin can change it."}</p>
      </header>

      {empty ? (
        <p className="mg-na">Nothing yet. Tell me your goal, who you want to reach and what you don&apos;t want, and it&apos;s kept here.</p>
      ) : (
        <dl className="mg-book-rows">
          {s.rows.map((r) => (
            <div key={r.field} className={fresh.has(`row:${r.field}`) ? "is-fresh" : undefined}>
              <dt>{r.label}</dt>
              <dd>{r.value}</dd>
            </div>
          ))}
          {s.pillars.length > 0 && (
            <div className={fresh.has("pillars") ? "is-fresh" : undefined}>
              <dt>Content pillars</dt>
              <dd>{s.pillars.map((p) => p.name).join(", ")}</dd>
            </div>
          )}
        </dl>
      )}

      {k.remembered.length > 0 && (
        <section className="mg-book-told" aria-labelledby="mg-book-told">
          <h3 id="mg-book-told">You&apos;ve told me</h3>
          {GROUPS.map((g) => told(g.kind).length > 0 && (
            <div key={g.kind}>
              <h4>{g.label}</h4>
              <ul>
                {told(g.kind).slice(0, 6).map((r) => (
                  <li key={r.id} className={fresh.has(`told:${r.id}`) ? "is-fresh" : undefined}>
                    {r.text}
                    {r.ref && <RefLine r={r.ref} named={names(r)} />}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}

      {recent.length > 0 && (
        <section className="mg-book-log" aria-labelledby="mg-book-log">
          <h3 id="mg-book-log">Recently changed</h3>
          <ul>
            {recent.map((l) => (
              <li key={l.id}><span>{day(l.at)}</span><span className="mg-book-what"><b>{l.label}</b> {l.to ?? (l.from ? `removed "${l.from}"` : "")}</span></li>
            ))}
          </ul>
        </section>
      )}

      <div className="mg-book-foot">
        <button type="button" className="s-btn s-btn--secondary s-btn--sm" onClick={onEdit}>{data.canEdit ? "Edit what SOCIA knows" : "See what SOCIA knows"}</button>
        <Link className="mg-more" href="/plan/strategy">{s.saved ? "Full strategy" : "Write our strategy"} <ArrowRight size={13} aria-hidden /></Link>
      </div>
    </aside>
  );
}
