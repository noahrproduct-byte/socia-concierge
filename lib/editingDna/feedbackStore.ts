// Keeping what a person changed on a cut by hand (./feedback.ts) in
// editing_dna_feedback (supabase/editing-dna-feedback.sql). Server only.
//
// Two entry points:
//   noteEdit      called after a save that names things the person changed by
//                 hand. It never throws and never holds the save up for a
//                 reason of its own: recording is evidence, the person's save
//                 is the product.
//   listFeedback  what is kept for a brand, newest first.
//
// What is recorded. Many things save a cut through the same route, and most
// of them are SOCIA saving a cut it worked out itself (Help me make a video,
// the automatic text and fix step, a storyboard, a batch). Recording those as
// a person's change would make up an observation. So:
//   - the route calls noteEdit only for a save whose request names the things
//     the person changed by hand (`byHand`, a list of FEEDBACK_KINDS), and a
//     step is written only for a thing on that list;
//   - only the video editor's own save sends the list
//     (components/studio/ClipBuilder.tsx). It lists a thing when the person
//     used that thing's own control since the last save, and sends no list at
//     all when anything else that can move those things went into the same
//     unsaved edit: something SOCIA worked out (a theme given to a cut on
//     opening, captions switched on when words arrive, an answer from Ask
//     SOCIA, a theme or saved look applied whole, a theme's re-cut, cuts moved
//     onto the beat, the Finish panel, a clip swapped in, a restored draft),
//     or an undo or redo.
// This is the editor's own bookkeeping and the server has no second way to
// tell. It fails towards silence: a control the editor does not list costs a
// record. What it cannot rule out is said in
// docs/editing-knowledge/PERSONAL-DNA.md, "What a person changes by hand".
//
// "Before" is the cut as it was stored when the save arrived, not the cut the
// person's editor opened. If someone else saved the same thing in between,
// the step for a listed thing runs from their value to this person's.
//
// What a record is. One row for each listed thing on one making of one cut:
// its state before the earliest recorded save that changed it, and its state
// after the latest. Each save's step is written with one upsert carrying the
// save's time, and the row merges it itself in the database
// (socia_dna_feedback_merge), so recorders that run at the same moment or out
// of order end at the same row. Nothing is read here before writing. Who on
// the team made the change is not kept.
//
// Only for a brand whose account Personal Editing DNA is switched on for
// (lib/editingKnowledge/flag.ts). With the server's setting off, which is
// every account today, noteEdit returns before reading or writing anything.

import type { Edl } from "@/lib/studioClips/types";
import { CUT_RETRIEVAL_TIMEOUT_MS } from "@/lib/editingKnowledge/cut";
import { editingKnowledgeFor, editingKnowledgeMasterOn } from "@/lib/editingKnowledge/flag";
import { handKinds, stepsBetween, type FeedbackKind, type FeedbackValue } from "./feedback";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = any;

export type FeedbackRow = {
  id: string; buildId: string; cutRound: number; cutBy: "socia" | "person"; kind: FeedbackKind; path: string | null;
  /** The state before the earliest recorded save that changed it, and after the latest; and those two saves' times. */
  from: FeedbackValue; to: FeedbackValue; firstAt: string; lastAt: string;
  /** How many recorded saves changed it. */
  changes: number; createdAt: string; updatedAt: string;
};

const COLS = "id, build_id, cut_round, cut_by, kind, path, from_value, from_at, to_value, to_at, changes, created_at, updated_at";
const iso = (v: unknown): string => (v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString());
const boxed = (v: FeedbackValue) => ({ v });
const unboxed = (j: unknown): FeedbackValue => ((j as { v?: FeedbackValue } | null)?.v ?? null);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toRow = (r: any): FeedbackRow => ({
  id: r.id, buildId: r.build_id, cutRound: r.cut_round, cutBy: r.cut_by, kind: r.kind, path: r.path ?? null,
  from: unboxed(r.from_value), to: unboxed(r.to_value), firstAt: iso(r.from_at), lastAt: iso(r.to_at), changes: r.changes, createdAt: iso(r.created_at), updatedAt: iso(r.updated_at),
});

export type EditNoted = {
  /**
   * off: not recorded because it is not switched on for the brand, or there is no brand, cut or server access to
   *   record with. With the server's setting off nothing was read to find that out; with it on, the account list was.
   * nothing: the save changed none of the things it named as changed by hand, or named none.
   * late: the recorder did not finish within its time limit; the save was not kept waiting for it.
   */
  outcome: "off" | "nothing" | "recorded" | "failed" | "late";
  /** How many things' steps were written. On "failed" this is how many were written before the failure. */
  steps: number;
};

export type EditArgs = {
  /** The brand: the owner and the workspace the cut belongs to. */
  ownerId: string; wsId: string | null | undefined;
  buildId: string;
  /** How many times SOCIA has made this cut again (0 for the first making). */
  cutRound?: number | null;
  /** Who made the cut the person changed. */
  cutBy: "socia" | "person";
  /** The things the editor says the person changed by hand in this save. A step is written for these and no others. */
  kinds: readonly FeedbackKind[] | null | undefined;
  /** The cut as it was stored before this save, and as saved. */
  before: Edl | null | undefined; after: Edl | null | undefined;
  /** The time the save was written with (the cut's own updated_at): what orders one save's step against another's. */
  savedAt: string | null | undefined;
};

/** How long a save may be kept waiting for the recorder: the same limit as a cut's own knowledge. */
export const NOTE_EDIT_TIMEOUT_MS = CUT_RETRIEVAL_TIMEOUT_MS;

/**
 * Records what a save changed on a cut, of the things it names as changed by hand. Never throws: whatever goes wrong is written to the server log and
 * answered as "failed". `access` is the server's own access (service role), or a function that makes it.
 *
 * This runs inside a customer's save, so:
 *   - with the server's setting off it returns at once: nothing is read and the server's access is not even made;
 *   - it never keeps a save waiting longer than `timeoutMs` (answer "late"). What it was doing may still finish
 *     afterwards, even after a later save's recorder; the row comes out the same either way, because each step is
 *     merged by the time of its own save.
 */
export async function noteEdit(access: Supa | null | (() => Supa | null), a: EditArgs, opts: { timeoutMs?: number } = {}): Promise<EditNoted> {
  if (!editingKnowledgeMasterOn()) return { outcome: "off", steps: 0 };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<EditNoted>((resolve) => { timer = setTimeout(() => resolve({ outcome: "late", steps: 0 }), opts.timeoutMs ?? NOTE_EDIT_TIMEOUT_MS); });
  try { return await Promise.race([record(access, a), late]); } finally { clearTimeout(timer); }
}

async function record(access: Supa | null | (() => Supa | null), a: EditArgs): Promise<EditNoted> {
  let written = 0;
  try {
    const svc: Supa | null = typeof access === "function" ? access() : access;
    if (!svc || !a.wsId || !a.ownerId || !a.buildId) return { outcome: "off", steps: 0 };
    if (!(await editingKnowledgeFor(svc, { ownerId: a.ownerId, wsId: a.wsId })).on) return { outcome: "off", steps: 0 };
    const named = handKinds(a.kinds);
    const steps = stepsBetween(a.before, a.after).filter((s) => named.includes(s.kind));
    if (!steps.length) return { outcome: "nothing", steps: 0 };
    // A step with no time of its own cannot be put in order, so it is not written on a guess.
    const at = typeof a.savedAt === "string" && !Number.isNaN(Date.parse(a.savedAt)) ? new Date(a.savedAt).toISOString() : null;
    if (!at) throw new Error("the save carried no time");
    const round = Number.isInteger(a.cutRound) && (a.cutRound as number) >= 0 ? (a.cutRound as number) : 0;
    for (const s of steps) {
      const { error } = await svc.from("editing_dna_feedback").upsert({
        workspace_id: a.wsId, user_id: a.ownerId, build_id: a.buildId, cut_round: round, cut_by: a.cutBy,
        kind: s.kind, path: s.path, from_value: boxed(s.from), from_at: at, to_value: boxed(s.to), to_at: at,
      }, { onConflict: "build_id,cut_round,kind" });
      if (error) throw new Error(error.message);
      written += 1;
    }
    return { outcome: "recorded", steps: written };
  } catch (e) {
    console.error("[editing-dna] a hand edit was not recorded as feedback:", e instanceof Error ? e.message : e);
    return { outcome: "failed", steps: written };
  }
}

export type FeedbackList = { ok: true; data: FeedbackRow[] } | { ok: false; error: string };

/**
 * What is kept for one brand, newest first, at most `limit` (1 to 500): the things that are, in the end, changed. A
 * thing put back where it started is left out. The caller has already decided who may ask.
 */
export async function listFeedback(svc: Supa, brand: { ownerId: string; wsId: string }, limit = 200): Promise<FeedbackList> {
  const n = Math.min(500, Math.max(1, Math.floor(limit) || 1));
  const { data, error } = await svc.from("editing_dna_feedback").select(COLS).eq("user_id", brand.ownerId).eq("workspace_id", brand.wsId).eq("net", true)
    .order("updated_at", { ascending: false }).order("id", { ascending: true }).limit(n);
  if (error) return { ok: false, error: `SOCIA couldn't read the editing feedback: ${error.message}` };
  return { ok: true, data: ((data ?? []) as unknown[]).map(toRow) };
}
