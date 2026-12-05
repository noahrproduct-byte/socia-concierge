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
import type { Holder, SupportMark } from "./support";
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
  "color.pictureBrightness": "Brightness of the picture",
  "color.pictureContrast": "Contrast of the picture",
  "color.pictureSaturation": "Strength of colour",
  "color.pictureWarmth": "Colour balance",
  "audio.loudnessLufs": "Loudness",
};
const sentenceCase = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/**
 * What a kind of video differs in from the brand's other kinds, by the findings' own names ("cuts a minute,
 * loudness"), never by where a value is kept inside SOCIA.
 */
export const differsWords = (paths: string[]): string => paths.map((p) => (PATTERN_NAMES[p] ?? split(p.split(".").pop() ?? p)).toLowerCase()).join(", ");

/**
 * Said under a finding about how the picture measures when the brand also holds a preference that speaks about the
 * same thing another way (a look in words, an adjustment): lib/editingKnowledge/style.ts MEASURED_LEAVES. No rule
 * can compare a measured range with one of those, so SOCIA does not, and says so instead of keeping both silently.
 * `answered`: the person has already said the finding is their style, so nothing is said about what saying so does.
 */
export function besideWords(names: string[], answered = false): string {
  if (!names.length) return "";
  const quoted = names.map((n) => `"${n}"`);
  const list = quoted.length === 1 ? quoted[0] : `${quoted.slice(0, -1).join(", ")} and ${quoted[quoted.length - 1]}`;
  const one = names.length === 1;
  return `This brand also has ${one ? "a preference that says" : "preferences that say"} this in other words: ${list}. SOCIA cannot compare a measured range with ${one ? "it" : "them"}, so it does not check whether they agree. ${answered ? "" : "If you say this is your style, "}${answered ? (one ? "Both" : "All") : one ? "both" : "all"} are kept as they are.`;
}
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
// The picture's four measures are on a scale of 100 whose ends differ, so each says its own scale after the number.
const UNIT: Record<string, string> = {
  durationSec: "seconds", avgShotSec: "seconds", openingShotSec: "seconds", cutsPerMin: "cuts a minute", loudnessLufs: "LUFS (nearer 0 is louder)",
  pictureBrightness: "(0 is black, 100 is white)", pictureContrast: "(0 is flat, 100 is the widest there is)",
  pictureSaturation: "(0 is grey, a pure red is about 72)", pictureWarmth: "(below 0 is cooler, above 0 is warmer)",
};
/**
 * What a measure's numbers mean, where a number alone would not say: said beside the two fields when a person sets
 * a range for it by hand. "" for a measure whose unit says it all.
 */
const RANGE_SCALE: Record<string, string> = {
  "pacing.shotLengthCv": "0 means every shot is the same length. A higher number means the shots differ more in length.",
};
export const rangeNote = (path: string): string => RANGE_SCALE[path] ?? "";

/**
 * Said under a finding when the customer holds a preference of their own about the same thing, so that an answer
 * the screen would otherwise offer is not offered because it would be refused (./decisions.ts): which answer is
 * missing, what stands in the way, and something that clears it. `answered`: the answer the finding has now, if
 * it is about the value it has now; that answer's own button is not offered anyway, so it is not what is missing.
 * "" when nothing the screen would offer is missing: the line never contradicts a button that is there.
 */
export function ownBlocksWords(own: { name: string; blocksYes: boolean; blocksNo: boolean }, answered: "stated" | "rejected" | null = null): string {
  const [noYes, noNo] = [own.blocksYes && answered !== "stated", own.blocksNo && answered !== "rejected"];
  const lead = `You have a preference of your own about this ("${own.name}")`;
  if (noYes && noNo) return `${lead}, so this cannot be answered. Remove yours if you want to answer this instead.`;
  if (noYes) return `${lead}, so you cannot also say this is your style. Remove yours if you want to say that instead.`;
  if (noNo) return `${lead}, so you cannot say this is not your style. Remove yours if you want to say that instead.`;
  return "";
}

/**
 * Whether a finding is waiting for the customer's answer: it has a usual value, no answer about the value it has
 * now, and at least one answer the screen offers for it (one their own preference does not stand in the way of).
 */
export const awaitsAnswer = (p: { usual: boolean; answer: { matches: boolean } | null; own: { blocksYes: boolean; blocksNo: boolean } | null }): boolean =>
  p.usual && !p.answer?.matches && !(p.own?.blocksYes && p.own?.blocksNo);

/** The unit a style path's numbers are in, "" where it has none. A third's pace is counted in cuts a minute. */
export const unitOf = (path: string): string => { const leaf = path.split(".").pop() ?? ""; return UNIT[leaf] ?? (path.startsWith("pacing.") && ["opening", "middle", "ending"].includes(leaf) ? UNIT.cutsPerMin : ""); };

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
    const family = typeof v.family === "string" ? v.family : null;
    // Only an exact match is set by rule (personalize.ts). An approximation is the nearest of the editor's fonts;
    // anything else that is not exact is not said to be near anything. Neither is set, and each says so.
    const exact = v.match === "exact";
    const near = v.match === "approximation";
    if (label) return exact ? label : near ? `${label}, the nearest of the editor's fonts${family ? ` to ${family}` : ""} (not set automatically)` : `${label} (not set automatically)`;
    if (family) return near ? `${family} (not one of the editor's fonts)` : family;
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
 * What SOCIA does with one part of a brand's style today, said to the customer. It is made from the mark it is given
 * (./support.ts: the level, for who holds the value, and how a rule uses the path) and claims no more than is true
 * of every value and every cut:
 *   - where a rule stands behind the path, it says the editor has a setting for this and that SOCIA sets it from the
 *     preference "as far as the editor's own choices allow: all of it, part of it or none of it, depending on the
 *     value and on the cut". That is all a sentence about a path can say truly. The rules
 *     (lib/editingKnowledge/personalize.ts) set an exact font and not a near one; a text background only where it
 *     is one of the editor's; a caption box on or off whatever its colour; a caption position's slot and not its
 *     exact place; no highlighted key words only on a cut the person typed nothing for; a soft shadow depending on
 *     the cut's text background. No summary of those is attempted here;
 *   - a path read only together with another says it sets nothing by itself;
 *   - "a new cut this applies to", never "each new cut": a preference for some kinds of video or some platforms is
 *     read only for a request that names one of them (lib/editingKnowledge/retrieve.ts), and one project's
 *     instruction only for that project. The row says the limit (scopeWords);
 *   - "guidance" is what reaches the editing model as knowledge, which sets nothing by itself.
 * For a pattern the question is what would happen if the customer made it their style. "A new cut" is exact: a cut
 * SOCIA makes from a brief or from one of its suggestions reads the brand's preferences; making an existing cut
 * again does not (lib/studioClips/server.ts regenerateBuild).
 */
export function supportWords(mark: Pick<SupportMark, "path" | "level" | "rule">, holder: Holder, opts: { notUsedYet?: boolean } = {}): string {
  // Made on the My editing style page before the profile is confirmed: nothing made there is read by a cut yet
  // (./cutAuthority.ts). What follows the lead is what will hold once the customer confirms.
  if (opts.notUsedYet) return `${NOT_USED_YET} ${afterLead(supportWords(mark, holder))}`;
  if (holder === "rejected") return "SOCIA is told to avoid this when it makes a new cut this applies to. Nothing is set from it.";
  if (holder === "observed" || holder === "inferred") return "This is SOCIA's own note. No editor setting is made from it.";
  const whose = holder === "this_project_only" ? " This is for one project, so it applies to that project's videos only." : "";
  const lead = holder === "pattern" ? "If you make this your style: " : "";
  const low = (s: string) => (lead ? lead + afterLead(s) : s);
  if (mark.level === "set_by_rule") {
    const rule = mark.rule ?? { kind: "whole" as const };
    if (rule.kind === "with") return `${low(`Used only together with the ${LEAF_WORDS[rule.path] ?? split(rule.path.split(".")[1] ?? rule.path)}. It sets nothing by itself.`)}${whose}`;
    return `${low(SETS_AS_FAR)}${whose}`;
  }
  if (mark.level === "unsupported") return `${low("SOCIA's editor cannot do this yet. It is kept and not applied.")}${whose}`;
  return `${low("It is kept as guidance for SOCIA's editing. No editor setting is made from it yet.")}${whose}`;
}

/** After a lead that ends in a colon a sentence starts in lower case, except where it starts with a name. */
const afterLead = (s: string) => (s.startsWith("SOCIA") ? s : s.charAt(0).toLowerCase() + s.slice(1));

export const SETS_AS_FAR = "SOCIA's editor has a setting for this. When SOCIA makes a new cut this applies to, it sets that setting from this as far as the editor's own choices allow: all of it, part of it or none of it, depending on the value and on the cut. What is not set is kept as guidance.";

/** The limit on a preference that is not for every video of the brand, said on its row. Empty when it has none. */
export function scopeWords(p: { formats?: readonly string[] | null; platforms?: readonly string[] | null }): string {
  const list = (xs: readonly string[]) => xs.map((x) => split(x)).join(", ");
  const kinds = p.formats?.length ? `Only for these kinds of video: ${list(p.formats)}.` : "";
  const where = p.platforms?.length ? `Only on: ${list(p.platforms)}.` : "";
  const both = [kinds, where].filter(Boolean).join(" ");
  return both ? `${both} It is read only when SOCIA is asked for a video that names one of them.` : "";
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

/** Said when a read did not get through, or its answer had no sentence of its own. */
export const TRY_AGAIN = "SOCIA couldn't reach the server just now. Try again in a minute.";
/**
 * Said when a change did not get an answer that can be read: the request failed on the way, the server failed
 * without a sentence, or the answer could not be read. The change may or may not have been made, so the screen
 * does not say either.
 */
export const NOT_KNOWN = "SOCIA didn't get an answer it could read, so it is not known whether this was saved. Load the page again to see what is stored.";
export const SIGNED_OUT = "You are signed out, so nothing was changed. Sign in again, then try once more.";
export const SIGNED_OUT_READ = "You are signed out. Sign in again, then try once more.";
/** Said in the study's own card while its progress cannot be read. */
export const PROGRESS_NOT_READ = "SOCIA couldn't read the study's progress just now, so what is shown here may be out of date. It tries again every few seconds.";

/** What the study's card says for one failed read of its progress: why, where there is a reason worth saying, and that what is shown may be old. */
export function progressNotRead(error: string): string {
  if (error === SIGNED_OUT || error === SIGNED_OUT_READ) return "You are signed out, so the study's progress cannot be read and what is shown here may be out of date. Sign in again to see it.";
  return error === TRY_AGAIN ? PROGRESS_NOT_READ : `${error} ${PROGRESS_NOT_READ}`;
}

/**
 * What the screen says when one of its routes refuses or fails. `status` 0: the request did not get an answer at
 * all. `changes`: the request was one that changes something (anything but a read).
 *   - a route's own sentence is shown as it is, except its bare "Not found." (the feature is not switched on for
 *     the brand's account: ./routeGate.ts), which is said in words;
 *   - with no sentence, a refusal (4xx) of a change says nothing was changed, which a refusal means; no answer, a
 *     server failure or an answer that cannot be read does not say so, because it is not known (NOT_KNOWN);
 *   - a read never says anything about a change.
 */
export function callError(status: number, error: unknown, changes: boolean): string {
  if (status === 401) return changes ? SIGNED_OUT : SIGNED_OUT_READ;
  const said = typeof error === "string" ? error.trim() : "";
  if (status === 404 && said === "Not found.") return `My editing style is not available for this brand right now.${changes ? " Nothing was changed." : ""}`;
  if (said) return said;
  if (!changes) return TRY_AGAIN;
  return status >= 400 && status < 500 ? "That was refused, so nothing was changed. Try again in a minute." : NOT_KNOWN;
}
