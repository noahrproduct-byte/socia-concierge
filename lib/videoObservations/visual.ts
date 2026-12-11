// What a model is asked to say about how a video is framed, what is laid over
// it, and how it is coloured, from the same still frames the text on screen is
// read from, and what of its answer is kept (Phase 3, workstream A). Pure: no
// model is called here.
//
// Noah, 2026-12-05: "Track analysis capabilities independently, including:
// Technical measurements. Typography and captions. Visual composition. Editing
// techniques. Color and aesthetics. Audio. Storytelling." "Reuse existing
// measurements, fingerprints, cached observations and authorized media where
// available." And before: "Do not claim to recognize exact fonts, animations
// or timing when the available evidence does not support that conclusion."
//
// Three kinds of observation, each its own row in the store of what was seen
// (./store.ts), each with its own version, so one can be looked at again
// without the others:
//   composition  what each frame shows: how close, of what, from where;
//   techniques   what was laid over or done to the picture in each frame that
//                a still can show: the layout, graphics, the background, a
//                heavy effect. NOT cuts, transitions, speed or movement: a
//                still shows none of them, and nothing here claims them;
//   color        the video's colours as its frames show them: the main ones,
//                and whether they are warm or cool, strong or muted.
// The same rules as for the text on screen (./typography.ts):
//   - every property may be answered "cannot_tell", and that is kept as it is;
//   - a frame that was not sent is not evidence: what is said of one is left
//     out, and a frame described twice is counted once (the first);
//   - every value kept is one of a fixed list or a colour. Nothing is free
//     text, so no words from the screen and no description of a person or a
//     brand can be kept;
//   - an answer that is not in the shape asked for keeps nothing and says so.
// What a model says here is what was SEEN in one video. No conclusion about
// anybody's style is drawn here.

import { z } from "zod";

const NO = "cannot_tell";
const tell = <T extends z.ZodTypeAny>(t: T) => z.union([t, z.literal(NO)]);
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const frameNo = z.number().int().min(0).max(999);
const sure = z.enum(["low", "medium", "high"]);

export const COMPOSITION_VERSION = 1;
export const TECHNIQUES_VERSION = 1;
export const COLOR_VERSION = 1;

// --- composition ---------------------------------------------------------------------------------------------------

export const FRAMINGS = ["extreme_close_up", "close_up", "medium", "wide", "extreme_wide"] as const;
export const SUBJECTS = ["person_to_camera", "person_not_to_camera", "hands_or_process", "product_or_object", "food_or_drink", "place", "screen_or_graphic", "text_only"] as const;
export const ANGLES = ["eye_level", "high", "low", "top_down"] as const;
export const PLACES = ["center", "left", "right", "upper", "lower"] as const;
export const PEOPLE = ["none", "one", "two", "several"] as const;

export const framedFrame = z.object({
  /** Which frame, by its place in the list that was sent (0 is the first). */
  frame: frameNo,
  /** How close the camera is to what the frame is of. */
  framing: tell(z.enum(FRAMINGS)),
  /** What the frame is mainly of. */
  subject: tell(z.enum(SUBJECTS)),
  /** Where the camera looks from. */
  angle: tell(z.enum(ANGLES)),
  /** Where in the frame the subject sits. */
  subjectPlace: tell(z.enum(PLACES)),
  /** How many people can be seen. */
  people: tell(z.enum(PEOPLE)),
  confidence: sure,
}).strict();
export const compositionAnswer = z.object({ frames: z.array(framedFrame).max(60) }).strict();
export type FramedFrame = z.infer<typeof framedFrame> & { atSec: number };
export type Composition = { version: typeof COMPOSITION_VERSION; frames: FramedFrame[]; notes: string[] };

// --- techniques ----------------------------------------------------------------------------------------------------

export const LAYOUTS = ["full_frame", "split_screen", "picture_in_picture", "collage", "letterboxed"] as const;
export const GRAPHICS = ["stickers_or_emoji", "arrows_or_shapes", "progress_bar", "logo_or_watermark", "interface_screenshot", "illustration"] as const;
export const BACKGROUNDS = ["as_filmed", "blurred", "solid_color", "gradient"] as const;
export const EFFECTS = ["none", "vignette", "grain", "glow", "strong_filter"] as const;

export const treatedFrame = z.object({
  frame: frameNo,
  /** How the picture is arranged in the frame. */
  layout: tell(z.enum(LAYOUTS)),
  /** Graphics laid over the picture in the edit, text apart (text is read on its own). Empty when there are none. */
  graphics: z.union([z.array(z.enum(GRAPHICS)).max(GRAPHICS.length), z.literal(NO)]),
  /** What is behind the subject: the place as filmed, or something done to it. */
  background: tell(z.enum(BACKGROUNDS)),
  /** An effect over the whole picture that a still shows. */
  effect: tell(z.enum(EFFECTS)),
  confidence: sure,
}).strict();
export const techniquesAnswer = z.object({ frames: z.array(treatedFrame).max(60) }).strict();
export type TreatedFrame = z.infer<typeof treatedFrame> & { atSec: number };
export type Techniques = { version: typeof TECHNIQUES_VERSION; frames: TreatedFrame[]; notes: string[] };

// --- colour --------------------------------------------------------------------------------------------------------

export const TEMPERATURES = ["warm", "neutral", "cool"] as const;
export const STRENGTHS = ["muted", "natural", "vivid"] as const;
export const CONTRASTS = ["low", "medium", "high"] as const;
export const LIGHTS = ["dark", "medium", "bright"] as const;
export const GRADES = ["none_apparent", "warm_film", "cool_teal", "black_and_white", "high_contrast", "pastel", "other"] as const;

export const colorAnswer = z.object({
  /** The main colours across the frames, the most present first. */
  palette: z.array(hex).max(5),
  temperature: tell(z.enum(TEMPERATURES)),
  saturation: tell(z.enum(STRENGTHS)),
  contrast: tell(z.enum(CONTRASTS)),
  brightness: tell(z.enum(LIGHTS)),
  /** A colour treatment that looks applied in the edit. */
  grade: tell(z.enum(GRADES)),
  /** Whether the frames look alike in colour, or change from part to part. */
  consistent: tell(z.enum(["yes", "no"])),
  confidence: sure,
}).strict();
export type ColorLook = Omit<z.infer<typeof colorAnswer>, "palette"> & { version: typeof COLOR_VERSION; palette: string[]; frames: number; notes: string[] };

// --- what is kept --------------------------------------------------------------------------------------------------

export const VISUAL_NOTES = {
  unreadable: "The answer was not in the shape asked for, so nothing was kept.",
  noFrames: "No frame was sent, so nothing can have been seen.",
  frameNotSent: (n: number) => `${n} ${n === 1 ? "frame that was not sent was" : "frames that were not sent were"} left out.`,
  frameTwice: (n: number) => `${n} ${n === 1 ? "frame was" : "frames were"} described more than once; the first description of each was kept.`,
  notAll: (seen: number, sent: number) => `${seen} of the ${sent} frames sent were described.`,
  none: "The answer described none of the frames that were sent, so nothing was kept.",
} as const;

/** The frames of an answer that were really sent, each once (the first description of it), in order, with its time. */
function keptFrames<T extends { frame: number }>(given: T[], frames: { atSec: number }[]): { kept: (T & { atSec: number })[]; notes: string[] } {
  const notes: string[] = [];
  const seen = new Set<number>();
  let [notSent, twice] = [0, 0];
  const kept: (T & { atSec: number })[] = [];
  for (const f of given) {
    if (f.frame >= frames.length) { notSent++; continue; }
    if (seen.has(f.frame)) { twice++; continue; }
    seen.add(f.frame);
    kept.push({ ...f, atSec: frames[f.frame].atSec });
  }
  kept.sort((a, b) => a.frame - b.frame);
  if (notSent) notes.push(VISUAL_NOTES.frameNotSent(notSent));
  if (twice) notes.push(VISUAL_NOTES.frameTwice(twice));
  // Nothing described of what was sent: the look saw nothing, and saying so is not a finished look.
  if (!kept.length && frames.length) return { kept, notes: [VISUAL_NOTES.none, ...notes] };
  if (kept.length < frames.length) notes.push(VISUAL_NOTES.notAll(kept.length, frames.length));
  return { kept, notes };
}

/** What is kept of a model's answer about how the frames are composed. Never throws. */
export function compositionFrom(answer: unknown, frames: { atSec: number }[]): Composition {
  if (!frames.length) return { version: COMPOSITION_VERSION, frames: [], notes: [VISUAL_NOTES.noFrames] };
  const parsed = compositionAnswer.safeParse(answer);
  if (!parsed.success) return { version: COMPOSITION_VERSION, frames: [], notes: [VISUAL_NOTES.unreadable] };
  const { kept, notes } = keptFrames(parsed.data.frames, frames);
  return { version: COMPOSITION_VERSION, frames: kept, notes };
}

/** What is kept of a model's answer about what was laid over or done to the picture. Never throws. */
export function techniquesFrom(answer: unknown, frames: { atSec: number }[]): Techniques {
  if (!frames.length) return { version: TECHNIQUES_VERSION, frames: [], notes: [VISUAL_NOTES.noFrames] };
  const parsed = techniquesAnswer.safeParse(answer);
  if (!parsed.success) return { version: TECHNIQUES_VERSION, frames: [], notes: [VISUAL_NOTES.unreadable] };
  const { kept, notes } = keptFrames(parsed.data.frames, frames);
  // Each graphic once, in the list's own order, whatever order the answer gave them in.
  const tidy = kept.map((f) => (f.graphics === NO ? f : { ...f, graphics: GRAPHICS.filter((g) => (f.graphics as readonly string[]).includes(g)) }));
  return { version: TECHNIQUES_VERSION, frames: tidy, notes };
}

/** What is kept of a model's answer about the video's colours. Never throws. */
export function colorFrom(answer: unknown, frames: { atSec: number }[]): ColorLook {
  const empty = (note: string): ColorLook => ({ version: COLOR_VERSION, palette: [], temperature: NO, saturation: NO, contrast: NO, brightness: NO, grade: NO, consistent: NO, confidence: "low", frames: 0, notes: [note] });
  if (!frames.length) return empty(VISUAL_NOTES.noFrames);
  const parsed = colorAnswer.safeParse(answer);
  if (!parsed.success) return empty(VISUAL_NOTES.unreadable);
  // Each colour once, as written in lower case, in the order given.
  const palette = Array.from(new Set(parsed.data.palette.map((c) => c.toLowerCase())));
  return { ...parsed.data, version: COLOR_VERSION, palette, frames: frames.length, notes: [] };
}

/**
 * Why what was kept is nothing at all, where it is: the answer could not be read, or it described none of the
 * frames that were sent. Either is a failed try, to be tried again, never a finished look. Null otherwise.
 */
export const nothingKept = (kept: { notes: string[] }): string | null => (kept.notes.includes(VISUAL_NOTES.unreadable) ? VISUAL_NOTES.unreadable : kept.notes.includes(VISUAL_NOTES.none) ? VISUAL_NOTES.none : null);
export const unreadable = (kept: { notes: string[] }): boolean => nothingKept(kept) !== null;

// --- what is asked -------------------------------------------------------------------------------------------------

const list = (xs: readonly string[]) => xs.map((x) => `"${x}"`).join(" | ");
/** The part of the answer's shape for each kind, and the rules that go with it. Words only: joined into one prompt by ./look.ts. */
export const VISUAL_ASK = {
  composition: {
    shape: `"composition": {"frames": [{"frame": the frame's number, "framing": ${list(FRAMINGS)}, "subject": ${list(SUBJECTS)}, "angle": ${list(ANGLES)}, "subjectPlace": ${list(PLACES)}, "people": ${list(PEOPLE)}, "confidence": "low" | "medium" | "high"}]}`,
    rules: 'For "composition": one entry for each frame, describing only what that frame shows: how close the camera is, what the frame is mainly of, where the camera looks from, where the subject sits, how many people can be seen.',
  },
  techniques: {
    shape: `"techniques": {"frames": [{"frame": the frame's number, "layout": ${list(LAYOUTS)}, "graphics": [any of ${list(GRAPHICS)}], "background": ${list(BACKGROUNDS)}, "effect": ${list(EFFECTS)}, "confidence": "low" | "medium" | "high"}]}`,
    rules: 'For "techniques": one entry for each frame, describing only what a still shows was laid over or done to the picture: its layout, graphics added in the edit (not text, and not things that are part of the scene), what is behind the subject, an effect over the whole picture. Use an empty list for no graphics. Say nothing about cuts, transitions, speed or movement: stills do not show them.',
  },
  color: {
    shape: `"color": {"palette": [up to 5 colours as "#rrggbb", the most present first], "temperature": ${list(TEMPERATURES)}, "saturation": ${list(STRENGTHS)}, "contrast": ${list(CONTRASTS)}, "brightness": ${list(LIGHTS)}, "grade": ${list(GRADES)}, "consistent": "yes" | "no", "confidence": "low" | "medium" | "high"}`,
    rules: 'For "color": the colours of the picture across all the frames together (not of text or graphics added in the edit), and whether a colour treatment looks applied.',
  },
} as const;
