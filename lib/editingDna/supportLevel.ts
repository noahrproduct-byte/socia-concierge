// How far SOCIA's editor carries out one part of a brand's editing style, said to the customer at one of four
// levels (Noah, 2026-12-05: "SOCIA's knowledge system must not be limited by the current capabilities of its video
// editor. Allow customers to confirm discovered preferences even when the current editing engine cannot execute
// them. Clearly distinguish: Supported and directly applied. Partially supported. Used as creative guidance.
// Learned and saved, but not yet supported by the editor. Do not falsely imply that confirming an unsupported
// preference will change the resulting video."). Pure.
//
// Nothing here decides anything. The level is read from the support mark (./support.ts), which is read from the
// rules that set a cut (lib/editingKnowledge/personalize.ts), the resolver's list of what the editor cannot do
// (lib/editingKnowledge/conflicts.ts blockedPath) and the capability map. What each level claims is what a cut is
// really given (lib/editingKnowledge/retrieve.ts, contextBlock.ts, personalize.ts), held by
// supabase/tests/editingDnaSupportLevels.test.ts on a real cut's knowledge:
//   applied   the mark is set_by_rule and the rule uses the whole path: a rule sets the editor's field from it
//             (as far as the value is one of the editor's own choices, and not on a cut whose look the person chose).
//   partly    the mark is set_by_rule and the rule uses part of the path (RULE_SETS_ONLY, INSIDE_SUPPORTED_PART), or
//             reads it only together with another path (the text outline, read with the text background).
//   guidance  the mark is editor_only or not_recorded: no rule sets it, and on a cut it applies to the preference is
//             a line of the knowledge the editing model is given (retrieve.ts puts every preference that applies in
//             personal_dna; contextBlock.ts writes each as a line). Words are given; nothing is set.
//   saved     the mark is unsupported: the editor does not have the operation. On a cut nothing wins for the path
//             (the decision's winner is the editor's capability, with no value), no rule sets it, and in the block
//             the editing model reads, the preference's own line names the path as one the editor cannot do and does
//             not give its value (contextBlock.ts cannotText). So nothing on a cut acts on the value: it is kept,
//             and it does not change a video today. (A REJECTION at such a path is told to the model as "Avoid",
//             with its value: it is told to stay away from something the editor cannot do anyway, which changes
//             no video either, and that is all its sentence says.) At the nine places that hold what a look saw
//             (lib/editingKnowledge/style.ts SEEN_LEAVES) there is less still: what a preference says there is
//             taken out before a cut's knowledge is put together (retrieve.ts, conflicts.ts withoutSeen), wanted
//             or rejected, so the path has no decision, no line and no "Avoid". (One of the nine, the captions
//             as seen, is at "partly" instead where a part of a stated value would be carried into the caption
//             box, slot or key words: lib/editingKnowledge/conflicts.ts carriedFrom.) Also saved: a preference for some of
//             the ten fixed content formats or some platforms (not a rejection), which no cut reads today, because no
//             cut names a fixed format or a platform (retrieve.ts leaves it out; lib/studioClips/server.ts names neither).
// A preference for one of the brand's own kinds of video (slice "kinds", lib/editingKnowledge/kindScope.ts) has a
// level of its own, from what retrieval does with a kind-scoped preference (retrieve.ts, inventory D66: used only on a
// cut whose request names that exact kind, and otherwise left out with nothing added, no "avoid" for a rejection
// either), and from whether any cut names a kind at all (`cutsNameKinds`, lib/editingKnowledge/kindsFlag.ts; handed in,
// never guessed):
//   kind_unread  no cut of this brand names a kind (the setting off; or, for a row not made on My editing style,
//                the profile not confirmed yet): saved, for every holder, a "no" included, with SAYS.savedKind.
//   kind_read    cuts made from a brief can name one (the chooser, lib/editingDna/cutKinds.ts: the setting on and the
//                brand's confirmed profile governing): the level the same preference has for the whole brand, said
//                with KIND_READ after it, except: the video's length is guidance at most (the length is aimed at only
//                on a post SOCIA suggests, lib/editingKnowledge/lengthAim.ts, and that names no kind); anything at a
//                place that holds what was seen is saved (what was seen is taken out before a cut's knowledge is put
//                together, and a kind's answer about the captions as seen is never carried: conflicts.ts carriedFrom).
//   kind_never   a kind entry that is not well formed (only a database write by hand can make one): retrieval uses it
//                on no cut, so saved, with SAYS.savedScoped.
// Who holds a value changes its level as it changes its mark (./support.ts supportFor): a rule sets a cut only from
// what the customer stated or confirmed, so something SOCIA observed or inferred, or a rejection, is never applied
// or partly applied. A finding is given the level it would have if the customer said it is their style.
//
// A value that speaks to several paths has a level for each path. Its overall level is the weakest of them
// (applied, then partly, then guidance, then saved), because a label that holds for one part and not another would
// claim more than is true of the whole; where the parts differ, the overall sentence says so and each part keeps its
// own sentence.
//
// Staging is not decided here and is never contradicted: a preference made on My Editing Style is read by no cut
// until the profile is confirmed, and a finding is read by none until it is answered. The sentences say what
// happens "when SOCIA makes a new cut this applies to"; the screen puts the staging line in front of them
// (./words.ts NOT_USED_YET), and a finding's sentence is an "if".

import { SEEN_IN_EDITOR_TERMS, seenInEditorTerms } from "@/lib/editingKnowledge/conflicts";
import { LENGTH_PATH } from "@/lib/editingKnowledge/personalize";
import { SEEN_LEAVES, type StyleSpec } from "@/lib/editingKnowledge/style";
import { supportFor, type Aside, type Holder, type SupportMark } from "./support";
import { leafName } from "./words";

export const LEVELS = ["applied", "partly", "guidance", "saved"] as const;
export type Level = (typeof LEVELS)[number];

/** The customer-facing name of each level, in Noah's words. */
export const LEVEL_LABELS: Record<Level, string> = {
  applied: "Supported and directly applied",
  partly: "Partially supported",
  guidance: "Used as creative guidance",
  saved: "Learned and saved, but not yet supported by the editor",
};

/** One path of a value at its level: what SOCIA does with it, in one sentence after the label. */
export type PathLevel = { path: string; level: Level; label: string; says: string };
/** A whole value: its weakest level, and whether its parts differ. */
export type OverallLevel = { level: Level; label: string; says: string; mixed: boolean; parts: PathLevel[] };

/** The level of a support mark. Pure. */
export function levelOfMark(mark: Pick<SupportMark, "level" | "rule">): Level {
  if (mark.level === "set_by_rule") return mark.rule?.kind === "whole" ? "applied" : "partly";
  if (mark.level === "unsupported") return "saved";
  return "guidance";
}

/** The weakest of some levels; "saved" for none (nothing claimed). Pure. */
export const weakest = (levels: readonly Level[]): Level => (levels.length ? LEVELS[Math.max(...levels.map((l) => LEVELS.indexOf(l)))] : "saved");

const WHEN = "When SOCIA makes a new cut this applies to";
const PROJECT = " This is for one project, so it applies to that project's videos only.";
export const SAYS = {
  applied: `SOCIA's editor has a setting for this. ${WHEN}, a rule sets that setting from it as far as the editor's own choices allow, depending on the value and on the cut.`,
  partly: (part: string) => `SOCIA's editor does part of this. ${WHEN}, a rule sets only this part: ${part}. The rest is given to the editing model as guidance and sets nothing.`,
  /**
   * The same for what was SEEN in the brand's videos. `part`: what a rule would set from this value (or, with no
   * value, what it can set at all). `asideNames`: the settings it names that the brand's editing style already
   * says something about (in the same preference, another one, or a newer answer about what was seen), so what
   * was seen is not used for them. Anything else in it is given to nobody.
   */
  partlySeen: (part: string, asideNames: readonly string[] = []) => `SOCIA's editor does part of this. ${WHEN}, a rule sets only this part, depending on the cut: ${part}.${asideNames.length ? ` This brand's editing style already says something about ${listed(asideNames)}, so what was seen is not used for ${asideNames.length > 1 ? "those" : "that"}.` : ""} Nothing is set while this brand has caption settings or style sheet notes saved for its videos. Anything else in it is kept and does not change your videos today.`,
  /** Where every setting the value names is one the brand's editing style already says something about: nothing would be set. */
  savedAside: "This brand's editing style already says something about each setting SOCIA's editor could set from this, so what was seen is not used for them and this does not change your videos today. It is kept in your editing style.",
  /**
   * Where the brand's saved video settings stop the carry (existingStyle.ts savedOnCaptions): a caption setting, or
   * any note on the approved style sheet. A note may be about anything, so this says what is saved and does not
   * say the note is about captions. They stand whole, and nothing would be set.
   */
  savedByStyle: "This brand has caption settings or style sheet notes saved for its videos, and those come first, so SOCIA's editor sets nothing from this and it does not change your videos today. It is kept in your editing style.",
  with: (other: string) => `SOCIA's editor uses this only together with the ${other}: a rule reads the two at once, and this sets nothing by itself. It is also given to the editing model as guidance.`,
  guidance: `${WHEN}, it is given to the editing model as guidance for the edit. It does not set anything in SOCIA's editor.`,
  rejected: `${WHEN}, the editing model is told to avoid this. It does not set anything in SOCIA's editor.`,
  noted: `This is SOCIA's own note, not confirmed by you. ${WHEN}, it can be given to the editing model as a hint. It does not set anything in SOCIA's editor.`,
  saved: "SOCIA's editor cannot do this yet, so it does not change your videos today. It is kept in your editing style for when the editor can.",
  savedRejected: "SOCIA's editor cannot do this, so saying no to it does not change your videos today. It is kept in your editing style.",
  savedNoted: "This is SOCIA's own note, not confirmed by you. SOCIA's editor cannot do this yet, so it does not change your videos today.",
  savedScoped: "No cut reads this today, so it does not change your videos. It is kept in your editing style.",
  /** For one of the brand's own kinds of video: no cut names a kind, and retrieval leaves it out whole, a "no" included. */
  savedKind: "No cut names a kind of video today, so no cut reads this and it does not change your videos. It is kept in your editing style.",
  /** What was seen, for one kind of video, while cuts can name a kind (scope "kind_read"): nothing of it reaches a cut. */
  savedKindSeen: "What was seen is not used for one kind of video: SOCIA's editor sets nothing from it and the editing model is not given it, so this does not change your videos today. It is kept in your editing style.",
} as const;
/** Said after the level's own sentence of a preference for one kind of video, while cuts made from a brief can name a kind (scope "kind_read"). */
export const KIND_READ = " This is for one kind of video: a cut reads it only when this kind is chosen under Kind of video in Make a video your way, which the owner and Admins can do. Any other video, and a post SOCIA suggests, does not read it.";

/**
 * How a preference is limited, as far as its level goes: `false` for the whole brand; `true` for some content formats
 * or platforms (no cut names one today); or one of the brand's own kinds of video (see the header).
 */
export type LevelScope = boolean | "kind_unread" | "kind_read" | "kind_never";

const listed = (xs: readonly string[]): string => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
/** What a rule would set from one carried part, in words (the three places of conflicts.ts SEEN_IN_EDITOR_TERMS). */
function carriedWords(leaf: string, v: unknown): string {
  const o = (v ?? {}) as Record<string, unknown>;
  if (leaf === "captions.background") return o.kind === "none" ? "captions without a box" : "captions on a box";
  if (leaf === "captions.placement") return o.slot === "middle" ? "captions in the middle" : `captions at the ${String(o.slot)}`;
  return o.mode === "none" ? "no key words highlighted" : typeof o.color === "string" ? "key words highlighted in the highlight colour listed here" : "key words highlighted";
}
/** How a setting is named where what was seen is not used for it. */
const HELD_NAMES: Record<string, string> = { "captions.background": "the caption box", "captions.placement": "where captions sit", "captions.highlight": "how key words are highlighted" };

/**
 * The level of one path as one holder holds it. `scoped`: the preference is for some kinds of video or some
 * platforms only (no cut reads it today, except a rejection, which the model is told to avoid). Pure.
 * `value`: the whole style the path is part of, where it is known. `aside`: the settings a cut would not carry it
 * into, each with why, where they are known (the cut's own rule: conflicts.ts carriedFrom). Both matter only at a
 * place whose parts are carried into the editor's settings (conflicts.ts SEEN_IN_EDITOR_TERMS): the level and the
 * sentence are then about what would really be set.
 */
export function pathLevel(path: string, holder: Exclude<Holder, "pattern">, scoped: LevelScope = false, value?: StyleSpec | null, aside?: Aside): PathLevel {
  if (scoped === "kind_unread" || scoped === "kind_never") return { path, level: "saved", label: LEVEL_LABELS.saved, says: scoped === "kind_unread" ? SAYS.savedKind : SAYS.savedScoped };
  if (scoped === "kind_read") {
    if (Object.hasOwn(SEEN_LEAVES, path)) return { path, level: "saved", label: LEVEL_LABELS.saved, says: SAYS.savedKindSeen };
    const whole = pathLevel(path, holder, false, value, aside);
    // The length is aimed at only on a post SOCIA suggests, which names no kind: on a kind's own cut it is a line of guidance.
    const length = path === LENGTH_PATH && (whole.level === "applied" || whole.level === "partly");
    const [level, says] = length ? (["guidance", `${SAYS.guidance}${holder === "this_project_only" ? PROJECT : ""}`] as const) : [whole.level, whole.says];
    return { path, level, label: LEVEL_LABELS[level], says: level === "saved" ? says : `${says}${KIND_READ}` };
  }
  const mark = supportFor(path, holder, value, aside);
  const level: Level = scoped && holder !== "rejected" ? "saved" : levelOfMark(mark);
  const whose = holder === "this_project_only" && level !== "saved" ? PROJECT : "";
  const says = scoped && holder !== "rejected" ? SAYS.savedScoped
    : holder === "rejected" ? (level === "saved" ? SAYS.savedRejected : SAYS.rejected)
    : holder === "observed" || holder === "inferred" ? (level === "saved" ? SAYS.savedNoted : SAYS.noted)
    : level === "applied" ? SAYS.applied
    : level === "partly" ? (mark.rule?.kind === "with" ? SAYS.with(leafName(mark.rule.path)) : Object.hasOwn(SEEN_IN_EDITOR_TERMS, path) ? seenPartly(path, value, aside, mark) : SAYS.partly(mark.rule?.kind === "part" ? mark.rule.part : ""))
    : level === "saved" ? (holder === "stated" ? allAside(path, value, aside) ?? SAYS.saved : SAYS.saved)
    : SAYS.guidance;
  return { path, level, label: LEVEL_LABELS[level], says: `${says}${whose}` };
}

/** The carried parts of a value at a seen place: [leaf, value] for each part the look's word names an editor choice for. */
const carriedOf = (path: string, value: StyleSpec | null | undefined): [string, unknown][] =>
  (value == null ? [] : Object.entries(seenInEditorTerms(value)).filter(([leaf]) => SEEN_IN_EDITOR_TERMS[path]?.leaves.includes(leaf)));
const isAside = (aside: Aside | undefined, leaf: string): boolean => Boolean(aside) && Object.hasOwn(aside!, leaf);
/**
 * Where the value names at least one setting and a cut would carry it into none of them: the sentence that says
 * why. The brand's saved video settings where they are the reason for all of it; otherwise what else speaks to them.
 */
const allAside = (path: string, value: StyleSpec | null | undefined, aside: Aside | undefined): string | null => {
  const c = Object.hasOwn(SEEN_IN_EDITOR_TERMS, path) ? carriedOf(path, value) : [];
  if (!c.length || !c.every(([leaf]) => isAside(aside, leaf))) return null;
  return c.every(([leaf]) => aside![leaf] === "saved_style") ? SAYS.savedByStyle : SAYS.savedAside;
};
/** The "partly" sentence of a seen place: with a value, exactly what a rule would set from it; without, what it can set at all. */
function seenPartly(path: string, value: StyleSpec | null | undefined, aside: Aside | undefined, mark: SupportMark): string {
  if (value == null) return SAYS.partlySeen(mark.rule?.kind === "part" ? mark.rule.part : "");
  const c = carriedOf(path, value);
  return SAYS.partlySeen(listed(c.filter(([leaf]) => !isAside(aside, leaf)).map(([leaf, v]) => carriedWords(leaf, v))), c.filter(([leaf]) => isAside(aside, leaf)).map(([leaf]) => HELD_NAMES[leaf] ?? leaf));
}

/** The overall level of a value from its paths' levels: the weakest, said as such where the parts differ. Pure. */
export function overallLevel(parts: PathLevel[]): OverallLevel | null {
  if (!parts.length) return null;
  const level = weakest(parts.map((p) => p.level));
  const mixed = new Set(parts.map((p) => p.level)).size > 1;
  const says = mixed ? "Its parts are not all handled the same way. This is the least SOCIA does with any of them; each part says what SOCIA does with it." : parts[0].says;
  return { level, label: LEVEL_LABELS[level], says, mixed, parts };
}

/**
 * A finding: the level it would have if the customer said it is their style (a stated preference at its path),
 * said as an "if", with what is said once the answer is saved. A finding reaches no cut until then, and the answer
 * reaches none until the editing style is confirmed (`confirmed`: whether it is, so the "if" does not ask for a
 * confirmation that was already given). Pure.
 */
export type FindingLevel = PathLevel & {
  /** Said after "That is my style" is saved, for a profile that is (true) or is not (false) confirmed. */
  onConfirm: { confirmed: string; notConfirmed: string };
};
export function findingLevel(path: string, confirmed = false, value?: StyleSpec | null, aside?: Aside, scope: LevelScope = false): FindingLevel {
  const stated = pathLevel(path, "stated", scope, value, aside);
  // For one kind of video (a kind's own finding) the "if" and what is said once saved name it.
  const kind = typeof scope === "string";
  const ifYes = kind ? "If you say this is your style for this kind of video" : "If you say this is your style";
  // "SOCIA's" keeps its capital after the lead; any other first word does not.
  const after = stated.says.startsWith("SOCIA") ? stated.says : stated.says.charAt(0).toLowerCase() + stated.says.slice(1);
  // An answer is made on My Editing Style, so no cut reads it before the editing style is confirmed (./staging.ts).
  // On a profile that is confirmed the answer is used from the next new cut, so nothing is said about confirming.
  // At level "saved" nothing changes on a cut before or after the editing style is confirmed, so the "if" does not
  // wait for a confirmation either.
  return { ...stated, says: `${confirmed || stated.level === "saved" ? `${ifYes}:` : `${ifYes}, once your editing style is confirmed:`} ${after}`, onConfirm: savedLevelWords(stated.level, kind ? "Saved as your style for this kind of video. It is in your preferences now." : "Saved as your style. It is in your preferences now.", !kind && Object.hasOwn(SEEN_IN_EDITOR_TERMS, path), stated.says) };
}

/**
 * What is said once a preference made on My Editing Style at this level is saved (`lead` says what was saved), for a
 * profile that is confirmed and one that is not: nothing made there is read by a cut before it is confirmed. At
 * level "saved" the two are the same, and say it does not change a video today. Pure.
 */
export function savedLevelWords(level: Level, lead: string, seen = false, savedSays: string = SAYS.saved): { confirmed: string; notConfirmed: string } {
  // `savedSays`: why it changes nothing, where the caller has a more exact sentence than "the editor cannot do this yet".
  if (level === "saved") return { confirmed: `${lead} ${savedSays}`, notConfirmed: `${lead} ${savedSays}` };
  // For what was SEEN in the brand's videos, the part no rule sets is given to nobody: it is kept.
  const does = seen && level === "partly" ? "a rule sets part of it in SOCIA's editor, depending on the cut, and anything else in it is kept and changes nothing" : DOES[level];
  return { confirmed: `${lead} From the next new cut on, ${does}.`, notConfirmed: `${lead} Once you confirm your editing style, ${does}.` };
}
/** What a confirmed answer does on a cut, at each level a cut acts on, after "From the next new cut on, ". */
const DOES: Record<Exclude<Level, "saved">, string> = {
  applied: "a rule sets it in SOCIA's editor as far as the editor's own choices allow",
  partly: "a rule sets part of it in SOCIA's editor, and the rest is guidance for the editing model",
  guidance: "it is given to the editing model as guidance and sets nothing in SOCIA's editor",
};
