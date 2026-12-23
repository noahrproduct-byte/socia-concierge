"use client";

// Saving one plan post's shots and footage from outside the Planner (Home, the filming page): the same PATCH
// /api/plans the Planner uses. Saves run one after another, each on the plan the last one left, so two uploads
// finishing together never undo each other; the plan the server kept (also when a Member's change was refused, their
// footage still in it, lib/planEditRole.ts) becomes the new base.
import { useRef, useState } from "react";
import type { Deliverable, PlanBeat } from "@/lib/schema";

export type PlanItem = Deliverable["weeklyPlan"][number];
export type PostPatch = { beats?: PlanBeat[]; footage?: string; built?: { project: string; clips: string[] } };
/** Which post of which plan: its stable id when it has one, else its position. */
export type PostRef = { planId: string; id: string | null; index: number };

const matches = (ref: PostRef) => (d: PlanItem, j: number) => (ref.id ? d.id === ref.id : j === ref.index);
const keyOf = (ref: PostRef) => `${ref.planId}:${ref.id ?? ref.index}`;

export function usePlanPostSave(plans: { id: string; weeklyPlan: PlanItem[] }[]) {
  const latest = useRef(new Map(plans.map((p) => [p.id, p.weeklyPlan])));
  /** Posts changed here since the page loaded, as the server kept them. */
  const [local, setLocal] = useState<Record<string, PlanItem>>({});
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const itemOf = (ref: PostRef): PlanItem | undefined => local[keyOf(ref)] ?? latest.current.get(ref.planId)?.find(matches(ref));
  const changed = (ref: PostRef): PlanItem | undefined => local[keyOf(ref)];

  const save = (ref: PostRef) => (patch: PostPatch): Promise<boolean> => {
    const run = async (): Promise<boolean> => {
      const plan = latest.current.get(ref.planId);
      if (!plan) return false;
      const hit = matches(ref);
      const next = plan.map((d, j) => (hit(d, j) ? { ...d, ...(patch.footage !== undefined ? { footage: patch.footage } : {}), ...(patch.beats ? { beats: patch.beats } : {}), ...(patch.built ? { built: patch.built } : {}) } : d));
      try {
        const res = await fetch("/api/plans", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: ref.planId, weeklyPlan: next }) });
        const j = (await res.json().catch(() => null)) as { plan?: { data?: { weeklyPlan?: PlanItem[] } }; refusedPlan?: boolean; kept?: boolean } | null;
        const saved = j?.plan?.data?.weeklyPlan;
        if (saved && (res.ok || j?.refusedPlan)) {
          latest.current.set(ref.planId, saved);
          const mine = saved.find(hit);
          if (mine) setLocal((m) => ({ ...m, [keyOf(ref)]: mine }));
        }
        // A Member's refused save still counts when the footage it carried was all kept.
        return res.ok || Boolean(j?.refusedPlan && j.kept);
      } catch {
        return false;
      }
    };
    const p = queue.current.then(run, run);
    queue.current = p.catch(() => undefined);
    return p;
  };

  return { itemOf, changed, save };
}
