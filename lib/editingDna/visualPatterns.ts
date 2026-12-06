// What the composition, editing techniques and colour of a brand's own videos
// have in common, with the evidence for it (Phase 3, workstream B, item B1).
// Pure: nothing is read or stored here, no model is called, and nothing calls
// this yet.
//
// The evidence is what a model said it saw in still frames of each video
// (lib/videoObservations/visual.ts): for composition and editing techniques,
// frame by frame; for colour, one answer for the whole video. This file counts,
// across the videos that were looked at, how many agree on each property, by
// the rule the text on screen is counted by (./textPatterns.ts, the counting
// itself in ./countRule.ts): "SOCIA should not turn a single observation into
// a permanent editing preference. Aggregate observations across multiple
// videos." "Preserve uncertainty rather than manufacturing consistency."
//
// Which videos: the same ones the measured patterns count, chosen by the same
// function (./patterns.ts measuredVideos), of which those with a look of at
// least one of the three kinds.
//
// What one video says about one property of its composition or editing
// techniques (framing, subject, angle, where the subject sits, people; layout,
// background, effect):
//   - Frames the model marked as low confidence are not counted, and "cannot
//     tell" is not a value.
//   - Fewer than VISUAL_RULE.minFrames frames left that tell the property: the
//     video has no value for it.
//   - Otherwise the video's value is the one told in the most of those frames.
//     Where two or more values are level for the most frames, the video has
//     "more than one value", which is no single value. Nothing is picked between
//     them.
//   - A video is counted for the kind at all only when it has at least
//     VISUAL_RULE.minFrames frames that the model did not mark low confidence.
// What one video says about a graphic (a sticker, an arrow, a progress bar, a
// logo, an interface screenshot, an illustration) is NOT by the most frames: a
// logo that shows in two frames of five is in the video. So a graphic is "seen"
// in a video when any frame that counts shows it, and "not seen" when at least
// VISUAL_RULE.minFrames frames told their graphics and none showed it. "Not
// seen" is said as that, never as "absent": the frames are a sample.
// What one video says about its colour (temperature, strength of colour,
// contrast, brightness, grade, and the first of its main colours): one answer
// for the video. If the model marked it low confidence, the video is not
// counted for colour; if not, and it said the frames change in colour from part
// to part ("consistent": "no"), it is not counted either. A note says how many
// of each. "Cannot tell" whether the frames agree does not leave a video out.
//
// The count, for one property, is the text's (./countRule.ts): M is the videos
// with a value or "more than one"; fewer than PATTERN_RULE.minVideos state no
// pattern; N is the videos sharing the most common single value ("more than
// one" is in M, never in N, and never the usual value); the main colour is
// shared by being within COLOR_NEAR of EACH OTHER on red, green and blue; ties
// go by an order that says nothing about the values; the usual value needs at
// least three in five; the counts are given value by value.
//
// What this cannot say: anything about cuts, transitions, speed or movement
// (stills show none of them, and no look keeps them); anything about a video
// that was not looked at; that something is absent from a video (the frames are
// a sample). No pattern here suggests a preference or reaches a cut. The
// thresholds are SOCIA's own and are stated; none was tuned on a real account,
// and no real answer from a model has been seen yet.

import { z } from "zod";
import {
  COLOR_VERSION, COMPOSITION_VERSION, GRAPHICS, TECHNIQUES_VERSION,
  colorAnswer, framedFrame, treatedFrame, type ColorLook, type Composition, type Techniques,
} from "@/lib/videoObservations/visual";
import { wasRead } from "./evidence";
import { COLOR_NEAR, MORE_THAN_ONE, countOf, isHex, type Had } from "./countRule";
import { PATTERN_RULE, confidenceOf, measuredVideos, type PatternConfidence } from "./patterns";
import { OWN_ORIGINS, type DnaVideo } from "./types";

export const VISUAL_RULE = {
  /**
   * The fewest frames that must tell a property, none of them marked low confidence, for a video to have a value
   * for it; and the fewest such frames for a video to be counted for composition or techniques at all. The frame
   * plan's own fewest frames for a video (./framePlan.ts FRAME_LIMITS.minFrames) is 3, so a short video whose
   * frames all tell a property can have a value; one or two frames are one or two observations, too few to say what
   * a video is like (the same reason a pattern needs three videos).
   */
  minFrames: 3,
  /** The main colour is counted with others within this of each other on each of red, green and blue (as text colours). */
  colorNear: COLOR_NEAR,
} as const;

const NO = "cannot_tell";
export const VISUAL_KINDS = ["composition", "techniques", "color"] as const;
export type VisualKind = (typeof VISUAL_KINDS)[number];
export { MORE_THAN_ONE };

export const KIND_WORDS: Record<VisualKind, string> = { composition: "Composition", techniques: "Editing techniques", color: "Colour" };
/** As it reads inside a sentence: "the composition of 2 videos". */
const kindWord = (k: VisualKind) => (k === "techniques" ? "editing techniques" : KIND_WORDS[k].toLowerCase());
/** "Composition was", "Editing techniques were". */
const was = (k: VisualKind) => (k === "techniques" ? "were" : "was");
const them = (k: VisualKind) => (k === "techniques" ? "them" : "it");
const nVideos = (n: number) => (n === 1 ? "1 video" : `${n} videos`);

type FramedKept = z.infer<typeof framedFrame> & { atSec: number };
type TreatedKept = z.infer<typeof treatedFrame> & { atSec: number };
type ColorKept = z.infer<typeof colorAnswer> & { frames: number };

type Property<T> = {
  key: string;
  /** In words, as it reads after "Composition:". */
  what: string;
  /** The value in one frame (or, for colour, the video); null where it does not say. */
  of: (x: T) => string | null;
  color?: boolean;
  words?: Readonly<Record<string, string>>;
  /**
   * A thing that is either seen in a frame or not (a graphic): the video's value is "seen" when any frame that
   * counts shows it, never by the most frames, and its sentences say "seen" and "not seen in the frames looked at".
   */
  sighting?: boolean;
};

/** The two values of a sighting. */
export const SEEN = "seen";
export const NOT_SEEN = "not_seen";

export const COMPOSITION_PROPERTIES: readonly Property<FramedKept>[] = [
  { key: "framing", what: "the framing", of: (f) => f.framing },
  { key: "subject", what: "what the frame is mainly of", of: (f) => f.subject, words: { person_to_camera: "a person to camera", person_not_to_camera: "a person not to camera", hands_or_process: "hands or a process", product_or_object: "a product or object", food_or_drink: "food or drink", place: "a place", screen_or_graphic: "a screen or graphic", text_only: "text only" } },
  { key: "angle", what: "the camera's angle", of: (f) => f.angle },
  { key: "subjectPlace", what: "where the subject sits", of: (f) => f.subjectPlace, words: { center: "the centre", left: "the left", right: "the right", upper: "the top", lower: "the bottom" } },
  { key: "people", what: "how many people can be seen", of: (f) => f.people, words: { none: "no one" } },
];

const GRAPHIC_WORDS: Record<(typeof GRAPHICS)[number], string> = {
  stickers_or_emoji: "a sticker or emoji", arrows_or_shapes: "an arrow or shape", progress_bar: "a progress bar", logo_or_watermark: "a logo or watermark", interface_screenshot: "an interface screenshot", illustration: "an illustration",
};
export const TECHNIQUES_PROPERTIES: readonly Property<TreatedKept>[] = [
  { key: "layout", what: "the layout", of: (f) => f.layout, words: { picture_in_picture: "picture in picture" } },
  { key: "background", what: "what is behind the subject", of: (f) => f.background, words: { as_filmed: "the place as filmed", blurred: "blurred", solid_color: "a solid colour", gradient: "a gradient" } },
  { key: "effect", what: "an effect over the picture", of: (f) => f.effect, words: { none: "none", strong_filter: "a strong filter", vignette: "a vignette", grain: "grain", glow: "a glow" } },
  // Each graphic is its own property: seen or not in a frame whose graphics were told (see sightingValue).
  ...GRAPHICS.map((g): Property<TreatedKept> => ({ key: `graphics.${g}`, what: GRAPHIC_WORDS[g], sighting: true, words: { [SEEN]: "seen", [NOT_SEEN]: "not seen in the frames looked at" }, of: (f) => (f.graphics === NO ? null : (f.graphics as readonly string[]).includes(g) ? SEEN : NOT_SEEN) })),
];

export const COLOR_PROPERTIES: readonly Property<ColorKept>[] = [
  { key: "temperature", what: "the colour temperature", of: (c) => c.temperature },
  { key: "saturation", what: "the strength of colour", of: (c) => c.saturation },
  { key: "contrast", what: "the contrast", of: (c) => c.contrast },
  { key: "brightness", what: "the brightness", of: (c) => c.brightness },
  { key: "grade", what: "the colour grade", of: (c) => c.grade, words: { none_apparent: "none apparent", warm_film: "a warm film look", cool_teal: "a cool teal look", black_and_white: "black and white", high_contrast: "a high contrast look", pastel: "a pastel look", other: "another look" } },
  // The first of the main colours, the most present one: counted by nearness, as text colours are.
  { key: "palette.main", what: "the main colour", of: (c) => c.palette[0] ?? null, color: true },
];

/** A value as it is said: "close up", "a solid colour", "#FFFFFF", "more than one value". */
export function visualValueWords(v: string, p?: Pick<Property<unknown>, "words">): string {
  if (v === MORE_THAN_ONE) return "more than one value";
  if (isHex(v)) return v.toUpperCase();
  return p?.words?.[v] ?? v.replace(/_/g, " ");
}

const min = VISUAL_RULE.minFrames;
export const VISUAL_NOTES = {
  noneLooked: "None of the brand's own videos that count here has been looked at, so nothing is known about their composition, editing techniques or colour.",
  allTakenOut: "The brand's own videos that were read and looked at have all been taken out of the profile, so there is nothing to count.",
  kindTooFew: (k: VisualKind, n: number) => `${KIND_WORDS[k]} ${was(k)} described for ${n === 0 ? "none of the videos looked at" : `only ${nVideos(n)}`}, so no pattern is stated for ${them(k)}.`,
  kindFewCounted: (k: VisualKind, read: number, counted: number) => `${KIND_WORDS[k]} ${was(k)} described for ${read} videos, and ${counted === 0 ? "none" : counted === 1 ? "only 1" : `only ${counted}`} of them can be counted, so no pattern is stated for ${them(k)}.`,
  tooFew: (k: VisualKind, what: string, n: number, of: number) => `${KIND_WORDS[k]}: ${what} has a value in ${n === 0 ? "none" : n === 1 ? "only 1" : `only ${n}`} of the ${of} videos counted, so no pattern is stated for it.`,
  fewFrames: (k: VisualKind, n: number) => `${nVideos(n)} had fewer than ${min} frames described for ${kindWord(k)}, so ${n === 1 ? "it was" : "they were"} not counted for ${them(k)}.`,
  framesUnsure: (k: VisualKind, n: number) => `${nVideos(n)} had fewer than ${min} frames whose ${kindWord(k)} the model did not mark as unsure, so ${n === 1 ? "it was" : "they were"} not counted for ${them(k)}.`,
  colorUnsure: (n: number) => `The model marked as unsure what it saw of the colour of ${nVideos(n)}, so ${n === 1 ? "it was" : "they were"} not counted for colour.`,
  colorChanges: (n: number) => `By the model's reading the colour of ${nVideos(n)} changes from part to part, so ${n === 1 ? "it was" : "they were"} not counted for colour.`,
  basis: `These counts come from what a model said it saw in still frames of each video. For composition, and for the layout, background and effect among the editing techniques, a video's value is the one seen in the most of its frames, from at least ${min} frames the model was not unsure of, and two values level for the most frames are more than one value. For colour, the model gave one answer for the whole video. Main colours within ${COLOR_NEAR} of each other on red, green and blue are counted together. Something not seen in a video's frames may still be in the video. Stills show nothing of cuts, transitions, speed or movement, and nothing here suggests a preference or changes a cut. A graphic is counted as seen in a video when any of those frames shows it; where none does, it was not seen in the frames looked at, which is not the same as not being in the video.`,
} as const;

export type VisualPattern = {
  kind: VisualKind;
  /** The property's key ("framing", "graphics.progress_bar", "palette.main"). */
  // For a graphic (a thing seen or not), `usual`, `value`, `seen`, `agreeing`, `differing` and `recent` are about
  // the videos it was SEEN in: `value` is "seen" when at least three in five of the videos show it and null
  // otherwise, and it is never "not_seen".
  property: string;
  /** In words: "Composition: the framing". */
  what: string;
  /** Observed, and not confirmed by anyone: it reaches no cut and suggests no preference. */
  status: "observed";
  /** At least three in five of the videos counted share it. */
  usual: boolean;
  /** The usual value; null when there is none. For the main colour, the most common colour of the group that shares it. */
  value: string | null;
  /** N of M, as for text (./textPatterns.ts TextPattern). */
  seen: number;
  of: number;
  confidence: PatternConfidence;
  counts: { value: string; videos: number }[];
  agreeing: string[];
  differing: string[];
  recent: { seen: number; of: number } | null;
  says: string;
};

export type VisualPatterns = {
  /** The brand's own videos that count and have a look of at least one of the three kinds. */
  looked: number;
  /** For each kind: the videos with a description of it, and of those the ones that can be counted. */
  kinds: { kind: VisualKind; described: number; counted: number; of: number; says: string }[];
  patterns: VisualPattern[];
  notes: string[];
};

export type VisualSeen = { composition?: unknown; techniques?: unknown; color?: unknown };
export type LookedVisual = { id: string; publishedAt: string | null } & VisualSeen;
/** What was seen in each file, by fingerprint, one map for each kind (the caller reads them for this customer's files). */
export type VisualSeenByFile = { composition: ReadonlyMap<string, Composition | unknown>; techniques: ReadonlyMap<string, Techniques | unknown>; color: ReadonlyMap<string, ColorLook | unknown> };

type Row = Pick<DnaVideo, "id" | "origin" | "fingerprint" | "excludedAt" | "createdAt" | "analysisStatus" | "measurements" | "publishedAt">;

/** The brand's own videos that count as evidence (./patterns.ts measuredVideos) with a look of any of the three kinds. Pure. */
export function lookedVisualVideos<T extends Row>(rows: T[], seen: VisualSeenByFile): LookedVisual[] {
  const fingerprints = new Map(rows.map((r) => [r.id, r.fingerprint]));
  return measuredVideos(rows).flatMap((v) => {
    const fp = fingerprints.get(v.id);
    if (!fp) return [];
    const got: VisualSeen = {};
    for (const k of VISUAL_KINDS) if (seen[k].has(fp)) got[k] = seen[k].get(fp);
    return Object.keys(got).length ? [{ id: v.id, publishedAt: v.publishedAt, ...got }] : [];
  });
}

// --- what a look keeps, and nothing else ---------------------------------------------------------------------------

const keptFramed = framedFrame.extend({ atSec: z.number() });
const keptTreated = treatedFrame.extend({ atSec: z.number() });
const keptColor = colorAnswer.extend({ version: z.literal(COLOR_VERSION), frames: z.number().int().min(1), notes: z.array(z.string()) });

/**
 * The frames of an observation as a look keeps them (visual.ts compositionFrom, techniquesFrom), or null where the
 * observation is not in that shape, and then the whole of it is passed over: not of the version asked for, no list
 * of frames, no frame at all or more than a look keeps, a frame described twice (a look keeps each once), or any
 * frame not in the shape (a look keeps none such, so the row was not written by one).
 */
function framesOf<F extends { frame: number }>(obs: unknown, version: number, frame: z.ZodType<F>): F[] | null {
  const o = obs as { version?: unknown; frames?: unknown } | null;
  if (!o || typeof o !== "object" || o.version !== version || !Array.isArray(o.frames) || !o.frames.length || o.frames.length > 60) return null;
  const kept: F[] = [];
  for (const f of o.frames) { const p = frame.safeParse(f); if (!p.success) return null; kept.push(p.data); }
  if (new Set(kept.map((f) => f.frame)).size !== kept.length) return null;
  return kept;
}

function colorOf(obs: unknown): ColorKept | null {
  const o = obs && typeof obs === "object" ? (obs as Record<string, unknown>) : null;
  const p = keptColor.safeParse(o);
  if (!p.success) return null;
  return { ...p.data, palette: p.data.palette.map((c) => c.toLowerCase()) };
}

/**
 * One video's value for one property from its frames: null with fewer than VISUAL_RULE.minFrames frames that tell
 * it (low confidence frames and "cannot tell" left out); the value told in the most frames; MORE_THAN_ONE where two
 * or more are level for the most.
 */
export function frameValue<F extends { confidence: string }>(frames: F[], of: (f: F) => string | null): string | null {
  const tally = new Map<string, number>();
  let told = 0;
  for (const f of frames) {
    if (f.confidence === "low") continue;
    const v = of(f);
    if (v == null || v === NO) continue;
    tally.set(v, (tally.get(v) ?? 0) + 1);
    told++;
  }
  if (told < VISUAL_RULE.minFrames) return null;
  const most = Math.max(...tally.values());
  const top = Array.from(tally).filter(([, n]) => n === most);
  return top.length === 1 ? top[0][0] : MORE_THAN_ONE;
}

/**
 * One video's value for a thing that is seen or not (a graphic): SEEN when any frame that counts shows it; NOT_SEEN
 * when at least VISUAL_RULE.minFrames frames told it and none showed it; null with fewer frames than that and no
 * sighting (too little was looked at to say it was not seen). Low confidence frames and "cannot tell" are left out.
 */
export function sightingValue<F extends { confidence: string }>(frames: F[], of: (f: F) => string | null): string | null {
  let told = 0;
  for (const f of frames) {
    if (f.confidence === "low") continue;
    const v = of(f);
    if (v == null || v === NO) continue;
    if (v === SEEN) return SEEN;
    told++;
  }
  return told >= VISUAL_RULE.minFrames ? NOT_SEEN : null;
}

type Counted<T> = { id: string; publishedAt: string | null; x: T };

/** The patterns in the composition, editing techniques and colour across videos already chosen as evidence. Pure; never throws. */
export function visualPatternsFrom(videos: LookedVisual[]): VisualPatterns {
  const list = Array.isArray(videos) ? videos : [];
  // A video was looked at only if something a look keeps is on record for it: an entry that is not in that shape
  // (a damaged row) is passed over, and does not make the video one that was looked at.
  const shaped = list.filter((v) => v && typeof v === "object" && (framesOf(v.composition, COMPOSITION_VERSION, keptFramed) || framesOf(v.techniques, TECHNIQUES_VERSION, keptTreated) || colorOf(v.color)));
  if (!shaped.length) return { looked: 0, kinds: [], patterns: [], notes: [VISUAL_NOTES.noneLooked] };
  const looked = shaped.length;
  const notes: string[] = [];
  const patterns: VisualPattern[] = [];
  const kinds: VisualPatterns["kinds"] = [];
  const read = shaped.map((v) => ({ id: String(v.id), publishedAt: typeof v.publishedAt === "string" ? v.publishedAt : null, v: v as VisualSeen }));

  const count = <T, P>(kind: VisualKind, counted: Counted<T>[], props: readonly Property<P>[], valueOf: (x: T, p: Property<P>) => string | null) => {
    for (const p of props) {
      const had: Had[] = counted.flatMap((c) => { const value = valueOf(c.x, p); return value == null ? [] : [{ id: c.id, publishedAt: c.publishedAt, value }]; });
      if (had.length < PATTERN_RULE.minVideos) { notes.push(VISUAL_NOTES.tooFew(kind, p.what, had.length, counted.length)); continue; }
      const tally = countOf(had, Boolean(p.color));
      // For a thing seen or not, every field is about the videos it was SEEN in, as its sentence is: `seen`,
      // `agreeing`, `recent` and the usual value count sightings, never the videos it was not seen in. (Counted
      // with the same rule, by treating "not seen" as no single value, which is never in N.) `counts` keeps both.
      const { group, agreeing, differing, share, usual, counts, inGroup, recent } = p.sighting
        ? { ...countOf(had.map((x) => (x.value === SEEN ? x : { ...x, value: MORE_THAN_ONE })), false), counts: tally.counts }
        : tally;
      const what = `${KIND_WORDS[kind]}: ${p.what}`;
      const words = (cs: { value: string; videos: number }[]) => cs.map((c) => `${visualValueWords(c.value, p)} in ${c.videos}`).join(", ");
      const near = `within ${COLOR_NEAR} of each other on red, green and blue`;
      let says: string;
      // A thing seen or not: said as how many videos it was seen in. "Not seen" is never said as absent.
      const sightings = had.filter((x) => x.value === SEEN).length;
      if (p.sighting) says = sightings === 0
        ? `${what} was not seen in the frames looked at of any of the ${had.length} videos.`
        : `${what} was seen in ${sightings} of ${had.length} videos${sightings < had.length ? `, and not in the frames looked at of the other ${had.length - sightings}` : ""}.`;
      else if (usual && group && inGroup.length > 1) says = `${what} is close to ${visualValueWords(group.value, p)} in ${agreeing.length} of ${had.length} videos (${words(inGroup)}, all ${near}).`;
      else if (usual && group) says = `${what} is ${visualValueWords(group.value, p)} in ${agreeing.length} of ${had.length} videos.`;
      else says = `${what} has no usual value across ${had.length} videos: ${words(counts)}.${p.color && inGroup.length > 1 ? ` At most ${agreeing.length} are ${near}.` : ""}`;
      patterns.push({
        kind, property: p.key, what, status: "observed", usual, value: usual && group ? group.value : null,
        seen: agreeing.length, of: had.length, confidence: confidenceOf(had.length, share), counts,
        agreeing: agreeing.map((x) => x.id), differing: differing.map((x) => x.id), recent, says,
      });
    }
  };

  /** Says how many videos the kind was described for and counted in, and whether there are enough to count. */
  const gate = (kind: VisualKind, described: number, counted: number, why: string[]): boolean => {
    if (described) kinds.push({ kind, described, counted, of: looked, says: `${KIND_WORDS[kind]} ${was(kind)} described for ${described} of ${looked} ${looked === 1 ? "video" : "videos"} looked at.` });
    let ok = true;
    if (described < PATTERN_RULE.minVideos) { notes.push(VISUAL_NOTES.kindTooFew(kind, described)); ok = false; }
    else if (counted < PATTERN_RULE.minVideos) { notes.push(VISUAL_NOTES.kindFewCounted(kind, described, counted)); ok = false; }
    notes.push(...why);
    return ok;
  };

  // Composition and techniques: frame by frame.
  const frameKind = <F extends { frame: number; confidence: string }>(kind: "composition" | "techniques", version: number, schema: z.ZodType<F>, props: readonly Property<F>[]) => {
    const described: Counted<F[]>[] = [];
    for (const r of read) { const f = framesOf(r.v[kind], version, schema); if (f) described.push({ id: r.id, publishedAt: r.publishedAt, x: f }); }
    const sure = (fs: F[]) => fs.filter((f) => f.confidence !== "low").length;
    // Exactly: too few frames described at all; else enough described and too few of them not marked low confidence.
    const few = described.filter((d) => d.x.length < min).length;
    const unsure = described.filter((d) => d.x.length >= min && sure(d.x) < min).length;
    const counted = described.filter((d) => sure(d.x) >= min);
    const why = [...(few ? [VISUAL_NOTES.fewFrames(kind, few)] : []), ...(unsure ? [VISUAL_NOTES.framesUnsure(kind, unsure)] : [])];
    if (gate(kind, described.length, counted.length, why)) count(kind, counted, props, (fs, p) => (p.sighting ? sightingValue(fs, p.of) : frameValue(fs, p.of)));
  };
  frameKind("composition", COMPOSITION_VERSION, keptFramed as z.ZodType<FramedKept>, COMPOSITION_PROPERTIES);
  frameKind("techniques", TECHNIQUES_VERSION, keptTreated as z.ZodType<TreatedKept>, TECHNIQUES_PROPERTIES);

  // Colour: one answer for the video.
  const described: Counted<ColorKept>[] = [];
  for (const r of read) { const c = colorOf(r.v.color); if (c) described.push({ id: r.id, publishedAt: r.publishedAt, x: c }); }
  // Low confidence first: a video both unsure and changing is counted once, as unsure.
  const unsure = described.filter((d) => d.x.confidence === "low").length;
  const changes = described.filter((d) => d.x.confidence !== "low" && d.x.consistent === "no").length;
  const counted = described.filter((d) => d.x.confidence !== "low" && d.x.consistent !== "no");
  const why = [...(unsure ? [VISUAL_NOTES.colorUnsure(unsure)] : []), ...(changes ? [VISUAL_NOTES.colorChanges(changes)] : [])];
  if (gate("color", described.length, counted.length, why)) {
    count("color", counted, COLOR_PROPERTIES, (c, p) => {
      const v = p.of(c);
      if (v == null || v === NO || (p.color && !isHex(v))) return null;
      return v;
    });
  }

  notes.push(VISUAL_NOTES.basis);
  return { looked, kinds, patterns, notes };
}

/** The patterns in the composition, editing techniques and colour of a brand's own videos, from the rows as they stand and what was seen in each file. Pure; never throws. */
export function visualPatternsOf(rows: Row[], seen: VisualSeenByFile): VisualPatterns {
  const videos = lookedVisualVideos(rows, seen);
  // As for text (./textPatterns.ts textPatternsOf): "taken out" only where one of the brand's own rows was read and
  // its file was looked at (any of the three kinds), and yet nothing is counted.
  const takenOut = (r: Row) => OWN_ORIGINS.includes(r.origin) && wasRead(r) && r.fingerprint != null && VISUAL_KINDS.some((k) => seen[k].has(r.fingerprint!));
  if (!videos.length && rows.some(takenOut)) return { looked: 0, kinds: [], patterns: [], notes: [VISUAL_NOTES.allTakenOut] };
  return visualPatternsFrom(videos);
}
