// The editor rules on a cut's decision record (roadmap 4a and 6b; docs/editor/CREATIVE_DECISIONS.md section 18,
// "Editor rules on the record", is the one description). Pure.
//
// Library 2 holds the rules SOCIA's editor already applies as techniques marked `reach: "editor_rule"`
// (lib/editingKnowledge/types.ts TECHNIQUE_REACHES). Retrieval holds them apart (the package's `editorRules`) and never
// sends them. This file says which of them applied to one finished cut, by the cut's own classification (its house
// genre, its editing style, whether it has speech), and how the cut reads against each one's evaluation lines
// (lib/editingKnowledge/techniqueChecks.ts checkTechnique, in its vocabulary; never "met" without a measured line). It
// is a record of what the editor's own rules did: it changes no cut, and nothing here is sent to a model.
//
// When each rule applies is a fact of the editor's code, so it is kept here, beside the decision step, as ids only:
// RULE_SCOPES, read from the house style (lib/studioClips/houseStyle.ts: its genres, HOUSE_STYLE's rules for every
// genre, CTA_IN_CAPTION), the editing styles (lib/studioClips/profiles.ts EDIT_STYLES, their joins and speech), the
// pacing rules, the speech edit and the cut check, which every cut SOCIA makes goes through (lib/studioClips/server.ts
// paced, finishCut). Each scope follows the technique's own avoid cases. A rule in the library with no scope here is
// recorded with `applies: "unknown"`, never as applying. ./editorRules.test.ts checks every editor rule in the seed has
// a scope and every scope a rule.

import type { EditorRuleEntry } from "@/lib/editingKnowledge/types";
import { checkTechnique } from "@/lib/editingKnowledge/techniqueChecks";
import type { ClipForEdl } from "@/lib/studioClips/edl";
import type { HouseGenre } from "@/lib/studioClips/houseStyle";
import type { EditStyleId } from "@/lib/studioClips/profiles";
import type { Edl } from "@/lib/studioClips/types";
import { keptSource } from "./record";
import { LIMITS, type EditorRuleRecord } from "./types";

/**
 * When the editor applies a rule, by one classification of the cut: `genres` (only these house genres), `notGenres`
 * (every cut but these genres; a cut with no genre included), `styles` / `notStyles` likewise for the editing style,
 * `speech` (only a cut with speech). An empty scope: every cut.
 */
export type RuleScope = { genres?: HouseGenre[]; notGenres?: HouseGenre[]; styles?: EditStyleId[]; notStyles?: EditStyleId[]; speech?: true };

export const RULE_SCOPES: Record<string, RuleScope> = {
  // The house style's sports montage genre (HOUSE_PACING, HOUSE_TRANSITIONS sports_montage; applyHouseStyle).
  "sports-montage-build": { genres: ["sports_montage"] },
  // HOUSE_STYLE, "Rules that hold in every genre", each with the genres its own words leave out.
  "fewer-segments-hold-longer": { notGenres: ["sports_montage"] },
  "ask-in-post-caption": { notGenres: ["saas_demo"] },
  "end-on-the-payoff": { notGenres: ["sports_montage"] },
  "one-hero-hold": { notGenres: ["talking_head_reel", "saas_demo", "one_take_skit"] },
  "cut-on-action": { notStyles: ["talking"] },
  "hook-inside-three-seconds": { notGenres: ["one_take_skit"] },
  "short-text-lines": { notGenres: ["one_take_skit", "two_act_story"] },
  // The pacing rules (applyPacing, pacingReport) and the cut check (finishCut): every cut SOCIA makes.
  "opener-on-the-action": {},
  "no-shot-drags": {},
  "ending-room-to-land": {},
  "text-time-to-read": {},
  "short-form-average-cut": {},
  "clean-cut-no-glitches": {},
  // The editing styles (EDIT_STYLES): chosen for the cut, then applied by the pacing, the joins and the speech edit.
  "energetic-quick-cuts": { styles: ["energetic"] },
  "calm-premium-long-shots": { styles: ["calm"] },
  "dissolve-only-without-speech": { styles: ["process", "calm"] },
  // The speech edit (lib/studioClips/speech.ts): only where someone speaks.
  "speech-pauses-tightened": { speech: true },
  // Phase 4 (2026-12-07). finishCut and teachEdit, which every cut the editing model makes goes through (server.ts
  // shaped): the shots without words go quiet only where someone speaks; the action-sound rule is decided on every cut.
  "voice-first-quiet-b-roll": { speech: true },
  "action-sound-leads": {},
  "punch-in-for-variety": {},
  "text-starts-and-ends-with-its-shot": {},
  // Takes are found from what was said (lib/studioClips/takes.ts): only a cut with speech has any.
  "one-take-per-line": { speech: true },
  // The text renderer lays every line out in the safe zone (lib/textRender.ts layoutTextLayer), in every cut.
  "safe-zone-for-text": {},
};

/** The cut's classification, as the editor applied it: its house genre, its editing style, whether it has speech (null: not known). */
export type CutClass = { genre: string | null; style: string | null; speech: boolean | null };

/**
 * Whether the clips a cut uses have speech: true when one has transcribed words, null when none does and one has sound
 * that was never transcribed (its speech is unknown), false otherwise.
 */
export function cutSpeech(edl: Pick<Edl, "segments">, clips: readonly ClipForEdl[]): boolean | null {
  const used = new Set(edl.segments.map((s) => s.clipId));
  const mine = clips.filter((c) => used.has(c.id));
  if (mine.some((c) => (c.words?.length ?? 0) > 0)) return true;
  if (mine.some((c) => c.hasSpeech && c.words == null)) return null;
  return false;
}

type Applies = { applies: EditorRuleRecord["applies"]; by: EditorRuleRecord["by"]; on: EditorRuleRecord["on"] } | null;

/** Whether a rule applies to a cut of this classification, and on what; null when it does not. */
export function ruleApplies(id: string, c: CutClass): Applies {
  const s = RULE_SCOPES[id];
  if (!s) return { applies: "unknown", by: "unknown", on: {} };
  const genre = c.genre ?? undefined;
  const style = c.style ?? undefined;
  if (s.genres) return c.genre && (s.genres as string[]).includes(c.genre) ? { applies: "yes", by: "genre", on: { genre } } : null;
  // A cut with no house genre was not shaped by the house style at all (applyHouseStyle returns before any rule),
  // so a house-style rule is never recorded as applying to it: the cut's data cannot tell.
  if (s.notGenres) return !c.genre ? { applies: "unknown", by: "genre", on: {} } : (s.notGenres as string[]).includes(c.genre) ? null : { applies: "yes", by: "genre", on: { genre } };
  if (s.styles) return c.style && (s.styles as string[]).includes(c.style) ? { applies: "yes", by: "style", on: { style } } : null;
  if (s.notStyles) return c.style && (s.notStyles as string[]).includes(c.style) ? null : { applies: "yes", by: "style", on: style ? { style } : {} };
  if (s.speech) return c.speech === true ? { applies: "yes", by: "speech", on: { speech: true } } : c.speech === null ? { applies: "unknown", by: "speech", on: { speech: null } } : null;
  return { applies: "yes", by: "every_cut", on: {} };
}

/**
 * checkTechnique's result in the record's words: a technique not checkable whose lines read a number is "measured, not
 * judged". Shared with the technique plan's checks (./plan.ts), so a planned technique is checked in the same words.
 */
export function checked(rule: { id: string; evaluation: readonly string[] }, edl: Edl, clips: ClipForEdl[]): Pick<EditorRuleRecord, "check" | "lines"> {
  const r = checkTechnique({ id: rule.id, evaluation: rule.evaluation }, edl, { clips });
  const count = (s: string) => r.lines.filter((l) => l.status === s).length;
  const lines = { met: count("met"), notMet: count("not_met"), notCheckable: count("not_checkable") };
  const check: EditorRuleRecord["check"] = r.status === "not_checkable" ? (r.lines.some((l) => l.measured !== undefined) ? "measured_not_judged" : "not_checkable") : r.status;
  return { check, lines };
}

/**
 * The editor rules that applied to this finished cut, each with its provenance and its check. Null where the package
 * holds no editor rules (it was not read, or the library has none), so the record leaves the field out rather than
 * saying none applied. Ids, counts and SOCIA's fixed words only: no line's text and no measured value is kept.
 */
export function editorRulesFor(rules: readonly EditorRuleEntry[] | null | undefined, edl: Edl, clips: ClipForEdl[]): EditorRuleRecord[] | null {
  if (!rules?.length) return null;
  const c: CutClass = { genre: edl.genre ?? null, style: edl.editStyle ?? null, speech: cutSpeech(edl, clips) };
  const out: EditorRuleRecord[] = [];
  for (const rule of rules) {
    const a = ruleApplies(rule.id, c);
    if (!a) continue;
    const p = rule.provenance;
    out.push({
      provenance: { library: p.library, ...(p.entryId !== undefined ? { entryId: p.entryId.slice(0, 200) } : {}), ...(p.version !== undefined ? { version: p.version } : {}), source: keptSource(p.source), evidence: p.evidence, confidence: p.confidence },
      ...a,
      ...checked(rule, edl, clips),
    });
  }
  return out.slice(0, LIMITS.editorRules);
}
