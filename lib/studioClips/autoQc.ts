// The automatic check of a video SOCIA made, before the person works on it (Noah's brief 2026-12-12, finished-video
// quality control): build, inspect the composition, find meaningful problems, apply safe targeted corrections,
// check the affected parts again, deliver. This file decides which corrections are safe to make without asking and
// makes them; the review itself is renderedReview.ts, the corrections are Tell SOCIA's own operations (instruct.ts).
//
// Safe: changes that keep the video's direction and lose nothing the person can't get back with one undo: a text line
// moved or re-timed (never reworded), captions switched, a graphic's look changed or one graphic removed, a join's
// transition, a clip's own sound level, a sound effect moved, quieter or removed, music lowered, ducked or faded.
// Everything else (another shot, a reordered or removed shot, new words, a new theme, all graphics gone, a remake)
// changes the creative direction and is held for the person's OK. At most SAFE_MAX changes, applied once, then the
// deterministic check (finishedReview.ts repairCut) runs once more over the result. No loop: one review, at most one
// call to turn its fixes into operations, never again for the same video. Pure.

import { applyOps, type EditOp, type InstructClip } from "./instruct";
import { repairCut, type ReviewClip } from "./finishedReview";
import type { PlaylistTrack } from "./audioOps";
import type { Edl } from "./types";
import type { RenderedNote } from "./renderedReviewPlan";

/** At most this many corrections are made without asking. */
export const SAFE_MAX = 6;
/** The version of the check: a video checked by an older one is not checked again on its own. */
export const QC_VERSION = 1;

export type QcRecord = {
  v: number;
  at: string;
  /** what was really looked at */
  looked: { frames: number; sound: boolean };
  /** what SOCIA changed, one line each, in the person's terms */
  applied: string[];
  /** changes SOCIA would make but held for the person's OK: what, and the words to ask Tell SOCIA */
  held: { label: string; ask: string }[];
  /** the person had already changed the video: nothing was applied */
  skippedForEdits?: true;
};

/** Whether an operation keeps the video's direction and can be made without asking. */
export function isSafeOp(op: EditOp, edl: Edl): boolean {
  switch (op.op) {
    case "text_edit": return op.text == null;
    case "captions": case "graphic_edit": case "transition": case "music_fade": return true;
    case "graphic_remove": return op.index !== "all";
    case "volume": return op.index !== "silent" && op.level <= 1.2;
    case "music": return op.on !== false && (op.volume == null || op.volume <= (edl.soundtrack?.musicVolume ?? 1));
    case "sfx_edit": return op.sound == null && (op.volume == null || op.volume <= 1) && op.change !== "louder";
    case "sfx_remove": return op.index !== "all";
    default: return false;
  }
}

/** What a held operation would do, in the person's terms. */
export function heldLabel(op: EditOp): string {
  switch (op.op) {
    case "swap_clip": return `use another shot for cut ${String(op.index)}`;
    case "remove_cut": return `remove cut ${String(op.index)}`;
    case "move_cut": return "change the order of the shots";
    case "trim_cut": return `trim cut ${String(op.index)}`;
    case "text_edit": return `reword text line ${op.index}`;
    case "text_add": return "add a text line";
    case "text_remove": return "remove a text line";
    case "graphic_remove": return "remove every graphic";
    case "graphics": return "add graphics";
    case "theme": return "change the look";
    case "regenerate": return "make the video again";
    default: return op.op.replace(/_/g, " ");
  }
}

/**
 * The review's fixes applied: safe operations (at most SAFE_MAX) made, the rest held, then the deterministic check
 * once more over the result. `ops` are what Tell SOCIA's model read from the review's fixes.
 */
export function applySafeFixes(edl: Edl, ops: EditOp[], clips: InstructClip[], reviewClips: ReviewClip[], audio: { playlist?: PlaylistTrack[] } = {}): { edl: Edl; applied: string[]; held: { label: string }[] } {
  const safe = ops.filter((o) => isSafeOp(o, edl)).slice(0, SAFE_MAX);
  const held = ops.filter((o) => !safe.includes(o)).map((o) => ({ label: heldLabel(o) }));
  if (!safe.length) return { edl, applied: [], held };
  const r = applyOps(edl, safe, clips, audio);
  // The affected parts checked again, deterministically, once.
  const again = repairCut(r.edl, reviewClips);
  return { edl: again.edl, applied: [...r.done, ...again.fixed], held };
}

/** The fixes of a review, as one instruction for Tell SOCIA's model to turn into operations. */
export const fixesInstruction = (notes: RenderedNote[]) => notes.filter((n) => n.verdict === "issue" && n.fix).map((n, i) => `${i + 1}. ${n.fix.replace(/[.;]+$/, "")}`).join("\n").slice(0, 1200);

/** The record read back, bounded. */
export function readQc(v: unknown): QcRecord | null {
  const o = v as Partial<QcRecord> | null;
  if (!o || typeof o !== "object" || typeof o.v !== "number" || typeof o.at !== "string") return null;
  const strs = (x: unknown, n: number) => (Array.isArray(x) ? x.filter((s): s is string => typeof s === "string").slice(0, n).map((s) => s.slice(0, 200)) : []);
  return {
    v: o.v, at: o.at.slice(0, 40),
    looked: { frames: Math.max(0, Math.min(32, Number(o.looked?.frames) || 0)), sound: o.looked?.sound === true },
    applied: strs(o.applied, 12),
    held: (Array.isArray(o.held) ? o.held : []).slice(0, 8).flatMap((h) => (h && typeof h.label === "string" && typeof h.ask === "string" ? [{ label: h.label.slice(0, 120), ask: h.ask.slice(0, 300) }] : [])),
    ...(o.skippedForEdits ? { skippedForEdits: true as const } : {}),
  };
}
