// Library 2's techniques, checked on a finished cut (roadmap item 4b). Pure.
//
// Every technique says how to tell it was done (its `evaluation` lines). Some of those lines are numbers a cut's
// own data holds: how many segments, how long the cut and each shot run, where the cuts land, which joins are
// which, how many text lines there are, how many words each has, where each sits and how long it is up. Those are
// checked here, in software, on the cut (an Edl) and, where a line needs them, the clips' transcripts, silences and
// measured frames, and the music's tempo. Everything else (what the picture shows, what is heard, what the words
// mean, what the person asked for, a comparison of two versions) is "not_checkable", with the reason, and never a
// guess.
//
// The arithmetic is the editor's own: pacingReport (lib/studioClips/pacing.ts) for the opener, the average cut,
// drag, readable text and the beat; checkCut (lib/studioClips/cutCheck.ts) for stutters, skips, repeats, short
// shots, black frames, sentences and dissolves; cutTimes and timeline for where cuts land and how long the cut
// runs; HOUSE_TRANSITIONS (lib/studioClips/houseStyle.ts) for the joins a genre keeps. Nothing here changes a cut.
//
// The checks are keyed by technique id and by the evaluation line's exact words. A line whose words change in the
// seed no longer matches, and techniqueChecks.test.ts fails until the check (or its reason) is written for the new
// words, so a line is never silently checked against something it no longer says.
//
// When a line is "met" (the rule every check keeps, enforced in one place, `measure` below, and by a property test):
// only when the thing the line is about is in the cut and was measured. Every measured line first needs shots that
// can be measured: at least one, every in and out a number, every shot longer than 0 s. A line about text needs
// text lines whose times are numbers; a line about speech needs the clips given, every clip the cut uses among
// them, and every clip with sound transcribed; a line about joins needs two shots; a line about the beat needs a
// tempo. When any of that is missing the line is "not_checkable", with the reason, never "met". A check the cut
// check did not run is "not_checkable" too. The only lines an absence satisfies are listed in MET_BY_ABSENCE, each
// with the reason its own words allow it ("at most two" includes none; a prohibition kept by having nothing to
// prohibit), and even they need measurable shots.
//
// A technique's status is read from its lines: "not_met" when any line is not met; "met" when at least one line
// was measured and met and none failed (the lines that cannot be checked are listed in `why`, so "met" never
// stands for more than was measured); "not_checkable" when no line could be measured on this cut.

import type { ClipForEdl } from "@/lib/studioClips/edl";
import type { Edl, EdlText } from "@/lib/studioClips/types";
import { PACING, minReadSec, pacingReport, pacingRules, type PacingPart, type PacingReport } from "@/lib/studioClips/pacing";
import { checkCut, cutTimes, CHECK, type CheckId, type CutCheck } from "@/lib/studioClips/cutCheck";
import { timeline } from "@/lib/studioClips/timeline";
import { HOUSE_TRANSITIONS } from "@/lib/studioClips/houseStyle";
import { presetOf } from "@/lib/textPresets";
import { phase4Checks } from "./techniqueChecksPhase4";
import { researchChecksA } from "./research/checks-a";
import { researchChecksB } from "./research/checks-b";
import { researchChecksB2 } from "./research/checks-b2";
import { researchCChecks } from "./research/checks-c";
import { d1Checks } from "./research/checks-d1";
import { d2Checks } from "./research/checks-d2";
import { integrationChecks } from "./research/checks-integration";
import { RESEARCH_RENAMES, RESEARCH_TECHNIQUES } from "./seed/research/index";

export type CheckStatus = "met" | "not_met" | "not_checkable";

/** One evaluation line, checked. `measured` and `expected` are given whenever a number was read. */
export type LineCheck = { line: string; status: CheckStatus; measured?: string; expected?: string; why: string };

export type TechniqueCheck = {
  techniqueId: string;
  status: CheckStatus;
  measured?: string;
  expected?: string;
  why: string;
  lines: LineCheck[];
};

/** What a check may read besides the cut: the clips (transcript words, silences, measured frames) and the music's tempo. */
export type CutData = { clips?: ClipForEdl[] | null; beat?: { bpm: number; offsetSec: number } | null };

export type Result = Omit<LineCheck, "line">;
export type Cut = { edl: Edl; clips: ClipForEdl[] | null; beat: CutData["beat"]; pacing: () => PacingReport; check: () => CutCheck; durationSec: () => number };
export type Rule = (cut: Cut) => Result;

// ---------------------------------------------------------------------------
// Reasons a line cannot be checked on a cut
// ---------------------------------------------------------------------------

/** Lines that no cut can settle, whatever it holds: never measured. */
const FIXED = new WeakSet<Rule>();
const nc = (why: string): Rule => { const r: Rule = () => ({ status: "not_checkable", why }); FIXED.add(r); return r; };
const PICTURE = nc("This is about what the picture shows; the cut's data holds shots, times, joins and text lines, not what is in the frame.");
const SOUND = nc("This is about what is heard; the cut's data holds the transcript's words, not how the sound plays.");
const MEANING = nc("This is about what the words mean, which no software check reads.");
const REQUEST = nc("This depends on what the person asked for, which the cut's data does not hold.");
const TWO_VERSIONS = nc("This compares a cut before and after a change; one cut cannot show it.");
const INTENT = nc("This is about why a choice was made, which the cut's data does not record.");
const NOT_A_CUT = nc("This is about what SOCIA records from a reference, a brand or a niche, not about a cut.");
const BRAND = nc("The brand's fonts, colours and name are not in the cut's data.");
const PAGES = nc("Captions are laid out into pages, placed and emphasised when the video is drawn (lib/studioClips/timeline.ts); the cut's data holds no caption pages.");
const notWritten = (what: string): Rule => nc(`The cut's data could tell this (${what}), but no check is written for it yet.`);

// ---------------------------------------------------------------------------
// What a measured line needs, checked in one place
// ---------------------------------------------------------------------------

/**
 * text       at least one text line, every line's times numbers and the line longer than 0 s
 * textValid  every text line's times numbers (none at all is fine: for lines an absence satisfies, or that fail on none)
 * clips      the clips given, every clip the cut uses among them, every clip with sound transcribed
 * joins      two shots or more
 * beat       a tempo for the music
 */
export type Need = "text" | "textValid" | "clips" | "joins" | "beat";
/** What a measured line reads. `judges: false`: it reads the cut but can never come back met (see checkability). */
export type CheckSpec = { about: "shots" | "joins" | "text" | "speech" | "frames" | "logo"; needs?: Need[]; judges?: false; why?: string };
const MEASURED = new WeakMap<Rule, CheckSpec>();
const ok = (n: number) => typeof n === "number" && Number.isFinite(n);
const nope = (why: string): Result => ({ status: "not_checkable", why });
const quote = (t: EdlText) => `"${t.text.replace(/\s+/g, " ").trim()}"`;

function shotsProblem(edl: Edl): string | null {
  if (!edl.segments?.length) return "The cut has no shots, so there is nothing for this line to be about.";
  for (const [i, s] of edl.segments.entries()) {
    if (!ok(s.in) || !ok(s.out)) return `Shot ${i + 1}'s in or out time is not a number, so the shots cannot be measured.`;
    if (s.out - s.in <= 0) return `Shot ${i + 1} runs no time (in ${s.in}, out ${s.out}), so the shots cannot be measured.`;
  }
  return null;
}

function textProblem(edl: Edl, present: boolean): string | null {
  const lines = (edl.text ?? []).filter((t) => t.text.trim());
  for (const t of lines) if (!ok(t.at) || !ok(t.end) || t.end - t.at <= 0) return `The text line ${quote(t)} has times that are not numbers or run no time, so the text cannot be measured.`;
  if (present && !lines.length) return "The cut has no text lines, so there is nothing for this line to be about.";
  return null;
}

function clipsProblem(c: Cut): string | null {
  if (!c.clips?.length) return "This reads the clips' transcripts, silences or frames, and no clips were given with the cut.";
  const byId = new Map(c.clips.map((x) => [x.id, x]));
  for (const id of new Set(c.edl.segments.map((s) => s.clipId))) {
    const clip = byId.get(id);
    if (!clip) return `A clip the cut uses (${id}) was not given, so its speech is unknown.`;
    if (clip.hasSpeech && clip.words == null) return `A clip the cut uses (${id}) has sound that was never transcribed, so its speech is unknown.`;
  }
  return null;
}

function needProblem(c: Cut, need: Need): string | null {
  if (need === "text") return textProblem(c.edl, true);
  if (need === "textValid") return textProblem(c.edl, false);
  if (need === "clips") return clipsProblem(c);
  if (need === "joins") return c.edl.segments.length < 2 ? "One shot: there is no join for this line to be about." : null;
  const b = c.beat;
  return b && ok(b.bpm) && b.bpm > 0 && ok(b.offsetSec) ? null : "No tempo is known for this cut's music.";
}

/** A measured line: what it needs is checked first, and anything missing makes it not checkable. */
const measure = (spec: CheckSpec, rule: Rule): Rule => {
  const r: Rule = (c) => {
    const problem = shotsProblem(c.edl) ?? (spec.needs ?? []).map((n) => needProblem(c, n)).find((x) => x != null) ?? null;
    return problem ? nope(problem) : rule(c);
  };
  MEASURED.set(r, spec);
  return r;
};

/**
 * The lines an absence satisfies, and why their own words allow it. Each still needs measurable shots (and the two
 * dissolve lines two shots), so an empty or broken cut meets none of them.
 */
export const MET_BY_ABSENCE: Record<string, Record<string, string>> = {
  "two-text-moments-at-most": { "At most two text lines in the whole video": "\"At most two\" includes none: the process style adds a hook line only when the text rule says one helps (lib/studioClips/profiles.ts:43)." },
  "calm-premium-long-shots": { "At most one text line": "\"At most one line of text\" (lib/studioClips/profiles.ts:71) includes none." },
  "talking-head-one-take": { "At most three text lines, each 2 to 4 words": "\"At most three lines\" (lib/studioClips/houseStyle.ts:57) includes none." },
  "ask-in-post-caption": { "No text line on screen is an ask; an address or a date as a label is fine": "A prohibition: with no line marked as the ask and no ask on the end card, nothing on screen is an ask." },
  "end-on-the-payoff": { "No logo closes the video": "A prohibition, read from the cut's own logo setting: no logo is set on the ending." },
  "dissolve-only-without-speech": {
    "No dissolve runs over someone talking": "A prohibition on dissolves: every join was read and none is a soft join, so none runs over speech.",
    "No dissolve joins a shot to itself a moment later": "A prohibition on dissolves: every join was read and none is a dissolve.",
  },
  // Phase 4 research (2026-12-07), "at most N" lines only.
  "transition-chosen-for-meaning": { "The video uses at most two kinds of transition besides the cut": "\"At most two\" includes none: every join was read and each is a hard cut." },
  "flash-rate-limit": { "No more than three flash joins fall within any one second": "\"No more than three\" includes none: every join was read and none is a flash." },
  "join-with-meaning": { "No more than three flash joins fall within any one second": "\"No more than three\" includes none: every join was read and none is a flash." },
  "offer-and-link-handoff": { "At most one ask is on screen: one text line marked as the ask, or the end card's ask": "\"At most one\" includes none: no line is marked as the ask and the end card carries none (the ask may be in the post caption)." },
};

// ---------------------------------------------------------------------------
// Measures
// ---------------------------------------------------------------------------

/** The same allowance the editor's own rules use when they compare times (pacing.ts, houseStyle.ts). */
const TOL = 0.05;
const s1 = (n: number) => `${n.toFixed(1)} s`;
const range = (min: number, max: number, unit = " s") => `${min} to ${max}${unit}`;
const inRange = (v: number, min: number, max: number) => v >= min - TOL && v <= max + TOL;
const lens = (edl: Edl) => edl.segments.map((s) => s.out - s.in);
const joins = (edl: Edl) => edl.segments.slice(1).map((s) => s.transition ?? "cut");
const words = (t: EdlText) => t.text.trim().split(/\s+/).filter(Boolean).length;
/** Where a line sits: its own slot, or its preset's (as cutCheck's slotOf reads it). */
const slotOf = (t: EdlText) => t.slot ?? presetOf(t).slot;
const textLines = (edl: Edl) => edl.text.filter((t) => t.text.trim());

const met = (why: string, measured?: string, expected?: string): Result => ({ status: "met", why, ...(measured ? { measured } : {}), ...(expected ? { expected } : {}) });
const notMet = (why: string, measured?: string, expected?: string): Result => ({ status: "not_met", why, ...(measured ? { measured } : {}), ...(expected ? { expected } : {}) });
const judge = (yes: boolean, why: string, measured: string, expected: string): Result => (yes ? met(why, measured, expected) : notMet(why, measured, expected));

const SHOTS: CheckSpec = { about: "shots" };
const JOINS: CheckSpec = { about: "joins", needs: ["joins"] };
const TEXT: CheckSpec = { about: "text", needs: ["text"] };
const TEXT_OR_NONE: CheckSpec = { about: "text", needs: ["textValid"] };
const SPEECH: CheckSpec = { about: "speech", needs: ["clips"] };
const NOT_RUN = "The cut check did not run this on this cut.";

const duration = (min: number, max: number) => measure(SHOTS, (c) => {
  const d = c.durationSec();
  return judge(inRange(d, min, max), `The cut runs ${s1(d)}.`, s1(d), range(min, max));
});

/** Cuts every 10 s, counted where they land on the cut's timeline (cutTimes). */
const cutsPer10s = (min: number, max: number) => measure(SHOTS, (c) => {
  const d = c.durationSec();
  const n = cutTimes(c.edl).length;
  const per = Math.round((n / d) * 100) / 10;
  return judge(per >= min - 0.05 && per <= max + 0.05, `${n} cut${n === 1 ? "" : "s"} in ${s1(d)}.`, `${per} every 10 s`, `${range(min, max, "")} every 10 s`);
});

const segmentCount = (min: number, max: number) => measure(SHOTS, ({ edl }) => {
  const n = edl.segments.length;
  return judge(n >= min && n <= max, `The cut has ${n} segment${n === 1 ? "" : "s"}.`, String(n), min === max ? String(min) : `${min} to ${max}`);
});

const segmentsAtMost = (max: number) => measure(SHOTS, ({ edl }) => judge(edl.segments.length <= max, `The cut has ${edl.segments.length} segments.`, String(edl.segments.length), `at most ${max}`));

/** The average shot as pacingReport measures it (a punched-in take counts as its pieces). */
const averageShot = (min: number, max: number) => measure(SHOTS, (c) => {
  const r = c.pacing();
  return judge(inRange(r.averageCutSec, min, max), `${r.cuts} shot${r.cuts === 1 ? "" : "s"} averaging ${s1(r.averageCutSec)}.`, s1(r.averageCutSec), range(min, max));
});

/** The last shot against a minimum, measured here: pacingReport's "ending" part passes every one-shot cut. */
const lastShotAtLeast = (min: number | ((edl: Edl) => number)) => measure(SHOTS, ({ edl }) => {
  const l = lens(edl)[edl.segments.length - 1];
  const need = typeof min === "number" ? min : min(edl);
  return judge(l >= need - TOL, `The last shot runs ${s1(l)}.`, s1(l), `at least ${s1(need)}`);
});

const textLinesAtMost = (max: number) => measure(TEXT_OR_NONE, ({ edl }) => {
  const n = textLines(edl).length;
  return judge(n <= max, `The cut has ${n} text line${n === 1 ? "" : "s"}.`, String(n), `at most ${max}`);
});

const everyJoin = (allowed: readonly string[], label: string) => measure(JOINS, ({ edl }) => {
  const js = joins(edl);
  const off = js.map((j, i) => ({ j, i: i + 2 })).filter((x) => !allowed.includes(x.j));
  return judge(!off.length, off.length ? `Shot ${off[0].i} comes in on a ${off[0].j}.` : `All ${js.length} join${js.length === 1 ? "" : "s"} are ${label}.`, js.join(", "), label);
});

/** A part of pacingReport, read as it is, where the part is about this line and nothing else. */
const pacingPart = (spec: CheckSpec, id: PacingPart["id"], expected: string) => measure(spec, (c) => {
  const part = c.pacing().parts.find((p) => p.id === id);
  if (!part) return nope("The pacing report did not judge this part on this cut.");
  return judge(part.ok, `${part.label}: ${part.detail}`, part.detail, expected);
});

/** One or more of the cut check's own checks. One the cut check did not run is not checkable, never met. */
const cutFindings = (spec: CheckSpec, ids: CheckId[], expected: string, notRun = NOT_RUN) => measure(spec, (c) => {
  const r = c.check();
  if (ids.some((id) => !r.ran.includes(id))) return nope(notRun);
  const found = r.findings.filter((f) => ids.includes(f.id));
  return judge(!found.length, found.length ? found[0].detail : `The cut check found nothing (${ids.join(", ")}).`, `${found.length} found`, expected);
});

/** The joins that blend two pictures and two sounds: all but a hard cut, a flash and a light leak (cutCheck.ts:231-232). */
const soft = (j: string) => j !== "cut" && j !== "flash" && j !== "leak";

const noDissolveOverSpeech = measure(JOINS, (c) => {
  if (!joins(c.edl).some(soft)) return met("Every join was read and none is a dissolve or another soft join, so none runs over speech.", "no soft join", "no dissolve over speech");
  const problem = clipsProblem(c);
  if (problem) return nope(problem);
  const r = c.check();
  if (!r.ran.includes("voice")) return nope("No clip the cut uses has transcript words, so the cut check does not run this.");
  const found = r.findings.filter((f) => f.id === "voice");
  return judge(!found.length, found.length ? found[0].detail : "The cut check found no soft join over speech.", `${found.length} found`, "no dissolve over speech");
});

const noGhost = measure(JOINS, (c) => {
  if (!joins(c.edl).includes("fade")) return met("Every join was read and none is a dissolve.", "no dissolve", "no dissolve doubles the picture");
  const found = c.check().findings.filter((f) => f.id === "ghost");
  return judge(!found.length, found.length ? found[0].detail : "The cut check found no dissolve doubling the picture.", `${found.length} found`, "no dissolve doubles the picture");
});

// ---------------------------------------------------------------------------
// Checks that read text lines
// ---------------------------------------------------------------------------

const textWords = (min: number, max: number) => measure(TEXT, ({ edl }) => {
  const lines = textLines(edl);
  const off = lines.find((t) => words(t) < min || words(t) > max);
  return judge(!off, off ? `${quote(off)} has ${words(off)} words.` : `All ${lines.length} lines have ${min} to ${max} words.`, lines.map(words).join(", "), `${min} to ${max} words a line`);
});

const textInSlot = (slot: "top" | "middle" | "bottom") => measure(TEXT, ({ edl }) => {
  const lines = textLines(edl);
  const off = lines.find((t) => slotOf(t) !== slot);
  return judge(!off, off ? `${quote(off)} sits at the ${slotOf(off)} of the frame.` : `All ${lines.length} lines sit at the ${slot}.`, lines.map(slotOf).join(", "), `${slot} slot`);
});

const openingLines = (edl: Edl) => edl.text.filter((t) => t.role === "opening" && t.text.trim());
const NO_OPENING = "The cut has no opening line, so there is nothing for this line to be about.";

const openingByTime = measure(TEXT, ({ edl }) => {
  const lines = openingLines(edl);
  if (!lines.length) return nope(NO_OPENING);
  const late = lines.find((t) => t.at > PACING.openingTextBySec + 1e-9);
  return judge(!late, late ? `${quote(late)} comes in at ${s1(late.at)}.` : `The opening line is up from ${s1(lines[0].at)}.`, s1((late ?? lines[0]).at), `by ${PACING.openingTextBySec} s`);
});

const openingReadable = measure(TEXT, ({ edl }) => {
  const t = openingLines(edl)[0];
  if (!t) return nope(NO_OPENING);
  const up = t.end - t.at, need = minReadSec(t.text);
  return judge(up >= need - TOL, `${quote(t)} is up ${s1(up)}.`, s1(up), `at least ${s1(need)} (minReadSec)`);
});

/** The payoff, when SOCIA's plan for the cut named one (EdlSegment.purpose). */
const openingEndsBeforePayoff = measure(TEXT, ({ edl }) => {
  const t = openingLines(edl)[0];
  if (!t) return nope(NO_OPENING);
  const i = edl.segments.findIndex((s) => s.purpose === "payoff");
  if (i < 0) return nope("No shot in the cut is marked as the payoff (EdlSegment.purpose).");
  const at = timeline(edl).segments[i]?.startSec ?? 0;
  return judge(t.end <= at + TOL, `${quote(t)} ends at ${s1(t.end)}; the payoff starts at ${s1(at)}.`, s1(t.end), `by ${s1(at)}`);
});

const questionUpEarly = measure(TEXT, ({ edl }) => {
  const q = textLines(edl).find((t) => /\?\s*$/.test(t.text.trim()) && t.at <= 3 + TOL);
  if (q) return met(`${quote(q)} is up at ${s1(q.at)}.`, s1(q.at), "within 3 s");
  return nope("No text line asks a question in the first 3 s, and a spoken question is not read by any check.");
});

/** The ask, as applyHouseStyle reads it: a line marked cta whose words have no digit (an address or a date may stay). */
const noAskOnScreen = measure(TEXT_OR_NONE, ({ edl }) => {
  const line = textLines(edl).find((t) => t.role === "cta" && !/\d/.test(t.text));
  if (line) return notMet(`${quote(line)} is an ask on screen.`, quote(line), "no ask on screen");
  const card = edl.endCard?.cta?.trim();
  if (card && !/\d/.test(card)) return notMet(`The end card carries the ask "${card}".`, `end card: "${card}"`, "no ask on screen");
  return met("No line is marked as the ask and the end card carries none; a line's words are not read for an ask beyond that mark (applyHouseStyle rule 5 reads the same).", "none", "no ask on screen");
});

const talkingHeadText = measure(TEXT_OR_NONE, ({ edl }) => {
  const lines = textLines(edl);
  const long = lines.find((t) => words(t) < 2 || words(t) > 4);
  return judge(lines.length <= 3 && !long, lines.length > 3 ? `The cut has ${lines.length} text lines.` : long ? `${quote(long)} has ${words(long)} words.` : `${lines.length} line${lines.length === 1 ? "" : "s"}, each 2 to 4 words.`, `${lines.length} lines`, "at most 3 lines of 2 to 4 words");
});

/** Two chapter lines are required, so none fails it (not met); it is met only on two lines measured. */
const chapterLines = measure(TEXT_OR_NONE, ({ edl }) => {
  const lines = textLines(edl);
  const problems: string[] = [];
  if (lines.length !== 2) problems.push(`${lines.length} text lines`);
  const wrong = lines.find((t) => words(t) !== 3);
  if (wrong) problems.push(`${quote(wrong)} has ${words(wrong)} words`);
  const off = lines.find((t) => slotOf(t) !== "middle");
  if (off) problems.push(`${quote(off)} sits at the ${slotOf(off)}`);
  if (edl.captions && !edl.captionsOff) problems.push("captions are on");
  if (problems.length) return notMet(`${problems.join("; ")}.`, problems.join("; "), "two 3-word lines in the middle, no captions");
  const leakAt = joins(edl).indexOf("leak");
  if (leakAt < 0) return nope("The two lines are 3 words, in the middle, with no captions, but no light leak marks where the acts change.");
  const change = cutTimes(edl)[leakAt];
  const [a, b] = [...lines].sort((x, y) => x.at - y.at);
  return judge(a.at < change && b.at >= change - TOL, `The acts change at ${s1(change)}; the lines start at ${s1(a.at)} and ${s1(b.at)}.`, `${s1(a.at)}, ${s1(b.at)}`, `one before and one from ${s1(change)}`);
});

// ---------------------------------------------------------------------------
// Checks for single techniques
// ---------------------------------------------------------------------------

const afterHeldAsLong = measure(JOINS, ({ edl }) => {
  const l = lens(edl);
  // applyHouseStyle reads the first segment as the before and the last as the after (houseStyle.ts:143-154).
  const before = l[0], after = l[l.length - 1];
  return judge(after >= before - TOL, `The before runs ${s1(before)}, the after ${s1(after)}.`, s1(after), `at least ${s1(before)}`);
});

const purposesNamed = measure(SHOTS, ({ edl }) => {
  const missing = edl.segments.filter((s) => !s.purpose).length;
  if (missing) return { status: "not_checkable", why: `${missing} of ${edl.segments.length} shots carry no purpose in the cut's data; whether one could be named is not something software can say.`, measured: `${edl.segments.length - missing} named` };
  return met(`Every shot's purpose is named: ${edl.segments.map((s) => s.purpose).join(", ")}.`, `${edl.segments.length} named`, "every shot");
});

const mostJoinsHardCuts = measure(JOINS, ({ edl }) => {
  const js = joins(edl);
  const hard = js.filter((j) => j === "cut").length;
  return judge(hard * 2 > js.length, `${hard} of ${js.length} joins are hard cuts.`, `${hard} of ${js.length}`, "more than half");
});

const VARY_WHY = "The shot lengths are measured, but no source gives the variation that counts as varied, so it is never judged.";
const shotLengthsVary = measure({ about: "joins", needs: ["joins"], judges: false, why: VARY_WHY }, ({ edl }) => {
  const l = lens(edl);
  const mean = l.reduce((a, b) => a + b, 0) / l.length;
  const cv = Math.sqrt(l.reduce((a, b) => a + (b - mean) ** 2, 0) / l.length) / mean;
  return { status: "not_checkable", measured: `variation ${cv.toFixed(2)} (standard deviation over mean)`, why: VARY_WHY };
});

const SENTENCE_WHY = "The cut check finds a sentence cut off at its end, not one cut into at its start, so it can show this not met and never met.";
const sentenceWhole = measure({ about: "speech", needs: ["clips"], judges: false, why: SENTENCE_WHY }, (c) => {
  const r = c.check();
  if (!r.ran.includes("sentence")) return nope("No clip in the cut has a punctuated transcript, so sentences cannot be told apart.");
  const found = r.findings.filter((f) => f.id === "sentence");
  if (found.length) return notMet(found[0].detail, `${found.length} found`, "no shot ends mid-sentence");
  return { status: "not_checkable", measured: "no shot ends mid-sentence", why: "No shot ends mid-sentence (the cut check), but whether each sentence is heard from its first word is not checked." };
});

const shotsInRangeButLast = (n: number, min: number, max: number) => measure(SHOTS, ({ edl }) => {
  const l = lens(edl);
  if (l.length <= n) return nope(`The cut has ${l.length} shots, none before the last ${n}.`);
  const body = l.slice(0, -n);
  const off = body.findIndex((x) => !inRange(x, min, max));
  return judge(off < 0, off < 0 ? `All ${body.length} shots before the last ${n} run ${range(min, max)}.` : `Shot ${off + 1} runs ${s1(body[off])}.`, body.map(s1).join(", "), range(min, max));
});

const lastShotsHold = (n: number, sec: number) => measure(SHOTS, ({ edl }) => {
  const l = lens(edl);
  if (l.length < n) return nope(`The cut has fewer than ${n} shots.`);
  const last = l.slice(-n);
  const off = last.find((x) => !inRange(x, sec, sec));
  return judge(off == null, off == null ? `The last ${n} shots hold ${s1(sec)}.` : `One of the last ${n} shots runs ${s1(off)}.`, last.map(s1).join(", "), `${s1(sec)} each`);
});

const shotInRange = (index: "first" | "last", min: number, max: number) => measure(SHOTS, ({ edl }) => {
  const l = lens(edl);
  const v = index === "first" ? l[0] : l[l.length - 1];
  return judge(inRange(v, min, max), `The ${index} shot runs ${s1(v)}.`, s1(v), range(min, max));
});

const foodLengthUnlessBriefed = measure(SHOTS, (c) => {
  const d = c.durationSec();
  if (inRange(d, 7, 14)) return met(`The cut runs ${s1(d)}.`, s1(d), range(7, 14));
  if (c.edl.brief) return { status: "not_checkable", measured: s1(d), expected: range(7, 14), why: "The cut was made from a brief, and a brief's length is the person's (applyHouseStyle rule 4); whether it asked for a full tour is in its words." };
  return notMet(`The cut runs ${s1(d)} with no brief.`, s1(d), range(7, 14));
});

/** One take: one segment, or segments of one clip each picking up where the last left off (houseStyle.ts:122-123). */
const noJumpCuts = measure(SHOTS, ({ edl }) => {
  const segs = edl.segments;
  const jump = segs.findIndex((s, i) => i > 0 && (s.clipId !== segs[i - 1].clipId || Math.abs(s.in - segs[i - 1].out) > TOL));
  return judge(jump < 0, jump < 0 ? (segs.length === 1 ? "One continuous segment." : `${segs.length} segments of one clip, each picking up where the last left off.`) : `Shot ${jump + 1} does not pick up where shot ${jump} left off.`, `${segs.length} segment${segs.length === 1 ? "" : "s"}`, "no jump");
});

const twoActsLengthAndSegments = measure(SHOTS, (c) => {
  const d = c.durationSec(), n = c.edl.segments.length;
  return judge(inRange(d, 18, 24) && n >= 8 && n <= 10, `The cut runs ${s1(d)} in ${n} segments.`, `${s1(d)}, ${n} segments`, "18 to 24 s, 8 to 10 segments");
});

const oneLeakOtherCuts = measure(JOINS, ({ edl }) => {
  const js = joins(edl);
  const leaks = js.filter((j) => j === "leak").length, other = js.filter((j) => j !== "leak" && j !== "cut");
  return judge(leaks === 1 && !other.length, `${leaks} light leak${leaks === 1 ? "" : "s"}${other.length ? `, and ${other.join(", ")}` : ""} among ${js.length} joins.`, js.join(", "), "one leak, the rest cuts");
});

const noLogoAtEnd = measure({ about: "logo" }, ({ edl }) => judge(!edl.logo?.ending, edl.logo?.ending ? "The brand's logo is set to show on the ending." : "No logo is set on the ending.", edl.logo?.ending ? "logo on the ending" : "none", "no logo at the end"));

const heroHold = measure(SHOTS, ({ edl }) => {
  const l = lens(edl);
  const hero = l.findIndex((x) => inRange(x, 4, 8));
  if (hero < 0) return notMet(`No shot runs 4 to 8 s; the longest runs ${s1(Math.max(...l))}.`, s1(Math.max(...l)), "one shot of 4 to 8 s");
  return met(`Shot ${hero + 1} runs ${s1(l[hero])}; which shot is the hero is not in the cut's data, so a shot of that length is what was checked.`, s1(l[hero]), "one shot of 4 to 8 s");
});

// ---------------------------------------------------------------------------
// The tools the check files of other modules build with (./techniqueChecksPhase4.ts, ./research/checks-*.ts)
// ---------------------------------------------------------------------------

/**
 * What a check file builds with: this file's own measure (so every measured line needs what it reads, in one place),
 * its fixed reasons, and the two opening-line checks. One type for every check file; the research workstreams each had
 * a local copy before the integration step (2026-12-07).
 */
export type CheckTools = {
  measure: (spec: CheckSpec, rule: Rule) => Rule;
  nc: (why: string) => Rule;
  nope: (why: string) => Result;
  met: (why: string, measured?: string, expected?: string) => Result;
  notMet: (why: string, measured?: string, expected?: string) => Result;
  judge: (yes: boolean, why: string, measured: string, expected: string) => Result;
  PICTURE: Rule; SOUND: Rule; MEANING: Rule; NOT_A_CUT: Rule;
  openingByTime: Rule; openingEndsBeforePayoff: Rule;
};
/** The real tools, for the check files and their tests. */
export const CHECK_TOOLS: CheckTools = { measure, nc, nope, met, notMet, judge, PICTURE, SOUND, MEANING, NOT_A_CUT, openingByTime, openingEndsBeforePayoff };

/**
 * The research workstreams' checks (./research/checks-*.ts), keyed as the merged library has them: a check written for
 * an entry merged into another (seed/research/index.ts RESEARCH_MERGES) is keyed by the entry kept, and only for the
 * evaluation lines the kept entry still has (near-duplicate lines are said once there).
 */
function researchChecks(): Record<string, Record<string, Rule>> {
  const lines = new Map(RESEARCH_TECHNIQUES.map((s) => [s.technique.id, new Set(s.technique.evaluation ?? [])]));
  const out: Record<string, Record<string, Rule>> = {};
  const sets = [researchChecksA(CHECK_TOOLS), researchChecksB(CHECK_TOOLS), researchChecksB2(CHECK_TOOLS), researchCChecks(CHECK_TOOLS), d1Checks(CHECK_TOOLS), d2Checks(CHECK_TOOLS), integrationChecks(CHECK_TOOLS)];
  for (const set of sets) {
    for (const [id0, rules] of Object.entries(set)) {
      const id = RESEARCH_RENAMES.get(id0) ?? id0;
      const has = lines.get(id);
      if (!has) { out[id0] = { ...(out[id0] ?? {}), ...rules }; continue; }
      for (const [line, rule] of Object.entries(rules)) if (has.has(line) && !out[id]?.[line]) out[id] = { ...(out[id] ?? {}), [line]: rule };
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// The checks, technique by technique, line by line
// ---------------------------------------------------------------------------

export const TECHNIQUE_CHECKS: Record<string, Record<string, Rule>> = {
  "clean-default-text": {
    "With no request, no text line or caption has a box, an underline, an italic or a script face": REQUEST,
    "Every line is readable over its shot; any shadow or outline is there for readability only": PICTURE,
    "A look the person asked for is kept, not replaced by the default": REQUEST,
  },
  "ending-follows-brand": {
    "The ending uses the brand's font or the video's text style": BRAND,
    "The ending's colours come from the brand or the video": BRAND,
    "The payoff stays visible behind the card": PICTURE,
  },
  "structured-font-matching": {
    "Every recorded font has a category and a match level": NOT_A_CUT,
    "An approximation is labelled as one wherever it is shown or used": NOT_A_CUT,
  },
  "no-automatic-opening-headline": {
    "A request for no text leaves the cut with no text lines": REQUEST,
    "Every opening line has a stated reason tied to the objective, footage, brand or a principle": MEANING,
  },
  "caption-style-independent": {
    "Caption words and their start and end times are identical before and after a style change": TWO_VERSIONS,
    "On-screen text lines are unchanged by a caption style change": TWO_VERSIONS,
  },
  "captions-vs-onscreen-text": {
    "Every caption is a spoken word in the transcript": nc("The cut's data holds no caption words: captions are drawn from the transcript when the video is drawn (Edl.captions is only ever { source: \"transcript\" })."),
    "No text overlay repeats a spoken line word for word": notWritten("the text lines against the clips' transcript words"),
  },
  "change-one-element": {
    "Only the fields the request names differ before and after": TWO_VERSIONS,
    "Text tied to a moved shot moved with it": TWO_VERSIONS,
  },
  "sentence-whole-picture-over-voice": {
    "Every sentence in the cut is heard from its first word to its last": sentenceWhole,
    "Cutaways sit over the voice, not between its words": notWritten("silent shots placed between a sentence's words, from the transcript"),
  },
  "shot-needs-a-reason": {
    "Each shot's purpose can be named": purposesNamed,
    "No shot is there only because its clip was uploaded": INTENT,
  },
  "text-clear-of-captions": {
    "No frame shows a text line and a caption page overlapping": PAGES,
  },
  "per-line-text-box": {
    "Only the chosen line has a box": nc("The editor has no per-line text background (capability text_background_per_line: none), so the cut's data holds no box for one line."),
    "Other lines keep their own background setting": nc("The editor has no per-line text background (capability text_background_per_line: none), so the cut's data holds no box for one line."),
  },
  "hero-shot-first": {
    "The result is on screen within the first 2 s": PICTURE,
    "Something moves in the opening shot": PICTURE,
  },
  "sound-of-the-action": {
    "The action's sound is clearly audible at its moment": SOUND,
    "Music sits under it": SOUND,
  },
  "strongest-line-first": {
    "The first spoken words are a claim, a result or a question, not a greeting": MEANING,
    "The opening sentence is heard whole": notWritten("the first shot's start and end against the transcript's sentences"),
  },
  "question-hook": {
    "The question is up within 3 s": questionUpEarly,
    "The video answers it": MEANING,
  },
  "pov-premise-line": {
    "The line is readable in the time it is up": openingReadable,
    "It ends before the payoff": openingEndsBeforePayoff,
    "It is not the brand name": BRAND,
  },
  "matched-before-after": {
    "Same framing before and after": PICTURE,
    "The after is held at least as long as the before": afterHeldAsLong,
  },
  "niche-repeated-opening-lines": {
    "The template has 2 or more Reels from 2 or more accounts behind it": NOT_A_CUT,
    "The written line is the brand's own words": MEANING,
  },
  "product-reveal": {
    "Clear anticipation": PICTURE,
    "Satisfying payoff": PICTURE,
    "Appropriate pacing": nc("The brief's example gives no number for appropriate pacing."),
  },
  "process-bookends": {
    "The first and last shots both show the result": PICTURE,
    "Steps appear in the order they happen": PICTURE,
  },
  "one-action-shown-whole": {
    "The action runs from start to finish on screen": PICTURE,
  },
  "burst-then-hold": {
    "Shot lengths vary": shotLengthsVary,
    "Each burst ends on a hold where something lands": PICTURE,
  },
  "hard-cuts-by-default": {
    "Most joins are hard cuts": mostJoinsHardCuts,
    "Each non-cut join marks a moment (a beat, an act change)": INTENT,
  },
  "caption-pages-mid-frame": {
    "Pages hold 1 to 3 words": PAGES,
    "Captions sit clear of the bottom 20% of the frame": nc("The captions' place is a named setting of the caption style, not a measured share of the frame."),
  },
  "selective-word-emphasis": {
    "At most one emphasised word per line": PAGES,
    "Every emphasised word carries meaning": MEANING,
  },

  // ---- The house style's genres ----
  "one-take-skit": {
    "The cut is one segment": segmentCount(1, 1),
    "It runs 7 to 12 s": duration(7, 12),
    "Nothing happens for the first 40 to 60 percent of the runtime, then the payoff": PICTURE,
  },
  "sports-montage-build": {
    "It runs 30 to 40 s": duration(30, 40),
    "The opening shot runs 1.2 to 1.6 s": shotInRange("first", 1.2, 1.6),
    "It cuts 8 to 10 times every 10 s": cutsPer10s(8, 10),
    "The last shot holds 3 to 5 s": shotInRange("last", 3, 5),
    "Every join is one the house style keeps for sports montages": everyJoin(HOUSE_TRANSITIONS.sports_montage, HOUSE_TRANSITIONS.sports_montage.join(", ")),
  },
  "food-reel-two-second-beat": {
    "It runs 7 to 14 s unless the brief asks for a full tour": foodLengthUnlessBriefed,
    "It cuts 3.4 to 3.9 times every 10 s": cutsPer10s(3.4, 3.9),
    "The address or ask is a text line on the final shot, never its own card": nc("A line's words do not say whether they are an address or an ask, and the cut's data does not say whether its end card stands as a card of its own."),
  },
  "food-reel-text-led": {
    "Every shot but the last three runs 1.4 to 1.8 s": shotsInRangeButLast(3, 1.4, 1.8),
    "The last three shots hold 3 s each": lastShotsHold(3, 3),
    "Each shot has one text line naming its dish": MEANING,
  },
  "product-a-or-b": {
    "It runs 15 to 22 s": duration(15, 22),
    "The options are labelled A and B in text": nc("A capital A or B in a line's words cannot be told from a label by software."),
    "Detail shots run 1.6 to 1.8 s, with one side-by-side hold of up to 8 s": nc("Which shots are details and which is the side-by-side is not in the cut's data."),
  },
  "talking-head-one-take": {
    "It runs 40 to 45 s": duration(40, 45),
    "No jump cuts: one segment, or segments of one clip that pick up exactly where the last left off": noJumpCuts,
    "At most three text lines, each 2 to 4 words": talkingHeadText,
  },
  "two-act-story": {
    "It runs 18 to 24 s in 8 to 10 segments": twoActsLengthAndSegments,
    "Exactly one join is a light leak and every other join is a cut": oneLeakOtherCuts,
    "One 3-word chapter line per act, in the middle of the frame, and no captions": chapterLines,
  },
  "screen-demo-zoom-fade": {
    "Every join is a zoom or a fade, none a hard cut": everyJoin(HOUSE_TRANSITIONS.saas_demo, HOUSE_TRANSITIONS.saas_demo.join(" or ")),
    "It opens on the product claim, spoken or as a text line": MEANING,
    "It runs 45 to 125 s": duration(45, 125),
  },

  // ---- The house style's rules for every genre ----
  "fewer-segments-hold-longer": {
    "The cut has 9 segments or fewer": segmentsAtMost(9),
  },
  "ask-in-post-caption": {
    "No text line on screen is an ask; an address or a date as a label is fine": noAskOnScreen,
  },
  "end-on-the-payoff": {
    "No logo closes the video": noLogoAtEnd,
    "The last frame is the payoff": PICTURE,
  },
  "one-hero-hold": {
    "One segment, the hero, runs 4 to 8 s": heroHold,
  },
  "cut-on-action": {
    "Each cut lands on an action: a release, a pull, a flame, a reveal": PICTURE,
  },
  "hook-inside-three-seconds": {
    "Motion, a question or the strongest spoken line is there within 3 s": PICTURE,
    "The video does not open on a logo or a title": PICTURE,
  },
  "short-text-lines": {
    "Each text line is 2 to 4 words": textWords(2, 4),
    "Each text line sits in the lower third": textInSlot("bottom"),
    "Sentence case, the key word first": MEANING,
  },

  // ---- The pacing rules ----
  "opener-on-the-action": {
    "The first shot starts on its sound and runs 1 to 5 s, longer only when speech carries it or the genre holds it": pacingPart(SPEECH, "opener", `no silent lead-in; ${range(PACING.openerMinSec, PACING.openerMaxSec)} unless speech or the genre holds it`),
  },
  "no-shot-drags": {
    "No shot without speech runs over 5 s and none with speech over 10 s, unless the genre allows a longer hold": pacingPart(SPEECH, "drag", `silent up to ${s1(PACING.silentMaxSec)}, with speech up to ${s1(PACING.speechMaxSec)}, or the genre's hold`),
  },
  "ending-room-to-land": {
    "The last shot runs at least the editing style's ending minimum (1.5 s by default)": lastShotAtLeast((edl) => pacingRules(edl).endingMinSec),
  },
  "text-time-to-read": {
    "Every text line is up at least 0.8 s plus 45 ms a character (1 to 4 s)": pacingPart(TEXT, "text", "each line up at least minReadSec of its words"),
    "An opening line is on screen by 0.3 s": openingByTime,
  },
  "short-form-average-cut": {
    "Shots average 1 to 4 s, or the genre's own range": pacingPart(SHOTS, "pace", `${range(PACING.averageCutSec[0], PACING.averageCutSec[1])}, or the genre's range`),
  },
  "cuts-on-the-beat": {
    "Every cut lands within 0.1 s, or a quarter of a beat, of the music's beat": pacingPart({ about: "joins", needs: ["joins", "beat"] }, "beat", `every cut within ${PACING.beatToleranceSec} s or a quarter beat`),
  },

  // ---- The editing styles ----
  "demo-steps-held": {
    "Shots average 2 to 7 s": averageShot(2, 7),
    "Each step is held 2 to 5 s": nc("Which shots are steps is not in the cut's data."),
    "It opens on the result or the problem and ends on the result": PICTURE,
  },
  "energetic-quick-cuts": {
    "Shots average 0.6 to 2.5 s": averageShot(0.6, 2.5),
    "Every join is a hard cut": everyJoin(["cut"], "hard cuts"),
    "It opens on peak motion and ends on a strong frame": PICTURE,
  },
  "calm-premium-long-shots": {
    "Shots average 2.5 to 6 s": averageShot(2.5, 6),
    "At most one text line": textLinesAtMost(1),
    "The last shot runs at least 2.5 s": lastShotAtLeast(2.5),
  },
  "dissolve-only-without-speech": {
    "No dissolve runs over someone talking": noDissolveOverSpeech,
    "No dissolve joins a shot to itself a moment later": noGhost,
  },
  "speech-pauses-tightened": {
    "Pauses between sentences are trimmed to about 0.45 s and hesitations to a breath": notWritten("the gaps between the words a cut keeps, from the clips' transcripts"),
    "Every word left was said, where it was said": nc("This is a property of the speech edit (lib/studioClips/speech.ts): a cut holds clip ranges, not words, so it has no wording of its own to compare."),
  },

  // ---- The cut check ----
  "clean-cut-no-glitches": {
    "No shot stutters or skips inside one moving take": cutFindings(SPEECH, ["stutter", "jump"], "no stutter and no skip inside a take"),
    "The same moment never plays twice": cutFindings(SHOTS, ["repeat"], `no overlap of ${CHECK.repeatSec} s or more`),
    "Every shot runs at least 0.5 s": cutFindings(SHOTS, ["short"], `every shot at least ${CHECK.shortSec} s`),
    "No measured frame inside a shot is black": cutFindings({ about: "frames", needs: ["clips"] }, ["black"], "no black frame", "No frame of these clips was measured."),
  },
  "two-text-moments-at-most": {
    "At most two text lines in the whole video": textLinesAtMost(2),
    "No reaction line": MEANING,
  },

  // ---- Phase 4 (2026-12-07): ./techniqueChecksPhase4.ts, built with the same tools ----
  ...phase4Checks(CHECK_TOOLS),

  // ---- The Phase 4 research (2026-12-07): ./research/checks-*.ts, built with the same tools, keyed as merged ----
  ...researchChecks(),
};

// ---------------------------------------------------------------------------
// The check
// ---------------------------------------------------------------------------

/** What a rule reads, for the check files' tests: a measured rule's spec, "fixed" for one no cut can settle. */
export function ruleSpec(rule: Rule): CheckSpec | "fixed" | undefined {
  return FIXED.has(rule) ? "fixed" : MEASURED.get(rule);
}

/** What a line's check reads, for the tests: a measured line's spec, "fixed" for a line no cut can settle. */
export function checkSpec(id: string, line: string): CheckSpec | "fixed" | undefined {
  const rule = TECHNIQUE_CHECKS[id]?.[line];
  if (!rule) return undefined;
  return FIXED.has(rule) ? "fixed" : MEASURED.get(rule);
}

type Line = { id: string; line: string };

/**
 * Which evaluation lines a cut can settle:
 *   measured    a check reads the cut and can come back met (on a cut that lacks what it needs, it is not checkable);
 *   notJudged   a check reads the cut but can never come back met, with why;
 *   fixed       no cut can settle the line, with why;
 *   missing     no check or reason is written (the tests keep this empty).
 */
export function checkability(techniques: readonly { id: string; evaluation?: readonly string[] | null }[]): { measured: Line[]; notJudged: (Line & { why: string })[]; fixed: (Line & { why: string })[]; missing: Line[] } {
  const out = { measured: [] as Line[], notJudged: [] as (Line & { why: string })[], fixed: [] as (Line & { why: string })[], missing: [] as Line[] };
  for (const t of techniques) {
    for (const line of t.evaluation ?? []) {
      const rule = TECHNIQUE_CHECKS[t.id]?.[line];
      const spec = rule ? MEASURED.get(rule) : undefined;
      if (!rule) out.missing.push({ id: t.id, line });
      else if (FIXED.has(rule)) out.fixed.push({ id: t.id, line, why: rule({} as Cut).why });
      else if (spec?.judges === false) out.notJudged.push({ id: t.id, line, why: spec.why ?? "" });
      else if (spec) out.measured.push({ id: t.id, line });
      else out.missing.push({ id: t.id, line });
    }
  }
  return out;
}

function cutOf(edl: Edl, data: CutData): Cut {
  const clips = data.clips ?? null;
  let pacing: PacingReport | undefined, check: CutCheck | undefined, dur: number | undefined;
  return {
    edl, clips, beat: data.beat ?? null,
    pacing: () => (pacing ??= pacingReport(edl, clips ?? [], data.beat ?? null)),
    check: () => (check ??= checkCut(edl, clips ?? [])),
    durationSec: () => (dur ??= timeline(edl).durationSec),
  };
}

/** How one technique's evaluation lines read on this cut. A technique with no checks written has every line not checkable. */
export function checkTechnique(technique: { id: string; evaluation?: readonly string[] | null }, edl: Edl, data: CutData = {}): TechniqueCheck {
  const cut = cutOf(edl, data);
  const rules = TECHNIQUE_CHECKS[technique.id] ?? {};
  const lines: LineCheck[] = (technique.evaluation ?? []).map((line) => {
    const rule = rules[line];
    if (!rule) return { line, status: "not_checkable", why: "No check is written for this line's words." };
    return { line, ...rule(cut) };
  });
  const failed = lines.filter((l) => l.status === "not_met");
  const passed = lines.filter((l) => l.status === "met");
  const open = lines.filter((l) => l.status === "not_checkable");
  const lead = failed[0] ?? passed[0];
  const status: CheckStatus = failed.length ? "not_met" : passed.length ? "met" : "not_checkable";
  const openWhy = open.length ? ` Not checkable on this cut: ${open.map((l) => `"${l.line}" (${l.why})`).join("; ")}` : "";
  const why = !lines.length
    ? "The technique has no evaluation lines."
    : status === "not_met"
      ? `${failed.length} of ${lines.length} line${lines.length === 1 ? "" : "s"} not met: ${failed.map((l) => `"${l.line}": ${l.why}`).join("; ")}${openWhy}`
      : status === "met"
        ? `${passed.length} of ${lines.length} line${lines.length === 1 ? "" : "s"} measured and met.${openWhy}`
        : `No line can be checked on this cut.${openWhy}`;
  return { techniqueId: technique.id, status, ...(lead?.measured ? { measured: lead.measured } : {}), ...(lead?.expected ? { expected: lead.expected } : {}), why, lines };
}
