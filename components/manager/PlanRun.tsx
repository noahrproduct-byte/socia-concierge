"use client";

// A plan made from the conversation, in the Planner, with the Planner's own engine: SOCIA Manager starts it
// (/api/manager/plan), then accepts each day's idea through /api/plan/steps as the Planner's "Accept and continue"
// does, and shows each day as it is written. The plan is in the Planner from the first step; stopping here leaves it
// there to finish by hand. "Saved in your Planner" is only said once the plan has been read back finished.
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import type { Deliverable } from "@/lib/schema";
import { progress, reviewingIndex } from "@/lib/planSteps";
import { plainReason } from "@/lib/plainReason";
import { platformLine, type PlanPlatform } from "@/lib/planPlatform";
import { stillBuilding } from "@/components/plan/StepPlan";
import { Button } from "@/components/system";

export type PlanMsgData = { week: "this" | "next" | null; planId?: string; monday?: string; platform?: PlanPlatform; existing?: { id: string; monday: string }; error?: string; stopped?: boolean };

const POLL_MS = 4000;
const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

/** "Mon, Dec 21" for a plan day, from the Monday of its week. */
export function dayDate(monday: string | undefined, day: string): string | null {
  const i = DAYS.indexOf(day.trim().slice(0, 3).toLowerCase());
  if (!monday || i < 0) return null;
  const d = new Date(`${monday}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + i);
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}
export const weekLabel = (monday: string | undefined) =>
  monday ? new Date(`${monday}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" }) : null;

async function json<T>(res: Response): Promise<T & { error?: string }> {
  return (await res.json().catch(() => ({}))) as T & { error?: string };
}

export default function PlanRun({ data, fresh, today, tz, onChange, onFinished, onWorking }: {
  data: PlanMsgData; fresh: boolean; today: string; tz: string;
  /** Keeps what the conversation stores about this plan (its id and week) up to date. */
  onChange: (d: PlanMsgData) => void;
  onFinished: () => void;
  /** True while SOCIA is starting the plan or writing a day, so the manager can show it is making the plan. */
  onWorking?: (on: boolean) => void;
}) {
  const [plan, setPlan] = useState<Deliverable | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(data.error ?? null);
  const stop = useRef(Boolean(data.stopped));
  const started = useRef(false);
  const keep = useRef({ data, onChange, onFinished, onWorking });
  keep.current = { data, onChange, onFinished, onWorking };

  const update = (d: Partial<PlanMsgData>) => keep.current.onChange({ ...keep.current.data, ...d });

  /** Accepts each day as it is offered, until the week is written or the person stops. */
  const run = useCallback(async (planId: string, d: Deliverable) => {
    let cur = d;
    while (!stop.current && cur.build?.status === "building") {
      const at = reviewingIndex(cur.build);
      if (at < 0) break;
      setBusy(`day${at}`);
      const res = await fetch("/api/plan/steps", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "accept", plan: planId, day: at }) });
      const j = await json<{ plan?: { data: Deliverable } }>(res);
      if (!res.ok || !j.plan) { setError(j.error ?? "SOCIA couldn't write the next day. The plan is saved in your Planner as far as it got."); break; }
      cur = j.plan.data;
      setPlan(cur);
    }
    setBusy(null);
  }, []);

  const start = useCallback(async (force: boolean) => {
    setBusy("start"); setError(null);
    try {
      const res = await fetch("/api/manager/plan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ week: keep.current.data.week, today, tz, force }) });
      const j = await json<{ existing?: PlanMsgData["existing"]; plan?: { id: string; data: Deliverable }; monday?: string; platform?: PlanPlatform }>(res);
      if (!res.ok) { setError(j.error ?? "SOCIA couldn't start the plan. Nothing was charged."); update({ error: j.error ?? "The plan couldn't be started." }); return; }
      if (j.existing) { update({ existing: j.existing }); return; }
      if (j.plan) {
        update({ planId: j.plan.id, monday: j.monday, platform: j.platform, existing: undefined, error: undefined });
        setPlan(j.plan.data);
        await run(j.plan.id, j.plan.data);
      }
    } catch {
      setError("SOCIA couldn't be reached. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  }, [run, today, tz]);

  // A new request starts at once; a plan from an earlier visit is read back as it stands.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (data.planId) {
      fetch(`/api/plan/steps?plan=${encodeURIComponent(data.planId)}`).then((r) => json<{ plan?: { data: Deliverable } }>(r)).then((j) => { if (j.plan) setPlan(j.plan.data); else setError("This plan couldn't be loaded. It may have been deleted."); }).catch(() => setError("This plan couldn't be loaded."));
    } else if (fresh && !data.existing && !data.error) void start(false);
  }, [data.planId, data.existing, data.error, fresh, start]);

  // Accepted days are written in the background: read the plan again until they are in.
  // While a day waits for a decision (stopped here, or between two accepts) there is nothing to wait for.
  const writing = Boolean(plan && busy == null && stillBuilding(plan) && (plan.build?.status !== "building" || reviewingIndex(plan.build) < 0));
  useEffect(() => {
    if (!writing || !data.planId) return;
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/plan/steps?plan=${encodeURIComponent(data.planId!)}`);
        const j = await json<{ plan?: { data: Deliverable } }>(r);
        if (r.ok && j.plan) setPlan(j.plan.data);
      } catch { /* the next look tries again */ }
    }, POLL_MS);
    return () => clearTimeout(t);
  }, [writing, plan, data.planId]);

  const working = busy != null || writing;
  useEffect(() => { keep.current.onWorking?.(working); }, [working]);
  useEffect(() => () => keep.current.onWorking?.(false), []);
  const done = Boolean(plan && !stillBuilding(plan) && (plan.weeklyPlan?.length ?? 0) > 0);
  const announced = useRef(false);
  useEffect(() => { if (done && fresh && !announced.current) { announced.current = true; keep.current.onFinished(); } }, [done, fresh]);

  const week = weekLabel(data.monday);
  const href = data.planId ? `/plan?plan=${data.planId}` : "/plan";

  if (data.existing && !data.planId) {
    return (
      <div className="mg-plan">
        <p className="mg-plan-line">There is already a plan for the week of {weekLabel(data.existing.monday)}.</p>
        <div className="mg-row">
          <Link href={`/plan?plan=${data.existing.id}`} className="s-btn s-btn--secondary s-btn--sm">Open it in the Planner <ArrowRight size={13} aria-hidden /></Link>
          <Button size="sm" variant="ghost" busy={busy === "start"} disabled={busy != null} onClick={() => void start(true)}>Make a new one</Button>
        </div>
      </div>
    );
  }

  if (!plan) {
    return (
      <div className="mg-plan" aria-live="polite">
        {error ? <p className="mg-error" role="alert">{error}</p> : <p className="mg-plan-line" role="status">{busy === "start" ? "Starting the plan in your Planner and writing the first day." : "Opening the plan."}</p>}
        {error && !data.planId && <Button size="sm" onClick={() => void start(false)} disabled={busy != null}>Try again</Button>}
      </div>
    );
  }

  const b = plan.build;
  const p = b ? progress(b) : null;
  const items = plan.weeklyPlan ?? [];
  return (
    <div className="mg-plan" aria-live="polite">
      <p className="mg-plan-line">
        {done
          ? <><Check size={14} aria-hidden className="mg-ok" /> Saved in your Planner: {items.length} {items.length === 1 ? "post" : "posts"}{week ? ` for the week of ${week}` : ""}.</>
          : b?.status === "building" && reviewingIndex(b) >= 0
            ? <>Making {week ? `the week of ${week}` : "the plan"} in your Planner: {p!.approved} of {p!.total} days chosen.</>
            : b && b.slots.every((x) => x.state === "done")
              ? <>The posts are written. Writing the week&apos;s summary.</>
              : <>Writing the full posts. {b ? b.slots.filter((x) => x.state === "done").length : items.length} of {b?.slots.length ?? items.length} are written.</>}
      </p>
      {data.platform && <p className="mg-plan-for">{platformLine(data.platform)}</p>}
      <ol className="mg-plan-days">
        {(b?.status === "building" ? b.slots.map((s) => ({ key: s.key, title: s.idea?.title ?? null, format: s.idea?.format ?? "", hook: s.idea?.hook ?? "", film: null as string | null, purpose: s.idea?.pillar ?? null, state: s.state }))
          : items.map((it) => ({ key: it.day, title: it.title || it.concept, format: it.format, hook: it.hook, film: it.direction || it.production || null, purpose: plainReason(it.purpose || it.rationale || "") || null, state: "done" as const }))
        ).map((d) => (
          <li key={d.key} className={`mg-plan-day is-${d.state}`}>
            <span className="mg-plan-when">{dayDate(data.monday, d.key) ?? d.key}</span>
            <span className="mg-plan-what">
              <b>{d.title ?? (d.state === "waiting" ? "Next" : "Writing")}</b>
              {d.hook && <span className="mg-quote">&ldquo;{d.hook}&rdquo;</span>}
              {done && d.film && <span>{/^film\b/i.test(d.film) ? d.film : <><em>Film:</em> {d.film}</>}</span>}
              {done && d.purpose && <span><em>Why:</em> {d.purpose}</span>}
            </span>
            <span className="mg-plan-format">{d.format}</span>
          </li>
        ))}
      </ol>
      {error && <p className="mg-error" role="alert">{error}</p>}
      <div className="mg-row">
        <Link href={href} className="s-btn s-btn--secondary s-btn--sm">Open in the Planner <ArrowRight size={13} aria-hidden /></Link>
        {b?.status === "building" && busy != null && (
          <Button size="sm" variant="ghost" onClick={() => { stop.current = true; update({ stopped: true }); }}>Stop here and finish in the Planner</Button>
        )}
        {b?.status === "building" && busy == null && reviewingIndex(b) >= 0 && (
          <Button size="sm" variant="ghost" onClick={() => { stop.current = false; update({ stopped: false }); void run(data.planId!, plan); }}>Continue making it here</Button>
        )}
      </div>
    </div>
  );
}
