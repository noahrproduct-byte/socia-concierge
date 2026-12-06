// A range the customer sets by hand for one of the things SOCIA measures
// (brief section 21: "Modify a preference", "Add a preference manually").
// Pure.
//
// What can be set this way is exactly what a finding can be about: the
// measures of ./patterns.ts, each a range of numbers kept at that measure's
// own place in the style schema. Nothing else is offered here. Text, captions
// and looks are chosen where they already are (the brand's video style and the
// editor), and a second set of controls for them is not made.
//
// The value is always built here from the measure and two numbers. A request
// never supplies a style value for this, so it cannot put a range at a place
// no measure owns, or a value of another shape at a measure's place.

import { leaves, same } from "@/lib/editingKnowledge/conflicts";
import { MEASURED_LEAVES, styleSpec, type StyleCategory, type StyleSpec } from "@/lib/editingKnowledge/style";
import type { Preference } from "@/lib/editingKnowledge/types";
import { MEASURES } from "./patterns";
import { describesNothing, RANGE_NOTES, type RangeThing } from "./rangeWords";
import { LEVEL_LABELS, pathLevel, savedLevelWords } from "./supportLevel";
import { patternName, rangeNote, unitOf } from "./words";

export { RANGE_NOTES };
export type OwnRange = { path: string; min: number; max: number };

const r2 = (n: number) => Math.round(n * 100) / 100 + 0;
const measureAt = (path: string) => MEASURES.find((m) => m.path === path) ?? null;
const fits = (path: string, min: number, max: number): boolean => { const m = measureAt(path); return Boolean(m) && styleSpec.safeParse(m!.value({ min, max })).success; };

/** How far an end is looked for. A measure whose numbers have no end within this is not one a range is set for by hand. */
const FAR = 1e7;
const limits = new Map<string, { min: number; max: number } | null>();
/**
 * The lowest and the highest number, to two places, that `ok` accepts, where what it accepts is one unbroken run
 * of numbers: a number it accepts is found first, then each end is walked out by doubling and closed in on by
 * halving. Each end stated is a number that was itself tried and accepted. Null when no number tried is accepted
 * or an end is not found within FAR: a limit that was not found is never stated as one.
 */
export function endsBy(ok: (x: number) => boolean): { min: number; max: number } | null {
  const start = [0, 1, -1, 10, -10, 100, -100, 1000].find(ok);
  if (start === undefined) return null;
  const end = (dir: 1 | -1): number | null => {
    let good = start, step = 1;
    while (step <= FAR && ok(start + dir * step)) { good = start + dir * step; step *= 2; }
    if (step > FAR) return null;
    let bad = start + dir * step;
    while (Math.abs(bad - good) > 0.001) { const mid = (good + bad) / 2; if (ok(mid)) good = mid; else bad = mid; }
    // The nearest two-place number, or the one inside it where the nearest is past the end.
    const near = r2(good);
    return ok(near) ? near : r2(near - dir * 0.01);
  };
  const [min, max] = [end(-1), end(1)];
  return min === null || max === null ? null : { min, max };
}

/**
 * The lowest and the highest number the style schema keeps for a measure (endsBy, tried against the schema
 * itself, so they cannot drift from it). Null when the measure is not one of SOCIA's or has no limits that were
 * found; a range is then not set for it by hand.
 */
export function limitsOf(path: string): { min: number; max: number } | null {
  if (!measureAt(path)) return null;
  if (limits.has(path)) return limits.get(path)!;
  const found = endsBy((x) => fits(path, x, x));
  limits.set(path, found);
  return found;
}

export type RangeValue = { ok: true; path: string; category: StyleCategory; name: string; range: { min: number; max: number }; value: StyleSpec } | { ok: false; error: string };

/**
 * The style value for a range at one measure, from two numbers, named as the form lists the measure ("Video
 * length"). The numbers are kept to two places, as a finding's are. Refused, with a sentence a person can act on,
 * when the measure is not one a range can be set for, a number is missing, the first is higher than the second,
 * the schema has no room for them, or they describe nothing (a length of 0 to 0 seconds).
 */
export function rangeValue(path: string, min: unknown, max: unknown): RangeValue {
  const m = measureAt(path);
  const l = m ? limitsOf(path) : null;
  if (!m || !l) return { ok: false, error: RANGE_NOTES.unknown };
  if (typeof min !== "number" || typeof max !== "number" || !Number.isFinite(min) || !Number.isFinite(max)) return { ok: false, error: RANGE_NOTES.numbers };
  const range = { min: r2(min), max: r2(max) };
  if (range.min > range.max) return { ok: false, error: RANGE_NOTES.order };
  const parsed = styleSpec.safeParse(m.value(range));
  if (!parsed.success) return { ok: false, error: RANGE_NOTES.outside(patternName(m), l, unitOf(path)) };
  if (describesNothing(unitOf(path), range.max)) return { ok: false, error: RANGE_NOTES.nothing(patternName(m)) };
  return { ok: true, path, category: path.split(".")[0] as StyleCategory, name: patternName(m).slice(0, 120), range, value: parsed.data };
}

/**
 * The range a stored value holds, when it is exactly one range at one measure's place and nothing more: the value a
 * finding's answer or rangeValue makes. Anything else (two things at once, a value of another shape at a measure's
 * place, a range at a place no measure owns) is not one, and is not changed through here.
 */
export function rangeIn(value: StyleSpec | null | undefined): OwnRange | null {
  const all = Array.from(leaves(value));
  if (all.length !== 1) return null;
  const [path, held] = all[0];
  const m = measureAt(path);
  if (!m) return null;
  const candidates = [held, typeof held === "object" && held ? (held as Record<string, unknown>).cutsPerMin : undefined];
  for (const c of candidates) {
    if (!c || typeof c !== "object") continue;
    const { min, max } = c as { min?: unknown; max?: unknown };
    if (typeof min !== "number" || typeof max !== "number") continue;
    if (same(m.value({ min, max }), value)) return { path, min, max };
  }
  return null;
}

/**
 * The range of a preference whose numbers can be changed on the screen, or null. One test for the rule that changes
 * it (./decisions.ts changeRange) and the view that offers the control (./profileView.ts): the preference is part
 * of the brand's style (not one project's instruction), holds exactly one range at one measure's place, and that
 * measure has limits to check new numbers against. Whose it is and where it was made decide HOW it is changed
 * (where it is, or by a copy that takes its place: ./decisions.ts changePreference), not whether.
 */
export function changeableRange(p: Pick<Preference, "kind" | "value">): OwnRange | null {
  if (p.kind === "temporary") return null;
  const held = rangeIn(p.value);
  return held && limitsOf(held.path) ? held : null;
}

/** The measures that count shots: what the editor does to shots (EDITOR_ACTS) acts on what these describe. */
const SHOT_MEASURES: readonly string[] = ["pacing.avgShotSec", "pacing.cutsPerMin", "pacing.opening", "pacing.middle", "pacing.ending", "pacing.shotLengthCv"];
/**
 * Where the sentence is said decides its subject and its "when", because they differ: a range typed into the form
 * and an answer to a finding are made in My Editing Style, so a cut reads them only under the confirmed editing
 * style; a finding nobody has answered is read by no cut; and a row may be a preference the customer already had,
 * which a cut reads today, so the row says no "when" of its own (its standing line does: ./words.ts stageWords).
 * "answered": a finding the customer has said is their style, said as a fact and no longer as an "if".
 * "blocked": a finding the customer cannot say yes to (a preference of their own stands in the way), so nothing is
 * said about what saying yes would do.
 */
export type EffectAt = "form" | "finding" | "answered" | "blocked" | "row";
const LEAD: Record<EffectAt, string> = { form: "A range set here", finding: "If you say this is your style, it", answered: "It", blocked: "A range for this", row: "It" };
const WHEN: Record<EffectAt, string> = { form: " under your confirmed editing style", finding: " under your confirmed editing style", answered: " under your confirmed editing style", blocked: " under your confirmed editing style", row: "" };
export const EFFECT = {
  guidance: (at: EffectAt) => `${LEAD[at]} is guidance for the editing model when SOCIA makes a new cut${WHEN[at]}. SOCIA's editor has no setting for it, and no cut is checked against it.`,
  measured: (at: EffectAt) => `${LEAD[at]} is guidance for the editing model when SOCIA makes a new cut${WHEN[at]}. Nothing in SOCIA's editor can aim at a number for it, and no cut is checked against it.`,
  /** The length of the video: the one measure the editor holds a cut to (lib/editingKnowledge/lengthAim.ts). */
  length: (at: EffectAt) => `${LEAD[at]} is guidance for the editing model when SOCIA makes a new cut${WHEN[at]}, and on some cuts SOCIA's editor holds the cut to it.`,
} as const;
/**
 * What the editor does to a cut after the editing model has proposed it, whatever a range says: said for length
 * and for the measures of pace, which are the things it acts on.
 *
 * No number is named. Two versions of these sentences named the editor's limits ("an opening shot at most 3 to 6
 * seconds"; then "a shot with no speech at most 5 to 12 seconds"), and two reviews found each false for cuts SOCIA
 * really makes: the first read the wrong table, and the second was right about the pacing pass and wrong about the
 * cut, because later steps run a shot on to fill out a short cut, join pieces of one take, snap a cut to the end of
 * a word, and ask for a longer cut. A cut passes through many steps (lib/studioClips/server.ts `paced`,
 * `edlWithFloor`, `fillCut`, `finishCut`), and a sentence that promised a number for the end of all of them would
 * have to be re-proved whenever one of them changed. What a person needs to know before they set a range is the
 * consequence, and that is what is said: the editor shapes the cut by rules of its own, and a cut can come out
 * outside these numbers. Each thing named is something the editor does, held by ./editorLimits.test.ts, which runs
 * the editor's own functions and shows each one happening.
 */
export const EDITOR_ACTS = {
  shots: "Whatever the numbers are, the editor then shapes the cut by rules of its own: it shortens shots that drag, joins pieces of one continuous take into one shot, and can run a shot on or add a clip to fill out a short cut. So a cut can come out outside these numbers.",
  // The length is the one thing here the editor aims at (lib/editingKnowledge/lengthAim.ts, lib/studioClips/server.ts):
  // each thing named is what the cut-making code does with a confirmed range, and each exception is one it makes.
  length: "For a video you have not described in your own words, SOCIA trims a cut that runs longer toward the top of the range, keeping its opening shot whole, and can add more of your footage to one that runs shorter. When you write what you want for a video, choose settings for it, or give a reference or a voiceover, what you ask for that video comes first, and nothing is trimmed or added to meet the range. It is not done for a cut made again from an earlier one, or for a range that ends under three seconds. Later steps in making the cut can change its length, and added footage does not always reach the range, so a cut can end outside these numbers. The cut says how long it runs.",
} as const;

/**
 * What SOCIA's editor does today with a range at one measure's place, however it got there (an answer to a
 * finding, or typed by hand): said before a person sets one (`at` "form"), in a finding's details ("finding",
 * "answered") and on its row afterwards ("row"). The video's length is the one measure the editor holds a cut to
 * (lib/editingKnowledge/lengthAim.ts), and its sentence says what is done and when it is not. None of the others
 * has an editor setting, and the profile being able to keep a range is not the editor acting on it; for the
 * measures of pace, what the editor does to a cut whatever is set is named (EDITOR_ACTS). "" for a path that is
 * not a measure.
 *
 * It is a sentence about a range the customer wants. Who holds a preference changes what happens to it (a
 * rejection is something the model is told to avoid; one for some kinds of video is read by no cut today), so the
 * view gives this only for a stated preference for the whole brand (./profileView.ts).
 */
export function rangeEffect(path: string, at: EffectAt): string {
  if (!measureAt(path)) return "";
  if (MEASURED_LEAVES[path]) return EFFECT.measured(at);
  if (path === "pacing.durationSec") return `${EFFECT.length(at)} ${EDITOR_ACTS.length}`;
  if (path === "pacing.openingShotSec" || SHOT_MEASURES.includes(path)) return `${EFFECT.guidance(at)} ${EDITOR_ACTS.shots}`;
  return EFFECT.guidance(at);
}

/** What a range can be set for, as the screen's form is handed it: every measure that has limits, in the order findings are shown. */
export function rangeThings(): RangeThing[] {
  return MEASURES.flatMap((m) => {
    const l = limitsOf(m.path);
    // The level a range added here has (./supportLevel.ts): a stated preference for the whole brand at this place.
    const level = pathLevel(m.path, "stated").level;
    return l ? [{ path: m.path, name: patternName(m), unit: unitOf(m.path), note: rangeNote(m.path), effect: rangeEffect(m.path, "form"), level: { label: LEVEL_LABELS[level], added: savedLevelWords(level, "Added. It is in your preferences below.") }, ...l }] : [];
  });
}
