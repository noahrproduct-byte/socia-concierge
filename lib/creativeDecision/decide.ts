// The decision step (roadmap 6b to 6e; docs/editor/CREATIVE_DECISIONS.md, "The decision step as built", is the one
// description of it). Server only: it reads the CREATIVE_DECISION_ENGINE setting.
//
// One step makes the cut's one classification and its direction, and decides what the person's words ask of the
// captions, the key words and the graphics, with each decision kept on the cut's record (./types.ts) with its source,
// its rank, what lost and what the editor did with it. It replaces, behind the switch, the separate readers on the
// server: pickStyle's reading of words and of the business type (lib/studioClips/profiles.ts), and the editing
// model's genre acted on by itself (lib/studioClips/houseStyle.ts applyHouseStyle).
//
// Decided in software (rules): which reading of the footage was measured (the speech in the clips, retakes left out:
// profiles.ts styleForFootage with no words and no business type), whose words may name a style (typed words only,
// R1), the order the classification is taken in (the person, the footage measured, the footage as the model saw it,
// then the plain default; never the business type, R9, except in the fallback below), whether the model's genre may shape the cut (only where it
// agrees with that classification or names a shape and no style), the length asked (askedSeconds over the person's
// words and settings), the rank of every property (lib/editingKnowledge/conflicts.ts resolveConflicts, the one ladder:
// no second one is made here) and what the editor can execute (lib/editingKnowledge/capabilities.ts).
//
// Taken from the model's existing answer (./answer.ts, no added call): which style the person's own words name, and
// what they ask of each property and over what part of the video, each ask with the person's words it quotes. Where
// the answer has no reading at all, today's readers decide (pickStyle, whose basis can be the business type, and the
// genre acted on as before), and the record says so; where it gives asks, only those whose quote is in the person's
// typed words are followed (groundedIn).
//
// Never read as the person's request: SOCIA's fuller version and guidance (the brief's `expanded` and `guide`), a
// transcript, a reference, the playbook, anything quoted as data. An ask is followed only when grounded in the
// person's typed words, and a style only where they typed words.

import { CAPABILITIES } from "@/lib/editingKnowledge/capabilities";
import { decidedByRejection, resolveConflicts, type Candidate, type Rejection } from "@/lib/editingKnowledge/conflicts";
import { TEXT_BOX_LABEL, personalizeEdl, type KeyWordsRule, type PersonalizeChange, type PersonalizeSkip } from "@/lib/editingKnowledge/personalize";
import { EDITOR_FONT_CATEGORY, textBoxStyle } from "@/lib/editingKnowledge/existingStyle";
import type { ConflictRank, EditingContextPackage, EditAsset, Provenance, StyleDecision } from "@/lib/editingKnowledge/types";
import { STYLE_CAPABILITY, styleSpec, type StyleSpec } from "@/lib/editingKnowledge/style";
import { checkEmphasis } from "@/lib/clipper/emphasis";
import { settingsOf, type BriefParts } from "@/lib/studioClips/briefParts";
import { edlDurationSec, type RawEdl } from "@/lib/studioClips/edl";
import { pickEmphasis } from "@/lib/studioClips/emphasis";
import { EDIT_STYLES, GENRE_STYLE, askedSeconds, styleForFootage, type EditStyleId, type StyleBasis, type StylePick } from "@/lib/studioClips/profiles";
import { captionsForEdl } from "@/lib/studioClips/timeline";
import { isHouseGenre } from "@/lib/studioClips/houseStyle";
import type { ClipCard, Edl, TranscriptWord } from "@/lib/studioClips/types";
import { CAPTION_STYLES, FONTS, type EdlStyle } from "@/lib/studioClips/style";
import { ASK_SET_FIELDS, readAnswer, type Ask, type AskSetField, type AskTarget } from "./answer";
import { decisionRecordFrom, keptSource, parsedRecord, scrubEditorValue, scrubValue, withLeftOut, type DecisionRecordArgs } from "./record";
import { LIMITS, rankIndex, type Classification, type CutDecision, type Direction, type EditorRuleRecord, type PlanRecord, type PropertyDecision, type Reader, type RequestRecord, type UnsupportedAsk } from "./types";

/**
 * The setting: CREATIVE_DECISION_ENGINE, read at the moment of use, exactly "1". Set nowhere. Not the switch by itself:
 * a cut uses the step only where the editing knowledge rollout is on for its account too (cut.ts decisionStepFor).
 */
export function decisionEngineOn(): boolean {
  return process.env.CREATIVE_DECISION_ENGINE === "1";
}

// ---------------------------------------------------------------------------
// Inputs
// ---------------------------------------------------------------------------

/** A clip the cut was offered, as the decision step reads it: measured facts and SOCIA's card, never a transcript's words as text. */
export type DecideClip = {
  id: string; position: number; durationSec: number;
  /** For measuring speech only (profiles.ts usableSpeechSec); never read as words. */
  words: TranscriptWord[] | null | undefined;
  /** Sound not transcribed yet: its speech is unknown, not absent. */
  unread?: boolean;
  card?: Pick<ClipCard, "subject" | "speech"> | null;
};

export type DecideInput = {
  /** The brief's four parts, kept apart by who said them (lib/studioClips/briefParts.ts); null: nothing was asked in words. */
  brief: BriefParts | null;
  /** The clips offered to the cut (repeated takes already left out). */
  clips: DecideClip[];
  /** Every clip of the project the cut could see, for the asset roles (repeats and clips not offered included). */
  allClipIds?: string[];
  /** Repeated takes left out of the cut (lib/studioClips/takes.ts). */
  repeats?: ReadonlySet<string>;
  /** The editing context package, when it arrived (EDITING_KNOWLEDGE on, listed, within its time limit). */
  pkg: EditingContextPackage | null;
  /** The editing model's answer, once there is one: its genre and its `decision` field. */
  answer?: RawEdl | null;
  /** Today's style reader (pickStyle through styleFor), used only where the answer does not say. */
  readers: { pick: StylePick };
  /** The kind of video the model read from the footage, and its style (lib/editingCraft/style.ts); absent with that switch off. */
  kind?: { id: EditStyleId; why: string; genres: readonly string[] } | null;
  /** A style the person chose for this cut by a control ("make it again in another style"). */
  chosenStyle?: EditStyleId | null;
  /** Today's key-words rule for the package (lib/editingKnowledge/personalize.ts keyWordsRule); null without a package. */
  keyWords: KeyWordsRule | null;
  lookKept?: boolean;
  /**
   * The look asks were asked for (both switches on: the decision step and staged release; analysis.ts `lookAsks`): a
   * grounded ask's `set` may then set a look value (executeDecided). Absent: `set` is never read, as before.
   */
  lookAsks?: boolean;
};

const has = (s: string | null | undefined) => Boolean(s?.trim());
/** The person said something for this video: their typed words or settings they chose. SOCIA's text never counts. */
export const personSaid = (b: BriefParts | null | undefined) => has(b?.prompt) || has(b?.chosen);

// ---------------------------------------------------------------------------
// What retrieval is given (6d)
// ---------------------------------------------------------------------------

export type FootageCounts = { clips: number; seconds: number; withSpeech: number; silent: number; unread: number; repeats: number };

/**
 * The footage for retrieval: counts, and what each clip is from SOCIA's card (its subject), never a word of a
 * transcript; and the role of each clip the cut really knows one for. Today that is a repeated take of a line
 * (`alternative_take`); every other clip's role is not known and it is given none (never `unused`, which would be a claim).
 */
export function footageForRetrieval(input: Pick<DecideInput, "clips" | "allClipIds" | "repeats">): { summary: string; counts: FootageCounts; assets: EditAsset[] } {
  const clips = input.clips;
  const speech = (c: DecideClip) => Boolean(c.words?.length);
  const counts: FootageCounts = {
    clips: clips.length,
    seconds: Math.round(clips.reduce((a, c) => a + Math.max(0, c.durationSec), 0)),
    withSpeech: clips.filter(speech).length,
    silent: clips.filter((c) => !speech(c) && !c.unread).length,
    unread: clips.filter((c) => c.unread).length,
    repeats: input.repeats?.size ?? 0,
  };
  const line = (c: DecideClip) => `clip ${c.position + 1}, ${Math.round(c.durationSec)} s, ${speech(c) ? "speech" : c.unread ? "sound not read yet" : "no speech"}${c.card?.subject ? `: ${c.card.subject.replace(/\s+/g, " ").trim().slice(0, 80)}` : ""}`;
  const summary = `${counts.clips} clip${counts.clips === 1 ? "" : "s"}, ${counts.seconds} s; ${counts.withSpeech} with speech, ${counts.silent} without, ${counts.unread} not read yet${counts.repeats ? `; ${counts.repeats} repeated take${counts.repeats === 1 ? "" : "s"} left out` : ""}. ${clips.map(line).join("; ")}.`;
  const ids = input.allClipIds ?? clips.map((c) => c.id);
  const assets: EditAsset[] = ids.filter((id) => input.repeats?.has(id)).map((id) => ({ id, role: "alternative_take" }));
  return { summary, counts, assets };
}

// ---------------------------------------------------------------------------
// Classification
// ---------------------------------------------------------------------------

/** The editing style, who decided it and on what; `note` is the pick the cut's notes are written from (null: no note). */
export type DecidedStyle = { id: EditStyleId; basis: StyleBasis; by: Exclude<Reader, "unknown">; note: StylePick | null };

/** The footage's own reading of speech: styleForFootage with no words and no business type, so only the measurement speaks. */
function measured(input: Pick<DecideInput, "clips" | "brief">): StylePick {
  const videoSec = askedSeconds(settingsOf(input.brief ?? { prompt: null }));
  return styleForFootage({ typed: null, niche: null, videoSec, clips: input.clips.map((c) => ({ id: c.id, position: c.position, durationSec: c.durationSec, words: c.words, unread: c.unread })) });
}

// The notes reuse the sentences the cut's notes already have (profiles.ts pickStyle), so no new words reach the person.
const WHY = { chosen: "you chose it", asked: "your prompt asked for it", footage: "the speech in your clips can carry the video", default: "nothing in your prompt or the speech pointed to another style" } as const;

/**
 * The style for the model's prompt, before its answer: only what a rule can decide without the person's words being
 * read (a style the person chose by a control, or footage measured as talk). Null: the prompt names no style and the
 * model chooses the genre; the style is decided from its answer (decideCut).
 */
export function styleBeforeCut(input: Pick<DecideInput, "clips" | "brief" | "chosenStyle">): EditStyleId | null {
  if (input.chosenStyle) return input.chosenStyle;
  const m = measured(input);
  return m.basis === "footage" ? m.id : null;
}

/** The fewest words of the typed prompt a quote must hold to ground an ask (Rule B). */
export const QUOTE_MIN_WORDS = 2;

/** Case, spacing and punctuation only: what a quote is compared after. */
const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/**
 * Whether the model's quote for an ask is in the person's own typed words (the brief's `prompt` only: never SOCIA's
 * fuller version or guidance, the settings, a transcript or a reference), compared after case, spacing and punctuation
 * only, as whole words. A presence check of the model's own citation, not a list of words to look for.
 */
export function groundedIn(quote: string | null | undefined, typed: string | null | undefined): boolean {
  const q = plain(quote ?? "");
  const t = plain(typed ?? "");
  return q.length > 0 && ` ${t} `.includes(` ${q} `);
}

const genreStyle = (genre: string | null | undefined): EditStyleId | null => (genre && Object.prototype.hasOwnProperty.call(GENRE_STYLE, genre) ? GENRE_STYLE[genre as keyof typeof GENRE_STYLE] : null);

// ---------------------------------------------------------------------------
// The decision
// ---------------------------------------------------------------------------

export type Decided = {
  style: DecidedStyle;
  /** The model's genre and whether it shapes the cut (applyHouseStyle). */
  genre: { value: string | null; kept: boolean };
  direction: Direction;
  settings: {
    /** Who decides the brand's "no key words" on this cut; null: as today (no package, or the answer did not say). */
    keyWords: KeyWordsRule | null;
    /** What the person's words ask, as the model read them; [] when nothing or when they cannot be the person's. */
    asks: Ask[];
    /** A length named in the person's words or settings, in seconds (askedSeconds); null when none. */
    lengthSec: number | null;
    /** Whether a grounded ask's look values (`set`) are read: only where they were asked for (DecideInput.lookAsks). */
    lookAsks: boolean;
    /** The person chose this cut's look (a reference video, a ready-made style): it is kept, and no ask's look value is set over it. */
    lookKept: boolean;
  };
  /** Which parts came from the model's answer; a part it did not give was decided by today's reader. */
  fromAnswer: { style: boolean; asks: boolean };
  /** Asks whose quote is not in the person's own typed words: never followed, recorded as not grounded. */
  ungrounded: Ask[];
  /** Asks in the answer that did not parse (answer.ts readAnswer). */
  dropped: number;
  /** What each reader said, for the record. */
  readers: Classification[];
};

/**
 * The one decision for a cut, from its inputs and, once there is one, the model's answer. Pure and deterministic: the
 * server calls it on each answer before the cut is shaped, and again on the answer kept.
 */
const byKind = (k: NonNullable<DecideInput["kind"]>): DecidedStyle => ({ id: k.id, basis: "footage", by: "decision_step", note: { id: k.id, why: k.why, basis: "footage" } });

export function decideCut(input: DecideInput): Decided {
  const answer = readAnswer((input.answer as { decision?: unknown } | null | undefined)?.decision);
  const said = personSaid(input.brief);
  const typed = has(input.brief?.prompt);
  // Only a genre the editor knows: anything else in the answer is not a classification (and is never recorded).
  const genre = isHouseGenre(input.answer?.genre) ? input.answer!.genre! : null;
  const seen = genreStyle(genre);
  const m = measured(input);
  const pick = input.readers.pick;
  const readers: Classification[] = [
    { scheme: "edit_style", value: pick.id, by: "pick_style", ...(pick.basis ? { basis: pick.basis } : {}) },
    ...(genre ? [{ scheme: "house_genre" as const, value: genre, by: "model_genre" as const }] : []),
  ];

  // Today's readers decide where the answer has no reading at all (no `decision` field): pickStyle's choice, the
  // model's genre acted on as before. The record says so (classification by pick_style).
  const noReading = !answer && said;
  let style: DecidedStyle;
  let genreKept = true;
  if (input.chosenStyle) style = { id: input.chosenStyle, basis: "asked", by: "person", note: { id: input.chosenStyle, why: WHY.chosen, basis: "asked" } };
  else if (input.kind && noReading && pick.basis !== "asked") style = byKind(input.kind);
  else if (noReading) style = { id: pick.id, basis: pick.basis ?? "default", by: "pick_style", note: pick };
  else {
    // A style named in the person's typed words, as the model read them; where the answer gives the rest but not the
    // style, today's reading of the typed words (and only of them) stands in for it.
    const asked: EditStyleId | null = !typed ? null : answer?.style ? (answer.style === "none" ? null : answer.style) : pick.basis === "asked" ? pick.id : null;
    const askedBy: Exclude<Reader, "unknown"> = answer?.style ? "decision_step" : "pick_style";
    if (asked) style = { id: asked, basis: "asked", by: askedBy, note: { id: asked, why: WHY.asked, basis: "asked" } };
    else if (input.kind) style = byKind(input.kind);
    else if (m.basis === "footage") style = { id: m.id, basis: "footage", by: "decision_step", note: { ...m, why: WHY.footage } };
    else if (seen) style = { id: seen, basis: "footage", by: "model_genre", note: null };
    else style = { id: "process", basis: "default", by: "decision_step", note: { id: "process", why: WHY.default, basis: "default", ...(m.unread ? { unread: m.unread } : {}) } };
    // The genre shapes the cut only where it agrees with the one classification, or names a shape and no style.
    genreKept = !seen || seen === style.id;
  }
  // With the kind of video read from the footage, a shape is kept when it is one of that kind's.
  if (input.kind && genre) genreKept = input.kind.genres.includes(genre);

  // An ask is followed only when it is grounded: the model's quote for it is found in the person's own typed words
  // (groundedIn). Every other ask (no quote, a paraphrase, words from SOCIA's text, a transcript, a reference or the
  // playbook) changes nothing and is recorded as not grounded, never as the person's instruction.
  const all = answer?.asks ?? [];
  // Rule B: a quote of at least two words of the typed prompt (QUOTE_MIN_WORDS); one word grounds nothing.
  const asks = typed ? all.filter((a) => groundedIn(a.quote, input.brief?.prompt) && plain(a.quote ?? "").split(" ").length >= QUOTE_MIN_WORDS) : [];
  const ungrounded = all.filter((a) => !asks.includes(a));
  // Key words: main's own rule decides who acts on the brand's stored "none" (personalize.ts keyWordsRule, as
  // knowledgeForCut calls it). The step does not change it from the model's reading.
  const keyWords: KeyWordsRule | null = input.keyWords;
  const s = EDIT_STYLES[style.id];
  return {
    style,
    genre: { value: genre, kept: genreKept },
    direction: { id: style.id, settings: scrubEditorValue("direction", { joins: s.joins, speech: s.speech, text: s.text }) as Record<string, string>, by: style.by },
    settings: { keyWords, asks, lengthSec: askedSeconds(settingsOf(input.brief ?? { prompt: null })), lookAsks: Boolean(input.lookAsks), lookKept: Boolean(input.lookKept) },
    fromAnswer: { style: Boolean(answer?.style) && typed, asks: Boolean(answer?.asks) && said },
    ungrounded,
    dropped: answer?.dropped ?? 0,
    readers,
  };
}

// ---------------------------------------------------------------------------
// Execution (6e): captions, key words, graphics; everything else recorded
// ---------------------------------------------------------------------------

/** The person's words, as the editing model read them: their instruction for this video, rank 2. */
export const ASK_PROVENANCE: Provenance = { library: "request", source: "the person's own words for this video, as the editing model read them", evidence: "inferred", confidence: "medium" };
const ASK_SOURCE = { rank: "project_instruction" as const, provenance: ASK_PROVENANCE };

export const NOTES = {
  rangeCaptions: "The editor has no field for captions in part of the video: not done, and not claimed.",
  scope: "The editor cannot limit this to part of the video or to one element: not done, and not claimed.",
  noSpeech: "The cut has no spoken words to caption.",
  noWordsSaid: "None of the words named were said in the cut.",
  outsideToo: "Words said both inside and outside the range were left unmarked: the editor marks a word wherever it is said.",
  styleMarks: "Caption styles that mark the word being said still do so; this sets only the stored key words.",
  graphicsAfter: "The cut step makes no graphics: they come from the editor's graphics control after the cut.",
  modelDoes: "The editing model acts on this in its own answer (its cut, its lines, its ending); nothing after it sets it.",
  noField: "No field of the model's answer or the editor carries this: recorded, not done.",
  badRange: "The time range given was not a range inside the cut.",
  notGrounded: "Not followed: the answer's quote for it is not in the person's own typed words, so it is not their instruction.",
  malformed: "Asks in the answer that could not be read were dropped.",
  clamped: "The range ran past the end of the cut; it was held to the cut's own length.",
  ladderLost: "Not applied: the ladder's winner for this path is not the person's ask.",
  storedStands: "Not applied: a stored preference of the brand decides this, and main's own rule for this cut does not let the person's words override it.",
  mainCannot: "Not applied: on main the editing model's answer cannot set this on a new cut (only a control or SOCIA's own rule does), so a reading of the person's words does not either.",
  notNamed: "Not applied: the ask is about another part of the video than this setting, so the person's words do not name it.",
  lookChosen: "Not applied: the person chose this cut's look (a reference video or a ready-made style), and it is kept.",
  editorCannot: "Not done: SOCIA's editor cannot do this, so it is recorded and not claimed.",
  alreadySo: "The cut already had what the person asked for.",
  setNotGrounded: "Not followed: the quote does not name both this setting and this value in the editor's own words for them, so the value is not the person's.",
  setNotAsked: "Not followed: a look value is set only by an ask to change or add it.",
} as const;

/** Targets the model's own answer carries out (its segments, its text lines, its ending). */
const MODEL_DOES: readonly AskTarget[] = ["headline", "overlays", "end_card", "pace", "transitions", "length", "other"];
/** Targets no field carries (G5, G6, G7). */
const NO_FIELD: readonly AskTarget[] = ["animation", "typography", "capitalisation"];
const CAPABILITY: Partial<Record<AskTarget, keyof typeof CAPABILITIES>> = { key_words: "caption_word_highlight", typography: "font_per_line", capitalisation: "caption_case", animation: "text_look_per_purpose" };

/** What an ask was, without its words: the record keeps how many words were named, never the words. */
const askValue = (a: Ask): Record<string, unknown> => ({ operation: a.operation, scope: a.scope, ...(a.quote !== undefined ? { quoteChars: a.quote.length } : {}), ...(a.fromSec !== undefined ? { fromSec: a.fromSec } : {}), ...(a.toSec !== undefined ? { toSec: a.toSec } : {}), ...(a.amount ? { amount: a.amount } : {}), ...(a.words ? { keyWords: a.words.length } : {}) });

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}$%]/gu, "");

/** `asked`: the decisions a grounded look ask won and the editor applied or found already so (for re-running the plan, planAfterAsks). */
export type Executed = { edl: Edl; properties: PropertyDecision[]; unsupported: UnsupportedAsk[]; asked?: StyleDecision[] };

/** A style path's value as a spec: "captions.placement" with { slot: "top" } is { captions: { placement: { slot: "top" } } }. */
const specAt = (path: string, v: unknown): StyleSpec => { const [section, leaf] = path.split("."); return { [section]: { [leaf]: v } } as unknown as StyleSpec; };

/**
 * The corners a person may ask text to sit in, as the shared schema's free position (a fraction from the top left). The
 * editor has no free position (text_free_position), so such a value is never applied: it is what makes the ladder say so.
 */
const CORNERS: Record<string, { x: number; y: number }> = { top_left: { x: 0.08, y: 0.08 }, top_right: { x: 0.92, y: 0.08 }, bottom_left: { x: 0.08, y: 0.92 }, bottom_right: { x: 0.92, y: 0.92 } };

/**
 * Each look value an ask may carry (answer.ts ASK_SET_VALUES): the style path it decides, the targets whose ask may name
 * it (Rule B: only a field the person's words are about), its value in the shared style schema, and the editor field
 * personalizeEdl's existing rule sets for it (null where the editor has none). The paths are the ones main's controls
 * set and personalizeEdl has a rule for (the Style tab's caption style, place and box, font, text background and
 * shadow), plus the free position, which no control sets and which is recorded as unsupported.
 */
export const LOOK_SETS: Record<AskSetField, { path: string; targets: readonly AskTarget[]; value: (v: string | boolean) => unknown; field: string | null }> = {
  captionStyle: { path: "captions.style", targets: ["captions"], value: (v) => v, field: "style.captions.preset" },
  captionPlacement: { path: "captions.placement", targets: ["captions"], value: (v) => ({ slot: v }), field: "style.captions.position" },
  captionBox: { path: "captions.background", targets: ["captions"], value: (v) => ({ kind: v ? "box" : "none" }), field: "style.captions.box" },
  font: { path: "typography.font", targets: ["typography"], value: (v) => (Object.hasOwn(EDITOR_FONT_CATEGORY, String(v)) ? { category: EDITOR_FONT_CATEGORY[String(v) as EdlStyle["font"]], match: "exact", supportedFontId: v } : null), field: "style.font" },
  textBackground: { path: "typography.background", targets: ["typography"], value: (v) => (v === "dark_box" ? textBoxStyle({ textBox: "dark" } as EdlStyle)?.background : v === "light_box" ? textBoxStyle({ textBox: "light" } as EdlStyle)?.background : v === "none" ? { kind: "none" } : null), field: "style.textBox" },
  shadow: { path: "typography.shadow", targets: ["typography"], value: (v) => (typeof v === "boolean" ? v : null), field: "style.textBox, style.captions.textBox" },
  textCorner: { path: "typography.position", targets: ["typography"], value: (v) => CORNERS[String(v)] ?? null, field: null },
};

/**
 * The editor's own names for each look setting and each of its values: the labels the editor shows (lib/studioClips/
 * style.ts CAPTION_STYLES and FONTS, the Style tab's caption position and "Box behind captions", the text background
 * names of personalize.ts TEXT_BOX_LABEL) and the setting's own name, plus each value's id. Derived from those
 * definitions, not a list of phrases. A value with no name the person could have typed (a box or a shadow turned off:
 * the editor calls that "None") is never grounded.
 */
const names = (...xs: string[]) => xs.map((x) => plain(x.replace(/\(.*\)/g, ""))).filter(Boolean);
const LOOK_NAMES: Record<AskSetField, { field: string[]; value: (v: string | boolean) => string[] }> = {
  captionStyle: { field: names("captions", "caption"), value: (v) => { const c = CAPTION_STYLES.find((x) => x.id === v); return c ? names(c.id, c.label) : []; } },
  captionPlacement: { field: names("captions", "caption"), value: (v) => (v === "top" || v === "middle" || v === "bottom" ? names(String(v)) : []) },
  captionBox: { field: names("captions", "caption"), value: (v) => (v === true ? names("box") : []) },
  font: { field: names("font"), value: (v) => { const f = FONTS.find((x) => x.id === v); return f ? names(f.id, f.label) : []; } },
  textBackground: { field: names("text"), value: (v) => (v === "dark_box" ? names(TEXT_BOX_LABEL.dark) : v === "light_box" ? names(TEXT_BOX_LABEL.light) : v === "none" ? names(TEXT_BOX_LABEL.none) : []) },
  shadow: { field: names("shadow"), value: (v) => (v === true ? names(TEXT_BOX_LABEL.none) : []) },
  textCorner: { field: names("text"), value: (v) => (typeof v === "string" && Object.hasOwn(CORNERS, v) ? names(v.replace(/_/g, " ")) : []) },
};

/**
 * Whether the person's own quoted words (already found in what they typed: groundedIn) name both the setting and the
 * value the model's answer gives, in the editor's own names (LOOK_NAMES), as whole words. This checks the model's
 * claim against the person's text; it reads no intent: the model still does the reading, and software only refuses a
 * value the person's words do not contain. Pure.
 */
export function setGrounded(k: AskSetField, v: string | boolean, quote: string | null | undefined): boolean {
  const q = ` ${plain(quote ?? "")} `;
  const n = LOOK_NAMES[k];
  const has = (w: string) => q.includes(` ${w} `);
  return n.field.some(has) && n.value(v).some(has);
}

/**
 * The person's ask on the ladder at one path: the ask (rank 2, the person's words as the model read them) against the
 * package's own sources for that path (its winner and losers, and a rejection where one decided it), resolved by
 * conflicts.ts, the one ladder. The editor's capability check is the ladder's own (a path the editor cannot do is won
 * by capability_or_security).
 */
function askAt(pkg: EditingContextPackage | null, path: string, value: unknown): StyleDecision | null {
  const prior = pkg?.decisions.find((d) => d.path === path) ?? null;
  const candidates: Candidate[] = [{ rank: "project_instruction", provenance: ASK_PROVENANCE, style: specAt(path, value), label: "the person's words", order: 0 }];
  const rejections: Rejection[] = [];
  if (prior) {
    const from = decidedByRejection(prior) ? prior.losers : [prior.winner, ...prior.losers];
    from.forEach((x, i) => candidates.push({ rank: x.rank, provenance: x.provenance, style: specAt(path, x.value), label: x.provenance.source, order: i + 1 }));
    if (decidedByRejection(prior)) rejections.push({ rank: prior.winner.rank, provenance: prior.winner.provenance, style: specAt(path, (prior.winner.value as { avoid: unknown }).avoid), label: prior.winner.provenance.source });
  }
  return resolveConflicts(candidates, rejections).decisions.find((d) => d.path === path) ?? null;
}

/** The ask is the winner of a decision: the person's words, at their rank. */
const askWon = (d: StyleDecision) => d.winner.rank === "project_instruction" && d.winner.provenance.source === ASK_PROVENANCE.source;

/**
 * The key-words decision on the ladder: the person's ask against the package's sources for captions.highlight, resolved
 * by conflicts.ts. Only its winner and rule are kept here; what lost is taken from the package's own entry in the record
 * (record.ts), so no style value reaches the record except through record.ts.
 */
function keyWordsDecision(pkg: EditingContextPackage | null, value: { mode: "none" | "selective" }): StyleDecision {
  const prior = pkg?.decisions.find((d) => d.path === "captions.highlight") ?? null;
  const style = (v: unknown) => ({ captions: { highlight: v } }) as unknown as StyleSpec;
  const candidates: Candidate[] = [{ rank: "project_instruction", provenance: ASK_PROVENANCE, style: style(value), label: "the person's words", order: 0 }];
  const rejections: Rejection[] = [];
  if (prior) {
    const from = decidedByRejection(prior) ? prior.losers : [prior.winner, ...prior.losers];
    from.forEach((s, i) => candidates.push({ rank: s.rank, provenance: s.provenance, style: style(s.value), label: s.provenance.source, order: i + 1 }));
    if (decidedByRejection(prior)) rejections.push({ rank: prior.winner.rank, provenance: prior.winner.provenance, style: style((prior.winner.value as { avoid: unknown }).avoid), label: prior.winner.provenance.source });
  }
  return resolveConflicts(candidates, rejections).decisions.find((d) => d.path === "captions.highlight")!;
}

/**
 * Carries out what the person's words ask of the captions, the key words and the graphics, where the editor has a
 * field for it (G1, G8, G4), over the whole video or, for key words, a time range (S1 to S3 as far as a cut can say
 * them). Everything else they ask is recorded: done by the model's own answer, or not done and said so. Pure.
 */
export function executeDecided(edl: Edl, decided: Decided, words: Record<string, TranscriptWord[] | null | undefined>, pkg: EditingContextPackage | null): Executed {
  let out: Edl = { ...edl };
  const properties: PropertyDecision[] = [];
  const unsupported: UnsupportedAsk[] = [];
  const said = () => captionsForEdl({ ...out, captions: out.captions ?? { source: "transcript" } }, words);
  const prop = (path: string, a: Ask, execution: PropertyDecision["execution"], notes: string[], extra: Partial<PropertyDecision> = {}): PropertyDecision =>
    ({ path, kind: "execution", value: askValue(a), source: ASK_SOURCE, losers: [], execution, notes, ...extra });
  const notDone = (path: string, a: Ask, reason: UnsupportedAsk["reason"], note: string) => {
    const capability = CAPABILITY[a.target] ?? null;
    unsupported.push({ path, capability, reason, by: [ASK_SOURCE] });
    properties.push(prop(path, a, "unsupported", [note]));
  };
  const asked: StyleDecision[] = [];
  const range = (a: Ask) => (a.scope === "range" && a.fromSec !== undefined && a.toSec !== undefined && a.fromSec >= 0 && a.toSec > a.fromSec ? { from: a.fromSec * 1000, to: a.toSec * 1000 } : null);

  for (const a of decided.settings.asks) {
    // Look values the person's words name (`set`), only where they were asked for: each is decided on the one ladder and,
    // where the person's ask wins, applied by personalizeEdl's existing rule at the instruction's rank. Rule B: only what
    // main's controls can set for that field, and only on a field the ask is about. An ask that carries look values does
    // nothing else (its target's other handling below is for asks with none).
    const fields = decided.settings.lookAsks && a.set ? ASK_SET_FIELDS.filter((k) => a.set![k] !== undefined) : [];
    if (fields.length) {
      for (const k of fields) {
        const m = LOOK_SETS[k];
        const path = m.path;
        // A look value is the person's only where their own quoted words name both the setting and the value, in the
        // editor's own names for them (setGrounded), and the ask is to have it (change or add). Anything else sets
        // nothing and is recorded as not grounded, with no source: it is not their instruction.
        const why = a.operation !== "change" && a.operation !== "add" ? NOTES.setNotAsked : !setGrounded(k, a.set![k] as string | boolean, a.quote) ? NOTES.setNotGrounded : null;
        if (why) { properties.push({ path: "instruction.not_grounded", kind: "execution", value: { target: a.target, field: k, ...askValue(a) }, losers: [], execution: "not_applied", notes: [why] }); continue; }
        if (!m.targets.includes(a.target)) { properties.push(prop(path, a, "not_applied", [NOTES.notNamed])); continue; }
        if (a.scope !== "whole") { notDone(path, a, "scope", NOTES.scope); continue; }
        const value = m.value(a.set![k] as string | boolean);
        const valid = value !== null && value !== undefined && styleSpec.safeParse(specAt(path, value)).success;
        if (!valid) { properties.push(prop(path, a, "not_applied", [NOTES.noField])); continue; }
        const d = askAt(pkg, path, value);
        if (!d) { properties.push(prop(path, a, "not_applied", [NOTES.noField])); continue; }
        const entry = (execution: PropertyDecision["execution"], notes: string[], applied?: PropertyDecision["applied"], losers: PropertyDecision["losers"] = []): PropertyDecision => ({
          path, kind: "style", value: scrubValue(path, d.winner.rank === "capability_or_security" ? value : d.winner.value),
          source: { rank: d.winner.rank, provenance: { ...d.winner.provenance, source: keptSource(d.winner.provenance.source) } },
          ...(/^(Rule \d|Only )/.test(d.rule) ? { rule: d.rule.slice(0, 600) } : {}),
          losers, execution, ...(applied ? { applied } : {}), notes: notes.slice(0, 10),
        });
        if (d.winner.rank === "capability_or_security") {
          // The editor cannot: the person's ask is the loser, because the editor cannot; recorded as unsupported.
          const capability = (STYLE_CAPABILITY[path] ?? null) as UnsupportedAsk["capability"];
          unsupported.push({ path, capability, reason: "editor_cannot", by: [ASK_SOURCE] });
          properties.push(entry("unsupported", [NOTES.editorCannot], undefined, [{ rank: "project_instruction", provenance: { ...ASK_PROVENANCE, source: keptSource(ASK_PROVENANCE.source) }, value: scrubValue(path, value), lost: "editor_cannot" }]));
          continue;
        }
        if (!askWon(d)) { properties.push(entry("not_applied", [NOTES.ladderLost])); continue; }
        if (decided.settings.lookKept) { properties.push(entry("not_applied", [NOTES.lookChosen])); continue; }
        // personalizeEdl's own rule for the path, at the instruction's rank (`asks`), over this one decision.
        const done = personalizeEdl(out, { decisions: [d], filtered: undefined as never }, { words, keyWords: decided.settings.keyWords ?? "stated", asks: new Set([path]) });
        const change = done.changes.find((c) => c.path === path);
        const skip = done.skipped.find((x) => x.path === path);
        if (!skip) asked.push(d);
        if (change) {
          out = { ...out, style: done.edl.style };
          properties.push(entry("applied", skip ? [skip.reason] : [], { field: change.field, from: scrubEditorValue(change.field, change.from), to: scrubEditorValue(change.field, change.to), changed: true, capability: change.capability }));
        } else if (skip) properties.push(entry("not_applied", [skip.reason]));
        else {
          // The rule ran and changed nothing: the cut already had it.
          const field = m.field ?? path;
          const now = field.includes(",") ? null : field.split(".").reduce<unknown>((o, x) => (o && typeof o === "object" ? (o as Record<string, unknown>)[x] : undefined), out);
          properties.push(entry("applied", [NOTES.alreadySo], { field, from: scrubEditorValue(field, now), to: scrubEditorValue(field, now), changed: false }));
        }
      }
      continue;
    }
    if (a.target === "captions") {
      const path = "captions.shown";
      if (a.scope !== "whole") { notDone(path, a, "scope", NOTES.rangeCaptions); continue; }
      // Rule B: on main a new cut's captions are set by the speech in it (validateEdl), never by the model's answer or a
      // reader of the person's words on the server; only the editor's control changes them. So no ask changes them here.
      if (a.operation !== "keep") { properties.push(prop(path, a, "not_applied", [NOTES.mainCannot])); continue; }
      const was = out.captions ? "on" : "off";
      if (a.operation === "keep") { properties.push(prop(path, a, "applied", [], { applied: { field: "captions", from: was, to: was, changed: false } })); continue; }
      if (a.operation === "remove") {
        out = { ...out, captions: null, captionsOff: true };
        properties.push(prop(path, a, "applied", [], { applied: { field: "captions", from: was, to: "off", changed: was !== "off" } }));
        continue;
      }
      if (!said().length) { properties.push(prop(path, a, "not_applied", [NOTES.noSpeech])); continue; }
      const next: Edl = { ...out, captions: { source: "transcript" } };
      delete next.captionsOff;
      out = next;
      properties.push(prop(path, a, "applied", [], { applied: { field: "captions", from: was, to: "on", changed: was !== "on" } }));
      continue;
    }
    if (a.target === "key_words") {
      const path = "captions.highlight";
      if (a.scope === "element") { notDone(path, a, "scope", NOTES.scope); continue; }
      const notes: string[] = [];
      // A range is checked against the cut's own length: wholly past the end, not done; overlapping the end, held to it.
      let r: { from: number; to: number } | null = null;
      if (a.scope === "range") {
        const total = edlDurationSec(out) * 1000;
        const asked = range(a);
        if (!asked || asked.from >= total) { notDone(path, a, "scope", NOTES.badRange); continue; }
        if (asked.to > total) notes.push(NOTES.clamped);
        r = { from: asked.from, to: Math.min(asked.to, total) };
      }
      const mode = a.operation === "remove" && !r ? "none" as const : "selective" as const;
      // One ladder, obeyed: the cut does what its winner says. Where the winner is not the person's ask (the editor
      // cannot, or a stronger source), the ask is not applied and the record says so.
      const d = keyWordsDecision(pkg, { mode });
      const entry = (execution: PropertyDecision["execution"], applied?: PropertyDecision["applied"]): PropertyDecision => ({
        path, kind: "style", value: { ...(scrubValue(path, { mode }) as object), ...askValue(a) },
        source: { rank: d.winner.rank, provenance: { ...d.winner.provenance, source: keptSource(d.winner.provenance.source) } },
        ...(/^(Rule \d|Only )/.test(d.rule) ? { rule: d.rule.slice(0, 600) } : {}),
        // Filled from the package's own entry by decidedRecord.
        losers: [], execution, ...(applied ? { applied } : {}), notes: notes.slice(0, 10),
      });
      if (!(d.winner.rank === "project_instruction" && d.winner.provenance.source === ASK_PROVENANCE.source)) {
        notes.push(NOTES.ladderLost);
        properties.push(entry(d.winner.rank === "capability_or_security" ? "unsupported" : "not_applied"));
        continue;
      }
      // Rule A: a stored preference of the brand on this path (confirmed, or a rejection) stands unless main's own rule
      // lets the person's words decide this cut (keyWordsRule "stated", as main calls it).
      const prior = pkg?.decisions.find((x) => x.path === path) ?? null;
      // Stored: a preference from the libraries, one from the brand's saved settings (brand_detail, library "brand"), or a rejection.
      const stored = Boolean(prior && (prior.winner.provenance.library === "preferences" || prior.winner.provenance.library === "brand" || decidedByRejection(prior)));
      if (stored && decided.settings.keyWords !== "stated") { notes.push(NOTES.storedStands); properties.push(entry("not_applied")); continue; }
      // Rule B: main's model answer marks words (emphasis) and cannot take the marks off (numbers and names are added
      // whatever it returns), so a reading that asks for fewer marks is not applied.
      if (a.operation === "remove") { notes.push(NOTES.mainCannot); properties.push(entry("not_applied")); continue; }
      const before = out.emphasis ?? [];
      const spoken = said();
      const tokens = spoken.map((c) => c.text.trim());
      const inside = new Set(r ? spoken.filter((c) => c.startMs >= r!.from && c.startMs < r!.to).map((c) => norm(c.text)) : []);
      const outside = new Set(r ? spoken.filter((c) => c.startMs < r!.from || c.startMs >= r!.to).map((c) => norm(c.text)) : []);
      const named = a.words?.length ? checkEmphasis(a.words, tokens) : null;
      // The operations mean what they say. `add`: the cut's marks as they are (what the switch-off path gives: the
      // model's marks through pickEmphasis) plus the named words. `change` ("only these words"): what main computes had
      // the model marked only the named words (pickEmphasis: the named words, and the numbers and names main always
      // adds, which its model cannot take off). A range changes only marks said inside it (and nowhere else); every mark
      // said outside it stays exactly as it was. Without named words the cut keeps the marks it has.
      let next: string[] = before;
      if (a.operation !== "keep" && named) {
        const insideOnly = (w: string) => !r || (inside.has(w) && !outside.has(w));
        const marks = named.filter(insideOnly);
        if (r && marks.length < named.filter((w) => inside.has(w)).length) notes.push(NOTES.outsideToo);
        const union = (xs: string[], ys: string[]) => [...xs, ...ys.filter((y) => !xs.includes(y))];
        if (a.operation === "add") next = union(before, marks);
        else if (!r) next = pickEmphasis(out, words, marks);
        else {
          // Inside the range, only the named words and what main always adds there; outside, untouched.
          const always = pickEmphasis(out, words, []);
          next = union(before.filter((w) => !insideOnly(w) || always.includes(w)), marks);
        }
      }
      if (named && !named.length) notes.push(NOTES.noWordsSaid);
      if (!next.length && a.operation !== "keep") notes.push(NOTES.styleMarks);
      const changed = JSON.stringify(next) !== JSON.stringify(before);
      const executed = { ...out };
      if (next.length) executed.emphasis = next; else delete executed.emphasis;
      out = executed;
      properties.push(entry(next.length || before.length ? "applied" : "not_applied", { field: "emphasis", from: { keyWords: before.length }, to: { keyWords: next.length }, changed, capability: "caption_word_highlight" }));
      continue;
    }
    if (a.target === "graphics") {
      const path = "graphics.amount";
      if (a.scope !== "whole") { notDone(path, a, "scope", NOTES.scope); continue; }
      if (a.operation === "remove" || a.operation === "keep") {
        const n = out.scenes?.length ?? 0;
        if (a.operation === "remove" && n) { const next = { ...out }; delete next.scenes; out = next; }
        properties.push(prop(path, a, "applied", [], { applied: { field: "scenes", from: n, to: a.operation === "remove" ? 0 : n, changed: a.operation === "remove" && n > 0 } }));
        continue;
      }
      notDone(path, a, "no_field", NOTES.graphicsAfter);
      continue;
    }
    const path = `instruction.${a.target}`;
    if (a.scope !== "whole") { notDone(path, a, "scope", NOTES.scope); continue; }
    if (NO_FIELD.includes(a.target)) { notDone(path, a, "no_field", NOTES.noField); continue; }
    if (MODEL_DOES.includes(a.target)) properties.push(prop(path, a, "elsewhere", [NOTES.modelDoes]));
  }
  // Not grounded in the person's typed words: recorded with no source (it is not their instruction), the quote counted.
  for (const a of decided.ungrounded) properties.push({ path: "instruction.not_grounded", kind: "execution", value: { target: a.target, ...askValue(a) }, losers: [], execution: "not_applied", notes: [NOTES.notGrounded] });
  if (decided.dropped) properties.push({ path: "instruction.malformed", kind: "execution", value: { asks: decided.dropped }, losers: [], execution: "not_applied", notes: [NOTES.malformed] });
  return { edl: out, properties, unsupported, ...(asked.length ? { asked } : {}) };
}

/** The package's decisions with each path a grounded look ask decided in place of the package's own (for the plan's re-run). Pure. */
export function decisionsAfterAsks(decisions: readonly StyleDecision[], asked: readonly StyleDecision[]): StyleDecision[] {
  const paths = new Set(asked.map((d) => d.path));
  return [...decisions.filter((d) => !paths.has(d.path)), ...asked];
}

const AFTER_ASKS_NOTE = "Recorded only: the technique plan made again after the answer, over the same retrieval package with the person's look asks on the ladder (no second retrieval, no model call). The guide the model read was made before the answer and is not changed; no technique is executed on a cut whose person typed words.";

/**
 * What the person's look asks did to the technique plan (roadmap 6f, choice b): the plan made before the answer, and the
 * same pure step re-run after it over the SAME package with the asks' decisions (decisionsAfterAsks). Counts only: how
 * many planned items lost a path to the asks, and how many would no longer be planned. Null where there is no plan or no
 * ask decided a look value. Pure.
 */
export function afterAsksEntry(before: { items: readonly { unit: { id: string }; lostPaths: number }[] } | null, after: { items: readonly { unit: { id: string }; lostPaths: number }[] } | null, asked: number): PropertyDecision | null {
  if (!before || !asked) return null;
  const now = new Map((after?.items ?? []).map((i) => [i.unit.id, i.lostPaths]));
  const lostMore = before.items.filter((i) => now.has(i.unit.id) && now.get(i.unit.id)! > i.lostPaths).length;
  const dropped = before.items.filter((i) => !now.has(i.unit.id)).length;
  return { path: "plan.after_asks", kind: "execution", value: { asks: asked, planned: before.items.length, lostPaths: lostMore, notPlanned: dropped, replanned: after ? after.items.length : 0 }, losers: [], execution: "not_applied", notes: [AFTER_ASKS_NOTE] };
}

// ---------------------------------------------------------------------------
// The record of a cut made by the decision step
// ---------------------------------------------------------------------------

const CLASSIFIED_NOTE: Record<Exclude<Reader, "unknown">, string> = {
  person: "Chosen by the person for this cut.",
  decision_step: "Decided by the decision step: the person's typed words as the editing model read them, else the footage measured, else the plain default; never the business type.",
  model_genre: "Taken from the editing model's genre, its reading of the footage: nothing the person said or the measured speech decided it.",
  pick_style: "Today's reader decided it: the editing model's answer did not say what the person's words ask.",
};
const GENRE_DROPPED = "The editing model's genre named another style than the one decided, so its house-style rules were not applied.";
const GENRE_KEPT = "The editing model's genre agrees with the decided style or names a shape only; its house-style rules were applied.";
const READER_OVERRIDDEN = "What the separate readers said is kept in otherClassifications; the decision step did not act on what disagrees.";

/**
 * A property the person's words decided, where the package also spoke to its path: the package's winner and losers
 * (as record.ts wrote them) become its losers, each lost to the stronger rank, or to the order at the same rank.
 */
function withPackageLosers(p: PropertyDecision, before: PropertyDecision | undefined): PropertyDecision {
  if (!before || p.kind !== "style" || !p.source) return p;
  const w = rankIndex(p.source.rank);
  const lost = (r: ConflictRank) => (rankIndex(r) === w ? "same_rank_order" as const : rankIndex(r) > w ? "lower_rank" as const : "unknown" as const);
  // Only what said something else lost; a source that agreed with the person is not a loser (conflicts.ts does the same).
  // Key words compare by their mode (the record keeps how many words, never the words); every other path by its value.
  const mode = (v: unknown) => (v && typeof v === "object" ? (v as { mode?: unknown }).mode : undefined);
  const differs = (v: unknown) => (p.path === "captions.highlight" ? mode(v) !== mode(p.value) : JSON.stringify(v) !== JSON.stringify(p.value));
  const losers = [...p.losers, ...(before.source && differs(before.value) ? [{ rank: before.source.rank, provenance: before.source.provenance, value: before.value, lost: lost(before.source.rank) }] : []), ...before.losers.filter((l) => differs(l.value)).map((l) => ({ ...l, lost: lost(l.rank) }))];
  return { ...p, losers: losers.slice(0, 50), notes: [...p.notes, ...before.notes].slice(0, 10) };
}

/** Where a moved input (the lessons, the playbook) went, for the record: its length as given, and that it was shortened in the block. */
export type MovedInputs = { lessons?: number; playbook?: number };
const MOVED_NOTE = "Sent inside the knowledge block, shortened: retrieval quotes at most 600 characters, the block's data line sends 130, or up to 420 where it has room.";
const LENGTH_PROVENANCE: Provenance = { library: "request", source: "the person's own words for this video", evidence: "inferred", confidence: "medium" };

/**
 * The record of a cut the decision step decided: today's record of the package and of what personalisation did
 * (record.ts decisionRecordFrom), with the step's classification, direction and executions in place of the separate
 * readers', the editor rules that applied to the finished cut with their checks (`editorRules`, ./editorRules.ts) and
 * the cut's cost (`cost`, lib/studioClips/evals/cutCost.ts decisionCostFrom) and, with staged knowledge released, the
 * technique plan (`plan`, ./plan.ts planAfterCut). Through the schema and the size limit of
 * record.ts; null where it cannot be made. Never throws.
 */
export function decidedRecord(decided: Decided, a: { brief: BriefParts | null; pkg: EditingContextPackage | null; personalized: { changes: PersonalizeChange[]; skipped: PersonalizeSkip[] } | null; lookKept?: boolean; footageClips: number; brandRead?: boolean; executed: Executed; moved?: MovedInputs; editorRules?: EditorRuleRecord[] | null; plan?: PlanRecord | null; request?: RequestRecord | null } & Pick<DecisionRecordArgs, "block" | "knowledgeNotRead" | "cost">): CutDecision | null {
  try {
    const base = decisionRecordFrom({ brief: a.brief, pkg: a.pkg, ...(a.block ? { block: a.block } : {}), ...(a.knowledgeNotRead ? { knowledgeNotRead: a.knowledgeNotRead } : {}), personalized: a.personalized, lookKept: a.lookKept, style: { id: decided.style.id, basis: decided.style.basis }, genre: decided.genre.value, footageClips: a.footageClips, ...(a.brandRead !== undefined ? { brandRead: a.brandRead } : {}), ...(a.cost ? { cost: a.cost } : {}) });
    if (!base) return null;
    const classification: Classification = { scheme: "edit_style", value: decided.style.id, by: decided.style.by, basis: decided.style.basis };
    const others = decided.readers.filter((r) => !(r.scheme === classification.scheme && r.value === classification.value && r.by === classification.by));
    const executedPaths = new Set(a.executed.properties.map((p) => p.path));
    const notes = [CLASSIFIED_NOTE[decided.style.by], ...(others.some((o) => o.scheme === "edit_style" && o.value !== classification.value) ? [READER_OVERRIDDEN] : [])];
    // What today's style reader would have set, against what the step set.
    const today = decided.readers.find((r) => r.by === "pick_style")?.value ?? null;
    const moved = (path: string, chars: number | undefined): PropertyDecision[] => (chars ? [{ path, kind: "execution", value: { chars, shortened: true }, losers: [], execution: "guidance", notes: [MOVED_NOTE] }] : []);
    const properties: PropertyDecision[] = [
      { path: "classification.edit_style", kind: "execution", value: decided.style.id, losers: [], execution: "applied", applied: { field: "editStyle", from: today, to: decided.style.id, changed: today !== decided.style.id }, notes },
      ...(decided.genre.value ? [{ path: "classification.house_genre", kind: "execution" as const, value: decided.genre.value, losers: [], execution: decided.genre.kept ? "applied" as const : "not_applied" as const, notes: [decided.genre.kept ? GENRE_KEPT : GENRE_DROPPED] }] : []),
      // The package's own decision on a path the person's words decided is replaced by the one that includes it as a loser.
      ...base.properties.filter((p) => !executedPaths.has(p.path)),
      ...a.executed.properties.map((p) => withPackageLosers(p, base.properties.find((b) => b.path === p.path && b.kind === "style"))),
      ...(decided.settings.lengthSec ? [{ path: "length.asked", kind: "execution" as const, value: decided.settings.lengthSec, source: { rank: "project_instruction" as const, provenance: LENGTH_PROVENANCE }, losers: [], execution: "guidance" as const, notes: [] }] : []),
      ...moved("input.lessons", a.moved?.lessons),
      ...moved("input.playbook", a.moved?.playbook),
    ];
    const body: CutDecision = {
      ...base,
      // On a filled request (`request` given), an input the budget left out says so, not "absent" (record.ts
      // withLeftOut). Not on any other record, whose inputs stay as they were.
      inputs: a.request ? withLeftOut(base.inputs, a.pkg) : base.inputs,
      madeBy: "decision_step",
      classification,
      otherClassifications: others.slice(0, 5),
      direction: decided.direction,
      properties: properties.slice(0, LIMITS.properties),
      unsupported: [...base.unsupported, ...a.executed.unsupported].slice(0, LIMITS.unsupported),
      // The editor rules that applied to the finished cut (./editorRules.ts editorRulesFor), where the package held any.
      ...(a.editorRules ? { editorRules: a.editorRules.slice(0, LIMITS.editorRules) } : {}),
      // The retrieval request's filled fields and their sources (lib/editingKnowledge/cut.ts filledInputs), where any was filled.
      ...(a.request ? { request: a.request } : {}),
    };
    // The technique plan (./plan.ts), where both switches made one. A plan the schema refuses never costs the cut its
    // record: the record is then the one without it.
    return (a.plan ? parsedRecord({ ...body, plan: a.plan }) : null) ?? parsedRecord(body);
  } catch {
    return null;
  }
}
