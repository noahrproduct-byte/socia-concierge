// What a person is shown of their brand's editing profile (brief section 21,
// "My Editing Style"): how the study stands, the videos that were studied,
// what they have in common with the evidence for it, and the preferences the
// brand holds. Pure: it puts stored rows into the shape a screen reads. It
// adds no number and no judgement of its own, and it leaves out what is
// SOCIA's own business or nobody's to see: what a run cost, who owns a row,
// a file's fingerprint, row versions.
//
// Three things are kept visibly apart, because they are not equally certain
// (brief sections 8, 19 and 20):
//   - a pattern: what SOCIA measured across the brand's own videos. Status
//     "observed". It is not a preference and reaches no cut.
//   - a preference the customer stated or confirmed (Phase 2 kinds explicit
//     and temporary), and one they rejected.
//   - a preference SOCIA holds as observed or inferred from elsewhere.
// Every pattern and every preference carries what the editor does with it
// today (./support.ts), as that pattern or that preference: a rule sets a
// cut only from what the customer stated or confirmed, so what SOCIA
// observed or inferred, what the customer rejected, and a pattern are never
// marked as set by rule, and one project's instruction says it is that
// project's only.
//
// By kind of video (slice "kinds"): each of the brand's own kinds shows its
// measured patterns and what a look saw in its videos (./seenKindFindings.ts),
// each with the customer's answer FOR THAT KIND (a preference scoped to it,
// ./answers.ts with the kind's key), what of theirs stands in the way of one
// (the same test as a decision, with the scope), and the level such an answer
// would have (./supportLevel.ts "kind_unread" or "kind_read", from
// `cutsNameKinds`, handed in; a cut names a kind only once the profile is
// confirmed, so what is said of a row's reading today waits for that too:
// KindsOpts). Whether one can be answered at all is
// `kindAnswers` (lib/editingKnowledge/kindsFlag.ts), handed in. A preference row for
// a kind names it by its shown name, and says where no video has it any more.
//
// The view holds codes as well as words: why the sample took a video
// (reasons), what SOCIA had of it (access), a preference's value and a
// pattern's numbers are the stored ones. A screen words them.

import type { Preference } from "@/lib/editingKnowledge/types";
import { carriedFrom, leaves, same, type CarrySource } from "@/lib/editingKnowledge/conflicts";
import { DECISION_SOURCE, answerTo, answers, besideMeasured, besideSeen, collidesWith, type PatternAnswer } from "./answers";
import { KIND_PREFIX, hasKindScope, scopedKind } from "@/lib/editingKnowledge/kindScope";
import type { SeenKind } from "./seenKindFindings";
import { patternsByKind } from "./kindPatterns";
import { MEASURED_LEAVES, type StyleSpec } from "@/lib/editingKnowledge/style";
import { changeableRange, rangeEffect, rangeIn, type OwnRange } from "./ownRange";
import { PATTERN_NOTES, type ObservedPattern } from "./patterns";
import { previewsOf, type Previews } from "./previews";
import { seenAnswerParts, seenStillGives, type SeenFinding, type SeenFindings } from "./seenFindings";
import { runView, type RunView } from "./runView";
import { marksInForce, standingOf, type Standing } from "./staging";
import type { KeptChoice, SetAsideMark } from "./store";
import { supportFor, supportOf, type Aside, type SupportMark } from "./support";
import { findingLevel, overallLevel, pathLevel, type FindingLevel, type LevelScope, type OverallLevel, type PathLevel } from "./supportLevel";
import { scopeOnly, styleWords } from "./words";
import { isReference, type DnaProfile, type DnaVideo, type SampleReason } from "./types";

/** How far SOCIA got with one video, in the words a person reads. */
export const VIDEO_STATES = {
  read: "Read",
  read_in_part: "Read in part",
  waiting: "Waiting to be read",
  could_not_be_read: "Could not be read",
  no_file: "No file SOCIA may read",
  out_of_date: "Read by an older reader",
} as const;
export type VideoState = keyof typeof VIDEO_STATES;

const STATE_OF: Record<DnaVideo["analysisStatus"], VideoState> = {
  completed: "read", partial: "read_in_part", pending: "waiting", processing: "waiting", failed: "could_not_be_read", unavailable: "no_file", outdated: "out_of_date",
};

export type VideoView = {
  id: string;
  label: string | null;
  platform: DnaVideo["platform"];
  permalink: string | null;
  publishedAt: string | null;
  /** own: the brand's published work. reference: an example the customer picked; never counted as what the brand does. */
  whose: "own" | "reference";
  state: VideoState;
  stateLabel: string;
  /** SOCIA had the picture, or only what the platform publishes about the post. */
  access: DnaVideo["access"];
  /** The customer took it out of the profile. */
  excluded: boolean;
  /** The kind of video, and on whose word: the customer's, or SOCIA's grouping (a suggestion). */
  kind: { name: string; by: "you" | "socia" } | null;
  /** Why the sample took it. */
  reasons: SampleReason[];
  lengthSec: number | null;
  /** What could not be measured or read, in words. */
  notes: string[];
};

export type PatternView = ObservedPattern & {
  support: SupportMark;
  /**
   * The customer's answer to this pattern for the whole brand (./answers.ts): confirmed as theirs, or rejected, and
   * whether that answer is about the value the pattern has now. Null: they have not answered it. A preference they
   * wrote themselves about the same thing is not an answer and is not shown here. Never set for a kind's own pattern.
   */
  answer: PatternAnswer | null;
  /**
   * A preference of the customer's own about the same thing that is not an answer to this pattern, where saying
   * yes or no to the pattern would be refused for it (./decisions.ts decidePattern, by the same test). The screen
   * then says so and does not offer the answer that would be refused. Null where nothing stands in the way, where
   * there is no usual value to answer, and for a kind's own pattern.
   */
  own: {
    id: string;
    /** The preference's version as it was read, sent back with a choice so the approval is for what was shown. */
    version: number;
    name: string;
    blocksYes: boolean;
    blocksNo: boolean;
    /** Theirs is something they want (stated) or something they said no to (rejected). */
    standing: "stated" | "rejected";
    /** What theirs says, in words, one line for each thing (./words.ts styleWords). */
    lines: string[];
    /**
     * What theirs says about anything OTHER than the thing this finding is about. Putting something in its place
     * replaces the whole preference, so these go with it, and the question asked first says so.
     */
    rest: string[];
    /** Where theirs is limited to some kinds of video or platforms: "only on TikTok". "" for the whole brand. */
    scope: string;
    /** Theirs itself already says what SOCIA found (a stated value that has the finding's): agreement, not a conflict. */
    agrees: boolean;
    /**
     * Another preference of the customer's own that also stands in the way of what SOCIA found. While there is
     * one, "Use discovered style" is refused for it and is not offered. "Customize" is refused only where the other
     * is itself a stated value for the same thing (two stated values are never kept); beside a rejection of what
     * SOCIA found, numbers of the customer's own are accepted, so it is still offered.
     */
    also: { name: string; standing: "stated" | "rejected" } | null;
    /**
     * It stands outside the profile (a cut reads it today), so putting something in its place is staged until the
     * editing style is confirmed (./staging.ts). False: it was made on this page and is simply replaced.
     */
    outside: boolean;
    /** Whether any cut reads theirs today (readByCut): what is said of replacing it says "in use" only where one does. */
    read: boolean;
    /** Theirs is for one kind of video: its shown name. */
    kind: { name: string } | null;
  } | null;
  /**
   * The finding's own two numbers, where its value is one range: what "Customize" starts from. Null otherwise.
   */
  found: { min: number; max: number } | null;
  /**
   * The customer has settled this finding by keeping their own preference, or by setting their own numbers
   * (part 13b; ./store.ts KeptChoice): only while that preference is still the one in the way and the finding has
   * the value it had then. Null otherwise, and then a finding their preference stands in the way of is waiting
   * for their choice.
   */
  kept: { how: "kept" | "customized"; at: string } | null;
  /**
   * For a finding about how the picture measures: the names of the brand's stored preferences that speak about the
   * same thing another way (./answers.ts besideMeasured). SOCIA cannot compare them with a measured range, and the
   * screen says so. Empty for every other finding, and for a kind's own.
   */
  beside: string[];
  /** What SOCIA's editor does today with a range for this (./ownRange.ts rangeEffect): the truth a person is told before they make it their style. */
  effect: string;
  /**
   * How far SOCIA's editor would carry it out if the customer said it is their style (./supportLevel.ts): one of
   * four levels, its label, an "if" sentence, and what is said once the answer is saved.
   */
  level: FindingLevel;
};
/**
 * One finding from what a look at the brand's own videos saw (./seenFindings.ts), as a person is shown it: its
 * parts with their own counts, the customer's answer to it, and what stands in the way of one.
 */
export type SeenView = SeenFinding & {
  /**
   * The customer's answer for the whole brand, and whether it is about the finding as it stands (./answers.ts): a
   * "that is my style" to some of the parts matches while those parts, chosen again, give its value, and then
   * carries them in `parts`; one to all of them, or a "no", carries none.
   */
  answer: PatternAnswer | null;
  /**
   * A preference of the customer's own at the same place that is not an answer to this finding, where a yes or a no
   * would be refused for it (./decisions.ts, by the same test). The screen says so and does not offer that answer.
   * There is no three-way choice here: that choice is about two numbers.
   */
  own: { name: string; blocksYes: boolean; blocksNo: boolean; standing: "stated" | "rejected"; agrees: boolean } | null;
  /** The names of the brand's stored preferences that speak about the same thing another way, at another place of the schema (./answers.ts besideSeen). */
  beside: string[];
  /** How far SOCIA's editor would carry it out if the customer said it is their style (./supportLevel.ts). */
  level: FindingLevel;
};
export type KindView = {
  kind: string;
  /** The kind's key: what an answer for it is scoped to, and what the screen sends to answer it (the server finds the kind by it again). */
  key: string;
  videos: number; byCustomer: number; bySocia: number;
  /** The measures where this kind's usual range and the brand as a whole's do not meet. */
  differs: string[];
  /** Its measured patterns. Each carries the answer for this kind, what stands in the way of one, and the level an answer for this kind has; `effect` is "", `kept` and `found` null, `beside` empty. */
  patterns: PatternView[];
  notes: string[];
  /** Whether an answer for this kind can be given now (EDITING_DNA_KINDS). False: everything is shown, nothing is offered. */
  canAnswer: boolean;
  /**
   * What a look saw in this kind's videos: its findings (each with where a part differs from the brand as a whole)
   * and notes (those its measures already carry are not said twice). Null where the brand's own findings from what a look saw are not shown (no video that counts was looked at).
   */
  seen: { findings: (SeenView & { differs: string[] })[]; looked: { text: number; visual: number }; notes: string[] } | null;
};

export type PreferenceView = {
  id: string;
  category: Preference["category"];
  name: string;
  /** stated: the customer said or confirmed it. rejected: the customer does not want it. observed and inferred: SOCIA's, not confirmed. */
  standing: "stated" | "rejected" | "observed" | "inferred" | "this_project_only";
  value: Preference["value"];
  formats: Preference["formats"];
  platforms: Preference["platforms"];
  /**
   * For a preference for one of the brand's own kinds of video: its key, the name it is shown under, and whether a
   * video in the profile has that kind now (false: none has, and the row says it is kept until removed; null: not
   * looked at, as in a route's answer to a change). Null for every other preference.
   */
  kind: { key: string; name: string; known: boolean | null } | null;
  /**
   * Whether any cut reads it today, by its scope (readByCut): what lets a line say it is "in use", "read" or
   * "changes the next cut" (./words.ts stageWords, removeAsk, savedWords, the "now" dialogs). Staging is apart.
   */
  read: boolean;
  source: string;
  /**
   * Made in My Editing Style (its source is one of the four sentences decisions.ts writes). Such a preference is
   * not read by a cut until the customer has confirmed the profile (./cutAuthority.ts HELD_UNTIL_CONFIRMED); every
   * other preference is read as it always was.
   */
  madeHere: boolean;
  confidence: Preference["confidence"];
  /** Why it is held: what kind of support each piece is and what it says. Where a piece points inside SOCIA (a file, an entry) is not shown. */
  evidence: { kind: Preference["evidence"][number]["kind"]; source: string; note: string; observedAt: string | null }[];
  updatedAt: string;
  /** What the editor does with each part of it today. */
  support: SupportMark[];
  /**
   * How far SOCIA's editor carries out each part of it, at one of four levels (./supportLevel.ts), one for each mark
   * in `support`, in the same order; and the whole value's level, the weakest of its parts (null where it speaks to
   * no path). What a cut does before the profile is confirmed is said by `stage` and the screen's staging line, never
   * here.
   */
  levels: PathLevel[];
  level: OverallLevel | null;
  /**
   * The range it holds, when its two numbers can be changed on the screen (./decisions.ts changeRange): it is the
   * customer's own (stated or rejected), was made in My Editing Style, and holds exactly one range at one
   * measure's place (./ownRange.ts changeableRange). Null for everything else, and the screen offers no such
   * change for those.
   */
  range: OwnRange | null;
  /**
   * How it stands on the screen (./staging.ts): used by cuts today, held until the profile is confirmed, leaving
   * (set aside while the profile is not confirmed: still used today), or set aside. Null where one preference is
   * shown by itself and the profile was not read (a route's answer to a change).
   */
  stage: Standing | null;
  /** Set aside on the screen: taken out, or replaced by another (its name). Null where it is not. */
  setAside: { reason: "removed" | "replaced"; by: string | null } | null;
  /** The name of the preference this one takes the place of, where it was made as a changed copy of one. */
  replaces: string | null;
  /** Where it holds one range at one measure's place: what SOCIA's editor does with it today (./ownRange.ts rangeEffect). Null for any other preference. */
  effect: string | null;
  /** Where it holds a measured range: the names of the brand's preferences that say the same thing another way (./answers.ts besideMeasured). */
  beside: string[];
};

export type ProfileView = {
  /** How the study stands. When it ended is run.finishedAt, which is empty while a study is under way: a new study clears the time the one before it ended. */
  run: RunView;
  /** When the customer confirmed the profile; null until they do. Until then nothing of it governs a cut. */
  confirmedAt: string | null;
  videos: VideoView[];
  /**
   * Counts of the rows in `videos`, each row once (a file posted twice is two rows):
   *   own         rows of the brand's own work
   *   references  rows the customer picked as examples
   *   read        rows read in whole or in part, the brand's own and references alike, taken out or not.
   *               A row read by an older reader is not counted.
   *   excluded    rows the customer took out
   *   counted     the videos the patterns rest on: the brand's own, read, not taken out, each file once.
   *               This is the only one of the five that says how much evidence there is.
   */
  counts: { own: number; references: number; read: number; excluded: number; counted: number };
  patterns: { all: PatternView[]; kinds: KindView[]; notes: string[] };
  /**
   * What a look at the brand's own videos saw (./seenFindings.ts). Null when no video that counts has been looked
   * at: then there is nothing to show, and nothing is shown.
   */
  seen: { findings: SeenView[]; notes: string[]; looked: { text: number; visual: number } } | null;
  /**
   * What was heard in the brand's own videos and how they are told (./toldPatterns.ts, heard step 2b): its four
   * findings, as a seen finding is shown (the same row view), its notes, and how many videos were heard (`heard.videos`),
   * counted for anything said (`said`) and read for how they are told (`told`). Null where no video that counts has a
   * transcript on record. For the brand as a whole only: nothing under a kind of video.
   */
  told: { findings: SeenView[]; notes: string[]; heard: { videos: number; said: number; told: number } } | null;
  preferences: PreferenceView[];
  /**
   * For each measured thing (how the picture measures, how loud the sound is): the names of the brand's standing
   * preferences that say the same thing another way. The form that adds a range by hand says so before one is
   * added, as a finding does before it is answered. A thing with none is absent.
   */
  beside: Record<string, string[]>;
  /** What is drawn beside a finding or a preference (./previews.ts), by key. Absent where there is nothing to draw. */
  previews?: Previews;
};

const MADE_HERE: readonly string[] = Object.values(DECISION_SOURCE);
const STANDING: Record<Preference["kind"], PreferenceView["standing"]> = { explicit: "stated", rejected: "rejected", observed: "observed", inferred: "inferred", temporary: "this_project_only" };

/**
 * The settings a cut would not carry a preference's "as seen" parts into, each with why, by the cut's own rule
 * (lib/editingKnowledge/conflicts.ts carriedFrom). `savedCaptions`: whether the brand has a caption setting or a style sheet note
 * saved for its videos (./savedStyleLoad.ts; a profile for which that could not be read is not shown). Which
 * project a cut is for is not known here, so one project's preferences and settings are not weighed: the
 * sentence says "depending on the cut".
 */
const asideOf = (p: CarrySource, others: readonly Preference[], savedCaptions: boolean): Aside => carriedFrom(p, { savedCaptions, preferences: others }).aside;

/** A finding's value as the answer it would become: stated, confirmed, and newer than anything the brand holds (an earlier answer is replaced). */
const asAnswer = (value: StyleSpec | null): CarrySource => ({ id: "", kind: "explicit", confidence: "confirmed", value, updatedAt: "9999-12-31T23:59:59.999Z" });

/**
 * The customer's answer to a seen finding. A "that is my style" can hold some of the kept parts (./seenFindings.ts
 * seenChoice): it is about the finding as it stands while those parts, chosen again, give its very value, and then it
 * carries which parts, where they are not all of them. A "no" is about the whole value only.
 */
function seenAnswer(f: SeenFinding, preferences: Preference[], scope: string | null = null): PatternAnswer | null {
  const a = answerTo(f, preferences, (value) => seenStillGives(f, value), scope);
  // A finding from what was heard is answered whole: an answer never carries parts.
  if (!a || !a.matches || a.standing !== "stated" || f.from !== "look") return a;
  const held = new Set(seenAnswerParts(f, preferences.find((p) => p.id === a.preferenceId)?.value) ?? []);
  const kept = f.parts.filter((p) => p.kept).map((p) => p.property);
  const parts = kept.filter((p) => held.has(p));
  return parts.length < kept.length ? { ...a, parts } : a;
}

/**
 * A seen finding as a person is shown it. `preferences`: the brand's standing ones. With `kind` (a kind's key and the
 * level scope its answers have), it is that kind's finding: its answer is the one for that kind, what stands in the
 * way is judged with the kind's scope, and nothing is said beside it (that is said once, on the brand's finding).
 */
function seenView(f: SeenFinding, preferences: Preference[], confirmed: boolean, savedCaptions: boolean, kind?: { key: string; scope: LevelScope }): SeenView {
  const key = kind?.key ?? null;
  const formats: Preference["formats"] = key ? [`${KIND_PREFIX}${key}` as const] : [];
  let own: SeenView["own"] = null;
  if (f.usual && f.value) {
    const others = preferences.filter((x) => !answers(x, f.path, key));
    const inWay = others.filter((x) => collidesWith({ kind: "explicit", value: f.value!, formats }, [x]));
    const agreeing = (x: Preference) => x.kind === "explicit" && Boolean(collidesWith({ kind: "rejected", value: f.value!, formats }, [x]));
    const no = collidesWith({ kind: "rejected", value: f.value, formats }, others);
    const theirs = inWay.find((x) => !agreeing(x)) ?? inWay[0] ?? no;
    if (theirs) own = { name: theirs.name, blocksYes: inWay.length > 0, blocksNo: Boolean(no), standing: theirs.kind === "rejected" ? "rejected" : "stated", agrees: agreeing(theirs) };
  }
  if (kind) return { ...f, answer: seenAnswer(f, preferences, key), own, beside: [], level: findingLevel(f.path, confirmed, f.value, undefined, kind.scope) };
  return { ...f, answer: seenAnswer(f, preferences), own, beside: besideSeen(f.path, preferences).map((x) => x.name), level: findingLevel(f.path, confirmed, f.value, asideOf(asAnswer(f.value), preferences.filter((x) => !answers(x, f.path)), savedCaptions)) };
}

/**
 * Said among "what SOCIA does not know yet" in place of ./patterns.ts PATTERN_NOTES.onlyPace once something found in
 * what was heard is shown (hooks and structure then have findings), with or without what a look saw.
 */
export const MEASURED_ONLY_HEARD = "Patterns measured from each file are found in a video's length and pace, in how its picture measures (brightness, contrast, colour) and in how loud its sound is. Typography, captions, transitions and music have none yet.";
export const MEASURED_ONLY_BOTH = "Patterns measured from each file are found in a video's length and pace, in how its picture measures (brightness, contrast, colour) and in how loud its sound is. Transitions and music have none yet.";

/**
 * Said among "what SOCIA does not know yet" in place of ./patterns.ts PATTERN_NOTES.onlyPace once something a look
 * saw is shown: that note says typography and captions have no pattern, which is then no longer so.
 */
export const MEASURED_ONLY = "Patterns measured from each file are found in a video's length and pace, in how its picture measures (brightness, contrast, colour) and in how loud its sound is. Transitions, music, hooks and structure have none yet.";

/**
 * What of the customer's own would refuse an answer to this pattern, by decidePattern's own test. `key`: for a kind's
 * own pattern, the kind's key (the answer would be scoped to it); `kindNames` names a kind in what is said of theirs.
 */
function ownAt(p: ObservedPattern, preferences: Preference[], key: string | null = null, kindNames?: ReadonlyMap<string, string>, cutsNameKinds = false, confirmed = true): PatternView["own"] {
  if (!p.usual || !p.value) return null;
  const formats: Preference["formats"] = key ? [`${KIND_PREFIX}${key}` as const] : [];
  const others = preferences.filter((x) => !answers(x, p.path, key));
  // Every preference of theirs that stands in the way of "that is my style", not only the first one met.
  const inWay = others.filter((x) => collidesWith({ kind: "explicit", value: p.value!, formats }, [x]));
  const agreeing = (x: Preference) => x.kind === "explicit" && Boolean(collidesWith({ kind: "rejected", value: p.value!, formats }, [x]));
  const no = collidesWith({ kind: "rejected", value: p.value, formats }, others);
  // The one shown is one that says something else than SOCIA found, where there is one: a preference that agrees
  // is never shown as "already says this" while another of theirs contradicts it. (The order they were made in
  // does not decide what a person is told.)
  const theirs = inWay.find((x) => !agreeing(x)) ?? inWay[0] ?? no;
  if (!theirs) return null;
  const lines = styleWords(theirs.value);
  const said = (l: (typeof lines)[number]) => `${l.label}: ${l.words}`;
  const other = inWay.find((x) => x.id !== theirs.id) ?? null;
  return {
    id: theirs.id, version: theirs.version, name: theirs.name, blocksYes: inWay.length > 0, blocksNo: Boolean(no),
    standing: theirs.kind === "rejected" ? "rejected" : "stated",
    lines: lines.map(said),
    rest: [...restInside(theirs.value, p), ...lines.filter((l) => l.path !== p.path).map(said)],
    scope: scopeOnly(theirs, kindNames),
    // Asked of this very preference, not of the brand: another preference refusing a "no" does not make this one agree.
    agrees: agreeing(theirs),
    also: other ? { name: other.name, standing: other.kind === "rejected" ? "rejected" : "stated" } : null,
    outside: !MADE_HERE.includes(theirs.source),
    // A kind no video has now is named by no cut (./cutKinds.ts), so its preference is read by none.
    read: readByCut(theirs, cutsNameKinds && (confirmed || MADE_HERE.includes(theirs.source)) && !(scopedKind(theirs.formats) && kindNames && !kindNames.has(scopedKind(theirs.formats)!))),
    kind: scopedKind(theirs.formats) ? { name: kindNames?.get(scopedKind(theirs.formats)!) ?? scopedKind(theirs.formats)! } : null,
  };
}
/**
 * What theirs says INSIDE the thing the finding is about that the finding does not speak to. A third's pace holds
 * several things (a rhythm, an average shot length, cuts a minute) at one place in the style: a finding about its
 * cuts a minute and a preference about its rhythm stand at the same place, so one replaces the other whole, and
 * the rhythm goes with it. Said in words, one line for each such thing. Empty where the place holds one thing.
 */
function restInside(theirsValue: Preference["value"], p: ObservedPattern): string[] {
  const [mine, found] = [leaves(theirsValue).get(p.path), leaves(p.value).get(p.path)];
  const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
  if (!obj(mine) || !obj(found)) return [];
  const [section, leaf] = p.path.split(".");
  return Object.keys(mine).filter((k) => !(k in found)).flatMap((k) => styleWords({ [section]: { [leaf]: { [k]: mine[k] } } } as never).map((l) => `${l.label}: ${l.words}`));
}
/** The choice recorded for a finding, where it still holds: the same preference in the way, the same value found. */
function keptAt(p: ObservedPattern, own: PatternView["own"], kept: KeptChoice[]): PatternView["kept"] {
  if (!own || !p.value) return null;
  const k = kept.find((x) => x.path === p.path && x.preferenceId === own.id && same(x.found, p.value));
  return k ? { how: k.how, at: k.at } : null;
}
const withSupport = (p: ObservedPattern, preferences: Preference[] | null, kept: KeptChoice[] = [], confirmed = false, kindNames?: ReadonlyMap<string, string>, cutsNameKinds = false): PatternView => {
  const own = preferences ? ownAt(p, preferences, null, kindNames, cutsNameKinds, confirmed) : null;
  const held = rangeIn(p.value);
  return { ...base(p, preferences, own, confirmed), found: held ? { min: held.min, max: held.max } : null, kept: keptAt(p, own, kept) };
};
const base = (p: ObservedPattern, preferences: Preference[] | null, own: PatternView["own"], confirmed: boolean): Omit<PatternView, "found" | "kept"> => ({
  ...p, support: supportFor(p.path, "pattern"), level: findingLevel(p.path, confirmed), answer: preferences ? answerTo(p, preferences) : null, own,
  beside: preferences ? besideMeasured(p.path, preferences).map((x) => x.name) : [],
  effect: rangeEffect(p.path, preferences && answerTo(p, preferences)?.matches && answerTo(p, preferences)?.standing === "stated" ? "answered" : preferences && ownAt(p, preferences)?.blocksYes ? "blocked" : "finding"),
});
/**
 * A kind's own measured pattern: the answer FOR THIS KIND, what of the customer's own stands in the way of one (with
 * the kind's scope), and the level an answer for this kind would have. What the editor does with a range for the
 * whole brand (`effect`) is not this kind's, so it is not given; nothing is said beside it, and there is no
 * three-way choice for a kind (`kept`, `found`).
 */
const kindPattern = (p: ObservedPattern, key: string, preferences: Preference[], confirmed: boolean, scope: LevelScope, kindNames: ReadonlyMap<string, string>): PatternView => ({
  ...p, support: supportFor(p.path, "pattern"), level: findingLevel(p.path, confirmed, undefined, undefined, scope),
  // Whether a cut reads theirs: cuts name a kind only for a brand whose confirmed profile governs (readByCut). One made
  // here is held until then, so for it the answer is the one for then.
  answer: answerTo(p, preferences, undefined, key), own: ownAt(p, preferences, key, kindNames, scope === "kind_read", confirmed), beside: [], effect: "", found: null, kept: null,
});

/**
 * Whether "it is guidance for the editing model when SOCIA makes a new cut" is true of a preference: one the
 * customer stated, for the whole brand. A rejection is something the model is told to avoid; one for some kinds of
 * video or platforms is read by no cut today; one project's is read for that project only; SOCIA's own note has
 * its own sentence. Each of those keeps the line it had (./words.ts supportWords, scopeWords).
 */
const effectHolds = (p: Preference): boolean => p.kind === "explicit" && !p.formats?.length && !p.platforms?.length;

/**
 * What a preference view needs to know about kinds of video, handed in by whoever read the settings and the rows:
 * `cutsNameKinds` (lib/editingKnowledge/kindsFlag.ts; false where not given), `kindNames` (the shown name of each kind
 * the brand's videos have now, by key; absent where the rows were not read), `kindAnswers` (whether answers for
 * a kind can be made and changed now; false where not given), and `confirmed` (whether the brand's editing profile
 * is confirmed, where known). A cut names a kind only where the confirmed profile governs it (the chooser,
 * ./cutKinds.ts, offers nothing before), so before confirmation no cut reads a kind's preference. One not made on My
 * editing style is then said as it is now (`read` false, level kind_unread). One made there is held until the style
 * is confirmed anyway, so its `read` and level are said for then (the screen puts "Not used yet" in front of them).
 */
export type KindsOpts = { cutsNameKinds?: boolean; kindNames?: ReadonlyMap<string, string>; kindAnswers?: boolean; confirmed?: boolean };

/**
 * Whether any cut reads a preference today, by its scope, as retrieval does (lib/editingKnowledge/retrieve.ts): one for
 * the whole brand, yes; one for some content formats or platforms, only a rejection (told to avoid "in case"); one for
 * one of the brand's own kinds of video, only where cuts name a kind (and then on that kind's cuts only: D66); one
 * whose kind entry is not well formed, never. Staging (a confirmation) is apart from this, with one exception the
 * caller hands in: `cutsNameKinds` is whether cuts OF THIS BRAND name a kind today, which needs its confirmed profile
 * to govern (the brief's chooser offers no kind before: ./cutKinds.ts), so the view passes it true only once confirmed,
 * or for a row made on My editing style (held until then anyway, so said for then: KindsOpts).
 */
export function readByCut(p: Pick<Preference, "formats" | "platforms" | "kind">, cutsNameKinds = false): boolean {
  if (hasKindScope(p.formats)) return Boolean(scopedKind(p.formats)) && cutsNameKinds;
  if (p.formats?.length || p.platforms?.length) return p.kind === "rejected";
  return true;
}

/** The level scope of a preference: the whole brand, some formats or platforms, or one kind of video (./supportLevel.ts). */
export function levelScope(p: Pick<Preference, "formats" | "platforms">, cutsNameKinds = false): LevelScope {
  if (hasKindScope(p.formats)) return scopedKind(p.formats) ? (cutsNameKinds ? "kind_read" : "kind_unread") : "kind_never";
  return Boolean(p.formats?.length || p.platforms?.length);
}

/** One stored preference as a person is shown it. Pure. */
export function preferenceView(p: Preference, others: Preference[] = [], savedCaptions = false, kinds: KindsOpts = {}): PreferenceView {
  // Cuts of this brand name a kind only once its profile is confirmed. One made here is held until then and is said
  // for then (its level, and whether a cut reads it once it is used); any other is said as it is now.
  const kindKey = scopedKind(p.formats);
  // A kind no video of the profile has now is offered to no cut (./cutKinds.ts offers only kinds a video has), so no
  // cut can name it: its preference is read by none, whatever the setting. Null: whether a video has it was not looked at.
  const known = kindKey && kinds.kindNames ? kinds.kindNames.has(kindKey) : null;
  const named = Boolean(kinds.cutsNameKinds) && (kinds.confirmed !== false || MADE_HERE.includes(p.source));
  const names = named && known !== false;
  // Where cuts do name kinds but never this one, the level's sentence is the one for a preference no cut reads
  // ("kind_never"), not the one that says no cut names a kind at all.
  const scoped = named && known === false ? "kind_never" : levelScope(p, names);
  // `others`: the brand's standing preferences, where the caller has them (the profile view does): a part of the
  // captions as seen is not carried into a setting that the preference itself, one of them, or a newer answer
  // about what was seen already speaks to, nor anywhere while the brand has a caption setting or a style sheet note saved for its videos.
  const aside = asideOf(p, others, savedCaptions);
  const marks = leaves(p.value).size ? supportOf(p.value, STANDING[p.kind], aside) : [];
  const levels = marks.map((m) => pathLevel(m.path, STANDING[p.kind], scoped, p.value, aside));
  return {
    id: p.id, category: p.category, name: p.name, standing: STANDING[p.kind], value: p.value, formats: p.formats, platforms: p.platforms,
    kind: kindKey ? { key: kindKey, name: kinds.kindNames?.get(kindKey) ?? kindKey, known } : null,
    read: readByCut(p, names),
    source: p.source, madeHere: MADE_HERE.includes(p.source), confidence: p.confidence, updatedAt: p.updatedAt,
    evidence: p.evidence.map((e) => ({ kind: e.kind, source: e.source, note: e.note, observedAt: e.observedAt ?? null })),
    support: marks,
    levels, level: overallLevel(levels),
    // A kind's numbers are changed only while answers for a kind can be made (the server refuses otherwise).
    range: p.status === "active" && (!hasKindScope(p.formats) || kinds.kindAnswers) ? changeableRange(p) : null,
    stage: null, setAside: null, replaces: null,
    effect: rangeIn(p.value) && effectHolds(p) ? rangeEffect(rangeIn(p.value)!.path, "row") || null : null, beside: [],
  };
}

/** One stored video as a person is shown it. Pure. */
export function videoView(v: DnaVideo): VideoView {
  const state = STATE_OF[v.analysisStatus];
  return {
    id: v.id, label: v.label, platform: v.platform, permalink: v.permalink, publishedAt: v.publishedAt,
    whose: isReference(v.origin) ? "reference" : "own",
    state, stateLabel: VIDEO_STATES[state], access: v.access,
    excluded: v.excludedAt != null,
    kind: v.format && v.formatBasis !== "unknown" ? { name: v.format, by: v.formatBasis === "customer" ? "you" : "socia" } : null,
    reasons: v.sampleReasons,
    lengthSec: v.measurements.durationSec ?? null,
    notes: v.limitations,
  };
}

/** The view of one brand's profile from its stored rows. Pure; never throws. */
/**
 * `opts`: by kind of video. `seenKinds`: what a look saw in each kind's videos (./seenKindFindings.ts), from the same
 * reading as `seen`; `kindAnswers`: whether an answer for a kind can be given now; `cutsNameKinds`: whether any cut
 * names a kind now (lib/editingKnowledge/kindsFlag.ts). All default to none and off.
 */
export function profileView(profile: DnaProfile | null, videos: DnaVideo[], preferences: Preference[], marks: SetAsideMark[] = [], kept: KeptChoice[] = [], seen: SeenFindings | null = null, savedCaptions = false, opts: { seenKinds?: SeenKind[]; kindAnswers?: boolean; cutsNameKinds?: boolean } = {}): ProfileView {
  const found = patternsByKind(videos);
  // The kinds the brand's videos have now, by key, under the name each is shown by.
  const kindNames = new Map(found.kinds.map((k) => [k.key, k.kind] as const));
  const confirmed = Boolean(profile?.confirmedAt);
  const kindsOpts: KindsOpts = { cutsNameKinds: Boolean(opts.cutsNameKinds), kindNames, kindAnswers: Boolean(opts.kindAnswers), confirmed };
  // An answer for a kind is made here, so its level is said for once the style is confirmed (the "if" says so).
  const kindScope: LevelScope = opts.cutsNameKinds ? "kind_read" : "kind_unread";
  const active = preferences.filter((p) => p.status === "active");
  const inForce = new Map(marksInForce(marks, active).map((m) => [m.preferenceId, m]));
  const nameOf = new Map(active.map((p) => [p.id, p.name]));
  const replacedBy = new Map(Array.from(inForce.values()).filter((m) => m.replacedBy).map((m) => [m.replacedBy!, m.preferenceId]));
  // A preference that is set aside is on its way out: a finding is checked against what stands, as a decision is.
  const standing = active.filter((p) => !inForce.has(p.id));
  const shown = (p: Preference): PreferenceView => {
    const v = preferenceView(p, standing, savedCaptions, kindsOpts);
    const mark = inForce.get(p.id);
    return {
      ...v,
      // The numbers of one that is set aside are not changed: its replacement's are, or it is kept first.
      range: mark ? null : v.range,
      stage: standingOf({ madeHere: v.madeHere, setAside: Boolean(mark) }, confirmed),
      setAside: mark ? { reason: mark.reason, by: mark.replacedBy ? nameOf.get(mark.replacedBy) ?? null : null } : null,
      replaces: replacedBy.has(p.id) ? nameOf.get(replacedBy.get(p.id)!) ?? null : null,
      beside: !mark && rangeIn(p.value) ? besideMeasured(rangeIn(p.value)!.path, standing.filter((x) => x.id !== p.id)).map((x) => x.name) : [],
    };
  };
  const beside = Object.fromEntries(Object.keys(MEASURED_LEAVES).map((path) => [path, besideMeasured(path, standing).map((x) => x.name)] as const).filter(([, names]) => names.length));
  // What a look saw is shown only where a video that counts has been looked at; with none, nothing is said about it.
  // Its findings are the nine from a look: the four from what was heard are shown apart (`told`, below).
  const looked = seen && (seen.looked.text > 0 || seen.looked.visual > 0) ? { ...seen, findings: seen.findings.filter((f) => f.from === "look") } : null;
  // What was heard is shown only where a video that counts has a transcript on record.
  const heard = seen?.heard && seen.heard.videos > 0 ? { ...seen.heard, findings: seen.findings.filter((f) => f.from !== "look") } : null;
  // Once something a look saw is shown, the note that says typography and captions have no pattern is no longer so,
  // wherever on the page it stands (the brand's notes and each kind's); once something heard is, the same for hooks and structure.
  const swap = looked?.findings.length ? (heard?.findings.length ? MEASURED_ONLY_BOTH : MEASURED_ONLY) : heard?.findings.length ? MEASURED_ONLY_HEARD : null;
  const noted = (notes: string[]) => notes.map((n) => (swap && n === PATTERN_NOTES.onlyPace ? swap : n));
  const views = videos.map(videoView);
  // Newest first, undated last, in one fixed order.
  views.sort((a, b) => (a.publishedAt === b.publishedAt ? (a.id < b.id ? -1 : 1) : a.publishedAt == null ? 1 : b.publishedAt == null ? -1 : a.publishedAt < b.publishedAt ? 1 : -1));
  // Brand-wide findings and preferences only: a kind's own pattern has no preview.
  const previews = previewsOf({ videos, patterns: found.all.patterns, seen: looked?.findings ?? [], preferences: active, standing, setAside: new Set(inForce.keys()), confirmed, savedCaptions, answerOf: asAnswer });
  return {
    run: runView(profile),
    confirmedAt: profile?.confirmedAt ?? null,
    videos: views,
    counts: {
      own: views.filter((v) => v.whose === "own").length,
      references: views.filter((v) => v.whose === "reference").length,
      read: views.filter((v) => v.state === "read" || v.state === "read_in_part").length,
      excluded: views.filter((v) => v.excluded).length,
      counted: found.all.videos,
    },
    patterns: {
      all: found.all.patterns.map((p) => withSupport(p, standing, kept, confirmed, kindNames, Boolean(opts.cutsNameKinds))),
      // Each kind with its answers for that kind; what a look saw in its videos where the brand's own is shown.
      kinds: found.kinds.map((k): KindView => {
        const s = looked ? opts.seenKinds?.find((x) => x.key === k.key) : undefined;
        return {
          kind: k.kind, key: k.key, videos: k.videos, byCustomer: k.byCustomer, bySocia: k.bySocia, differs: k.differs,
          patterns: k.patterns.map((p) => kindPattern(p, k.key, standing, confirmed, kindScope, kindNames)), notes: noted(k.notes),
          canAnswer: Boolean(opts.kindAnswers),
          seen: looked ? { findings: (s?.findings ?? []).map((f) => ({ ...seenView(f, standing, confirmed, savedCaptions, { key: k.key, scope: kindScope }), differs: f.differs })), looked: s?.looked ?? { text: 0, visual: 0 }, notes: (s?.notes ?? []).filter((x) => !k.notes.includes(x)) } : null,
        };
      }),
      notes: noted([...found.all.notes, ...found.notes]),
    },
    seen: looked ? { findings: looked.findings.map((f) => seenView(f, standing, confirmed, savedCaptions)), notes: looked.notes, looked: looked.looked } : null,
    told: heard ? { findings: heard.findings.map((f) => seenView(f, standing, confirmed, savedCaptions)), notes: heard.notes, heard: { videos: heard.videos, said: heard.said, told: heard.told } } : null,
    preferences: active.map(shown),
    beside,
    ...(Object.keys(previews).length ? { previews } : {}),
  };
}
