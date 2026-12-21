"use client";

// Filming tasks on made-up data, for looking at the screens without an account (app/dev/team-lab, a 404 in
// production). Nothing here is real: the people, the plan post and the tasks are invented, and the buttons answer
// with the server's own refusal because nobody is signed in.
import { PlanTaskRow, PlanTeamSummary, type PlanTasksState } from "@/components/plan/PlanTasks";
import YourTasks from "@/components/dashboard/YourTasks";
import { Lock } from "lucide-react";
import { useEffect, useState } from "react";
import type { MyTask, PlanTask, Person } from "@/lib/teamWork";
import "@/components/teamwork.css";
import "@/app/(app)/dashboard/dashboard.css";

const NOW = Date.now();
const ago = (h: number) => new Date(NOW - h * 3_600_000).toISOString();
const inDays = (d: number) => new Date(NOW + d * 86_400_000).toISOString().slice(0, 10);

const people = (you: string): Person[] => [
  { userId: "owner", role: "owner", label: you === "owner" ? "You" : "owner@example.com", isYou: you === "owner" },
  { userId: "umar", role: "member", label: you === "umar" ? "You" : "umar@example.com", isYou: you === "umar" },
  { userId: "sara", role: "admin", label: "sara@example.com", isYou: false },
];

const base = { workspaceId: "ws", planId: "plan", itemId: "item-aaaaaaaa", day: "Thursday", title: "Walk in through the door", assignedBy: "owner", note: null, postId: null, doneAt: null, doneBy: null, doneNote: null, createdAt: ago(30), stageAt: ago(2), footageAt: null, reviewNote: null, reviewedBy: null, reviewedAt: null, shotLabel: null };
const tasks: PlanTask[] = [
  { ...base, id: "t1", shot: -1, assigneeId: "umar", status: "open", stage: "footage_uploaded", dueOn: inDays(1), footageAt: ago(3), note: "Film it before we open" },
  { ...base, id: "t2", shot: 1, shotLabel: "The proof", assigneeId: "sara", status: "open", stage: "needs_changes", dueOn: inDays(2), footageAt: ago(20), reviewNote: "Hold the phone still and fill the frame with the screen" },
  { ...base, id: "t3", shot: 3, shotLabel: "The ending", assigneeId: "umar", status: "done", stage: "approved", dueOn: inDays(-1), footageAt: ago(26) },
  // Handed out before the owner rewrote shot 3: its saved name no longer matches.
  { ...base, id: "t4", shot: 2, shotLabel: "The old middle", assigneeId: "sara", status: "open", stage: "assigned", dueOn: inDays(2) },
];
const item = { id: "item-aaaaaaaa", day: "Thursday", title: "Walk in through the door", beats: [{ label: "The hook" }, { label: "The proof" }, { label: "What we did" }, { label: "The ending" }] };
const ownerState: PlanTasksState = { enabled: true, canAssign: true, stages: true, people: people("owner"), tasks };
const memberState: PlanTasksState = { enabled: true, canAssign: false, stages: true, people: people("umar"), tasks };
const noop = async () => undefined;

const mine: MyTask[] = [
  { ...base, id: "m1", shot: 1, shotLabel: "Product demonstration", assigneeId: "umar", status: "open", stage: "needs_changes", dueOn: inDays(1), footageAt: ago(5), reviewNote: "The label is out of focus. Film it again closer, in daylight.", reviewedAt: ago(8), hook: null, direction: null, shotShow: "The product in your hand, turning it so the label faces the camera.", shotSay: "This is the one everyone asks about", planHref: "/plan?plan=plan&post=item-aaaaaaaa&shot=1", studioHref: null, createHref: "/create" },
  { ...base, id: "m2", title: "Behind the counter at 7am", shot: -1, assigneeId: "umar", status: "open", stage: "assigned", dueOn: inDays(3), hook: "Nobody sees this part of the job", direction: "At the counter before opening, phone on the shelf at eye height.", shotShow: null, shotSay: null, planHref: "/plan?plan=plan&post=item-bbbbbbbb", studioHref: "/studio?mode=guide&plan=plan&i=1", createHref: "/create", note: "Ask Dana to open the shutters first" },
  { ...base, id: "m4", title: "The oven at full heat", shot: -1, assigneeId: "umar", status: "done", stage: "approved", dueOn: inDays(-1), footageAt: ago(30), reviewedAt: ago(4), hook: "450 degrees, 90 seconds", direction: null, shotShow: null, shotSay: null, planHref: "/plan?plan=plan&post=item-dddddddd", studioHref: null, createHref: "/create" },
  { ...base, id: "m3", title: "Three toppings, one pizza", shot: 2, shotLabel: "The slice", assigneeId: "umar", status: "open", stage: "footage_uploaded", dueOn: inDays(2), footageAt: ago(1), hook: null, direction: null, shotShow: "A slice pulled from the pizza, cheese stretching, from the side.", shotSay: null, planHref: "/plan?plan=plan&post=item-cccccccc&shot=2", studioHref: null, createHref: "/create" },
];

export default function TeamLab() {
  // Made-up times are counted from the moment the page runs, so it is drawn in the browser only.
  const [here, setHere] = useState(false);
  useEffect(() => setHere(true), []);
  if (!here) return null;
  return (
    <main style={{ maxWidth: 880, margin: "0 auto", padding: "var(--sp-6) var(--sp-4)", display: "flex", flexDirection: "column", gap: "var(--sp-6)" }}>
      <p className="tw-empty">Lab page with made-up people and tasks. Buttons answer with the server&apos;s refusal because nobody is signed in.</p>
      <section aria-label="Planner, the owner's view">
        <h2 className="tw-sub">Planner, the owner&apos;s view of one post</h2>
        <PlanTeamSummary state={ownerState} items={[item]} onOpen={() => undefined} />
        <PlanTaskRow planId="plan" item={item} state={ownerState} reload={noop} />
      </section>
      <section aria-label="Planner, a member's view">
        <h2 className="tw-sub">Planner, a member on the owner&apos;s plan</h2>
        <p className="tw-locked" role="note"><Lock size={14} aria-hidden /><span>The owner or an admin made this plan, so only they can change it. Add your footage to the videos and shots given to you.</span></p>
        <PlanTaskRow planId="plan" item={item} state={memberState} reload={noop} />
      </section>
      <section aria-label="Home, a member's tasks">
        <h2 className="tw-sub">Home, a member&apos;s assigned tasks</h2>
        <YourTasks tasks={mine} staged />
      </section>
    </main>
  );
}
