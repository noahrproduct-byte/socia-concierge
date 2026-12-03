// Keeping what a person changed on a cut (./feedback.ts) in
// editing_dna_feedback (supabase/editing-dna-feedback.sql). Server only.
//
// Two entry points:
//   noteEdit      called after a cut is saved by hand. It never throws and never
//                 holds the save up for a reason of its own: recording is
//                 evidence, the person's save is the product.
//   listFeedback  what is kept for a brand, newest first.
//
// Only for a brand whose account Personal Editing DNA is switched on for
// (lib/editingKnowledge/flag.ts). With the server's setting off, which is
// every account today, noteEdit returns before reading or writing anything.

import type { Edl } from "@/lib/studioClips/types";
import { CUT_RETRIEVAL_TIMEOUT_MS } from "@/lib/editingKnowledge/cut";
import { editingKnowledgeFor, editingKnowledgeMasterOn } from "@/lib/editingKnowledge/flag";
import { FEEDBACK_KINDS, netChanges, stepsBetween, type FeedbackKind, type FeedbackValue, type NetChange } from "./feedback";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = any;

export type FeedbackRow = {
  id: string; buildId: string; projectId: string | null; cutRound: number; cutBy: "socia" | "person"; kind: FeedbackKind; path: string | null;
  from: FeedbackValue; to: FeedbackValue; changes: number; madeBy: string; createdAt: string; updatedAt: string;
};

const COLS = "id, build_id, project_id, cut_round, cut_by, kind, path, from_value, to_value, changes, made_by, created_at, updated_at";
const iso = (v: unknown): string => (v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString());
const boxed = (v: FeedbackValue) => ({ v });
const unboxed = (j: unknown): FeedbackValue => ((j as { v?: FeedbackValue } | null)?.v ?? null);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toRow = (r: any): FeedbackRow => ({
  id: r.id, buildId: r.build_id, projectId: r.project_id ?? null, cutRound: r.cut_round, cutBy: r.cut_by, kind: r.kind, path: r.path ?? null,
  from: unboxed(r.from_value), to: unboxed(r.to_value), changes: r.changes, madeBy: r.made_by, createdAt: iso(r.created_at), updatedAt: iso(r.updated_at),
});
const isKind = (k: unknown): k is FeedbackKind => (FEEDBACK_KINDS as readonly unknown[]).includes(k);

export type EditNoted = {
  /**
   * off: not switched on for the brand, nothing read. nothing: the save changed none of the listed things.
   * late: the recorder did not finish within its time limit; the save was not kept waiting for it.
   */
  outcome: "off" | "nothing" | "recorded" | "failed" | "late";
  inserted: number; updated: number; deleted: number;
};
const NONE = { inserted: 0, updated: 0, deleted: 0 };

export type EditArgs = {
  /** The brand: the owner and the workspace the cut belongs to. */
  ownerId: string; wsId: string | null | undefined;
  /** The person who saved the cut. */
  viewerId: string | null | undefined;
  buildId: string; projectId?: string | null;
  /** How many times SOCIA has made this cut again (0 for the first making). */
  cutRound?: number | null;
  /** Who made the cut the person changed. */
  cutBy: "socia" | "person";
  /** The cut before this save, and as saved. */
  before: Edl | null | undefined; after: Edl | null | undefined;
};

/** How long a save may be kept waiting for the recorder: the same limit as a cut's own knowledge. */
export const NOTE_EDIT_TIMEOUT_MS = CUT_RETRIEVAL_TIMEOUT_MS;

/**
 * Records what a save by hand changed on a cut, as its net change on that cut. Never throws: whatever goes wrong is
 * written to the server log and answered as "failed". `access` is the server's own access (service role), or a
 * function that makes it.
 *
 * This runs inside every customer's save, so:
 *   - with the server's setting off it returns at once: nothing is read and the server's access is not even made;
 *   - it never keeps a save waiting longer than `timeoutMs` (answer "late"). What it was doing may still finish
 *     afterwards or may not; either way the save is already answered.
 */
export async function noteEdit(access: Supa | null | (() => Supa | null), a: EditArgs, opts: { timeoutMs?: number } = {}): Promise<EditNoted> {
  if (!editingKnowledgeMasterOn()) return { outcome: "off", ...NONE };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<EditNoted>((resolve) => { timer = setTimeout(() => resolve({ outcome: "late", ...NONE }), opts.timeoutMs ?? NOTE_EDIT_TIMEOUT_MS); });
  try { return await Promise.race([record(access, a), late]); } finally { clearTimeout(timer); }
}

async function record(access: Supa | null | (() => Supa | null), a: EditArgs): Promise<EditNoted> {
  try {
    const svc: Supa | null = typeof access === "function" ? access() : access;
    if (!svc || !a.wsId || !a.ownerId || !a.viewerId || !a.buildId) return { outcome: "off", ...NONE };
    if (!(await editingKnowledgeFor(svc, { ownerId: a.ownerId, wsId: a.wsId })).on) return { outcome: "off", ...NONE };
    const steps = stepsBetween(a.before, a.after);
    if (!steps.length) return { outcome: "nothing", ...NONE };
    const round = Number.isInteger(a.cutRound) && (a.cutRound as number) >= 0 ? (a.cutRound as number) : 0;
    const kept = await svc.from("editing_dna_feedback").select("kind, from_value, to_value, changes").eq("user_id", a.ownerId).eq("workspace_id", a.wsId).eq("build_id", a.buildId).eq("cut_round", round);
    if (kept.error) throw new Error(kept.error.message);
    const have: NetChange[] = ((kept.data ?? []) as { kind: unknown; from_value: unknown; to_value: unknown; changes: number }[])
      .filter((r) => isKind(r.kind)).map((r) => ({ kind: r.kind as FeedbackKind, from: unboxed(r.from_value), to: unboxed(r.to_value), changes: r.changes }));
    const done = { ...NONE };
    for (const op of netChanges(have, steps)) {
      const at = (q: Supa) => q.eq("user_id", a.ownerId).eq("workspace_id", a.wsId).eq("build_id", a.buildId).eq("cut_round", round).eq("kind", op.kind);
      if (op.op === "insert") {
        const { error } = await svc.from("editing_dna_feedback").insert({
          workspace_id: a.wsId, user_id: a.ownerId, build_id: a.buildId, project_id: a.projectId ?? null, cut_round: round, cut_by: a.cutBy,
          kind: op.kind, path: op.path, from_value: boxed(op.from), to_value: boxed(op.to), made_by: a.viewerId,
        });
        if (error) throw new Error(error.message);
        done.inserted += 1;
      } else if (op.op === "update") {
        const { error } = await at(svc.from("editing_dna_feedback").update({ to_value: boxed(op.to), changes: op.changes, made_by: a.viewerId }));
        if (error) throw new Error(error.message);
        done.updated += 1;
      } else {
        const { error } = await at(svc.from("editing_dna_feedback").delete());
        if (error) throw new Error(error.message);
        done.deleted += 1;
      }
    }
    return { outcome: done.inserted + done.updated + done.deleted ? "recorded" : "nothing", ...done };
  } catch (e) {
    console.error("[editing-dna] a hand edit was not recorded as feedback:", e instanceof Error ? e.message : e);
    return { outcome: "failed", ...NONE };
  }
}

export type FeedbackList = { ok: true; data: FeedbackRow[] } | { ok: false; error: string };

/** What is kept for one brand, newest first, at most `limit` (1 to 500). The caller has already decided who may ask. */
export async function listFeedback(svc: Supa, brand: { ownerId: string; wsId: string }, limit = 200): Promise<FeedbackList> {
  const n = Math.min(500, Math.max(1, Math.floor(limit) || 1));
  const { data, error } = await svc.from("editing_dna_feedback").select(COLS).eq("user_id", brand.ownerId).eq("workspace_id", brand.wsId)
    .order("updated_at", { ascending: false }).order("id", { ascending: true }).limit(n);
  if (error) return { ok: false, error: `SOCIA couldn't read the editing feedback: ${error.message}` };
  return { ok: true, data: ((data ?? []) as unknown[]).map(toRow) };
}
