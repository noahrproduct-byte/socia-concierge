"use client";

// Your assigned tasks (lib/teamWorkServer myTasks): the plan's videos and single shots handed to you, one line each
// ("Walk in through the door, Film shot 2, Demo, Needs footage"), with exactly what to film as the plan has it now,
// the note from whoever handed it out and any changes they asked for. Add footage opens the post in the Planner at
// that shot; Send for review tells the owner; Mark completed closes it. Finishing a filming task never approves,
// schedules or publishes the post.

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Clapperboard, PenSquare, Upload } from "lucide-react";
import { Button, ButtonLink, Card, CardHeader, Textarea, Field } from "@/components/system";
import { dueLabel, footageWhen, stageLabel, taskWork, TASK_NOTE_MAX, type MyTask, type TaskStage } from "@/lib/teamWork";
import "../teamwork.css";

export default function YourTasks({ tasks, staged = false }: { tasks: MyTask[]; /** tasks have stages (supabase/team-assignments.sql) */ staged?: boolean }) {
  return (
    <Card id="your-tasks" className="dash-lift">
      <CardHeader title="Your assigned tasks" actions={<a href="/plan" className="s-link">Plan</a>} />
      <ul className="tw-tasks">
        {tasks.map((t) => <TaskItem key={t.id} t={t} staged={staged} />)}
      </ul>
    </Card>
  );
}

function TaskItem({ t, staged }: { t: MyTask; staged: boolean }) {
  const router = useRouter();
  const [marking, setMarking] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const due = t.stage === "approved" || t.stage === "completed" ? null : dueLabel(t.dueOn);
  // The time is the viewer's own, so it is written once the page runs in their browser (the server's zone is not theirs).
  const [here, setHere] = useState(false);
  useEffect(() => setHere(true), []);
  const footage = here ? footageWhen(t.footageAt) : null;
  const shot = t.shot >= 0;

  const save = async (key: string, body: Record<string, unknown>) => {
    setBusy(key); setError(null);
    const r = await fetch(`/api/tasks/${t.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    if (!r?.ok) {
      const j = r ? ((await r.json().catch(() => null)) as { error?: string } | null) : null;
      setError(j?.error ?? "SOCIA couldn't save that. Try again.");
      setBusy(null);
      return;
    }
    router.refresh();
  };
  const complete = () => save("done", staged ? { stage: "completed", note } : { status: "done", note });
  const canSend: TaskStage[] = ["assigned", "in_progress", "needs_changes"];
  // Sent back: it goes for review again once footage came in after they asked.
  const hasNewFootage = Boolean(t.footageAt) && (t.stage !== "needs_changes" || !t.reviewedAt || Date.parse(t.footageAt!) > Date.parse(t.reviewedAt));

  return (
    <li className="tw-task">
      <div className="tw-task-head">
        <h4>{t.title}</h4>
        <span className={`tw-task-meta${due?.late ? " tw-late" : ""}`} suppressHydrationWarning>
          {[taskWork(t), staged ? null : t.day ? `${t.day}'s post` : null].filter(Boolean).join(", ")}
          {staged && <>, <span className={`tw-stage is-${t.stage}`}>{stageLabel(t.stage)}</span></>}
          {due ? `. ${due.text}` : ""}
        </span>
      </div>
      {t.stage === "needs_changes" && t.reviewNote && <p className="tw-asked"><b>Asked for:</b> “{t.reviewNote}”</p>}
      {shot ? (
        <>
          {t.shotShow && <p><b>What to film:</b> {t.shotShow}</p>}
          {t.shotSay && <p><b>Say:</b> “{t.shotSay}”</p>}
          {!t.shotShow && <p className="tw-empty">This shot isn&apos;t in the plan any more. Ask whoever handed it to you.</p>}
        </>
      ) : (
        <>
          {t.hook && <p><b>Hook:</b> {t.hook}</p>}
          {t.direction && <p><b>Where to film:</b> {t.direction}</p>}
        </>
      )}
      {t.note && <p><b>Note:</b> “{t.note}”</p>}
      {footage && <p className="tw-task-meta">{footage}.</p>}
      {marking ? (
        <form className="tw-done-note" onSubmit={(e) => { e.preventDefault(); void complete(); }}>
          <Field label="Where the footage is" optional>
            <Textarea rows={2} maxLength={TASK_NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} placeholder="For example: sent to you on WhatsApp" />
          </Field>
          <div className="tw-actions">
            <Button type="submit" size="sm" variant="primary" busy={busy === "done"} disabled={busy != null}>Mark completed</Button>
            <Button type="button" size="sm" variant="ghost" disabled={busy != null} onClick={() => setMarking(false)}>Cancel</Button>
          </div>
        </form>
      ) : (
        <div className="tw-actions">
          {t.stage !== "footage_uploaded" && t.stage !== "approved" && <ButtonLink href={t.planHref} size="sm" variant={hasNewFootage && staged ? "secondary" : "primary"}><Upload aria-hidden /> Add footage</ButtonLink>}
          {staged && canSend.includes(t.stage) && hasNewFootage && (
            <Button size="sm" variant="primary" busy={busy === "review"} disabled={busy != null} onClick={() => void save("review", { stage: "footage_uploaded" })}>Send for review</Button>
          )}
          {!shot && t.stage !== "footage_uploaded" && <ButtonLink href={t.createHref} size="sm"><PenSquare aria-hidden /> Make the post</ButtonLink>}
          {!shot && t.studioHref && <ButtonLink href={t.studioHref} size="sm" variant="ghost"><Clapperboard aria-hidden /> Shot list</ButtonLink>}
          {t.stage === "footage_uploaded" && <p className="tw-task-meta">Sent for review. You&apos;ll get a bell when they approve it or ask for changes.</p>}
          {t.stage === "approved" && <p className="tw-task-meta">Your footage was approved. Mark it completed when your part is done.</p>}
          {t.stage !== "needs_changes" && <Button size="sm" variant={t.stage === "approved" ? "primary" : "ghost"} disabled={busy != null} onClick={() => setMarking(true)}>{staged ? "Mark completed" : "Filmed it somewhere else"}</Button>}
        </div>
      )}
      {error && <p className="tw-err" role="alert">{error}</p>}
    </li>
  );
}
