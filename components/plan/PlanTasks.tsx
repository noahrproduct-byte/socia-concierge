"use client";

// Who films each plan post, or each of its shots (lib/teamWorkServer). On every post of a saved plan: who has the
// video and each shot, where each stands (lib/teamWork.ts stages), when footage came in, and, for the owner and
// Admins of a workspace with more than one person, "Hand out filming" and the review (Approve, Ask for changes). The
// person it's for sends it for review or completes it here or on Home. The server checks role, plan and workspace
// again on every change. A task's stage is never the post's approval or publishing.

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, UserRound } from "lucide-react";
import { Button, Field, Select, Input, Textarea } from "@/components/system";
import {
  dueLabel, footageWhen, nextDateFor, sameShot, stageGroup, stageLabel, taskWork, TASK_NOTE_MAX, TASK_REVIEW_MAX, WHOLE_VIDEO,
  type Person, type PlanTask, type TaskStage,
} from "@/lib/teamWork";
import "../teamwork.css";

export type PlanTasksState = { enabled: boolean; canAssign: boolean; stages?: boolean; people: Person[]; tasks: PlanTask[] };

/** One plan's tasks and who can take them; nothing while loading or without a team. */
export function usePlanTasks(planId: string | null) {
  const [state, setState] = useState<PlanTasksState | null>(null);
  // The plan whose team answer is in (null state included: no team); until then who has what isn't known yet.
  const [readFor, setReadFor] = useState<string | null>(null);
  const reload = useCallback(async () => {
    if (!planId) { setState(null); return; }
    const r = await fetch(`/api/tasks?plan=${encodeURIComponent(planId)}`).catch(() => null);
    const j = r?.ok ? ((await r.json().catch(() => null)) as PlanTasksState | null) : null;
    setState(j?.enabled ? j : null);
    setReadFor(planId);
  }, [planId]);
  useEffect(() => { void reload(); }, [reload]);
  return { state, reload, known: !planId || readFor === planId };
}

async function send(url: string, method: string, body?: unknown): Promise<string | null> {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined }).catch(() => null);
  if (r?.ok) return null;
  const j = r ? ((await r.json().catch(() => null)) as { error?: string } | null) : null;
  return j?.error ?? "SOCIA couldn't save that. Try again.";
}

type Item = { id?: string; day: string; beats?: { label: string }[] };

export function PlanTaskRow({ planId, item, state, reload }: {
  planId: string;
  item: Item;
  state: PlanTasksState;
  reload: () => Promise<void>;
}) {
  const tasks = state.tasks.filter((t) => t.itemId === item.id).sort((a, b) => a.shot - b.shot);
  const [form, setForm] = useState<{ shot: number; who: string; due: string; note: string; editing: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const others = state.people.filter((p) => !p.isYou);

  if (!item.id) return null;
  // Handing a post to yourself alone isn't teamwork: the control waits for a second person.
  const offer = state.canAssign && others.length > 0;
  if (!tasks.length && !offer) return null;

  const shots = state.stages ? item.beats ?? [] : [];
  const taken = new Set(tasks.map((t) => t.shot));
  const choices = [WHOLE_VIDEO, ...shots.map((_, k) => k)].filter((k) => !taken.has(k));

  const open = (t: PlanTask | null, shot: number) => {
    setForm({ shot, who: t?.assigneeId ?? others[0]?.userId ?? "", due: t?.dueOn ?? nextDateFor(item.day) ?? "", note: t?.note ?? "", editing: Boolean(t) });
    setError(null);
  };
  const run = async (fn: () => Promise<string | null>) => {
    setBusy(true); setError(null);
    const err = await fn();
    if (err) setError(err);
    else { setForm(null); await reload(); }
    setBusy(false);
  };
  const what = (shot: number) => (shot < 0 ? "The whole video" : `Shot ${shot + 1}: ${shots[shot]?.label ?? ""}`.replace(/: $/, ""));

  return (
    <div className="tw-block">
      {tasks.map((t) => <TaskLine key={t.id} t={t} state={state} busy={busy} moved={!sameShot(item.beats, t.shot, t.shotLabel)} gone={t.shot >= 0 && !item.beats?.[t.shot]} onEdit={() => open(t, t.shot)} run={run} />)}
      {form ? (
        <form className="tw-assign" onSubmit={(e) => { e.preventDefault(); void run(() => send("/api/tasks", "POST", { planId, itemId: item.id, shot: form.shot, assigneeId: form.who, dueOn: form.due || null, note: form.note })); }}>
          <div className="tw-assign-row">
            {shots.length > 0 && !form.editing ? (
              <Field label="What to film">
                <Select value={String(form.shot)} onChange={(e) => setForm({ ...form, shot: Number(e.target.value) })}>
                  {choices.map((k) => <option key={k} value={k}>{what(k)}</option>)}
                </Select>
              </Field>
            ) : null}
            <Field label="Who films it">
              <Select value={form.who} onChange={(e) => setForm({ ...form, who: e.target.value })} required>
                {state.people.map((p) => <option key={p.userId} value={p.userId}>{p.label}</option>)}
              </Select>
            </Field>
            <Field label="Deadline" optional>
              <Input type="date" value={form.due} onChange={(e) => setForm({ ...form, due: e.target.value })} />
            </Field>
          </div>
          {form.editing && shots.length > 0 && <p className="tw-sub-line">{what(form.shot)}</p>}
          <Field label="Note for them" optional>
            <Textarea rows={2} maxLength={TASK_NOTE_MAX} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="Anything they should know, like when the shop is quiet" />
          </Field>
          <div className="tw-actions">
            <Button type="submit" variant="primary" size="sm" busy={busy} disabled={busy || !form.who}>{form.editing ? "Save" : "Hand it over"}</Button>
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setForm(null)}>Cancel</Button>
          </div>
          {error && <p className="tw-err" role="alert">{error}</p>}
        </form>
      ) : (
        offer && choices.length > 0 && (
          <div className="tw-line">
            <Button size="sm" variant="secondary" onClick={() => open(null, choices[0])}><UserRound size={13} aria-hidden /> {shots.length ? "Hand out filming" : "Hand to someone"}</Button>
          </div>
        )
      )}
      {error && !form && <p className="tw-err" role="alert">{error}</p>}
    </div>
  );
}

function TaskLine({ t, state, busy, moved = false, gone = false, onEdit, run }: {
  t: PlanTask;
  state: PlanTasksState;
  busy: boolean;
  /** the shot was rewritten or moved since it was handed out (lib/teamWork.ts sameShot) */
  moved?: boolean;
  /** the shot is no longer in the video at all */
  gone?: boolean;
  onEdit: () => void;
  run: (fn: () => Promise<string | null>) => Promise<void>;
}) {
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  const person = state.people.find((p) => p.userId === t.assigneeId);
  const who = person?.isYou ? "You" : person?.label ?? "Someone who left";
  const dueAt = dueLabel(t.dueOn);
  const done = stageGroup(t.stage) === "done";
  const staged = Boolean(state.stages);
  const mine = Boolean(person?.isYou);
  const move = (stage: TaskStage, n?: string) => run(() => send(`/api/tasks/${t.id}`, "PATCH", { stage, ...(n ? { note: n } : {}) }));
  const footage = footageWhen(t.footageAt);

  return (
    <div className="tw-line">
      {done ? <CheckCircle2 size={14} aria-hidden className="tw-ok" /> : <UserRound size={14} aria-hidden />}
      <p>
        <b>{who}</b> {mine ? "film" : "films"} {taskWork(t).replace(/^Film /, "")}.
        {" "}<span className={`tw-stage is-${t.stage}`}>{staged ? stageLabel(t.stage) : done ? "Filmed" : "Not filmed yet"}</span>.
        {dueAt && !done ? <span className={dueAt.late ? "tw-late" : undefined}> {dueAt.text}.</span> : null}
        {footage ? <span className="tw-note"> {footage}.</span> : null}
        {t.postId ? <span className="tw-note"> Footage added to a draft.</span> : null}
        {gone && !done ? <span className="tw-late"> This shot is no longer in the video.{state.canAssign ? " Use Take back to remove the task." : ""}</span>
          : moved && !done ? <span className="tw-late"> This shot changed after it was handed out, so footage can&apos;t be added to it.{state.canAssign ? " Use Change to hand it out again." : " Ask the owner or an admin to hand it out again."}</span> : null}
        {t.stage === "needs_changes" && t.reviewNote ? <span className="tw-note"> Asked for: “{t.reviewNote}”</span> : t.note && !done ? <span className="tw-note"> “{t.note}”</span> : null}
      </p>
      <span className="tw-actions">
        {state.canAssign && staged && t.stage === "footage_uploaded" && (
          <>
            <Button size="sm" variant="primary" busy={busy} disabled={busy} onClick={() => void move("approved")}>Approve footage</Button>
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => setAsking(true)}>Ask for changes</Button>
          </>
        )}
        {state.canAssign && staged && t.stage === "approved" && <Button size="sm" variant="secondary" busy={busy} disabled={busy} onClick={() => void move("completed")}>Mark completed</Button>}
        {mine && staged && t.footageAt && (t.stage === "assigned" || t.stage === "in_progress" || (t.stage === "needs_changes" && (!t.reviewedAt || Date.parse(t.footageAt) > Date.parse(t.reviewedAt)))) && (
          <Button size="sm" variant="primary" busy={busy} disabled={busy} onClick={() => void move("footage_uploaded")}>Send for review</Button>
        )}
        {state.canAssign && !done && !gone && <Button size="sm" variant="ghost" disabled={busy} onClick={onEdit}>Change</Button>}
        {state.canAssign && !done && <Button size="sm" variant="ghost" busy={busy} disabled={busy} onClick={() => void run(() => send(`/api/tasks/${t.id}`, "DELETE"))}>Take back</Button>}
      </span>
      {asking && (
        <form className="tw-done-note" onSubmit={(e) => { e.preventDefault(); void move("needs_changes", note).then(() => setAsking(false)); }}>
          <Field label="What should change">
            <Textarea rows={2} maxLength={TASK_REVIEW_MAX} value={note} onChange={(e) => setNote(e.target.value)} placeholder="For example: film it closer to the counter, in daylight" required />
          </Field>
          <div className="tw-actions">
            <Button type="submit" size="sm" variant="primary" busy={busy} disabled={busy || !note.trim()}>Send back</Button>
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setAsking(false)}>Cancel</Button>
          </div>
        </form>
      )}
    </div>
  );
}

/** "2 videos wait for your review", counting videos, not the shot tasks on them. */
const reviewLine = (videos: number) => `${videos === 1 ? "1 video waits" : `${videos} videos wait`} for your review`;

/**
 * Footage waiting for the owner's or an Admin's review, above the posts: one line per video, opening its post. Shown
 * only while something waits; who has each video is on its row in the week list.
 */
export function PlanTeamSummary({ state, items, onOpen }: {
  state: PlanTasksState;
  items: { id?: string; title?: string; hook?: string }[];
  onOpen: (index: number) => void;
}) {
  if (!state.canAssign || !state.stages || !state.tasks.length) return null;
  const at = new Map(items.map((p, i) => [p.id, i]));
  const tasks = state.tasks.filter((t) => at.has(t.itemId));
  if (!tasks.length) return null;
  // Only footage waiting for the owner shows here: who has what is on each post's row (Noah, 2026-12-23: important things only).
  const review = tasks.filter((t) => stageGroup(t.stage) === "review");
  if (!review.length) return null;
  // One line per video: a video with two shots waiting reads once, with both shots named.
  const byVideo = [...new Set(review.map((t) => t.itemId))].map((id) => review.filter((t) => t.itemId === id));
  const line = (group: PlanTask[]) => {
    const i = at.get(group[0].itemId)!;
    const post = items[i];
    const name = (t: PlanTask) => {
      const person = state.people.find((p) => p.userId === t.assigneeId);
      return person?.isYou ? "You" : person?.label ?? "Someone who left";
    };
    return (
      <li key={group[0].itemId}>
        <button type="button" className="tw-sum-open" onClick={() => onOpen(i)}>
          <b>{post.title?.trim() || post.hook?.trim() || `Video ${i + 1}`}</b>
        </button>{" "}
        <span>{group.map((t) => `${name(t)}, ${taskWork(t).replace(/^Film /, "")}`).join("; ")}. <span className={`tw-stage is-${group[0].stage}`}>{stageLabel(group[0].stage)}</span>.</span>
      </li>
    );
  };
  return (
    <section className="tw-summary" aria-label="Footage waiting for your review">
      <h3 className="tw-sum-title">{reviewLine(byVideo.length)}</h3>
      <ul className="tw-sum-list">{byVideo.map(line)}</ul>
    </section>
  );
}
