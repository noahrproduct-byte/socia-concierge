// Words for what the profile view holds as codes (./profileView.ts): why the
// sample took a video, how sure a pattern is, a pattern's short name, and a
// stored style value. Pure, and safe to import in the browser: it imports
// types and two label lists, nothing that reads a database.
//
// Nothing here judges or adds. A value is said as it is stored. Where there is
// no plain word for a field, the field's own name is shown in words (camel
// case split), never left out and never guessed at.

import { CAPTION_STYLES, FONTS } from "@/lib/studioClips/style";
import type { StyleSpec } from "@/lib/editingKnowledge/style";
import type { PatternConfidence } from "./patterns";
import type { Holder, SupportLevel } from "./support";
import type { SampleReason, StepState } from "./types";

/** Why the sample took a video. */
export const REASON_WORDS: Record<SampleReason, string> = {
  recent: "One of the newest",
  high_performing: "Did better than usual",
  typical: "A typical one",
  format_variety: "A different kind of video",
  style_variety: "A different look",
  customer_favorite: "Marked as a favourite",
  customer_added: "Added by hand",
};

/** How sure a pattern is, as a short label. The rule behind each word is PATTERN_CONFIDENCE in ./patterns.ts. */
export const CONFIDENCE_WORDS: Record<PatternConfidence, string> = { high: "Consistent", medium: "Fairly consistent", low: "Not consistent" };

export const STEP_STATE_WORDS: Record<StepState, string> = { waiting: "Not started", running: "In progress", done: "Done", skipped: "Skipped", failed: "Failed" };

/** A pattern's short name, by its style path. A path with no entry falls back to what the pattern measures. */
const PATTERN_NAMES: Record<string, string> = {
  "pacing.durationSec": "Video length",
  "pacing.avgShotSec": "Average shot length",
  "pacing.openingShotSec": "Length of the first shot",
  "pacing.cutsPerMin": "Cuts a minute",
  "pacing.opening": "Pace of the opening third",
  "pacing.middle": "Pace of the middle third",
  "pacing.ending": "Pace of the last third",
  "pacing.shotLengthCv": "How even the cutting is",
};
const sentenceCase = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
export const patternName = (p: { path: string; what: string }): string => PATTERN_NAMES[p.path] ?? sentenceCase(p.what);

const SECTION_WORDS: Record<string, string> = {
  typography: "Text", captions: "Captions", pacing: "Pace", transitions: "Transitions", animation: "Motion", audio: "Sound", color: "Colour",
  composition: "Framing", hook: "Opening", storytelling: "Structure", cta: "Call to action", branding: "Branding",
};
const LEAF_WORDS: Record<string, string> = {
  ...Object.fromEntries(Object.entries(PATTERN_NAMES).map(([k, v]) => [k, v.toLowerCase()])),
  "typography.font": "font", "typography.background": "text background", "typography.outline": "text outline", "typography.shadow": "text shadow",
  "captions.style": "caption style", "captions.placement": "caption position", "captions.highlight": "key word highlight", "captions.background": "caption background",
  "pacing.rhythm": "rhythm", "audio.musicVolume": "music level", "transitions.preferred": "transitions used", "transitions.frequency": "how often transitions are used",
};
/** "avgShotSec" → "avg shot sec": the field's own name, split into words. */
const split = (camel: string) => camel.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/_/g, " ").toLowerCase();
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const fontLabel = (id: unknown) => FONTS.find((f) => f.id === id)?.label ?? null;
const captionLabel = (id: unknown) => CAPTION_STYLES.find((c) => c.id === id)?.label ?? null;
const num = (n: number) => String(Math.round(n * 100) / 100);
const UNIT: Record<string, string> = { durationSec: "seconds", avgShotSec: "seconds", openingShotSec: "seconds", cutsPerMin: "cuts a minute" };

/** One stored value in words. `key` is the field it sits under, for its unit. */
function valueWords(v: unknown, key: string): string {
  if (v === null || v === undefined) return "not set";
  if (typeof v === "boolean") return v ? "yes" : "no";
  if (typeof v === "number") return UNIT[key] ? `${num(v)} ${UNIT[key]}` : num(v);
  if (typeof v === "string") return split(v);
  if (Array.isArray(v)) return v.length ? v.map((x) => valueWords(x, key)).join(", ") : "none";
  if (isObj(v)) {
    const keys = Object.keys(v);
    if (keys.every((k) => k === "min" || k === "max") && keys.length) {
      const [lo, hi] = [v.min, v.max];
      const unit = UNIT[key] ? ` ${UNIT[key]}` : "";
      if (typeof lo === "number" && typeof hi === "number") return lo === hi ? `${num(lo)}${unit}` : `${num(lo)} to ${num(hi)}${unit}`;
      if (typeof lo === "number") return `at least ${num(lo)}${unit}`;
      if (typeof hi === "number") return `at most ${num(hi)}${unit}`;
    }
    return keys.map((k) => `${split(k)} ${valueWords(v[k], k)}`).join(", ");
  }
  return String(v);
}

/** The values with a name of their own in the editor are said by that name. */
function known(path: string, v: unknown): string | null {
  if (path === "typography.font" && isObj(v)) {
    const label = fontLabel(v.supportedFontId);
    if (label) return label;
    if (typeof v.family === "string") return `${v.family}${v.match === "approximation" ? " (the closest the editor has is used)" : ""}`;
  }
  if (path === "captions.style") return captionLabel(v);
  if ((path === "typography.background" || path === "captions.background") && isObj(v)) {
    if (v.kind === "none") return "none";
    if (v.kind === "box") return typeof v.color === "string" ? `a box in ${v.color}` : "a box";
  }
  if (path === "captions.placement" && isObj(v) && typeof v.slot === "string" && Object.keys(v).length === 1) return split(v.slot);
  if (path === "captions.highlight" && isObj(v)) {
    if (v.mode === "none") return "no key words highlighted";
    if (v.mode === "selective") return typeof v.color === "string" ? `key words in ${v.color}` : "key words highlighted";
    if (v.mode === "every_word") return "every word marked as it is spoken";
  }
  if (path === "typography.shadow" && typeof v === "boolean") return v ? "a soft shadow" : "no shadow";
  return null;
}

/**
 * What SOCIA does with one part of a brand's style today, said to the customer. It says the same as the mark it is
 * given (./support.ts: the level, for who holds the value) in plain words, and no more: "guidance" is what reaches
 * the editing model as knowledge, which sets nothing by itself. For a pattern the question is what would happen if
 * the customer made it their style. "A new cut" is exact: a cut SOCIA makes from a brief or from one of its
 * suggestions reads the brand's preferences; making an existing cut again does not (lib/studioClips/server.ts
 * regenerateBuild).
 */
export function supportWords(level: SupportLevel, holder: Holder, opts: { notUsedYet?: boolean } = {}): string {
  // Made on the My editing style page before the profile is confirmed: nothing made there is read by a cut yet
  // (./cutAuthority.ts). What follows the lead is what will hold once the customer confirms.
  if (opts.notUsedYet) return `${NOT_USED_YET} ${supportWords(level, holder)}`;
  if (holder === "rejected") return "SOCIA is told to avoid this when it makes a new cut this applies to. Nothing is set from it.";
  if (holder === "observed" || holder === "inferred") return "This is SOCIA's own note. No editor setting is made from it.";
  const whose = holder === "this_project_only" ? " This is for one project, so it applies to that project's videos only." : "";
  const lead = holder === "pattern" ? "If you make this your style: " : "";
  const low = (s: string) => (lead ? lead + s.charAt(0).toLowerCase() + s.slice(1) : s);
  if (level === "set_by_rule") return `${low("SOCIA's editor sets this on each new cut it makes for this brand.")}${whose}`;
  if (level === "unsupported") return `${low("SOCIA's editor cannot do this yet. It is kept and not applied.")}${whose}`;
  return `${low("It is kept as guidance for SOCIA's editing. No editor setting is made from it yet.")}${whose}`;
}

export const NOT_USED_YET = "Not used yet: nothing made on this page is used until you confirm your editing style. Once you have:";

export type StyleLine = { path: string; section: string; label: string; words: string };

/** A stored style value, one line for each thing it says, in the schema's own order. Pure; never throws. */
export function styleWords(value: StyleSpec | null | undefined): StyleLine[] {
  const out: StyleLine[] = [];
  if (!isObj(value)) return out;
  for (const [section, leaves] of Object.entries(value)) {
    if (!isObj(leaves)) continue;
    for (const [leaf, v] of Object.entries(leaves)) {
      if (v === undefined) continue;
      const path = `${section}.${leaf}`;
      out.push({ path, section: SECTION_WORDS[section] ?? sentenceCase(split(section)), label: sentenceCase(LEAF_WORDS[path] ?? split(leaf)), words: known(path, v) ?? valueWords(v, leaf) });
    }
  }
  return out;
}

/** A date as a person reads it, in the reader's own time zone unless one is given: "2 Dec 2026". Empty for no date. */
export function dayWords(iso: string | null | undefined, timeZone?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", ...(timeZone ? { timeZone } : {}) }).format(d);
}

/** "1 video", "3 videos". */
export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
