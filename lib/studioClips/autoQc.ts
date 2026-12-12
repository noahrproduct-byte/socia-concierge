// The automatic check of a video SOCIA made, before the person works on it (Noah's brief 2026-12-12, finished-video
// quality control): build, inspect the composition, find meaningful problems, apply safe targeted corrections,
// check the affected parts again, deliver. This file decides which corrections are safe to make without asking and
// makes them; the review itself is renderedReview.ts, the corrections are Tell SOCIA's own operations (instruct.ts).
//
// Safe: changes that keep the video's direction and lose nothing the person can't get back with one undo: a text line
// moved or re-timed (never reworded), a caption style, a graphic's look changed or one graphic removed, a join's
// transition, one shot's own sound made quieter, one sound effect moved, made quieter or removed, music quieter,
// ducked or faded. Never louder than it is, never "all" of anything. Everything else (another shot, a reordered or
// removed shot, new words, captions off, a new theme, a remake) changes the creative direction and is held for the
// person's OK. At most SAFE_MAX changes, then the deterministic check (finishedReview.ts repairCut) runs once more over
// the result. No loop: one review, at most one call to turn its fixes into operations, never again for the same video.
// The server never saves the result: it goes back to the editor, which makes it one undo step only if the cut is still
// exactly what it sent, and saves it through the person's own save. Pure.

import { applyOps, type EditOp, type InstructClip } from "./instruct";
import { repairCut, type ReviewClip } from "./finishedReview";
import { sfxClips, type PlaylistTrack } from "./audioOps";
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
  /** the safe fixes SOCIA worked out and sent back to the editor, one line each, in the person's terms (the editor
   *  makes them only on an untouched cut; it says which) */
  safe: string[];
  /** changes SOCIA would make but held for the person's OK: what, and the words to ask Tell SOCIA */
  held: { label: string; ask: string }[];
  /** the person had already changed the video: no fixes were worked out */
  skippedForEdits?: true;
  /** the check has started and claimed the video; it never starts again, even if it fails */
  pending?: true;
};

/** Whether an operation keeps the video's direction and can be made without asking. */
export function isSafeOp(op: EditOp, edl: Edl): boolean {
  switch (op.op) {
    case "text_edit": return op.text == null;
    // A caption style is safe; switching captions on or off changes what the video says (held, below).
    case "caption_style": case "graphic_edit": case "transition": case "music_fade": return true;
    case "graphic_remove": return op.index !== "all";
    // One shot's own sound, never louder than it is now.
    case "volume": { if (typeof op.index !== "number") return false; const seg = edl.segments[op.index - 1]; return Boolean(seg) && op.level <= (seg.volume ?? 1); }
    case "music": return op.on !== false && (op.volume == null || op.volume <= (edl.soundtrack?.musicVolume ?? 1));
    // One sound effect, no new sound, never louder than it is now.
    case "sfx_edit": {
      if (op.index === "all" || op.sound != null || op.change === "louder") return false;
      const c = sfxClips(edl.audioMix)[op.index - 1];
      return Boolean(c) && (op.volume == null || op.volume <= (c.volume ?? 1));
    }
    case "sfx_remove": return op.index !== "all";
    default: return false;
  }
}

const sec = (n?: number) => (n == null ? "" : ` at ${Math.round(n * 10) / 10}s`);
/** A held operation: what it would do in the person's terms, and the full request for Tell SOCIA to make it. Null
 *  when it can't be said in full: then it isn't offered (the review's own note still carries its fix). */
export function heldItem(op: EditOp): { label: string; ask: string } | null {
  const same = (label: string) => ({ label, ask: label[0].toUpperCase() + label.slice(1) });
  switch (op.op) {
    case "swap_clip": return same(`use clip ${op.clip} for cut ${op.index}`);
    case "remove_cut": return same(`remove cut ${op.index}`);
    case "move_cut": return same(`move cut ${op.index} to position ${op.to}`);
    case "trim_cut": {
      const r = (n: number) => Math.round(n * 10) / 10;
      const how = op.lengthSec ? ` to ${r(op.lengthSec)}s` : op.startSec != null || op.endSec != null ? ` to play from ${r(op.startSec ?? 0)}s${op.endSec != null ? ` to ${r(op.endSec)}s` : ""} of its clip` : null;
      return how ? same(`trim cut ${op.index}${how}`) : null;
    }
    case "text_edit": return op.text ? { label: `reword text line ${op.index}`, ask: `Change text line ${op.index} to "${op.text}"` } : same(`change text line ${op.index}`);
    case "text_add": return { label: `add the line "${op.text}"`, ask: `Add the text "${op.text}"${sec(op.atSec)}` };
    case "text_remove": return same(op.index === "all" ? "remove every text line" : `remove text line ${op.index}`);
    case "captions": return same(op.on === false ? "switch captions off" : "switch captions on");
    case "graphic_remove": return same("remove every graphic");
    case "graphics": return same("add graphics");
    case "theme": return same("change the look");
    case "regenerate": return op.ask ? { label: "make the video again", ask: op.ask } : same("make the video again");
    case "volume": return same(op.index === "silent" ? "silence the shots' own sound" : op.index === "all" ? `set every shot's sound to ${Math.round(op.level * 100)}%` : `set cut ${op.index}'s sound to ${Math.round(op.level * 100)}%`);
    case "sfx_edit": {
      const which = op.index === "all" ? "every sound effect" : `sound ${op.index}`;
      if (op.sound) return same(`change ${which} to a ${op.sound}`);
      if (op.change) return same(`make ${which} ${op.change}`);
      if (op.volume != null) return same(`set ${which} to ${Math.round(op.volume * 100)}%`);
      return null;
    }
    case "sfx_remove": return same("remove every sound effect");
    case "sfx_add": return { label: `add a ${op.sound} sound`, ask: `Add a ${op.sound} sound${op.at ? "" : sec(op.atSec)}` };
    case "music": return same(op.on === false ? "switch the music off" : "make the music louder");
    case "music_add": return same("change the song");
    default: return null;
  }
}

/**
 * The review's fixes applied: safe operations (at most SAFE_MAX) made, the rest held, then the deterministic check
 * once more over the result. `ops` are what Tell SOCIA's model read from the review's fixes.
 */
export function applySafeFixes(edl: Edl, ops: EditOp[], clips: InstructClip[], reviewClips: ReviewClip[], audio: { playlist?: PlaylistTrack[] } = {}): { edl: Edl; applied: string[]; held: { label: string; ask: string }[] } {
  const safe = ops.filter((o) => isSafeOp(o, edl)).slice(0, SAFE_MAX);
  const held = ops.filter((o) => !safe.includes(o)).map(heldItem).filter((h): h is { label: string; ask: string } => h != null);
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
    safe: strs(o.safe, 12),
    held: (Array.isArray(o.held) ? o.held : []).slice(0, 8).flatMap((h) => (h && typeof h.label === "string" && typeof h.ask === "string" ? [{ label: h.label.slice(0, 120), ask: h.ask.slice(0, 300) }] : [])),
    ...(o.skippedForEdits ? { skippedForEdits: true as const } : {}),
    ...(o.pending ? { pending: true as const } : {}),
  };
}
