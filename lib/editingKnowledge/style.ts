// The shared editing style schema (brief section 12). A brand's preference
// (Library 1), a professional technique (Library 2) and a reference video's
// measured characteristics (Library 3) all describe style with this one shape,
// so they can be compared, resolved against each other and turned into the
// editor's real fields. Pure.
//
// Units, defined once:
//   - Time is seconds, as numbers. A range is {min, max} in the same unit.
//   - A position on the canvas is {x, y}, fractions 0..1 from the TOP-LEFT of
//     the frame. The editor only places text in a slot of the safe zone
//     (top | middle | bottom, lib/textPresets.ts TextSlot), so a position is
//     stored with the slot it falls in; the slot is what the editor can do today.
//   - Font size is a fraction of the canvas HEIGHT. On SOCIA's 1080x1920
//     composition 0.05 = 96 px; the same fraction holds at any resolution.
//   - Line and outline widths are fractions of the font size; letter spacing in em.
//   - Colours are "#RRGGBB" (stored lowercase).
//   - Colour adjustments (brightness, contrast, saturation) are -1..1, 0 = unchanged.
//   - Volume is 0..1 of full scale.
//   - Every section is optional and every object is strict: a description the
//     editor could not translate into an operation is refused, not stored.
//   - A part of a video is a third of its length: opening (the first third),
//     middle, ending (the last third). pacing.opening, .middle and .ending
//     describe the pace inside that third only.
//   - shotLengthCv is the spread of a video's shot lengths: their standard
//     deviation divided by their mean. 0 = every shot the same length.
//
// Two places are wider than one value for the whole video (Phase 3, brief
// sections 9 and 11):
//   - Typography by purpose. The flat typography leaves describe all on-screen
//     text; typography.headline, .supporting, .label, .callToAction, .endCard
//     and .animated each hold a look for that one kind of text. A look is how
//     the text looks, not where it sits: the slot of all text is
//     typography.slot and the call to action's is cta.placement, and there is
//     no second place for either. Captions keep their own section.
//   - Pacing by part of the video (above), beside the whole-video values.
//   - What was SEEN in the brand's own videos, kept in the words it was seen
//     in (Phase 3, workstreams B and C). A look at a video's frames says
//     "bold", "large", "lower middle", "close up", "a warm film look": words,
//     not the editor's numbers and settings. Nine places hold what a customer
//     confirms of that, one for each kind of text and one each for framing,
//     treatment and colour (SEEN_LEAVES below). Noah, 2026-12-05: "SOCIA's
//     knowledge system must not be limited by the current capabilities of its
//     video editor... Preserve these preferences so future editing engine
//     improvements can use them without requiring customers to rebuild their
//     profiles." The editor has no operation that takes such a description
//     (capability look_as_seen), nothing of one reaches a cut in a look's
//     words (retrieve.ts takes it out first), and a customer is told it is
//     "Learned and saved, but not yet supported by the editor". One
//     exception: three parts of the captions as seen name a choice the editor
//     already has a rule for, and are carried over into the editor's own
//     places for a cut (conflicts.ts SEEN_IN_EDITOR_TERMS, carriedFrom).
// A video's structure stays the sentence in storytelling.structure. An ordered
// list of beats would be a second place for the same fact, and nothing decides
// between two places that hold one fact.

import { z } from "zod";
import { CAPTION_ANIMATIONS, CAPTION_STYLES, FONTS } from "@/lib/studioClips/style";
import { TRANSITIONS } from "@/lib/studioClips/types";
import { ALIGNS, FONT_CATEGORIES, FONT_WIDTHS, GROUPINGS, HIGHLIGHTS, LETTER_CASES, LINE_SPACINGS, OUTLINES, POSITIONS, SHADOWS, SIZES, TEXT_BACKGROUNDS, WEIGHTS } from "@/lib/videoObservations/vocab";
import { ANGLES, BACKGROUNDS, CONTRASTS, EFFECTS, FRAMINGS, GRADES, GRAPHICS, LAYOUTS, LIGHTS, PEOPLE, PLACES, STRENGTHS, SUBJECTS, TEMPERATURES } from "@/lib/videoObservations/visual";
import type { HookStyle } from "@/lib/studio";

export const FORMATS = ["talking_head", "cinematic", "educational", "product_demo", "restaurant", "behind_the_scenes", "pov", "ugc", "documentary", "promotional"] as const;
export type ContentFormat = (typeof FORMATS)[number];
export const PLATFORMS = ["instagram", "tiktok", "youtube", "facebook"] as const;
export type Platform = (typeof PLATFORMS)[number];

/** Brief section 7's twelve hook categories. */
export const HOOK_KINDS = ["spoken", "visual", "text", "audio", "curiosity", "problem", "contrarian", "transformation", "demonstration", "storytelling", "authority", "emotional"] as const;
export type HookKind = (typeof HOOK_KINDS)[number];
/** The hook labels SOCIA's Studio already uses (lib/studio.ts HookStyle), reused, not redefined. */
export const HOOK_STYLES = ["curiosity", "direct", "local", "educational", "challenge", "story"] as const satisfies readonly HookStyle[];

const ids = <T extends readonly { id: string }[]>(xs: T) => xs.map((x) => x.id) as unknown as [T[number]["id"], ...T[number]["id"][]];

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Colours are #RRGGBB").transform((s) => s.toLowerCase());
const frac = z.number().min(0).max(1);
const signed = z.number().min(-1).max(1);
const sec = z.number().min(0).max(3600);
const short = z.string().trim().min(1).max(200);

/** A range in one unit; min never above max. */
export const rangeOf = (n: z.ZodNumber) => z.object({ min: n, max: n }).strict().refine((r) => r.min <= r.max, "min must not be above max");
const secRange = rangeOf(sec);

export const slot = z.enum(["top", "middle", "bottom"]);
export const point = z.object({ x: frac, y: frac }).strict();
/** How often something happens, used wherever the brief asks for a frequency or a liking. */
export const usage = z.enum(["none", "minimal", "moderate", "frequent"]);

/**
 * A font as SOCIA understands it. `match` says whether `family` is the exact
 * face seen or asked for, a close approximation (a reference's font SOCIA
 * cannot name for sure), or unknown. `supportedFontId` is the editor's font
 * (lib/studioClips/style.ts FONTS) used to render it, when there is one.
 */
export const font = z.object({
  family: short.optional(),
  category: z.enum(["sans", "serif", "display", "script", "mono"]),
  weight: z.number().int().min(100).max(900).multipleOf(100).optional(),
  proportions: z.enum(["condensed", "normal", "wide"]).optional(),
  traits: z.array(z.string().trim().min(1).max(40)).max(8).optional(),
  match: z.enum(["exact", "approximation", "unknown"]),
  supportedFontId: z.enum(ids(FONTS)).optional(),
}).strict();

/** A box behind text. kind "none" is a real choice (transparent). */
export const textBackground = z.object({
  kind: z.enum(["none", "box", "pill", "bar"]),
  color: hex.optional(),
  opacity: frac.optional(),
}).strict();

/** At least one key: an empty object says nothing and is refused. */
const says = (o: object): boolean => Object.values(o).some((v) => v !== undefined);

/** How text looks, apart from where it sits. */
const lookShape = {
  font: font.optional(),
  /** Fraction of canvas height (0.05 = 96 px at 1080x1920). */
  sizeFrac: z.number().min(0.005).max(0.3).optional(),
  color: hex.optional(),
  align: z.enum(["left", "center", "right"]).optional(),
  background: textBackground.optional(),
  italic: z.boolean().optional(),
  underline: z.boolean().optional(),
  outline: z.object({ color: hex.optional(), widthFrac: z.number().min(0).max(0.5).optional() }).strict().optional(),
  shadow: z.boolean().optional(),
  letterSpacingEm: z.number().min(-0.2).max(1).optional(),
  /** Multiple of the font size. */
  lineHeight: z.number().min(0.6).max(3).optional(),
  animation: z.enum(ids(CAPTION_ANIMATIONS)).optional(),
  case: z.enum(["as_written", "upper", "lower", "sentence", "title"]).optional(),
};

/**
 * The kinds of on-screen text a brand may style apart from each other (brief
 * section 9: opening headlines, supporting text, product labels, calls to
 * action, end cards, animated typography). Captions are their own section.
 */
export const TEXT_PURPOSES = ["headline", "supporting", "label", "callToAction", "endCard", "animated"] as const;
export type TextPurpose = (typeof TEXT_PURPOSES)[number];

/** The look of one kind of text. It says at least one thing. */
export const textLook = z.object(lookShape).strict().refine(says, "A look says at least one thing.");
export type TextLook = z.infer<typeof textLook>;

/**
 * One kind of text as a look at the brand's own videos saw it, in the look's own words
 * (lib/videoObservations/vocab.ts). Every part is optional and it says at least one thing. A colour that belongs to
 * something (an outline's, a background's, a highlight's) is a part of its own, as the look gives it. A typeface's
 * name is a name and nothing more: what the editor can do with it is worked out where it is used, never here.
 */
const seenTextShape = {
  font: z.object({ category: z.enum(FONT_CATEGORIES).optional(), width: z.enum(FONT_WIDTHS).optional(), name: z.string().trim().min(2).max(60).optional() }).strict().refine(says, "A typeface says at least one thing.").optional(),
  weight: z.enum(WEIGHTS).optional(),
  size: z.enum(SIZES).optional(),
  letterCase: z.enum(LETTER_CASES).optional(),
  color: hex.optional(),
  align: z.enum(ALIGNS).optional(),
  position: z.enum(POSITIONS).optional(),
  lineSpacing: z.enum(LINE_SPACINGS).optional(),
  shadow: z.enum(SHADOWS).optional(),
  outline: z.enum(OUTLINES).optional(),
  outlineColor: hex.optional(),
  background: z.enum(TEXT_BACKGROUNDS).optional(),
  backgroundColor: hex.optional(),
  highlight: z.enum(HIGHLIGHTS).optional(),
  highlightColor: hex.optional(),
};
const AS_SEEN = "What was seen says at least one thing.";
export const textAsSeen = z.object(seenTextShape).strict().refine(says, AS_SEEN);
/** Captions also say how many words are on screen together. */
export const captionsAsSeen = z.object({ ...seenTextShape, grouping: z.enum(GROUPINGS).optional() }).strict().refine(says, AS_SEEN);
export type TextAsSeen = z.infer<typeof captionsAsSeen>;

/** How the picture is framed, as a look saw it (lib/videoObservations/visual.ts composition). */
export const framingAsSeen = z.object({
  framing: z.enum(FRAMINGS).optional(),
  subject: z.enum(SUBJECTS).optional(),
  angle: z.enum(ANGLES).optional(),
  subjectPlace: z.enum(PLACES).optional(),
  people: z.enum(PEOPLE).optional(),
}).strict().refine(says, AS_SEEN);
/** What was done to the picture in the edit, as a look saw it (visual.ts techniques). `graphics`: the ones seen; a graphic that was not seen is not listed, which is not a wish to leave it out. */
export const treatmentAsSeen = z.object({
  layout: z.enum(LAYOUTS).optional(),
  background: z.enum(BACKGROUNDS).optional(),
  effect: z.enum(EFFECTS).optional(),
  graphics: z.array(z.enum(GRAPHICS)).min(1).max(GRAPHICS.length).refine((g) => new Set(g).size === g.length, "Each graphic once.").optional(),
}).strict().refine(says, AS_SEEN);
/** The picture's colour in words, as a look saw it (visual.ts colour). The measured ranges (pictureBrightness and the rest) are numbers from the file; these are a model's words about frames. */
export const colorAsSeen = z.object({
  temperature: z.enum(TEMPERATURES).optional(),
  saturation: z.enum(STRENGTHS).optional(),
  contrast: z.enum(CONTRASTS).optional(),
  brightness: z.enum(LIGHTS).optional(),
  grade: z.enum(GRADES).optional(),
  mainColor: hex.optional(),
}).strict().refine(says, AS_SEEN);

// The look of all text, with where it sits. The fields are in the order they have always been in, so a value
// parses to the same thing, key for key, as before the looks by kind were added.
const { font: lookFont, sizeFrac: lookSize, color: lookColor, align: lookAlign, ...lookRest } = lookShape;
export const typography = z.object({
  font: lookFont,
  sizeFrac: lookSize,
  color: lookColor,
  align: lookAlign,
  slot: slot.optional(),
  position: point.optional(),
  ...lookRest,
  headline: textLook.optional(),
  supporting: textLook.optional(),
  label: textLook.optional(),
  callToAction: textLook.optional(),
  endCard: textLook.optional(),
  animated: textLook.optional(),
  /** Each kind of text as a look at the brand's own videos saw it (SEEN_LEAVES). Captions' is captions.seen. */
  headlineSeen: textAsSeen.optional(),
  supportingSeen: textAsSeen.optional(),
  labelSeen: textAsSeen.optional(),
  callToActionSeen: textAsSeen.optional(),
  endCardSeen: textAsSeen.optional(),
}).strict();

export const captions = z.object({
  /** The editor's caption style (lib/studioClips/style.ts CAPTION_STYLES). */
  style: z.enum(ids(CAPTION_STYLES)).optional(),
  font: font.optional(),
  color: hex.optional(),
  placement: z.object({ slot: slot, position: point.optional() }).strict().optional(),
  sizeFrac: z.number().min(0.005).max(0.3).optional(),
  wordsPerPage: z.number().int().min(1).max(12).optional(),
  highlight: z.object({ mode: z.enum(["none", "selective", "every_word"]), color: hex.optional() }).strict().optional(),
  animation: z.enum(ids(CAPTION_ANIMATIONS)).optional(),
  background: textBackground.optional(),
  case: z.enum(["as_spoken", "upper", "lower", "sentence"]).optional(),
  /** Captions as a look at the brand's own videos saw them, in the look's own words (SEEN_LEAVES). */
  seen: captionsAsSeen.optional(),
}).strict();

const cutsPerMinRange = rangeOf(z.number().min(0).max(600));
export const RHYTHMS = ["slow", "steady", "fast"] as const;

/** The pace inside one third of a video (brief section 11: "a fast opening, a slower explanation and an energetic ending"). It says at least one thing. */
export const pacePart = z.object({
  avgShotSec: secRange.optional(),
  cutsPerMin: cutsPerMinRange.optional(),
  rhythm: z.enum(RHYTHMS).optional(),
}).strict().refine(says, "A part's pace says at least one thing.");
export type PacePart = z.infer<typeof pacePart>;
export const PACE_PARTS = ["opening", "middle", "ending"] as const;
export type PacePartName = (typeof PACE_PARTS)[number];

export const pacing = z.object({
  durationSec: secRange.optional(),
  avgShotSec: secRange.optional(),
  openingShotSec: secRange.optional(),
  cutsPerMin: cutsPerMinRange.optional(),
  rhythm: z.enum(RHYTHMS).optional(),
  slowMotion: usage.optional(),
  speedRamps: usage.optional(),
  /** The first third of the video's length. */
  opening: pacePart.optional(),
  middle: pacePart.optional(),
  /** The last third of the video's length. */
  ending: pacePart.optional(),
  /** Standard deviation of the shot lengths divided by their mean; 0 = every shot the same length. */
  shotLengthCv: rangeOf(z.number().min(0).max(10)).optional(),
}).strict();

export const shots = z.object({
  framing: z.array(z.enum(["extreme_close", "close", "medium", "wide", "overhead", "pov"])).max(6).optional(),
  cameraMovement: z.enum(["static", "handheld", "smooth", "mixed"]).optional(),
  broll: usage.optional(),
  /** What the first shot shows, in words ("the finished dish, close"). */
  opening: short.optional(),
}).strict();

export const composition = z.object({
  subject: point.optional(),
  /** Margin kept clear of platform buttons, fraction of the frame. */
  safeMarginFrac: z.number().min(0).max(0.3).optional(),
  logo: z.object({ use: z.boolean(), slot: slot.optional(), position: point.optional() }).strict().optional(),
  consistency: short.optional(),
  /** The framing, and what was done to the picture in the edit, as a look at the brand's own videos saw them (SEEN_LEAVES). */
  seen: framingAsSeen.optional(),
  treatmentSeen: treatmentAsSeen.optional(),
}).strict();

const transitionId = z.enum(ids(TRANSITIONS));
export const transitions = z.object({
  /** Ids from the editor's transition list (lib/studioClips/types.ts TRANSITIONS). */
  preferred: z.array(transitionId).max(11).optional(),
  avoid: z.array(transitionId).max(11).optional(),
  frequency: usage.optional(),
}).strict();

export const audio = z.object({
  musicGenres: z.array(z.string().trim().min(1).max(40)).max(8).optional(),
  tempoBpm: rangeOf(z.number().min(20).max(300)).optional(),
  energy: z.enum(["low", "medium", "high"]).optional(),
  soundEffects: usage.optional(),
  voiceover: z.enum(["none", "own_voice", "ai_voice", "any"]).optional(),
  musicVolume: frac.optional(),
  beatSync: z.boolean().optional(),
  ducking: z.boolean().optional(),
  /**
   * How loud the finished video's sound measures, as a range of integrated loudness in LUFS (EBU R 128; nearer 0
   * is louder). A measurement of the whole sound (lib/editingDna/look.ts), not the level of one part of it.
   */
  loudnessLufs: rangeOf(z.number().min(-70).max(5)).optional(),
}).strict();

export const color = z.object({
  brandColors: z.array(hex).max(8).optional(),
  /** A named grade or look, in words ("warm, low contrast"). */
  grade: short.optional(),
  brightness: signed.optional(),
  contrast: signed.optional(),
  saturation: signed.optional(),
  /**
   * How the finished video's picture measures, each as a range on a scale of 100 (lib/editingDna/look.ts): its
   * brightness (0 black, 100 white), its contrast (0 flat, 100 the widest there is), the strength of its colour
   * (0 grey; no colour reaches 100, and a pure red measures about 72) and its colour balance (below 0 is cooler,
   * towards blue; above 0 is warmer, towards red and orange; no colour reaches either end). These say where a picture ends up, whatever was
   * done to get it there; the three adjustments above say how far to push one, and `grade` names a look in
   * words. A measured range names no grade, filter or preset, and nothing compares it with those other leaves
   * (MEASURED_LEAVES below): a brand can hold "bright, punchy colour" and a measured strength of colour of 10 to
   * 15, and both are kept.
   */
  pictureBrightness: rangeOf(z.number().min(0).max(100)).optional(),
  pictureContrast: rangeOf(z.number().min(0).max(100)).optional(),
  pictureSaturation: rangeOf(z.number().min(0).max(100)).optional(),
  pictureWarmth: rangeOf(z.number().min(-100).max(100)).optional(),
  /** The picture's colour in words, as a look at the brand's own videos saw it (SEEN_LEAVES). */
  seen: colorAsSeen.optional(),
}).strict();

/**
 * The leaves that say how a finished video measures. Each has:
 *   gloss   what the number is (how the finished picture or sound measures, and on what scale), for the editing
 *           model, which is otherwise given a bare path and two numbers. Short: it has to fit a line of the block. It
 *           also says what the model cannot know: no check measures a cut against the range, and (for the picture)
 *           nothing compares the range with a look in words or an adjustment. It does NOT say the range is unchecked
 *           against other preferences in general: at its own place it is ranked against every other source like any
 *           value (conflicts.ts), and the block may name it as the one that won.
 *   beside  the leaves that speak about the same property another way (an adjustment, a look in words). A measured
 *           range and one of those cannot be compared by any rule, so a contradiction between them is not detected.
 *           What is done instead: the person is told when they hold both (lib/editingDna/answers.ts besideMeasured),
 *           and the model is told by the gloss. (A range the customer REJECTED reaches the model as something to
 *           avoid, with its numbers and the preference's own name and without the gloss: lib/editingKnowledge/
 *           conflicts.ts writes that line.)
 * The gloss names the scale and does not say "measured": a range typed by hand sits at the same place as one
 * SOCIA measured, and the model must not read a person's wish as a measurement of their videos.
 * Loudness has no leaf beside it: `audio.musicVolume` is the level of the music alone, not of the whole sound.
 */
const ON_A_CUT = "not checked on a cut";
const UNCHECKED = `${ON_A_CUT} or against a grade or adjustment`;
export const MEASURED_LEAVES: Record<string, { gloss: string; beside: readonly string[] }> = {
  "color.pictureBrightness": { gloss: `0 black to 100 white; ${UNCHECKED}`, beside: ["color.brightness", "color.grade"] },
  "color.pictureContrast": { gloss: `0 flat to 100 widest; ${UNCHECKED}`, beside: ["color.contrast", "color.grade"] },
  "color.pictureSaturation": { gloss: `0 grey, pure red about 72; ${UNCHECKED}`, beside: ["color.saturation", "color.grade"] },
  "color.pictureWarmth": { gloss: `below 0 is cooler; ${UNCHECKED}`, beside: ["color.grade"] },
  "audio.loudnessLufs": { gloss: `in LUFS, nearer 0 louder; ${ON_A_CUT}`, beside: [] },
};

/**
 * The places that hold what a look at the brand's own videos saw, in the look's own words. Each has:
 *   of      what it is about: one kind of text (a look's role), or one of the three things a look says of the
 *           picture;
 *   beside  the other places of this schema that can say the same thing another way (a hex colour, a slot, a
 *           font, a grade, a look for one kind of text, a measured range). Not all of them are places the editor
 *           has a setting for.
 *           One fact can so be held twice, once as seen and once at another place. Nothing compares the two.
 *           The person is told when they hold both (lib/editingDna/answers.ts besideSeen). A place here reaches no
 *           cut as it is (lib/editingKnowledge/retrieve.ts takes it out first); what the other places do on a cut
 *           is theirs. For the captions, the three parts whose word names an editor's choice exactly are carried
 *           over into those places, and only where nothing else of the brand's speaks there (conflicts.ts carriedFrom).
 */
export const SEEN_LEAVES: Record<string, { of: "caption" | "headline" | "supporting" | "label" | "call_to_action" | "end_card" | "composition" | "techniques" | "color"; beside: readonly string[] }> = {
  "captions.seen": { of: "caption", beside: ["captions.style", "captions.font", "captions.color", "captions.placement", "captions.sizeFrac", "captions.wordsPerPage", "captions.highlight", "captions.background", "captions.case"] },
  "typography.headlineSeen": { of: "headline", beside: ["typography.headline"] },
  "typography.supportingSeen": { of: "supporting", beside: ["typography.supporting"] },
  "typography.labelSeen": { of: "label", beside: ["typography.label"] },
  "typography.callToActionSeen": { of: "call_to_action", beside: ["typography.callToAction", "cta.placement"] },
  "typography.endCardSeen": { of: "end_card", beside: ["typography.endCard"] },
  "composition.seen": { of: "composition", beside: ["shots.framing", "composition.subject"] },
  "composition.treatmentSeen": { of: "techniques", beside: ["composition.logo", "animation.effects", "animation.avoidEffects"] },
  "color.seen": { of: "color", beside: ["color.grade", "color.brightness", "color.contrast", "color.saturation", "color.brandColors", "color.pictureBrightness", "color.pictureContrast", "color.pictureSaturation", "color.pictureWarmth"] },
};

export const animation = z.object({
  zoom: usage.optional(),
  motionEffects: usage.optional(),
  effects: z.array(z.string().trim().min(1).max(40)).max(12).optional(),
  avoidEffects: z.array(z.string().trim().min(1).max(40)).max(12).optional(),
}).strict();

export const storytelling = z.object({
  opening: short.optional(),
  structure: short.optional(),
  productPresentation: short.optional(),
  ending: short.optional(),
}).strict();

export const hooks = z.object({
  kinds: z.array(z.enum(HOOK_KINDS)).max(12).optional(),
  styles: z.array(z.enum(HOOK_STYLES)).max(6).optional(),
}).strict();

export const cta = z.object({
  kind: z.enum(["follow", "comment", "save", "share", "visit", "buy", "book", "dm", "none"]).optional(),
  placement: slot.optional(),
  timing: z.enum(["start", "middle", "end"]).optional(),
}).strict();

export const styleSpec = z.object({
  typography: typography.optional(),
  captions: captions.optional(),
  pacing: pacing.optional(),
  shots: shots.optional(),
  composition: composition.optional(),
  transitions: transitions.optional(),
  audio: audio.optional(),
  color: color.optional(),
  animation: animation.optional(),
  storytelling: storytelling.optional(),
  hooks: hooks.optional(),
  cta: cta.optional(),
}).strict();

export type StyleSpec = z.infer<typeof styleSpec>;
export type FontSpec = z.infer<typeof font>;
export type StyleCategory = keyof StyleSpec;
export const STYLE_CATEGORIES = Object.keys(styleSpec.shape) as StyleCategory[];

/** The sections that need the picture to observe. Audio does not. */
export const VISUAL_SECTIONS: readonly StyleCategory[] = STYLE_CATEGORIES.filter((c) => c !== "audio");

/**
 * The editor capability each style leaf needs (ids of the capability map),
 * where one exists. A leaf without an entry has no editor operation yet.
 */
export const STYLE_CAPABILITY: Record<string, string> = {
  "typography.slot": "text_slot",
  "typography.position": "text_free_position",
  "typography.background": "text_background_video_wide",
  "typography.font": "font_video_wide",
  "typography.headline": "text_look_per_purpose",
  "typography.supporting": "text_look_per_purpose",
  "typography.label": "text_look_per_purpose",
  "typography.callToAction": "text_look_per_purpose",
  "typography.animated": "text_look_per_purpose",
  "typography.endCard": "text_look_per_purpose",
  "captions.highlight": "caption_word_highlight",
  "captions.style": "caption_style",
  "captions.placement": "caption_placement",
  "captions.wordsPerPage": "caption_words_per_page",
  "captions.background": "text_background_video_wide",
  "pacing.avgShotSec": "cut_trim_reorder",
  "pacing.openingShotSec": "cut_trim_reorder",
  "pacing.cutsPerMin": "cut_trim_reorder",
  "pacing.opening": "cut_trim_reorder",
  "pacing.middle": "cut_trim_reorder",
  "pacing.ending": "cut_trim_reorder",
  "pacing.shotLengthCv": "cut_trim_reorder",
  "pacing.slowMotion": "speed_change",
  "pacing.speedRamps": "speed_ramp",
  "shots.broll": "broll_over_voice",
  "transitions.preferred": "transitions",
  "transitions.frequency": "transitions",
  "audio.musicVolume": "music_volume",
  "audio.beatSync": "beat_sync",
  "color.grade": "color_grade",
  "color.brightness": "color_grade",
  "color.contrast": "color_grade",
  "color.saturation": "color_grade",
  // What was seen in the brand's own videos, in a look's words: the editor has no operation that takes it.
  ...Object.fromEntries(Object.keys(SEEN_LEAVES).map((path) => [path, "look_as_seen"])),
};
