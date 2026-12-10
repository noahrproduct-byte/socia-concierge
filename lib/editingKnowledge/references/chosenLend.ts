// What a reference the PERSON chose may lend from what a look saw in its frames (Phase 5, 5b/17). Pure: nothing here
// reads a table or asks a model; it reads only what SOCIA already holds on the row (./lookMap.ts put it there).
//
// A look's "as seen" places are a model's words about stills, and retrieval takes them out of every reference's
// lendable style (retrieve.ts reachable, conflicts.ts withoutSeen). For a reference the person chose for this cut (the
// Reel they started "make a video like this" from, source "user_selected", sent as one of the request's referenceIds
// by a cut the decision step makes), the parts whose word names one of the editor's choices exactly are mapped onto
// that choice's own place, each with the look's confidence and where it came from:
//   captions.seen.position   top, middle, bottom          -> captions.placement { slot }  (conflicts.ts seenInEditorTerms)
//   captions.seen.letterCase upper, lower                 -> captions.case                ("mixed" names no choice)
//   composition.seen.framing extreme_close_up, close_up,  -> shots.framing [one]          ("extreme_wide" names none)
//                            medium, wide
// Nothing else is mapped: a look holds no caption style family (the editor's CAPTION_STYLES), and its typeface,
// weight, size, colour, outline and the rest name no single choice. Hooks, transitions and audio: a look reads none of
// them, and what a reference holds of them in the schema's own places is already lent as it is; nothing new here.
// Pace is measured onto the row's own pacing places (already numeric) and is lent as it is too.
// A part is mapped only where the look left its observation (a LOOK_MARK line naming its confidence) and the reference
// does not already hold that place itself. A description with no value lends nothing.

import { seenInEditorTerms } from "../conflicts";
import type { StyleSpec } from "../style";
import type { ReferenceVideo } from "../types";
import { LOOK_MARK } from "./lookMap";

/** One place a chosen reference lends from what a look saw, with the look's confidence and where it came from. */
export type SeenLent = { path: string; value: unknown; from: string; confidence: string };

const CASES: Readonly<Record<string, string>> = { upper: "upper", lower: "lower" };
const FRAMINGS: Readonly<Record<string, string>> = { extreme_close_up: "extreme_close", close_up: "close", medium: "medium", wide: "wide" };

/** The confidence a look's observation names ("the model's confidence: high"), or null where none is named. */
function lookConfidence(obs: ReferenceVideo["observations"], kind: "caption" | "framing"): string | null {
  for (const o of obs ?? []) {
    if (o.kind !== kind || o.basis !== "described" || !o.text.startsWith(LOOK_MARK)) continue;
    const m = /confidence: (high|medium|low)\b/.exec(o.text);
    if (m) return m[1];
  }
  return null;
}

/**
 * The editor's places a chosen reference may take from what a look saw on it: each leaf once, never a place the
 * reference already holds itself (`own`, the reference's lendable style without what was seen). Pure.
 */
export function seenLendable(r: Pick<ReferenceVideo, "characteristics" | "observations">, own: StyleSpec | null): SeenLent[] {
  const chars = (r.characteristics ?? {}) as { captions?: { seen?: Record<string, unknown> }; composition?: { seen?: Record<string, unknown> } };
  const has = (path: string) => { const [s, l] = path.split("."); return !!(own as Record<string, Record<string, unknown> | undefined> | null)?.[s]?.[l]; };
  const out: SeenLent[] = [];
  const cap = lookConfidence(r.observations, "caption");
  if (cap && chars.captions?.seen) {
    const placement = seenInEditorTerms(r.characteristics)["captions.placement"];
    if (placement && !has("captions.placement")) out.push({ path: "captions.placement", value: placement, from: "captions as a model saw them in still frames", confidence: cap });
    const lc = chars.captions.seen.letterCase;
    if (typeof lc === "string" && Object.hasOwn(CASES, lc) && !has("captions.case")) out.push({ path: "captions.case", value: CASES[lc], from: "captions as a model saw them in still frames", confidence: cap });
  }
  const fr = lookConfidence(r.observations, "framing");
  const framing = chars.composition?.seen?.framing;
  if (fr && typeof framing === "string" && Object.hasOwn(FRAMINGS, framing) && !has("shots.framing")) out.push({ path: "shots.framing", value: [FRAMINGS[framing]], from: "framing as a model saw it in still frames", confidence: fr });
  return out;
}

/** The lent places as a style fragment. */
export function asStyle(lent: readonly SeenLent[]): Record<string, Record<string, unknown>> {
  const out: Record<string, Record<string, unknown>> = {};
  for (const l of lent) { const [s, k] = l.path.split("."); out[s] = { ...(out[s] ?? {}), [k]: l.value }; }
  return out;
}
