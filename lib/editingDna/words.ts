// Words for what the profile view holds as codes (./profileView.ts): why the
// sample took a video, how sure a pattern is, a pattern's short name, and a
// stored style value. Pure, and safe to import in the browser: it imports
// types, two label lists and one pure helper, nothing that reads a database.
//
// Nothing here judges or adds. A value is said as it is stored. Where there is
// no plain word for a field, the field's own name is shown in words (camel
// case split), never left out and never guessed at.

import { hasKindScope } from "@/lib/editingKnowledge/kindScope";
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

/**
 * The same label for a finding from what a look saw. Such a finding can be answered only where at least three in
 * five of the videos agree on all of it, so its lowest word never means "the videos do not agree": it means fewer
 * than five videos tell every part (./seenFindings.ts SEEN_CONFIDENCE), and says that.
 */
export const SEEN_CONFIDENCE_WORDS: Record<PatternConfidence, string> = { high: "Consistent", medium: "Fairly consistent", low: "Few videos" };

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
 * What a kind of video differs in from the brand as a whole, by the findings' own names ("cuts a minute,
 * loudness"), never by where a value is kept inside SOCIA.
 */
export const differsWords = (paths: string[]): string => paths.map((p) => (PATTERN_NAMES[p] ?? split(p.split(".").pop() ?? p)).toLowerCase()).join(", ");

/**
 * Said under a finding about how the picture measures when the brand also holds a preference that speaks about the
 * same thing another way (a look in words, an adjustment): lib/editingKnowledge/style.ts MEASURED_LEAVES. No rule
 * can compare a measured range with one of those, so SOCIA does not, and says so instead of keeping both silently.
 * `answered`: the person has already said the finding is their style, so nothing is said about what saying so does.
 */
export function besideWords(names: string[], answered = false, how: "answer" | "add" | "kept" = "answer", blockedYes = false): string {
  // Under a finding the person cannot say yes to (./ownBlocksWords says why), nothing is said about what saying yes would do.
  if (!names.length || (how === "answer" && blockedYes && !answered)) return "";
  const quoted = names.map((n) => `"${n}"`);
  const list = quoted.length === 1 ? quoted[0] : `${quoted.slice(0, -1).join(", ")} and ${quoted[quoted.length - 1]}`;
  const one = names.length === 1;
  // A finding's range was measured; one typed into the form, or held on a row whoever made it, is called what it is.
  const range = how === "answer" ? "a measured range" : "a range of numbers";
  const said = `This brand also has ${one ? "a preference that says" : "preferences that say"} this in other words: ${list}. SOCIA cannot compare ${range} with ${one ? "it" : "them"}, so it does not check whether they agree.`;
  const all = one ? "both" : "all";
  if (how === "add") return `${said} If you add this, ${all} are kept as they are.`;
  if (how === "kept" || answered) return `${said} ${all.charAt(0).toUpperCase() + all.slice(1)} are kept as they are.`;
  return `${said} If you say this is your style, ${all} are kept as they are.`;
}
export const patternName = (p: { path: string; what: string }): string => PATTERN_NAMES[p.path] ?? sentenceCase(p.what);

const SECTION_WORDS: Record<string, string> = {
  typography: "Text", captions: "Captions", pacing: "Pace", transitions: "Transitions", animation: "Motion", audio: "Sound", color: "Colour",
  composition: "Framing", hook: "Opening", storytelling: "Structure", cta: "Call to action", branding: "Branding",
};
/** A place whose section's name would misname it: editing techniques are kept beside the framing and are not framing. */
const SECTION_BY_PATH: Record<string, string> = { "composition.treatmentSeen": "Editing techniques", "hooks.found": "Opening" };
const LEAF_WORDS: Record<string, string> = {
  ...Object.fromEntries(Object.entries(PATTERN_NAMES).map(([k, v]) => [k, v.toLowerCase()])),
  "typography.font": "font", "typography.background": "text background", "typography.outline": "text outline", "typography.shadow": "text shadow",
  "captions.style": "caption style", "captions.placement": "caption position", "captions.highlight": "key word highlight", "captions.background": "caption background",
  "pacing.rhythm": "rhythm", "audio.musicVolume": "music level", "transitions.preferred": "transitions used", "transitions.frequency": "how often transitions are used",
  // What a look at the brand's own videos saw (lib/editingKnowledge/style.ts SEEN_LEAVES).
  // Each reads after its section's name on a preference's row: "Captions: as seen in this brand's videos".
  "captions.seen": "as seen in this brand's videos", "typography.headlineSeen": "headlines, as seen in this brand's videos", "typography.supportingSeen": "supporting text, as seen in this brand's videos",
  "typography.labelSeen": "labels, as seen in this brand's videos", "typography.callToActionSeen": "calls to action, as seen in this brand's videos", "typography.endCardSeen": "end cards, as seen in this brand's videos",
  "composition.seen": "as seen in this brand's videos", "composition.treatmentSeen": "as seen in this brand's videos", "color.seen": "as seen in this brand's videos",
  // What was heard in them and how they are told (lib/editingKnowledge/style.ts TOLD_LEAVES): "Sound: speech, as counted from this brand's transcripts".
  "audio.heard": "speech, as counted from this brand's transcripts", "hooks.found": "as found in this brand's videos",
  "storytelling.found": "as read from this brand's transcripts", "cta.found": "said or shown, as found in this brand's videos",
};
/**
 * How a kept value of what was seen is said in words on a preference's row, part by part: "weight: bold, colour:
 * #FFFFFF, position: lower middle". Each part's name and each value's words are the ones the finding's own row uses
 * (./textPatterns.ts TEXT_PROPERTIES, ./visualPatterns.ts): they are written out again here because this file is
 * read in the browser and those are not, and a test holds the two to the same words for every part and value.
 */
const SEEN_TEXT_PARTS: Record<string, string> = {
  category: "kind of typeface", width: "width of the typeface", name: "typeface", weight: "weight", size: "size", letterCase: "letter case", color: "colour", align: "alignment",
  position: "position", lineSpacing: "line spacing", shadow: "shadow", outline: "outline", outlineColor: "outline's colour", background: "background",
  backgroundColor: "background's colour", highlight: "what makes key words stand out", highlightColor: "highlight's colour", grouping: "amount of text on screen at once",
};
const SEEN_PICTURE_PARTS: Record<string, string> = {
  framing: "framing", subject: "what the frame is mainly of", angle: "camera's angle", subjectPlace: "where the subject sits", people: "how many people can be seen",
  layout: "layout", background: "what is behind the subject", effect: "an effect over the picture", graphics: "graphics seen",
  temperature: "colour temperature", saturation: "strength of colour", contrast: "contrast", brightness: "brightness", grade: "colour grade", mainColor: "main colour",
};
/** A value's words where the look's own word does not read well, by the part it is a value of. */
const SEEN_VALUE_WORDS: Record<string, Record<string, string>> = {
  category: { sans: "sans serif", slab: "slab serif", mono: "monospaced", script: "a script", display: "a display face" },
  letterCase: { upper: "upper case", lower: "lower case", mixed: "mixed case" },
  align: { center: "centre" },
  shadow: { none: "absent" },
  outline: { none: "absent" },
  // The text's background and what is behind the subject share a name and no value.
  background: { none: "absent", box: "a box", pill: "a pill", band: "a band", per_line: "a box behind each line", as_filmed: "the place as filmed", solid_color: "a solid colour", gradient: "a gradient" },
  highlight: { none: "nothing", color: "a colour", background: "a background", weight: "a heavier weight", size: "a larger size" },
  grouping: { one_word: "one word", two_or_three_words: "two or three words", one_line: "one line", two_lines: "two lines", more: "more than two lines" },
  subject: { person_to_camera: "a person to camera", person_not_to_camera: "a person not to camera", hands_or_process: "hands or a process", product_or_object: "a product or object", food_or_drink: "food or drink", place: "a place", screen_or_graphic: "a screen or graphic", text_only: "text only" },
  subjectPlace: { center: "the centre", left: "the left", right: "the right", upper: "the top", lower: "the bottom" },
  people: { none: "no one" },
  layout: { picture_in_picture: "picture in picture" },
  effect: { strong_filter: "a strong filter", vignette: "a vignette", glow: "a glow" },
  graphics: { stickers_or_emoji: "a sticker or emoji", arrows_or_shapes: "an arrow or shape", progress_bar: "a progress bar", logo_or_watermark: "a logo or watermark", interface_screenshot: "an interface screenshot", illustration: "an illustration" },
  grade: { none_apparent: "none apparent", warm_film: "a warm film look", cool_teal: "a cool teal look", black_and_white: "black and white", high_contrast: "a high contrast look", pastel: "a pastel look", other: "another look" },
};
const SEEN_TEXT_PATHS: readonly string[] = ["captions.seen", "typography.headlineSeen", "typography.supportingSeen", "typography.labelSeen", "typography.callToActionSeen", "typography.endCardSeen"];
const SEEN_PATHS: ReadonlySet<string> = new Set([...SEEN_TEXT_PATHS, "composition.seen", "composition.treatmentSeen", "color.seen"]);
/**
 * The four places for what was heard (lib/editingKnowledge/style.ts TOLD_LEAVES), written out because this file is read
 * in the browser; a test holds the list equal to the schema's. Held to what the nine are on a cut, so a row about one
 * of them is said as a row about what was seen is (FOUND_PATHS).
 */
export const TOLD_PATHS: ReadonlySet<string> = new Set(["audio.heard", "hooks.found", "storytelling.found", "cta.found"]);
const FOUND_PATHS: ReadonlySet<string> = new Set([...SEEN_PATHS, ...TOLD_PATHS]);
/**
 * One value of one part: a typeface's name as it is written, a listed word in its plain words, and a colour in
 * capitals with "or close to it". A kept colour can stand for a group of colours close to one another (the
 * counting's rule), and the value does not say which it was, so the row never states it as the one colour that was
 * seen: "or close to it" is true of both.
 */
const seenValue = (part: string, v: unknown): string =>
  Array.isArray(v) ? v.map((x) => seenValue(part, x)).join(" and ")
  : typeof v !== "string" ? String(v)
  : /^#[0-9a-fA-F]{6}$/.test(v) ? `${v.toUpperCase()} or close to it`
  : part === "name" ? v
  : SEEN_VALUE_WORDS[part]?.[v] ?? split(v);
/** A kept value of what was seen, part by part. A part inside the typeface (its kind, width, name) is said like any other. */
function seenWords(path: string, v: Record<string, unknown>): string {
  const names = SEEN_TEXT_PATHS.includes(path) ? SEEN_TEXT_PARTS : SEEN_PICTURE_PARTS;
  return Object.entries(v).flatMap(([k, x]) => (isObj(x) ? Object.entries(x) : [[k, x] as const])).filter(([, x]) => x !== undefined).map(([k, x]) => `${names[k] ?? split(k)}: ${seenValue(k, x)}`).join(", ");
}

/**
 * What stands above the findings from a look: how many videos were looked at, what a part's count means, and the
 * most the editor can act on ("at most": for a given brand it may be less or nothing, and each finding's own line
 * says what it is for that finding, until it is answered). `looked`: the brand's own counted videos that were looked at, for the text on
 * screen and for the picture (the two can differ: a look may have kept one and not the other).
 */
export function seenLead(looked: { text: number; visual: number }, findings = 1): string {
  const n = (k: number) => `${k} ${k === 1 ? "video" : "videos"}`;
  // Where only one of the two was looked at, only its number is said. Where both were, both numbers are given even
  // when they are equal: the videos looked at for the text and for the picture need not be the same ones.
  const of = !looked.visual || !looked.text ? `still frames of ${n(looked.text || looked.visual)} of this brand's own`
    : `still frames of this brand's own videos (${n(looked.text)} for the text on screen, ${n(looked.visual)} for the picture)`;
  // With nothing counted there are no parts and no answers to speak of: only that, and where the reasons are.
  if (!findings) return `What a model said it saw in ${of}. Nothing in them could be counted across videos; the reasons are below.`;
  return `What a model said it saw in ${of}. Each part gives how many of the videos counted for it agree. A part can be in your answer only where at least three in five do, and one that too few videos share with the rest of the answer is left out. An answer is saved in your editing style. SOCIA's editor can act on little of this yet: at most the caption box, where captions sit, and whether and in what colour key words are highlighted. Anything else does not change your videos today.`;
}

/** Said of a finding none of whose parts can be kept: there is nothing to say yes or no to. */
export const SEEN_NOTHING_KEPT = "Nothing here can be kept as a usual look across the videos counted.";

// --- Which parts of a finding from what a look saw are the customer's style (./seenFindings.ts seenChoice) ----------

/** The colour that belongs to something, and that thing, in the words the finding's own rows use. */
const OWNED_COLOUR: Record<string, string> = {
  outlineColor: "The outline's colour can only be kept with the outline.",
  backgroundColor: "The background's colour can only be kept with the background.",
  highlightColor: "The highlight's colour can only be kept with what makes key words stand out.",
};
/** Why a choice of parts is refused. Each is a sentence for a person; `moved` is also what a decision says (./decisions.ts CONFLICT_NOTES.foundMoved). */
export const SEEN_CHOICE = {
  /** The chosen parts are not a look SOCIA found: too few videos have all of them, or too few of those agree on all of them. */
  notTogether: "Too few videos have those parts together, so SOCIA did not find them as one look. Keep fewer parts, or all of them.",
  noOwner: (property: string): string => OWNED_COLOUR[property] ?? "A colour that belongs to something can only be kept with that thing.",
  /** A part named is not one the finding keeps now: what was on the screen is not what SOCIA finds any more. */
  moved: "What SOCIA found here has changed since this was shown. Load the page again and choose again.",
  none: "Choose at least one of the parts to say it is your style.",
  twice: "Each part can be chosen once.",
  /** Not reachable from what the counting gives; said if the schema ever refused the value of some parts. */
  refused: "Those parts could not be kept together in the form SOCIA keeps what was seen.",
  /** A finding from what was heard is answered whole (./seenFindings.ts seenChoice). */
  wholeOnly: "This is answered as a whole, not part by part.",
} as const;
/** Asked above the parts of a finding when more than one can be kept. */
export const SEEN_PARTS_ASK = "Which of these are your style?";
/**
 * The places where which parts are kept changes what SOCIA's editor sets (lib/editingKnowledge/conflicts.ts
 * SEEN_IN_EDITOR_TERMS; a test holds the two lists equal). Written out here because this file is read in the browser.
 */
export const SEEN_SET_BY_VALUE: ReadonlySet<string> = new Set(["captions.seen"]);
/**
 * Said in place of a finding's level while some of its parts are not ticked, at a place where what the editor sets
 * depends on the parts kept: the finding's own level is about all of them. "May": fewer parts can set as much, less
 * or nothing, and which is not worked out on the screen. The saved answer's row says what it is.
 */
export const SEEN_SOME_PARTS_LEVEL = "With only some parts kept, SOCIA's editor may set less than with all of them, or nothing. Once saved, your answer under Your preferences says what it sets.";
/** Said while no part is ticked: the button that says yes is not offered until one is. */
export const SEEN_NO_PART = "Tick at least one part to say it is your style.";
/** Said where some parts are not ticked, or the answer holds only some: a "no" is about the whole finding. */
export const SEEN_NO_IS_WHOLE = "Saying it is not your style is about everything listed here, not only some of the parts.";
/** "the weight, the size and the position". */
const listedAnd = (xs: readonly string[]): string => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
/** Said on the row of a finding the customer has said some of the parts of are their style. `labels`: those parts, as the finding's rows name them ("the weight"). */
export const seenPartsAnswered = (labels: readonly string[]): string => `You said these parts are your style: ${listedAnd(labels)}.`;
/**
 * Said once an answer with some of the parts is saved and read back. What the editor does with it is the SAVED
 * preference's own level (the route's answer: ./preferenceViewLoad.ts), not the finding's: for the captions, fewer
 * parts can set less or nothing. It is said as the preference's row says it (levelSays): behind the staging lead
 * where the editing style is not confirmed, except at level "saved". Where the level could not be worked out, the
 * row under Your preferences is pointed to (the page loads the whole profile again after every change).
 */
export function seenPartsSaved(level: { level: string; says: string } | null | undefined, confirmed: boolean): string {
  const lead = "Saved as your style, with the parts you kept. It is in your preferences now.";
  if (!level) return `${lead} What SOCIA's editor does with it is said on it under Your preferences.`;
  return `${lead} ${levelSays(level, { notUsedYet: !confirmed })}`;
}

/**
 * Said under a finding about what was seen when the brand also holds a preference about the same thing at another
 * place of the style schema (lib/editingKnowledge/style.ts SEEN_LEAVES: a hex colour, a slot, a look, a range). SOCIA does
 * not compare the two. `answered`: the person has already said the finding is their style. `what`: "found" for a
 * finding from what was heard (lib/editingKnowledge/style.ts TOLD_LEAVES), which was not only seen.
 */
export function besideSeenWords(names: string[], answered = false, blockedYes = false, what: "seen" | "found" = "seen"): string {
  if (!names.length || (blockedYes && !answered)) return "";
  const quoted = names.map((n) => `"${n}"`);
  const list = quoted.length === 1 ? quoted[0] : `${quoted.slice(0, -1).join(", ")} and ${quoted[quoted.length - 1]}`;
  const one = names.length === 1;
  // "Said another way", not "in the editor's settings": several of the places beside what was seen (a look for one
  // kind of text, a measured range of the picture, a caption colour) are ones the editor has no setting for. (Where
  // one of them is a setting a part of the captions as seen would be carried into, the level's own sentence says
  // what was seen is not used for it: ./supportLevel.ts SAYS.partlySeen.)
  const said = `This brand also has ${one ? "a preference" : "preferences"} about the same thing, said another way: ${list}. SOCIA does not check whether what was ${what} agrees with ${one ? "it" : "them"}.`;
  return answered ? `${said} ${one ? "Both" : "All"} are kept as they are.` : `${said} If you say this is your style, ${one ? "both" : "all"} are kept as they are.`;
}
// --- What was heard in the brand's own videos and how they are told (./toldPatterns.ts, heard step 2b) --------------
// The words for the four findings and for an answer's row, here because this file is read in the browser. The counting
// (./toldPatterns.ts) uses these same maps, so a finding and the row of its answer say a value the same way. What the
// four rest on is said once, in docs/editing-knowledge/PERSONAL-DNA.md "Heard in a brand's videos: counted and shown".

type ToldKey = "heard" | "hook" | "story" | "ask";
/** What each finding from what was heard is called. It becomes the name of the preference an answer makes. */
export const TOLD_NAMES: Record<ToldKey, string> = {
  heard: "Speech, as counted from this brand's transcripts",
  hook: "Openings, as found in this brand's videos",
  story: "How videos are told, as read from this brand's transcripts",
  ask: "Calls to action said or shown, as found in this brand's videos",
};
/** A part of a video, by the role a reading gave it. */
export const TOLD_ROLE_WORDS: Record<string, string> = { hook: "hook", setup: "setup", problem: "problem", main_points: "main points", payoff: "payoff", call_to_action: "call to action", sign_off: "sign off", other: "something else" };
/** The role a video ends on, as it reads after "the last part is". */
export const TOLD_END_WORDS: Record<string, string> = { hook: "the hook", setup: "the setup", problem: "the problem", main_points: "the main points", payoff: "the payoff", call_to_action: "a call to action", sign_off: "a sign off", other: "something else" };
/** What a call to action said asks for. */
export const TOLD_ASK_WORDS: Record<string, string> = { follow: "to follow", comment: "to comment", save: "to save", share: "to share", visit: "to visit", buy: "to buy", book: "to book", dm: "to send a direct message" };
/** A third of the video. */
export const TOLD_THIRD_WORDS: Record<string, string> = { start: "the first third", middle: "the middle third", end: "the last third" };
/** What the first frame is mainly of: a look's own words (SEEN_VALUE_WORDS.subject). */
export const TOLD_SUBJECT_WORDS: Record<string, string> = SEEN_VALUE_WORDS.subject;
/** The seconds that are the opening, SOCIA's own choice (./toldPatterns.ts TOLD_RULE.openingSec; a test holds them equal). */
export const TOLD_OPENING_SEC = 3;
const OPENS_WITH_WORDS: Record<string, string> = { speech: `words said in the first ${TOLD_OPENING_SEC} seconds`, text_on_screen: `text on screen in the first ${TOLD_OPENING_SEC} seconds` };
const ASK_HOW_WORDS: Record<string, string> = { said: "said", on_screen: "on screen" };
/** Each part of a kept value, named on a preference's row. */
const TOLD_PART_NAMES: Record<string, string> = {
  share: "share of the video with words said", wordsPerMin: "pace of speech", startsSec: "time of the first word", pausesPerMin: "pauses",
  opensWith: "opens with", angle: "spoken hook's angle", shows: "what the first frame is mainly of",
  parts: "order of the parts", ends: "last part",
  how: "how it reaches the viewer", kind: "what a call to action said asks for", when: "when it comes",
};
const TOLD_UNITS: Record<string, (lo: string, hi: string) => string> = {
  share: (lo, hi) => `between ${Math.round(Number(lo) * 100)}% and ${Math.round(Number(hi) * 100)}% of its length`, wordsPerMin: (lo, hi) => `between ${Math.round(Number(lo))} and ${Math.round(Number(hi))} words a minute`,
  startsSec: (lo, hi) => `between ${lo} and ${hi} seconds from the start`, pausesPerMin: (lo, hi) => `between ${lo} and ${hi} a minute`,
};
const toldValue = (k: string, v: unknown): string => {
  if (isObj(v) && typeof v.min === "number" && typeof v.max === "number" && TOLD_UNITS[k]) return TOLD_UNITS[k](num(v.min), num(v.max));
  const list = (xs: unknown[], words: Record<string, string>, join: string) => xs.map((x) => words[String(x)] ?? split(String(x))).join(join);
  if (Array.isArray(v)) return k === "opensWith" ? list(v, OPENS_WITH_WORDS, " and ") : k === "how" ? list(v, ASK_HOW_WORDS, " and ") : list(v, TOLD_ROLE_WORDS, ", ");
  const x = String(v);
  const words: Record<string, Record<string, string>> = { shows: TOLD_SUBJECT_WORDS, ends: TOLD_END_WORDS, kind: TOLD_ASK_WORDS, when: TOLD_THIRD_WORDS };
  return words[k]?.[x] ?? split(x);
};
/** A kept value of what was heard, part by part: "pace of speech: between 140 and 180 words a minute, pauses: between 2 and 4 a minute". */
const toldWords = (v: Record<string, unknown>): string => Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => `${TOLD_PART_NAMES[k] ?? split(k)}: ${toldValue(k, x)}`).join(", ");

/**
 * What stands above the findings from what was heard: what was counted and from what, and what an answer does. `h`:
 * the brand's own counted videos with a transcript, those counted for anything said, and those whose reading of how
 * they are told was counted. Never says "measured": these are counts of a recogniser's output and a model's reading.
 */
export function toldLead(h: { videos: number; said: number; told: number }, findings = 1): string {
  const n = (k: number) => `${k} ${k === 1 ? "video" : "videos"}`;
  const of = `Counted from the transcripts of ${n(h.videos)} of this brand's own: the words a speech recogniser wrote down, with their times.`;
  // "Counted for anything said": at least 10 words and speech judged likely in the sound (a recogniser writes down sung words too).
  const said = h.said === h.videos ? `${h.videos === 1 ? "It counts" : "All of them count"} for what is said in them.` : `${h.said === 0 ? "None" : h.said} of them ${h.said === 1 ? "counts" : "count"} for what is said in them: those with at least 10 words and speech judged likely in the sound.`;
  const told = `A model read how ${h.told === 0 ? "none of them is" : `${n(h.told)} ${h.told === 1 ? "is" : "are"}`} told from the transcript.`;
  if (!findings) return `${of} ${said} ${told} Nothing in them could be counted across videos; the reasons are below.`;
  return `${of} ${said} ${told} Text on screen in the opening, what the first frame is of and a call to action on screen are what a model said it saw in still frames. Each part gives how many of the videos counted for it agree. An answer is to the whole finding, not to some of its parts. It is saved in your editing style, and SOCIA's editor cannot use any of it yet, so it does not change your videos today.`;
}
/** Said of a finding from what was heard none of whose parts can be kept. */
export const TOLD_NOTHING_KEPT_WORDS = "Nothing here can be kept as usual across the videos counted.";

/** A style path's short name in words, lower case: "text background" for "typography.background". */
export const leafName = (path: string): string => LEAF_WORDS[path] ?? split(path.split(".")[1] ?? path);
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
export const awaitsAnswer = (p: { usual: boolean; answer: { matches: boolean } | null; own: { blocksYes: boolean; blocksNo: boolean; agrees?: boolean } | null; kept?: object | null }): boolean =>
  // Where a preference of the customer's own stands in the way of "that is my style", what is waiting is their
  // choice between the two (keep mine, use discovered, customize), until they have made it. Where theirs already
  // says what SOCIA found, there is nothing to choose and nothing waiting.
  p.usual && !p.answer?.matches && !(p.own?.blocksYes && p.kept) && !(p.own && ownAgrees(p.own));

/**
 * The same for a finding from what a look saw: it has something to answer, no answer about the value it has now,
 * and at least one of the two answers is offered. There is no three-way choice for these (./decisions.ts), so one
 * that a preference of the customer's own blocks both answers of is not waiting on them.
 */
export const seenAwaitsAnswer = (f: { usual: boolean; answer: { matches: boolean } | null; own: { blocksYes: boolean; blocksNo: boolean; agrees?: boolean } | null }): boolean =>
  f.usual && !f.answer?.matches && !(f.own?.blocksYes && f.own.blocksNo) && !(f.own && ownAgrees(f.own));

/**
 * The customer's own stated preference already says what SOCIA found. That is agreement, not a conflict: there is
 * nothing to choose between. Asked of that very preference (the view's `agrees`), never worked out from which
 * answers the brand as a whole would refuse: with two preferences in the way, one can refuse a "yes" and another a
 * "no", and neither agrees (the first review of part 13b found the screen saying "already says this" of a
 * preference that said something else).
 */
export const ownAgrees = (own: { agrees?: boolean; also?: object | null }): boolean => own.agrees === true && !own.also;
export const ownAgreesWords = (own: { name: string }): string => `Your own preference ("${own.name}") already says this, so there is nothing to answer.`;

// --- A finding that conflicts with the customer's own preference (part 13b) -------------------------------------
// Noah, 2026-12-05: "Show the existing preference and the discovered preference. Provide three options: Keep my
// preference. Use discovered style. Customize. ... Require explicit approval before replacing a customer-confirmed
// preference."

// --- Whether any cut reads a preference today ----------------------------------------------------------------------
// One predicate decides whether a line may say a preference is "in use", is "read" or "changes the next cut": the
// view's `read` (./profileView.ts readByCut, from what retrieval does with its scope). Where it is false (a
// preference for some content formats or platforms that is not a rejection, or one for a kind of video while no cut
// names a kind, a "no" included) a line says only what happens to it in the editing style. Where it is true for one
// kind of video (cuts name kinds), the line says it is read on that kind's videos only. Absent `read` is true (the
// whole brand), as every line said before.

/** What a line needs to know about a preference's reading by a cut: whether any cut reads it, and for which kind. */
type Reading = { read?: boolean; kind?: { name: string } | null };
const unread = (p: Reading): boolean => p.read === false;
/** "this brand's videos", or for a kind's preference a cut reads, "this brand's videos of the kind "X"". */
const videosOf = (p: Reading): string => (p.kind && !unread(p) ? `this brand's videos of the kind "${p.kind.name}"` : "this brand's videos");

/** "this brand", or for a kind's preference a cut reads, "this brand's videos of the kind "X"". */
const cutFor = (p: Reading): string => (p.kind && !unread(p) ? videosOf(p) : "this brand");

type Own = Reading & { name: string; standing: "stated" | "rejected"; outside: boolean; /** What it says about other things than this finding's. */ rest?: string[]; /** "only on TikTok", or "". */ scope?: string };
/** The three choices, by the names Noah gave them. */
export const CONFLICT_CHOICES = { keep: "Keep my preference", use: "Use discovered style", customize: "Customize" } as const;
/** Whether a finding is one the three choices are offered for: saying it is the customer's style is refused for a preference of their own. */
export const inConflict = (p: { usual: boolean; own: { blocksYes: boolean; agrees?: boolean; also?: object | null } | null }): boolean => p.usual && Boolean(p.own?.blocksYes) && !(p.own && ownAgrees(p.own));
/**
 * Said where another of the customer's own preferences also stands in the way. What SOCIA found cannot take the
 * place of just one of them, so "Use discovered style" is not offered. Numbers of the customer's own can, where
 * the other is a rejection of what SOCIA found (the server takes them); where the other is itself a stated value
 * for the same thing they cannot, and only keeping is offered. No count is said: there may be more than two.
 */
export const alsoWords = (own: { name: string; also: { name: string; standing: "stated" | "rejected" } }): string =>
  own.also.standing === "rejected"
    ? `Another preference of yours ("${own.also.name}") says no to what SOCIA found, so that cannot take the place of "${own.name}". You can keep yours or set your own numbers. To use what SOCIA found, remove "${own.also.name}" under Your preferences first.`
    : `Another preference of yours ("${own.also.name}") also gives a value for this, so nothing can take the place of just "${own.name}". Remove one of them under Your preferences and you can choose here; until then you can keep yours.`;
/** Whether "Customize" is offered: not where another stated value of theirs for the same thing would refuse any numbers. */
export const canCustomize = (own: { also?: { standing: "stated" | "rejected" } | null }): boolean => own.also?.standing !== "stated";
/** What stands in the way, in one sentence, before the two are shown side by side. */
export const conflictLead = (own: Own): string =>
  // Not "about this": a preference can stand at the same place in the style and be about another thing there (a
  // third's rhythm where SOCIA found its cuts a minute). What is true of every case is that the two cannot both stand.
  own.standing === "rejected"
    ? `You have said you do not want something that SOCIA found in your videos ("${own.name}"). Choose which stands.`
    : `A preference of your own ("${own.name}") stands where SOCIA found something in your videos, and the two cannot both be kept. Choose which stands.`;
/** What is said of a finding the customer has already settled by their own preference. */
export const keptWords = (kept: { how: "kept" | "customized" }, own: Pick<Own, "name">): string =>
  // Not "you": the choice is the brand's, and another person on the team may have made it.
  kept.how === "kept" ? `This brand's own preference ("${own.name}") was kept here. SOCIA asks again only if what it finds changes.` : `This brand's own numbers were set here ("${own.name}"). SOCIA asks again only if what it finds changes.`;

/**
 * What happens to the customer's own preference when something is put in its place, by the staging rule
 * (./staging.ts): one a cut reads today is set aside, not deleted, and stays in use until the editing style is
 * confirmed; one made on this page is removed, with its history kept.
 */
function replacedWords(own: Own, by: string, confirmed: boolean): string {
  // The whole preference is replaced, so whatever else it says goes too, and what takes its place is for every
  // video of the brand whatever theirs was limited to. Both are said before the customer agrees.
  const rest = own.rest?.length ? ` It also says other things, and they go with it: ${own.rest.join("; ")}.` : "";
  const scope = own.scope ? ` Yours is ${own.scope}; what takes its place is for every video of this brand.` : "";
  if (!own.outside) return `"${own.name}" is removed from your editing style and ${by} in its place. Its history is kept.${rest}${scope}`;
  // No cut reads theirs: nothing about it is "in use"; only what happens to it in the editing style is said.
  if (unread(own)) return (confirmed
    ? `From the next cut on, ${by}. "${own.name}" is set aside, not deleted; no cut reads it.`
    : `Once you confirm your editing style, ${by}, and "${own.name}" is set aside, not deleted. No cut reads "${own.name}" today.`) + rest + scope;
  return (confirmed
    ? `From the next cut on, ${by} in place of "${own.name}", which is set aside, not deleted.`
    : `"${own.name}" stays in use on ${videosOf(own)} until you confirm your editing style. From then on ${by} in its place. It is set aside, not deleted.`) + rest + scope;
}
/** Asked before "Use discovered style": the approval names the preference that is replaced. */
export const adoptDiscoveredAsk = (own: Own, confirmed: boolean): Ask => ({
  title: `Replace "${own.name}" with what SOCIA found?`,
  body: replacedWords(own, own.outside ? "what SOCIA found is used" : "what SOCIA found is kept", confirmed),
  label: CONFLICT_CHOICES.use, danger: false,
});
/** Asked before "Customize" is saved: the same approval, for the customer's own numbers. */
export const customizeAsk = (own: Own, confirmed: boolean, numbers: string): Ask => ({
  title: `Replace "${own.name}" with ${numbers}?`,
  body: replacedWords(own, own.outside ? "your numbers are used" : "your numbers are kept", confirmed),
  label: "Save my numbers", danger: false,
});
/** What is said once one of the three has been saved and read back. */
export function conflictSaved(what: "keep" | "use" | "customize", own: Own, confirmed: boolean): string {
  if (what === "keep") return "Kept. Your preference stays as it is, and nothing else changed.";
  const mine = what === "use" ? "What SOCIA found" : "Your numbers";
  if (!own.outside) return confirmed ? `Saved. ${mine} ${what === "use" ? "is" : "are"} used from the next cut on, and "${own.name}" was removed.` : `Saved. "${own.name}" was removed. ${mine} ${what === "use" ? "is" : "are"} used once you confirm your editing style.`;
  const are = what === "use" ? "is" : "are";
  if (unread(own)) return confirmed ? `Saved. ${mine} ${are} used from the next cut on, and "${own.name}" is set aside.` : `Saved. ${mine} ${are} used once you confirm your editing style, and "${own.name}" is set aside then.`;
  return confirmed
    ? `Saved. ${mine} ${what === "use" ? "is" : "are"} used from the next cut on, in place of "${own.name}".`
    : `Saved. "${own.name}" stays in use until you confirm your editing style; ${mine.charAt(0).toLowerCase() + mine.slice(1)} then ${what === "use" ? "takes" : "take"} its place.`;
}

// --- Staging: what a preference's row says and offers (./staging.ts) ---------------------------------------------

type Staged = Reading & { name: string; madeHere: boolean; standing: string; stage: "used" | "held" | "leaving" | "set_aside" | null; setAside: { reason: "removed" | "replaced"; by: string | null } | null; replaces: string | null; range: unknown };
/** A preference a cut reads today whatever is done on the screen: not made on the screen, and not one project's. */
const live = (p: Pick<Staged, "madeHere" | "standing">): boolean => !p.madeHere && p.standing !== "this_project_only";

/**
 * How a preference stands, in one sentence; "" where it is simply in use. A changed copy keeps the name of what it
 * was changed from, so where the two names are the same they are told apart in words, not by a name said twice.
 */
export function stageWords(p: Pick<Staged, "name" | "stage" | "setAside" | "replaces" | "read" | "kind"> & { standing?: string; level?: { level: string; mixed: boolean } | null; levels?: readonly { path: string }[] }): string {
  // One made on this page that SOCIA's editor cannot use in any part is not waiting for a confirmation to be used:
  // confirming changes nothing for it, and its level's own sentence says it does not change a video today. Saying
  // "not used until you confirm" above that would promise a use that does not come. That holds for something the
  // customer wants (a cut is told only that it is kept), and for anything about what was SEEN or HEARD, wanted or not. It does
  // not hold for a "no" to any other thing the editor cannot do: once the style is confirmed the editing model is
  // told to avoid it, so that one keeps the line.
  const wholeSaved = p.level?.level === "saved" && !p.level.mixed;
  const onlySeen = Boolean(p.levels?.length) && p.levels!.every((l) => FOUND_PATHS.has(l.path));
  if (p.stage === "held" && !p.replaces && wholeSaved && (onlySeen || (p.standing !== undefined && p.standing !== "rejected"))) return "";
  const by = !p.setAside?.by ? "another preference" : p.setAside.by === p.name ? "your changed version" : `"${p.setAside.by}"`;
  const earlier = p.replaces === p.name ? "the version in use before it" : `"${p.replaces}"`;
  // A preference no cut reads, a "no" included: nothing is said to be used, before or after a confirmation; only what
  // happens to it in the editing style.
  if (unread(p)) {
    const before = p.replaces === p.name ? "the version before it" : `"${p.replaces}"`;
    if (p.stage === "leaving") return p.setAside?.reason === "replaced" ? `When you confirm your editing style, ${by} takes its place in your editing style. No cut reads this one.` : "Set to be taken out of your editing style when you confirm it. No cut reads it.";
    if (p.stage === "set_aside") return p.setAside?.reason === "replaced" ? `Set aside: ${by} is kept in its place.` : "Set aside: it is no longer part of your editing style.";
    if (p.stage === "held") return p.replaces ? `When you confirm your editing style, it takes the place of ${before} in your editing style.` : "";
    return p.replaces ? `Kept in place of ${before}.` : "";
  }
  if (p.stage === "leaving") {
    return p.setAside?.reason === "replaced"
      ? `Still used on ${videosOf(p)} today. When you confirm your editing style, ${by} is used in its place.`
      : `Still used on ${videosOf(p)} today. It stops being used when you confirm your editing style.`;
  }
  if (p.stage === "set_aside") return p.setAside?.reason === "replaced" ? `No longer used: ${by} is used in its place.` : "No longer used.";
  if (p.stage === "held") return p.replaces ? `Not used until you confirm your editing style. It then takes the place of ${earlier}.` : "Not used until you confirm your editing style.";
  return p.replaces ? `Used in place of ${earlier}.` : "";
}

/**
 * What a preference's row offers. A preference that is set aside offers only its way back; one that was replaced
 * offers nothing (its replacement is what is changed or removed). "Now" is offered only where staging would
 * otherwise hold the change back: the customer's own preference from outside the profile, before confirmation.
 */
export function rowActions(p: Staged, confirmed: boolean): { remove: boolean; back: "Keep it" | "Use it again" | null; removeNow: boolean; changeNumbers: boolean; changeNow: boolean; /** Whether the row may say what the editor does with it today: not for one no cut reads any more. */ editorToday: boolean } {
  const own = p.standing === "stated" || p.standing === "rejected";
  // What the editor does "today" is said only of a preference a cut can still read: not of one set aside under a confirmed profile.
  const editorToday = !(p.setAside && confirmed);
  const none = { remove: false, back: null, removeNow: false, changeNumbers: false, changeNow: false, editorToday } as const;
  if (p.standing === "this_project_only") return none;
  // "Now" is the customer's word about their own preference: something SOCIA noticed is only ever set aside.
  if (p.setAside) return p.setAside.reason === "replaced" ? none : { ...none, back: confirmed ? "Use it again" : "Keep it", removeNow: !confirmed && own };
  // "Save and use now" only for one a cut reads: for any other, nothing would be used.
  return { ...none, remove: true, changeNumbers: Boolean(p.range), changeNow: Boolean(p.range) && live(p) && own && !confirmed && !unread(p) };
}

/**
 * Where on the page the line about a removal is said. A preference that is only set aside keeps its row, and the
 * line is said there. One that is removed has no row afterwards, so the line is said at the head of the list.
 */
export const removalSaidAt = (p: Pick<Staged, "madeHere" | "standing"> & { id: string }, now = false): string => (live(p) && !now ? `pref:${p.id}` : "preferences");

export type Ask = { title: string; body: string; label: string; danger: boolean };
const KEPT = "Its history is kept.";
/** What is asked before a preference is taken out with the row's Remove. */
export function removeAsk(p: Staged & { levels?: readonly { path: string; level?: string }[] }, confirmed: boolean): Ask {
  const title = `Remove "${p.name}"?`;
  // An answer about what was seen that the editor can use in no part (its whole level is "saved") was never read
  // for a cut, so removing it is not said to stop that. One a cut acts on in part (the captions) is said like any other.
  // The same for any preference no cut reads (unread): it is not said to stop being read or used.
  const onlySeen = (Boolean(p.levels?.length) && p.levels!.every((l) => FOUND_PATHS.has(l.path) && (l.level ?? "saved") === "saved")) || unread(p);
  if (live(p) && unread(p)) {
    const own = p.standing === "stated" || p.standing === "rejected";
    const unless = "unless you have made another preference about the same thing by then.";
    return confirmed
      ? { title, body: `It is taken out of your editing style. No cut reads it, so no video changes. ${own ? `You can use it again later, ${unless}` : "You can use it again at any time."}`, label: "Remove", danger: true }
      : { title, body: `It is set to be taken out of your editing style when you confirm it. No cut reads it, so no video changes. ${own ? `You can keep it after all, ${unless}` : "You can keep it after all at any time."}`, label: "Remove", danger: true };
  }
  if (live(p)) {
    // The way back can be refused for the customer's own preference (./decisions.ts keepPreference: not beside another
    // of their own, made since, about the same thing), so it is not promised "at any time". SOCIA's is always put back.
    const own = p.standing === "stated" || p.standing === "rejected";
    const unless = "unless you have made another preference about the same thing by then.";
    return confirmed
      ? { title, body: `It is no longer read when SOCIA makes a new cut for ${cutFor(p)}. ${own ? `You can use it again later, ${unless}` : "You can use it again at any time."}`, label: "Remove", danger: true }
      : { title, body: `It stays in use on ${videosOf(p)} until you confirm your editing style, and stops being used then. ${own ? `You can keep it after all, ${unless}` : "You can keep it after all at any time."}`, label: "Remove", danger: true };
  }
  const earlier = p.replaces === p.name ? "The version in use before it" : `"${p.replaces}"`;
  const back = p.replaces ? (confirmed ? ` ${earlier} is used again in its place.` : ` ${earlier} stays as it is.`) : "";
  return confirmed && !onlySeen
    ? { title, body: `It is no longer read when SOCIA makes a new cut for ${cutFor(p)}.${back} ${KEPT}`, label: "Remove", danger: true }
    : { title, body: `It is taken out of your editing style.${back} ${KEPT}`, label: "Remove", danger: true };
}
/** Said before something is done to a preference the customer already had, now, with the profile not confirmed (Noah, 2026-12-05: "clearly communicate that this changes their current editing behavior"). */
export const CHANGES_NOW = "This changes how SOCIA edits this brand's videos from the next cut on, before you have confirmed your editing style.";
/** The same for one a cut reads only on its kind's videos (cuts name kinds). */
const changesNow = (p: Reading): string => (p.kind && !unread(p) ? `This changes how SOCIA edits ${videosOf(p)} from the next cut on, before you have confirmed your editing style.` : CHANGES_NOW);
/** Said in their place for a preference no cut reads: the change is to the editing style only. */
export const CHANGES_NO_CUT = "No cut reads this, so no video changes. It changes your editing style now, before you have confirmed it.";
export const removeNowAsk = (p: Pick<Staged, "name" | "read" | "kind">): Ask => ({ title: `Remove "${p.name}" now?`, body: `${unread(p) ? CHANGES_NO_CUT : changesNow(p)} ${KEPT}`, label: "Remove now", danger: true });
export const changeNowAsk = (p: Pick<Staged, "name" | "read" | "kind">): Ask => ({ title: `Change "${p.name}" now?`, body: unread(p) ? CHANGES_NO_CUT : `${changesNow(p)} Cuts already made stay as they are.`, label: unread(p) ? "Save now" : "Save and use now", danger: false });

/** What is said once a change on a row has been saved and read back. */
export function savedWords(what: "remove" | "range" | "back", p: Staged, confirmed: boolean, now = false): string {
  // A preference no cut reads: what happens to it in the editing style, and nothing about use.
  if (unread(p)) {
    if (what === "back") return "Kept. It is part of your editing style again.";
    const stagedOff = live(p) && !now;
    if (what === "remove") return !stagedOff ? "Removed." : confirmed ? "Taken out of your editing style." : "Set to be taken out of your editing style when you confirm it.";
    return !stagedOff ? "Saved." : confirmed ? "Saved as a new preference, in place of the old one." : "Saved as a new preference. It takes the place of the old one in your editing style when you confirm it.";
  }
  if (what === "back") return confirmed ? "It is used again from the next cut on." : "Kept. It stays in use as before.";
  const staged = live(p) && !now;
  if (what === "remove") {
    if (!staged) return now ? "Removed. It is no longer used, from the next cut on." : "Removed.";
    return confirmed ? "Taken out. It is no longer used, from the next cut on." : "Set to be taken out. It stays in use until you confirm your editing style.";
  }
  if (!staged) return now || confirmed ? "Saved. It is used from the next cut on." : "Saved.";
  return confirmed ? "Saved as a new preference. It is used in place of the old one from the next cut on." : "Saved as a new preference. The one it replaces stays in use until you confirm your editing style.";
}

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
    // A value whose unit already names what it counts ("10 to 20 cuts a minute") is not given its field's name in
    // front. One counted in seconds does not: "2 to 3 seconds" inside a third's pace could be the third's own
    // length, so it keeps its name ("average shot length 2 to 3 seconds").
    return keys.map((k) => (SELF_NAMED.has(k) && isObj(v[k]) ? valueWords(v[k], k) : `${NESTED_NAMES[k] ?? split(k)} ${valueWords(v[k], k)}`)).join(", ");
  }
  return String(v);
}

/** Fields whose unit says what is counted, so the field's name in front would say it twice. */
const SELF_NAMED: ReadonlySet<string> = new Set(["cutsPerMin"]);
/** How a field inside a larger value is named in a sentence. */
const NESTED_NAMES: Record<string, string> = { avgShotSec: "average shot length", openingShotSec: "first shot", durationSec: "length" };

/** The values with a name of their own in the editor are said by that name. */
function known(path: string, v: unknown): string | null {
  if (SEEN_PATHS.has(path) && isObj(v)) return seenWords(path, v);
  if (TOLD_PATHS.has(path) && isObj(v)) return toldWords(v);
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
    if (rule.kind === "with") return `${low(`Used only together with the ${leafName(rule.path)}. It sets nothing by itself.`)}${whose}`;
    return `${low(SETS_AS_FAR)}${whose}`;
  }
  if (mark.level === "unsupported") return `${low("SOCIA's editor cannot do this yet. It is kept and not applied.")}${whose}`;
  return `${low("It is kept as guidance for SOCIA's editing. No editor setting is made from it.")}${whose}`;
}

/**
 * The sentence said after a level's label (./supportLevel.ts) on a preference's row: the level's own, or, for a
 * range, the fuller sentence about what the editor does with it (`effect`). Where nothing made on the page is used
 * yet, it is said behind the staging lead (NOT_USED_YET), as supportWords is, except at level "saved": that sentence
 * says the preference does not change a video today, which is true before and after the profile is confirmed.
 */
export function levelSays(l: { level: string; says: string }, opts: { notUsedYet?: boolean; effect?: string | null } = {}): string {
  const says = opts.effect || l.says;
  return opts.notUsedYet && l.level !== "saved" ? `${NOT_USED_YET} ${afterLead(says)}` : says;
}

/** After a lead that ends in a colon a sentence starts in lower case, except where it starts with a name. */
const afterLead = (s: string) => (s.startsWith("SOCIA") ? s : s.charAt(0).toLowerCase() + s.slice(1));

export const SETS_AS_FAR = "SOCIA's editor has a setting for this. When SOCIA makes a new cut this applies to, it sets that setting from this as far as the editor's own choices allow: all of it, part of it or none of it, depending on the value and on the cut. What is not set is kept as guidance.";

const PLATFORM_WORDS: Record<string, string> = { instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube", facebook: "Facebook" };
/** The kind key of a `formats` entry written kind:<key>, or null. Written out here (lib/editingKnowledge/kindScope.ts KIND_PREFIX) because this file is read in the browser. */
const kindEntry = (f: string): string | null => (f.startsWith("kind:") && f.length > 5 ? f.slice(5) : null);
/** A kind of video as a row names it, by its shown name where the profile knows it, else by its stored key. */
const kindShown = (key: string, names?: ReadonlyMap<string, string>): string => names?.get(key) ?? key;

/**
 * "only for these kinds of video: educational and only on TikTok", or "" for the whole brand. A brand's own kind of
 * video (a `kind:` entry) is said by its name: "only for your videos of the kind "Recipes"". `kindNames`: the shown
 * name of each kind the brand's videos have now, by key; a kind no video has now is said by its key.
 */
export function scopeOnly(p: { formats?: readonly string[] | null; platforms?: readonly string[] | null }, kindNames?: ReadonlyMap<string, string>): string {
  const own = (p.formats ?? []).map(kindEntry).filter((k): k is string => k !== null);
  const fixed = (p.formats ?? []).filter((f) => kindEntry(f) === null && !f.startsWith("kind:"));
  // Without the profile's names a kind is not named by its stored key: "only for one kind of video".
  const kinds = own.length ? own.map((k) => (kindNames ? `only for your videos of the kind "${kindShown(k, kindNames)}"` : "only for one kind of video")).join(" and ")
    : hasKindScope(p.formats ?? []) ? "only for one kind of video"
    : fixed.length ? `only for these kinds of video: ${fixed.map((x) => split(x)).join(", ")}` : "";
  const where = p.platforms?.length ? `only on ${p.platforms.map((x) => PLATFORM_WORDS[x] ?? split(x)).join(", ")}` : "";
  return [kinds, where].filter(Boolean).join(" and ");
}

/** Said on the row of a preference for a kind of video that no video in the profile has now. */
export const KIND_GONE = "No video in this profile has that kind now. It is kept until you remove it.";

/**
 * The limit on a preference that is not for every video of the brand, said on its row; "" when it has none. A cut
 * SOCIA makes names no content format or platform (lib/studioClips/server.ts sends neither), and a preference limited
 * to some of them is left out of a cut that names none (lib/editingKnowledge/retrieve.ts), so today no cut reads one;
 * the row says that, and does not promise a reading that never happens. For one of the brand's own kinds of video: which kind, by its name, and,
 * where no video has that kind any more, that it is kept until removed. What a cut does with it is the level's own
 * sentence (./supportLevel.ts), which follows whether any cut names a kind. `kind`: the view's (./profileView.ts
 * PreferenceView.kind); `known` false where no video has it now, null where that was not looked at.
 */
export function scopeWords(p: { formats?: readonly string[] | null; platforms?: readonly string[] | null; standing?: string; kind?: { key: string; name: string; known: boolean | null } | null; read?: boolean }): string {
  const where0 = p.platforms?.length ? ` Only on: ${p.platforms.map((x) => PLATFORM_WORDS[x] ?? split(x)).join(", ")}.` : "";
  // In the profile, by the kind's shown name (what a cut does with it is the level's own sentence).
  if (p.kind) return `Only for your videos of the kind "${p.kind.name}".${where0}${p.kind.known === false ? ` ${KIND_GONE}` : ""}`;
  // Without the profile (no name to hand, or an entry that is not one well-formed kind): never the stored key, and,
  // unless the view says a cut reads it, that none does, a "no" included.
  if (hasKindScope(p.formats ?? [])) return `Only for one kind of video.${where0}${p.read === true ? "" : ` ${KIND_UNREAD}`}`;
  const kinds = p.formats?.length ? `Only for these kinds of video: ${p.formats.map((x) => split(x)).join(", ")}.` : "";
  const where = p.platforms?.length ? `Only on: ${p.platforms.map((x) => PLATFORM_WORDS[x] ?? split(x)).join(", ")}.` : "";
  const both = [kinds, where].filter(Boolean).join(" ");
  if (!both) return "";
  // A rejection for some kinds of video or platforms is the exception: with no kind or platform named, retrieval
  // still tells the editing model to avoid it, in case the video is one of them (lib/editingKnowledge/retrieve.ts).
  // What SOCIA's cuts do not name: these fixed kinds of video (a cut may name one of the brand's OWN kinds, which is
  // another list: kindScope.ts), a platform, or both.
  const unnamed = p.formats?.length ? (p.platforms?.length ? "these kinds of video or a platform" : "these kinds of video") : "a platform";
  if (p.standing === "rejected") return `${both} SOCIA's cuts do not name ${unnamed}, so the editing model is told to avoid this on a new cut in case the video is one of them.`;
  return `${both} SOCIA's cuts do not name ${unnamed}, so no cut reads this today.`;
}

// --- A brand's own kinds of video (slice "kinds") -------------------------------------------------------------------

/** What a kind of video differs in from the brand as a whole (the rule compares each kind with the whole brand, its own videos included). */
export const kindDiffersWords = (what: string): string => `Differs from the brand as a whole in: ${what}.`;

/**
 * Said above the kinds of video: what each shows, and whether it can be answered. `levelSaid`: what the editor does
 * with an answer is said once under this (every answer has the same level), so this does not promise it of each.
 */
export function kindsLead(canAnswer: boolean, levelSaid = false): string {
  const lead = "The same measures within each kind, and what a look saw in its videos where enough of them were looked at. A kind is yours where you set it on a video; otherwise it is SOCIA's suggestion.";
  return canAnswer
    ? `${lead} An answer here is for that kind of video only, and is kept beside your answer for the brand as a whole.${levelSaid ? "" : " Each says what SOCIA's editor does with it."}`
    : `${lead} These cannot be answered yet.`;
}

/** After the level said once above the kinds of video: it is every answer's there. */
export const KIND_LEVEL_ALL = "That is so for every finding below.";

/**
 * The one level every answer under "By kind of video" has, where they all have the same one: said once above the
 * kinds in place of the same sentence on every finding. Null where no kind can be answered, where one finding at
 * most could be, and where two of them differ (each then says its own). Pure.
 */
export function sharedKindLevel(kinds: readonly { canAnswer: boolean; patterns: readonly LevelSaid[]; seen: { findings: readonly LevelSaid[] } | null }[]): { label: string; says: string } | null {
  const levels = kinds.filter((k) => k.canAnswer).flatMap((k) => [...k.patterns, ...(k.seen?.findings ?? [])]).filter((f) => f.usual).map((f) => f.level);
  const first = levels[0];
  if (!first || levels.length < 2) return null;
  return levels.every((l) => l.label === first.label && l.says === first.says) ? { label: first.label, says: first.says } : null;
}
type LevelSaid = { usual: unknown; level: { label: string; says: string } };

/** The notes every kind carries, where there are two kinds or more: said once above them, not under each. Pure. */
export function sharedKindNotes(kinds: readonly { notes: readonly string[] }[]): string[] {
  if (kinds.length < 2) return [];
  return kinds[0].notes.filter((n) => kinds.every((k) => k.notes.includes(n)));
}

/** Said of a kind's own finding in place of what the editor would do with it, while answers for a kind are not switched on. */
export const KIND_READ_ONLY = "Nothing. A finding for one kind of video reaches no cut, and answers for one kind of video are not switched on yet.";

/** Above a kind's findings from what a look saw: how many of its videos were looked at. */
export function seenKindLead(looked: { text: number; visual: number }): string {
  const n = (k: number) => `${k} ${k === 1 ? "video" : "videos"}`;
  const of = !looked.visual || !looked.text ? `still frames of ${n(looked.text || looked.visual)} of this kind`
    : `still frames of this kind's videos (${n(looked.text)} for the text on screen, ${n(looked.visual)} for the picture)`;
  return `Seen in this kind: what a model said it saw in ${of}, counted the same way as for the brand as a whole.`;
}

/**
 * Said once an answer for one kind of video is saved and read back: what was saved, then the SAVED preference's own
 * level as its row says it (the route's answer, ./preferenceViewLoad.ts), not the finding's. Where the level could
 * not be worked out, the row under Your preferences is pointed to.
 */
export function kindAnswerSaved(answer: "confirm" | "reject", level: { level: string; says: string } | null | undefined, confirmed: boolean, someParts = false): string {
  const lead = answer === "reject" ? "Saved as not your style for this kind of video. It is in your preferences now."
    : someParts ? "Saved as your style for this kind of video, with the parts you kept. It is in your preferences now."
    : "Saved as your style for this kind of video. It is in your preferences now.";
  if (!level) return `${lead} What SOCIA's editor does with it is said on it under Your preferences.`;
  return `${lead} ${levelSays(level, { notUsedYet: !confirmed })}`;
}

/**
 * Said of a preference for one of the brand's own kinds of video, whatever its standing, where its row is worded
 * without the profile's name for the kind and no cut reads it (a kind entry that is not well formed, which no cut ever
 * reads; or no cut names a kind). True in every state, so it does not say why.
 */
export const KIND_UNREAD = "No cut reads this, so it does not change your videos.";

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
      out.push({ path, section: SECTION_BY_PATH[path] ?? SECTION_WORDS[section] ?? sentenceCase(split(section)), label: sentenceCase(LEAF_WORDS[path] ?? split(leaf)), words: known(path, v) ?? valueWords(v, leaf) });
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
