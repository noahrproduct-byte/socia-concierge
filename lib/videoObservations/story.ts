// How one of a customer's videos is told, as a model read it from the video's
// transcript alone, kept once on the shared store (./store.ts, kind
// "storytelling"). Pure: the model is asked elsewhere; this says what of its
// answer is kept.
//
// The model is sent the transcript cut into numbered segments (./speech.ts
// segmentsOf) and answers with segment numbers and words from fixed lists
// (./vocab.ts), never with times or quotes. Every time kept here is worked out
// from the words' own times. What is kept is a model's reading: a likelihood,
// never a measurement. No free text is kept, and nothing of the answer that
// cannot be placed in the transcript.

import { z } from "zod";
import { segmentsOf, type Segment } from "./speech";
import type { Transcript } from "./transcript";
import { ASK_KINDS, HOOK_ANGLES, STORY_ROLES } from "./vocab";

export const STORY_VERSION = 1;

export const CONFIDENCES = ["low", "medium", "high"] as const;
const confidence = z.enum(CONFIDENCES);
const segment = z.number().int();

/**
 * The model's answer, exactly. Anything else (another key, a time, a quote, a word not in a list, a segment that is
 * not a whole number) makes the answer unreadable, and an unreadable answer is a failed try.
 *   hook: the segment the spoken hook ends with (it starts at the first word), its angle, and how sure the model is;
 *   parts: what each stretch of segments does, in order, or "cannot_tell";
 *   ask: whether a call to action is said, the segment it is said in, what it asks for, and how sure the model is.
 */
export const storyAnswer = z.object({
  hook: z.object({ endSegment: segment, angle: z.enum([...HOOK_ANGLES, "cannot_tell"]), confidence }).strict(),
  parts: z.union([z.array(z.object({ role: z.enum(STORY_ROLES), fromSegment: segment, toSegment: segment }).strict()).min(1).max(20), z.literal("cannot_tell")]),
  ask: z.object({ said: z.enum(["yes", "no", "cannot_tell"]), segment: segment.nullable().optional(), kind: z.enum([...ASK_KINDS, "cannot_tell"]), confidence }).strict(),
}).strict();
export type StoryAnswer = z.infer<typeof storyAnswer>;

const index = z.number().int().min(0).max(100_000);
const sec = z.number().finite().min(0).max(36_000);
/** Where a stretch of the transcript is: its first and last word (indexes into the transcript's words, both included), and when those start and end. */
const span = { fromWord: index, toWord: index, startSec: sec, endSec: sec };

/** The shape a reading is kept in. A row's observations that do not parse against it are not one. */
export const storySchema = z.object({
  version: z.literal(STORY_VERSION),
  /** The spoken hook, from the first word; null when what the model said of it could not be kept (the notes say why). */
  hook: z.object({ ...span, angle: z.enum([...HOOK_ANGLES, "cannot_tell"]), confidence }).strict().nullable(),
  /** The parts in order; "cannot_tell" as the model said; null when none it gave could be kept. */
  parts: z.union([z.array(z.object({ role: z.enum(STORY_ROLES), ...span }).strict()).min(1).max(20), z.literal("cannot_tell")]).nullable(),
  /** A call to action said, and where; or that none is said, or that the model cannot tell; null when what it said could not be kept. */
  ask: z.union([
    z.object({ said: z.literal("yes"), ...span, kind: z.enum([...ASK_KINDS, "cannot_tell"]), confidence }).strict(),
    z.object({ said: z.enum(["no", "cannot_tell"]), confidence }).strict(),
  ]).nullable(),
  /** What it was read from: the transcript's version and how many words it had. */
  rests: z.object({ transcript: z.object({ version: z.number().int().min(1), words: z.number().int().min(1) }).strict() }).strict(),
  notes: z.array(z.string().max(300)).max(20),
}).strict();
export type Story = z.infer<typeof storySchema>;

/** A kept reading read back from a row, or null when it is not one. */
export function readStory(v: unknown): Story | null {
  const r = storySchema.safeParse(v);
  return r.success ? r.data : null;
}

export const STORY_NOTES = {
  hookNotSent: "The hook was said to end in a segment that was not sent, so it was not kept.",
  hookPastThird: "The hook was said to end after the first third of the video, so it was not kept.",
  partNotSent: "A part named a segment that was not sent, so it was not kept.",
  partBackwards: "A part ended before it began, so it was not kept.",
  partOverlaps: "A part overlapped the part before it or came before it, so it was not kept.",
  noParts: "None of the parts could be placed in the transcript.",
  askNoSegment: "A call to action was said to be said with no segment for it, so it was not kept.",
  askNotSent: "A call to action was said to be in a segment that was not sent, so it was not kept.",
  askSegmentIgnored: "A segment was given for a call to action that was not said to be said; it was not kept.",
} as const;
export const STORY_REFUSALS = {
  unreadable: "The answer is not in the shape that was asked for, so nothing of it was kept.",
  noWords: "The transcript has no words, so there is nothing to read for how the video is told.",
  nothingPlaced: "Nothing the answer said could be placed in the transcript, so nothing of it was kept.",
} as const;

export type StoryOutcome = { ok: true; story: Story } | { ok: false; error: string };

/** Where a run of segments is, from the words' own times. */
const where = (segs: Segment[], from: number, to: number) => ({ fromWord: segs[from - 1].from, toWord: segs[to - 1].to, startSec: segs[from - 1].startSec, endSec: Math.max(...segs.slice(from - 1, to).map((s) => s.endSec)) });

/**
 * The reading to keep from the model's answer about this transcript, or why none is kept. The answer's segment
 * numbers are this transcript's segments, as ./speech.ts segmentsOf cuts them, counted from 1. Dropped, each with a
 * note: anything that names a segment that was not sent; a part that ends before it begins, overlaps the part
 * before it or comes before it; a hook that ends after the first third of the video; a call to action said to be
 * said with no segment. A failed try: an answer that is not exactly the shape asked for, a transcript with no
 * words, or an answer of which nothing could be kept.
 */
export function storyFrom(answer: unknown, transcript: Pick<Transcript, "version" | "words" | "videoSec">): StoryOutcome {
  if (!transcript.words.length) return { ok: false, error: STORY_REFUSALS.noWords };
  const parsed = storyAnswer.safeParse(answer);
  if (!parsed.success) return { ok: false, error: STORY_REFUSALS.unreadable };
  const a = parsed.data;
  const segs = segmentsOf(transcript.words);
  const sent = (n: number | null | undefined): n is number => typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= segs.length;
  const notes: string[] = [];
  const note = (n: string) => { if (!notes.includes(n)) notes.push(n); };

  let hook: Story["hook"] = null;
  if (!sent(a.hook.endSegment)) note(STORY_NOTES.hookNotSent);
  else {
    const at = where(segs, 1, a.hook.endSegment);
    if (at.endSec > transcript.videoSec / 3) note(STORY_NOTES.hookPastThird);
    else hook = { ...at, angle: a.hook.angle, confidence: a.hook.confidence };
  }

  let parts: Story["parts"] = null;
  if (a.parts === "cannot_tell") parts = "cannot_tell";
  else {
    const kept: Exclude<Story["parts"], "cannot_tell" | null> = [];
    let upTo = 0;
    for (const p of a.parts) {
      if (!sent(p.fromSegment) || !sent(p.toSegment)) { note(STORY_NOTES.partNotSent); continue; }
      if (p.toSegment < p.fromSegment) { note(STORY_NOTES.partBackwards); continue; }
      if (p.fromSegment <= upTo) { note(STORY_NOTES.partOverlaps); continue; }
      kept.push({ role: p.role, ...where(segs, p.fromSegment, p.toSegment) });
      upTo = p.toSegment;
    }
    if (kept.length) parts = kept;
    else note(STORY_NOTES.noParts);
  }

  let ask: Story["ask"] = null;
  if (a.ask.said === "yes") {
    if (a.ask.segment == null) note(STORY_NOTES.askNoSegment);
    else if (!sent(a.ask.segment)) note(STORY_NOTES.askNotSent);
    else ask = { said: "yes", ...where(segs, a.ask.segment, a.ask.segment), kind: a.ask.kind, confidence: a.ask.confidence };
  } else {
    if (a.ask.segment != null) note(STORY_NOTES.askSegmentIgnored);
    ask = { said: a.ask.said, confidence: a.ask.confidence };
  }

  if (!hook && !parts && !ask) return { ok: false, error: STORY_REFUSALS.nothingPlaced };
  const story: Story = { version: STORY_VERSION, hook, parts, ask, rests: { transcript: { version: transcript.version, words: transcript.words.length } }, notes };
  const check = storySchema.safeParse(story);
  return check.success ? { ok: true, story: check.data } : { ok: false, error: STORY_REFUSALS.unreadable };
}
