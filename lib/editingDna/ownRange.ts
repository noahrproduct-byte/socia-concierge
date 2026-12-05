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
import { editorPaceLimits, type PaceLimits } from "./editorLimits";
import { MEASURES } from "./patterns";
import { describesNothing, RANGE_NOTES, type RangeThing } from "./rangeWords";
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

/** The measures that count shots: the editor's own limits on shot lengths (./editorLimits.ts) act on what these describe. */
const SHOT_MEASURES: readonly string[] = ["pacing.avgShotSec", "pacing.cutsPerMin", "pacing.opening", "pacing.middle", "pacing.ending", "pacing.shotLengthCv"];
/**
 * Where the sentence is said decides its subject and its "when", because they differ: a range typed into the form
 * and an answer to a finding are made in My Editing Style, so a cut reads them only under the confirmed editing
 * style; a finding nobody has answered is read by no cut; and a row may be a preference the customer already had,
 * which a cut reads today, so the row says no "when" of its own (its standing line does: ./words.ts stageWords).
 * "answered": a finding the customer has said is their style, said as a fact and no longer as an "if".
 */
export type EffectAt = "form" | "finding" | "answered" | "row";
const LEAD: Record<EffectAt, string> = { form: "A range set here", finding: "If you say this is your style, it", answered: "It", row: "It" };
const WHEN: Record<EffectAt, string> = { form: " under your confirmed editing style", finding: " under your confirmed editing style", answered: " under your confirmed editing style", row: "" };
export const EFFECT = {
  guidance: (at: EffectAt) => `${LEAD[at]} is guidance for the editing model when SOCIA makes a new cut${WHEN[at]}. SOCIA's editor has no setting for it, and no cut is checked against it.`,
  measured: (at: EffectAt) => `${LEAD[at]} is guidance for the editing model when SOCIA makes a new cut${WHEN[at]}. Nothing in SOCIA's editor can aim at a number for it, and no cut is checked against it.`,
} as const;
const to = ([lo, hi]: readonly [number, number]) => (lo === hi ? `${lo}` : `${lo} to ${hi}`);
/** What the editor does whatever a range says, for the measures it acts on: each number is the editor's own (./editorLimits.ts). */
export const EDITOR_ACTS = {
  shots: (l: PaceLimits) => `Whatever the numbers are, the editor shortens long shots by limits of its own: a shot with no speech to at most ${to(l.silent)} seconds and a shot with speech to at most ${to(l.speech)}, depending on the kind of video. A one-take skit cut from one clip is kept as one shot.`,
  opener: (l: PaceLimits) => `Whatever the numbers are, the editor keeps an opening shot to at least ${l.openerMinSec} second${l.openerMinSec === 1 ? "" : "s"} and shortens a long one by limits of its own: to at most ${to(l.openerSilent)} seconds where nobody speaks in it and ${to(l.openerSpeech)} where someone does, depending on the kind of video.`,
  length: (l: PaceLimits) => `Whatever the numbers are, a cut SOCIA makes without a prompt, a reference or a voiceover of yours is trimmed, when it runs longer, to the usual length for its kind of video: at most ${to(l.lengthTop)} seconds, depending on the kind.`,
} as const;

/**
 * What SOCIA's editor does today with a range at one measure's place, however it got there (an answer to a
 * finding, or typed by hand): said before a person sets one (`at` "form"), in a finding's details ("finding",
 * "answered") and on its row afterwards ("row"). None of the measures has an editor setting, and the profile being
 * able to keep a range is not the editor acting on it. For length and for the measures of pace, what the editor
 * does whatever is set is named with the editor's own numbers. "" for a path that is not a measure.
 *
 * It is a sentence about a range the customer wants. Who holds a preference changes what happens to it (a
 * rejection is something the model is told to avoid; one for some kinds of video is read by no cut today), so the
 * view gives this only for a stated preference for the whole brand (./profileView.ts).
 */
export function rangeEffect(path: string, at: EffectAt): string {
  if (!measureAt(path)) return "";
  if (MEASURED_LEAVES[path]) return EFFECT.measured(at);
  const l = editorPaceLimits();
  if (path === "pacing.openingShotSec") return `${EFFECT.guidance(at)} ${EDITOR_ACTS.opener(l)}`;
  if (path === "pacing.durationSec") return `${EFFECT.guidance(at)} ${EDITOR_ACTS.length(l)}`;
  if (SHOT_MEASURES.includes(path)) return `${EFFECT.guidance(at)} ${EDITOR_ACTS.shots(l)}`;
  return EFFECT.guidance(at);
}

/** What a range can be set for, as the screen's form is handed it: every measure that has limits, in the order findings are shown. */
export function rangeThings(): RangeThing[] {
  return MEASURES.flatMap((m) => { const l = limitsOf(m.path); return l ? [{ path: m.path, name: patternName(m), unit: unitOf(m.path), note: rangeNote(m.path), effect: rangeEffect(m.path, "form"), ...l }] : []; });
}
