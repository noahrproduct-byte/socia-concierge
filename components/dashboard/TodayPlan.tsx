"use client";

// Today on Home (docs/plans/today-content-2026-12-20.md, phase 2): the answer to "What should I post today?". Today's
// planned posts with their status and the one next action, the shots filmed and uploaded right here through the
// Planner's own Guided Creation (GuidedShots, the same clip upload and the same plan save), then what is coming up.
// Everything comes from stored data (lib/todayContent.ts); nothing is guessed when there is no plan.
import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, BarChart3, CalendarDays, Clapperboard } from "lucide-react";
import { ButtonLink, Card, Empty, StatusPill, type PillTone } from "@/components/system";
import { mayBuildVideo, mayFilmShot, offersFootage, type FootageAccess } from "@/lib/planPermissions";
import GuidedShots from "@/components/plan/GuidedShots";
import { contentStatus, isPhotoPost, nextAction, STATUS_LABEL, type ContentStatus } from "@/lib/contentStatus";
import { plainReason } from "@/lib/plainReason";
import { postBuilderHref } from "@/lib/planStage";
import type { ContentItem, TodayContent } from "@/lib/todayContent";
import type { Deliverable, PlanBeat } from "@/lib/schema";
import "./today-plan.css";

type PlanItem = Deliverable["weeklyPlan"][number];
type Patch = { beats?: PlanBeat[]; footage?: string; built?: { project: string; clips: string[] } };

const TONE: Record<ContentStatus, PillTone> = {
  needs_footage: "warning",
  ready_to_create: "accent",
  in_creation: "neutral",
  ready_for_approval: "accent",
  scheduled: "positive",
  published: "positive",
  skipped: "outline",
  failed: "negative",
};
const PLATFORM: Record<string, string> = { instagram: "Instagram", facebook: "Facebook", youtube: "YouTube", tiktok: "TikTok" };

/** "Instagram · Reel · 20 seconds", leaving out what the plan doesn't say. */
const metaOf = (it: Pick<ContentItem, "platform" | "format" | "seconds">) =>
  [it.platform ? PLATFORM[it.platform.toLowerCase()] ?? it.platform : null, it.format || null, it.seconds ? `${it.seconds} seconds` : null].filter(Boolean).join(" · ");
const weekday = (date: string, style: "short" | "long" = "short") => new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: style, timeZone: "UTC" });

/** Where the one button on a post takes the person, for the statuses the card can't finish itself. */
function actionOf(it: ContentItem, planId: string, item: PlanItem | undefined): { href: string; label: string } | null {
  switch (it.status) {
    case "needs_footage":
    case "ready_to_create":
      if (it.kind === "claude") return null;
      // Photos go in when the post is built (shots take video only for now).
      if (it.kind === "film" && isPhotoPost(it.format) && item) return { href: postBuilderHref(planId, item), label: "Build the post" };
      return { href: "/plan", label: it.kind === "animated" ? "Make it in the Planner" : "Open in the Planner" };
    case "in_creation": {
      // The project just made here (Build my video) before the page reloads, else the one the page was read with.
      const project = item?.built?.project ?? item?.autopilot?.project ?? it.detail?.project;
      return project ? { href: `/studio?mode=edit&project=${encodeURIComponent(project)}`, label: "Open in the editor" } : { href: "/plan", label: "Open in the Planner" };
    }
    case "ready_for_approval":
      if (!it.postId && item) return { href: postBuilderHref(planId, item), label: "Build the post" };
      return { href: "/plan/calendar", label: "Open on the Calendar" };
    case "scheduled":
    case "published":
    case "failed":
      return { href: "/plan/calendar", label: "Open on the Calendar" };
    default:
      return null;
  }
}

export default function TodayPlan({ data, canApprove, access = null }: { data: TodayContent; canApprove: boolean; /** what a Member may film, by plan (lib/planPermissions.ts); null: everything */ access?: Record<string, FootageAccess> | null }) {
  // Each plan as last saved, so a save that finishes after another (a long upload) changes only its own post.
  const plans = useRef(new Map(data.plans.map((p) => [p.id, p.weeklyPlan])));
  // Shots changed here since the page loaded, so the status and the next line follow the uploads at once.
  const [local, setLocal] = useState<Record<string, PlanItem>>({});
  const now = useMemo(() => new Date(), []);
  const keyOf = (it: ContentItem) => `${it.planId}:${it.id ?? it.index}`;
  const itemOf = (it: ContentItem) => local[keyOf(it)] ?? plans.current.get(it.planId)?.find((d, j) => (it.id ? d.id === it.id : j === it.index));

  /** The status and line as they are now: recomputed from the post itself while nothing past the footage exists. */
  const shown = (it: ContentItem) => {
    const item = local[keyOf(it)];
    if (!item || (it.status !== "needs_footage" && it.status !== "ready_to_create")) return { status: it.status, next: it.next };
    const r = contentStatus(item);
    return { status: r.status, next: nextAction(r, { now, timeZone: data.timeZone, canApprove, format: item.format }) };
  };

  // Saves run one after another, each on the plan the last one left, so two uploads finishing together never undo
  // each other; a save that fails puts back the plan it started from.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const save = (it: ContentItem) => (patch: Patch): Promise<boolean> => {
    const run = async (): Promise<boolean> => {
      const latest = plans.current.get(it.planId);
      if (!latest) return false;
      const next = latest.map((d, j) => ((it.id ? d.id === it.id : j === it.index) ? { ...d, ...(patch.footage !== undefined ? { footage: patch.footage } : {}), ...(patch.beats ? { beats: patch.beats } : {}), ...(patch.built ? { built: patch.built } : {}) } : d));
      try {
        const res = await fetch("/api/plans", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: it.planId, weeklyPlan: next }) });
        const j = (await res.json().catch(() => null)) as { plan?: { data?: { weeklyPlan?: PlanItem[] } }; refusedPlan?: boolean; kept?: boolean } | null;
        // The plan as the server kept it (also when a Member's change was refused: their footage is still in it).
        const saved = j?.plan?.data?.weeklyPlan;
        if (saved && (res.ok || j?.refusedPlan)) {
          plans.current.set(it.planId, saved);
          const mine = saved.find((d, k) => (it.id ? d.id === it.id : k === it.index));
          if (mine) setLocal((m) => ({ ...m, [keyOf(it)]: mine }));
        }
        // A Member's refused save still counts when the footage it carried was all kept (lib/planEditRole.ts).
        return res.ok || Boolean(j?.refusedPlan && j.kept);
      } catch {
        return false;
      }
    };
    const p = queue.current.then(run, run);
    queue.current = p.catch(() => undefined);
    return p;
  };

  const first = data.todayItems.find((it) => it.status !== "skipped");
  const soonest = data.upcoming[0];
  const lead = first ? shown(first).next : data.todayItems.length ? (data.todayItems.length === 1 ? "You skipped today's post." : "You skipped today's posts.") : soonest ? `Nothing planned for today. Next up on ${weekday(soonest.date, "long")}: ${soonest.title}.` : null;

  return (
    <section className="tdy" aria-labelledby="tdy-title">
      <div className="tdy-head">
        <h2 id="tdy-title">Today</h2>
        {lead && <p className="tdy-next">{lead}</p>}
      </div>

      {!data.hasPlan ? (
        <Empty action={<ButtonLink href="/plan" variant="primary" size="sm"><CalendarDays aria-hidden /> Make this week&apos;s plan</ButtonLink>}>
          <b>No plan for this week yet.</b> SOCIA plans what to post each day from your account, then tells you what to film.
        </Empty>
      ) : (
        data.todayItems.map((it) => {
          const item = itemOf(it);
          const { status, next } = shown(it);
          const beats = item?.beats ?? it.detail?.beats ?? [];
          // Only what a save keeps: on a plan with hand-outs, a Member films what was handed to them (app/api/plans PATCH).
          const can = access ? access[it.planId] ?? { open: false as const, mine: [], others: [] } : null;
          const filming = it.kind === "film" && !isPhotoPost(it.format) && beats.length > 0 && (status === "needs_footage" || status === "ready_to_create") && offersFootage(can, item?.id);
          const action = filming ? null : actionOf({ ...it, status }, it.planId, item);
          return (
            <Card key={keyOf(it)} className="tdy-post" aria-labelledby={`tdy-post-${keyOf(it)}`}>
              <div className="tdy-post-head">
                <h3 id={`tdy-post-${keyOf(it)}`}>{it.title}</h3>
                <StatusPill tone={TONE[status]}>{STATUS_LABEL[status]}</StatusPill>
              </div>
              {metaOf(it) && <p className="tdy-meta">{metaOf(it)}</p>}
              {it.hook && it.hook !== it.title && <p className="tdy-hook">Opens with: {it.hook}</p>}
              {/* The post codes (P3) mean nothing here: plainReason says what each stands for, as the Planner does. */}
              {it.detail?.observed.length ? <p className="tdy-why">Why this: {it.detail.observed.map((l) => plainReason(l)).join(" ")}</p> : null}
              {first && it !== first && <p className="tdy-line">{next}</p>}
              {filming && item && (
                <GuidedShots
                  beats={beats}
                  footage={item.footage}
                  built={item.built}
                  resumeKey={item.id}
                  planIds={{ planId: it.planId, postId: item.id ?? null }}
                  idea={item.words ?? ""}
                  title={it.title}
                  direction={item.direction}
                  editing={item.editing}
                  onSave={save(it)}
                  filmable={can && !can.open ? (k) => mayFilmShot(can, item.id, k) : undefined}
                  canBuildVideo={mayBuildVideo(can, item.id)}
                />
              )}
              {action && <div className="tdy-actions"><ButtonLink href={action.href} variant="primary" size="sm">{action.label} <ArrowRight aria-hidden /></ButtonLink></div>}
            </Card>
          );
        })
      )}

      {data.hasPlan && !data.todayItems.length && !data.upcoming.length && (
        <p className="tdy-line">Nothing planned for today or the coming week. <Link href="/plan" className="s-link">Open the Planner</Link> to plan the next one.</p>
      )}

      {data.upcoming.length > 0 && (
        <div className="tdy-soon">
          <div className="tdy-soon-head">
            <h3>Coming up</h3>
            <Link href="/plan" className="s-link">See the whole week</Link>
          </div>
          <ol>
            {data.upcoming.map((it) => (
              <li key={keyOf(it)}>
                <span className="tdy-soon-day">{weekday(it.date)}</span>
                <span className="tdy-soon-main">
                  <b>{it.title}</b>
                  {metaOf(it) && <small>{metaOf(it)}</small>}
                </span>
                <StatusPill tone={TONE[it.status]}>{it.label}</StatusPill>
              </li>
            ))}
          </ol>
        </div>
      )}

      <p className="tdy-more">
        <Link href="/analytics" className="s-link"><BarChart3 aria-hidden /> How your posts are doing</Link>
        <Link href="/studio?mode=edit" className="s-link"><Clapperboard aria-hidden /> Video editor</Link>
      </p>
    </section>
  );
}
