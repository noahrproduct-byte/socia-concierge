"use client";

// How the work stands and how the latest posts did, drawn only from real rows and the platforms' own numbers
// (lib/manager/overview.ts). The chart is one platform, one number, one axis: each bar a post, the line their usual
// (the median). "More like this" saves a like that keeps the post, with no AI call (POST /api/manager/changes).
import { useState } from "react";
import { ArrowUpRight, Check, Undo2 } from "lucide-react";
import type { CountsView, PerformanceView, PostView } from "@/lib/manager/overview";
import { MIN_OTHERS } from "@/lib/reelPace";

const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "Undated");

export function CountsRow({ c }: { c: CountsView }) {
  const items: { label: string; n: number; note?: string }[] = [
    ...(c.drafts != null ? [{ label: "Drafts", n: c.drafts }] : []),
    ...(c.waiting != null ? [{ label: "Waiting for approval", n: c.waiting }] : []),
    { label: "Scheduled", n: c.scheduled },
    ...(c.posted != null ? [{ label: "Posted", n: c.posted, note: c.postedRange.toLowerCase() }] : []),
  ];
  return (
    <dl className="mg-counts">
      {items.map((i) => (
        <div key={i.label}>
          <dt>{i.label}{i.note && <small>{i.note}</small>}</dt>
          <dd>{fmt(i.n)}</dd>
        </div>
      ))}
    </dl>
  );
}

export type SaveLike = (post: PostView) => Promise<{ error: string | null; entryId?: string }>;

export function PerformanceChart({ p, canEdit, onMore, onUndo }: { p: NonNullable<PerformanceView>; canEdit: boolean; onMore?: SaveLike; onUndo?: (id: string) => Promise<string | null> }) {
  const max = Math.max(...p.posts.map((x) => x.value ?? 0), p.median ?? 0, 1);
  const pct = (v: number) => `${Math.max(2, (v / max) * 100)}%`;
  const best = p.best, times = p.bestTimes;
  const kind = p.kind === "video" ? "videos" : "photo and text posts";
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const more = async () => {
    if (!onMore) return;
    setBusy(true); setError(null);
    const r = await onMore(best);
    setBusy(false);
    if (r.error) setError(r.error); else setSaved(r.entryId ?? "");
  };
  const undo = async () => {
    if (!onUndo || !saved) return;
    setBusy(true);
    const e = await onUndo(saved);
    setBusy(false);
    if (e) setError(e); else setSaved(null);
  };
  return (
    <figure className="mg-perf">
      <figcaption>
        <b>Your last {p.posts.length} {p.platform} {kind}</b>, {p.metricName} each. {p.median != null ? `The line is your usual, ${fmt(p.median)}.` : p.readAt == null ? "SOCIA can't state your usual until it reads these numbers again." : `Your usual shows once ${MIN_OTHERS} of them are a week old.`}
      </figcaption>
      <div className="mg-bars" role="list" aria-label={`${p.metricName} per post, oldest first`}>
        {p.median != null && <span className="mg-median" style={{ bottom: pct(p.median) }} aria-hidden><span>Usual {fmt(p.median)}</span></span>}
        {p.posts.map((x) => (
          <div
            key={`${x.platform}:${x.id}`} role="listitem" tabIndex={0}
            className={`mg-bar${x.id === best.id && x.platform === best.platform ? " is-best" : ""}`}
            aria-label={`${day(x.date)}, ${x.format}, "${x.title}": ${fmt(x.value ?? 0)} ${p.metricName}`}
          >
            <span className="mg-bar-fill" style={{ height: pct(x.value ?? 0) }} />
            <span className="mg-tip" aria-hidden><b>{fmt(x.value ?? 0)} {p.metricName}</b>{x.title}<small>{day(x.date)}, {x.format}</small></span>
          </div>
        ))}
      </div>
      <div className="mg-best">
        <p>
          Best lately: {best.url ? <a href={best.url} target="_blank" rel="noreferrer">{best.title}<ArrowUpRight size={12} aria-hidden /><span className="mg-visually-hidden"> (opens the post)</span></a> : <b>{best.title}</b>}
          {" "}({day(best.date)}), {fmt(best.value ?? 0)} {p.metricName}{times != null && times >= 1.25 ? `, ${times.toFixed(1)}x your usual` : ""}.
        </p>
        {canEdit && onMore && (saved == null ? (
          <button type="button" className="s-btn s-btn--secondary s-btn--sm" disabled={busy} onClick={() => void more()}>More like this</button>
        ) : (
          <p className="mg-saved" role="status">
            <Check size={13} aria-hidden /> Saved. Plans, ideas and edits will lean towards posts like it.
            {saved && onUndo && <button type="button" className="mg-link" disabled={busy} onClick={() => void undo()}><Undo2 size={13} aria-hidden /> Undo</button>}
          </p>
        ))}
      </div>
      {error && <p className="mg-error" role="alert">{error}</p>}
    </figure>
  );
}
