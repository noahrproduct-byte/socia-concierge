// What a model is asked to say about the text on screen in a video's frames,
// and what of its answer is kept (Phase 3, part 14d). Pure: no model is
// called here. The asking (./look.ts) hands frames and this prompt to a model
// and gives its answer to `typographyFrom`.
//
// Noah, 2026-12-05, what to recognise: "font characteristics and closest
// supported font; font weight; relative text size; text color; alignment;
// position; line spacing; text hierarchy; shadows; outlines; background
// treatments; caption styles; keyword highlighting; caption grouping;
// differences between captions, headlines, supporting text, labels, calls to
// action and end cards. Where sufficient temporal evidence exists, identify
// caption timing and animation. Do not claim to recognize exact fonts,
// animations or timing when the available evidence does not support that
// conclusion."
//
// So:
//   - every property may be answered "cannot_tell", and that is kept as it is,
//     never turned into a default;
//   - a typeface NAME is kept only where the model says it is sure AND the
//     name is one of the editor's own fonts, and then it is kept as the editor
//     writes that font's name, not as the model wrote it. Any other name is
//     dropped: a free name is free text, and free text can repeat words from
//     the screen. The closest font the editor has is worked out by SOCIA's own
//     matcher at read time (`closestEditorFont`), never by the model, and says
//     itself whether it is exact or an approximation;
//   - each thing seen names the frames it was seen in; a frame that was not
//     sent is not evidence, and a thing left with no frame is dropped;
//   - how text comes on screen (animation) is never kept in this version,
//     whatever the model says: see below;
//   - when text was on screen is worked out from the frames' own times, here,
//     and is said as "seen from ... to ...", which is the frames looked at, not
//     when the text really appeared.
// The observation says what was SEEN in one video: how its text is styled. It
// keeps none of the words on screen (they can name a brand or a person, and
// the style does not need them): every value kept is one of a fixed list, a
// colour, a number, or the name of one of the editor's fonts. It draws no
// conclusion about anybody's style: that is the next part (14e).
//
// What this version does not give, though Noah asked for it "where sufficient
// temporal evidence exists": caption timing, and how text comes on. The frame
// plan takes single stills and no burst of frames, and two stills, however
// close, cannot tell one kind of movement from another (or from a cut between
// them). So there is no such evidence, and "animation" is kept as "cannot
// tell" for everything, whatever the answer says. Taking bursts on purpose,
// and judging movement from them, is not built. The field stays in the shape
// so that a later version can fill it.

import { z } from "zod";
import { matchFont, type FontCategory, type FontMatch, type LearnedFace } from "@/lib/studioClips/fontMatch";

export const TYPOGRAPHY_VERSION = 1;
export const TEXT_ROLES = ["caption", "headline", "supporting", "label", "call_to_action", "end_card"] as const;
export type TextRole = (typeof TEXT_ROLES)[number];
export const FONT_CATEGORIES = ["sans", "serif", "slab", "script", "mono", "display", "condensed", "rounded"] as const satisfies readonly FontCategory[];

const NO = "cannot_tell";
const tell = <T extends z.ZodTypeAny>(t: T) => z.union([t, z.literal(NO)]);
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const textElement = z.object({
  role: z.enum(TEXT_ROLES),
  /** The frames it was seen in, by their place in the list that was sent (0 is the first). */
  frames: z.array(z.number().int().min(0).max(999)).min(1).max(60),
  font: z.object({
    category: tell(z.enum(FONT_CATEGORIES)),
    width: tell(z.enum(["condensed", "normal", "wide"])),
    /**
     * A typeface's name, only where the model is sure of it; null otherwise. Kept only from an element the model
     * marked as high confidence, and only when it names one of the editor's fonts, in the editor's own spelling
     * (`typographyFrom`). So what is kept under this key is never free text.
     */
    name: z.string().trim().min(2).max(60).nullable(),
  }).strict(),
  weight: tell(z.enum(["thin", "light", "regular", "medium", "bold", "heavy"])),
  /** Against the frame: small is fine print, very_large fills much of the width. */
  size: tell(z.enum(["small", "medium", "large", "very_large"])),
  letterCase: tell(z.enum(["upper", "lower", "mixed"])),
  color: tell(hex),
  align: tell(z.enum(["left", "center", "right"])),
  position: tell(z.enum(["top", "upper_middle", "middle", "lower_middle", "bottom"])),
  lineSpacing: tell(z.enum(["tight", "normal", "loose"])),
  shadow: tell(z.enum(["none", "soft", "hard"])),
  outline: tell(z.enum(["none", "thin", "thick"])),
  outlineColor: tell(hex),
  background: tell(z.enum(["none", "box", "pill", "band", "per_line"])),
  backgroundColor: tell(hex),
  /** How some words are made to stand out from the rest of the same line. */
  highlight: tell(z.enum(["none", "color", "background", "weight", "size"])),
  highlightColor: tell(hex),
  /** For captions: how many words are on screen together. */
  grouping: tell(z.enum(["one_word", "two_or_three_words", "one_line", "two_lines", "more"])),
  /** How it comes on. Asked for the shape's sake and never kept in this version: always "cannot_tell" (`typographyFrom`). */
  animation: tell(z.enum(["none", "pop", "fade", "slide", "typewriter", "word_by_word", "other"])),
  confidence: z.enum(["low", "medium", "high"]),
}).strict();
export type TextElement = z.infer<typeof textElement>;

/** The most things one look keeps of a video. */
export const MAX_TEXT_ELEMENTS = 12;

export const typographyAnswer = z.object({
  /** Whether any text made in the edit is on screen in any frame (not text that is part of the scene: a shop sign, a label on a bottle). */
  hasText: z.boolean(),
  elements: z.array(textElement).max(MAX_TEXT_ELEMENTS),
  /** The roles from the most prominent on screen to the least, where more than one was seen. */
  hierarchy: z.array(z.enum(TEXT_ROLES)).max(TEXT_ROLES.length).optional(),
}).strict();

export type SeenElement = TextElement & {
  /** Worked out here from the frames' own times: the first and the last frame it was seen in. Not when it appeared. */
  seen: { firstSec: number; lastSec: number; frames: number };
};
export type Typography = {
  version: typeof TYPOGRAPHY_VERSION;
  hasText: boolean;
  elements: SeenElement[];
  hierarchy: TextRole[];
  /** What was left out of the model's answer, and why, in sentences. */
  notes: string[];
};

export const TYPOGRAPHY_NOTES = {
  unreadable: "The answer was not in the shape asked for, so nothing was kept.",
  noFrames: "No frame was sent, so nothing can have been seen.",
  frameNotSent: (n: number) => `${n} ${n === 1 ? "mention of a frame" : "mentions of frames"} that ${n === 1 ? "was" : "were"} not sent ${n === 1 ? "was" : "were"} left out.`,
  noEvidence: (n: number) => `${n} ${n === 1 ? "thing was" : "things were"} left out because no frame that was sent shows ${n === 1 ? "it" : "them"}.`,
  nameUnsure: (n: number) => `${n} typeface ${n === 1 ? "name was" : "names were"} left out because the model did not mark what it saw there as sure.`,
  nameNotEditors: (n: number) => `${n} typeface ${n === 1 ? "name was" : "names were"} left out because ${n === 1 ? "it is" : "they are"} not the name of one of the editor's fonts. A name is kept only from that list.`,
  animation: (n: number) => `How ${n === 1 ? "1 thing comes" : `${n} things come`} on screen was left as not known: single stills do not show movement, and this version does not judge it.`,
  hasNone: "The answer said there is no text made in the edit, and listed some all the same; the list was kept and the video is counted as having text.",
} as const;

/**
 * What is kept of a model's answer about one video's frames. `frames`: the frames that were sent, in order, with
 * the time each was taken at. Never throws: an answer that is not in the shape asked for keeps nothing and says so.
 */
export function typographyFrom(answer: unknown, frames: { atSec: number }[]): Typography {
  const empty = (note: string): Typography => ({ version: TYPOGRAPHY_VERSION, hasText: false, elements: [], hierarchy: [], notes: [note] });
  if (!frames.length) return empty(TYPOGRAPHY_NOTES.noFrames);
  const parsed = typographyAnswer.safeParse(answer);
  if (!parsed.success) return empty(TYPOGRAPHY_NOTES.unreadable);
  const notes: string[] = [];
  let [notSent, dropped, still, unsure, unlisted] = [0, 0, 0, 0, 0];
  const elements: SeenElement[] = [];
  for (const e of parsed.data.elements) {
    const sent = Array.from(new Set(e.frames)).filter((i) => i < frames.length).sort((a, b) => a - b);
    notSent += new Set(e.frames).size - sent.length;
    if (!sent.length) { dropped++; continue; }
    const times = sent.map((i) => frames[i].atSec);
    // No claim about movement is kept: stills do not show it.
    if (e.animation !== NO) still++;
    // A name is a strong claim: it is kept only where the model marked the whole reading as sure, and only when
    // it is one of the editor's fonts, written as the editor writes it. Anything else is free text and is dropped.
    let name: string | null = null;
    if (e.font.name !== null) {
      if (e.confidence !== "high") unsure++;
      else { const m = matchFont({ name: e.font.name }, { allowScript: true }); if (m.face === "exact") name = m.label; else unlisted++; }
    }
    elements.push({ ...e, font: { ...e.font, name }, frames: sent, animation: NO, seen: { firstSec: Math.min(...times), lastSec: Math.max(...times), frames: sent.length } });
  }
  if (notSent) notes.push(TYPOGRAPHY_NOTES.frameNotSent(notSent));
  if (dropped) notes.push(TYPOGRAPHY_NOTES.noEvidence(dropped));
  if (unsure) notes.push(TYPOGRAPHY_NOTES.nameUnsure(unsure));
  if (unlisted) notes.push(TYPOGRAPHY_NOTES.nameNotEditors(unlisted));
  if (still) notes.push(TYPOGRAPHY_NOTES.animation(still));
  if (!parsed.data.hasText && elements.length) notes.push(TYPOGRAPHY_NOTES.hasNone);
  const roles = new Set(elements.map((e) => e.role));
  // The order of prominence is kept only for roles that were seen, each once.
  const hierarchy = Array.from(new Set(parsed.data.hierarchy ?? [])).filter((r) => roles.has(r));
  return { version: TYPOGRAPHY_VERSION, hasText: parsed.data.hasText || elements.length > 0, elements, hierarchy, notes };
}

const WEIGHT: Record<Exclude<TextElement["weight"], typeof NO>, number> = { thin: 100, light: 300, regular: 400, medium: 500, bold: 700, heavy: 850 };

/**
 * The closest font SOCIA's editor has to one thing that was seen, by the editor's own matcher
 * (lib/studioClips/fontMatch.ts), which says itself whether it is exact or an approximation. Null where nothing was
 * seen of the face at all: the editor's default is not offered as a reading of a video.
 */
export function closestEditorFont(e: Pick<TextElement, "font" | "weight">): FontMatch | null {
  const face: LearnedFace = {
    category: e.font.category === NO ? null : e.font.category,
    width: e.font.width === NO ? null : e.font.width,
    weight: e.weight === NO ? null : WEIGHT[e.weight],
    name: e.font.name,
  };
  if (!face.category && !face.name && face.weight == null && !face.width) return null;
  const m = matchFont(face);
  // Only a name was read, and it is not one of the editor's fonts: the matcher falls back to the editor's default,
  // which says nothing about this video. That is not offered as "closest".
  if (!face.category && face.weight == null && !face.width && m.face !== "exact") return null;
  return m;
}

/** The shape of the answer about text, and the rules that go with it: used alone (typographyPrompt) and as one part of a look at several things at once (./look.ts). */
export const TYPOGRAPHY_ASK = {
  what: "Describe the TEXT THAT WAS ADDED IN THE EDIT: captions of what is said, headlines, supporting lines, labels, calls to action, an end card. Ignore text that is part of the scene itself (a shop sign, packaging, a screen in the shot).",
  shape: `{"hasText": boolean, "elements": [{"role": one of ${JSON.stringify(TEXT_ROLES)}, "frames": [the numbers of the frames it is visible in], "font": {"category": one of ${JSON.stringify(FONT_CATEGORIES)}, "width": "condensed" | "normal" | "wide", "name": a typeface name or null}, "weight": "thin" | "light" | "regular" | "medium" | "bold" | "heavy", "size": "small" | "medium" | "large" | "very_large", "letterCase": "upper" | "lower" | "mixed", "color": "#rrggbb", "align": "left" | "center" | "right", "position": "top" | "upper_middle" | "middle" | "lower_middle" | "bottom", "lineSpacing": "tight" | "normal" | "loose", "shadow": "none" | "soft" | "hard", "outline": "none" | "thin" | "thick", "outlineColor": "#rrggbb", "background": "none" | "box" | "pill" | "band" | "per_line", "backgroundColor": "#rrggbb", "highlight": "none" | "color" | "background" | "weight" | "size", "highlightColor": "#rrggbb", "grouping": "one_word" | "two_or_three_words" | "one_line" | "two_lines" | "more", "animation": "none" | "pop" | "fade" | "slide" | "typewriter" | "word_by_word" | "other", "confidence": "low" | "medium" | "high"}], "hierarchy": [roles, most prominent first]}`,
  rules: 'One element for each distinct treatment of text: the same look in several frames is one element with all those frames. For ANY property you cannot tell from these frames, answer "cannot_tell" instead of guessing; that is a good answer. Give a typeface name ONLY if you are sure of it; otherwise null. For how text comes on screen ("animation") answer "cannot_tell": single stills do not show movement. Do not describe the video, the people or the brand, and do not say whether anything is good.',
} as const;

/** How the frames are introduced, whatever is asked about them. */
export const framesLine = (frames: { atSec: number }[]): string =>
  `You are shown ${frames.length} still ${frames.length === 1 ? "frame" : "frames"} from one short video, in order (${frames.map((f, i) => `frame ${i}: ${f.atSec.toFixed(1)} s`).join("; ")}).`;

/** The words sent with the frames. `frames`: the time each frame was taken at, in the order they are sent. */
export function typographyPrompt(frames: { atSec: number }[]): string {
  return [
    framesLine(frames),
    TYPOGRAPHY_ASK.what,
    "Answer with one JSON object and nothing else, in exactly this shape:",
    TYPOGRAPHY_ASK.shape,
    `Rules. ${TYPOGRAPHY_ASK.rules}`,
  ].join("\n");
}
