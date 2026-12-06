// The editing a production plan asks for, as a fixed list the plan's model picks from (P27.5, Noah 2026-12-05:
// structured plan data, never read out of sentences). Each operation is tied to one capability of SOCIA's video editor
// (lib/editingKnowledge/capabilities.ts), so the plan can say honestly which parts the editor does and which the
// person does by hand. The words shown are the customer's; the capability map stays the source of truth for status.
// Pure and browser-safe.

import { CAPABILITIES, type CapabilityId, type CapabilityStatus } from "./editingKnowledge/capabilities";

type OpDef = { label: string; capability: CapabilityId | null; /** what the editor can't do of it, for "partial" */ part?: string };

export const EDIT_OPS = {
  cut: { label: "Cut, trim and order the shots", capability: "cut_trim_reorder" },
  quick_cuts: { label: "Very quick cuts (under a second)", capability: "short_shot" },
  l_cut: { label: "Let the voice run over the next shot", capability: "l_cut" },
  broll: { label: "Other footage over the voice", capability: "broll_over_voice", part: "The editor places it only in its talking-head styles; you can move it, and it plays without sound." },
  punch_in: { label: "Punch in closer", capability: "punch_in" },
  speed: { label: "Slow motion or speed up a shot", capability: "speed_change", part: "Whole shots only, 0.25x to 2x; trim a sped-up shot carefully, the trim points don't account for the speed." },
  speed_ramp: { label: "Speed ramp", capability: "speed_ramp" },
  transition: { label: "Transition between shots", capability: "transitions" },
  text: { label: "Words on screen", capability: "text_slot" },
  text_anywhere: { label: "Words placed anywhere on screen", capability: "text_free_position" },
  text_size: { label: "Resize or rotate words on screen", capability: "text_scale_rotation" },
  captions: { label: "Captions of what is said", capability: "caption_style" },
  music: { label: "Music under the video", capability: "music_volume" },
  own_sound: { label: "A shot's own sound up front", capability: "action_sound" },
  beat_sync: { label: "Cuts on the beat", capability: "beat_sync" },
  color: { label: "Colour grade", capability: "color_grade", part: "The look is applied on export; the preview shows an approximation." },
  layers: { label: "Layer one picture or text over another", capability: "layer_order" },
  other: { label: "Something not on SOCIA's editor's list", capability: null },
} as const satisfies Record<string, OpDef>;

export type EditOp = keyof typeof EDIT_OPS;
export const EDIT_OP_IDS = Object.keys(EDIT_OPS) as EditOp[];
export const isEditOp = (v: unknown): v is EditOp => typeof v === "string" && v in EDIT_OPS;

/** Who does an operation: SOCIA's editor, the editor in part, or the person by hand (none, unchecked or not listed). */
export type OpSupport = "editor" | "part" | "hand";

export function opStatus(op: EditOp): CapabilityStatus | null {
  const id = EDIT_OPS[op].capability;
  return id ? CAPABILITIES[id].status : null;
}

/** Whether SOCIA's editor does an operation. Only "full" is the editor's; "verify" (code exists, not checked) is by hand. Pure. */
export function opSupport(op: EditOp): OpSupport {
  const s = opStatus(op);
  return s === "full" ? "editor" : s === "partial" ? "part" : "hand";
}

/** Why an operation is by hand or in part, in the customer's words. Pure. */
export function opNote(op: EditOp): string | null {
  const s = opStatus(op);
  if (s === "full") return null;
  if (s === "partial") return (EDIT_OPS[op] as OpDef).part ?? "SOCIA's editor does part of this.";
  if (s === "verify") return "SOCIA's editor has a version of this that hasn't been checked yet, so plan to do it by hand.";
  if (s === "none") return "SOCIA's editor can't do this yet.";
  return "Not something SOCIA's editor is known to do.";
}

export type HandItem = { op: EditOp; label: string; note: string; shots: number[] };

/**
 * The operations the plan asks for that SOCIA's editor doesn't fully do, with the shots (1-based) that ask for each, in
 * the order the plan first asks: `hand` (the editor can't, or it isn't checked) or `part` (the editor does part of
 * it). Pure.
 */
export function handList(shots: { ops: EditOp[] }[], which: "hand" | "part" = "hand"): HandItem[] {
  const by = new Map<EditOp, number[]>();
  shots.forEach((s, k) => {
    for (const op of s.ops) if (opSupport(op) === which) by.set(op, [...(by.get(op) ?? []), k + 1]);
  });
  return [...by].map(([op, at]) => ({ op, label: EDIT_OPS[op].label, note: opNote(op) ?? "", shots: [...new Set(at)] }));
}

/** The list for the plan's model: each operation's id and what it means. */
export const OPS_FOR_MODEL = EDIT_OP_IDS.map((op) => `${op}: ${EDIT_OPS[op].label.toLowerCase()}`).join("; ");
