// The words said in one of a customer's videos, as a speech recogniser wrote
// them down, kept once on the shared store of what is known about a video
// (./store.ts, kind "transcript"). Pure: nothing is fetched, sent or asked here.
//
// What is kept, and what is not:
//   - each word with its start and end in seconds and the recogniser's own
//     confidence, because reading the words again (./story.ts) and counting
//     from them (./speech.ts) need the times;
//   - no speaker labels, and no second copy of the text: the words are the text;
//   - how long the sound the recogniser heard was, and how long the video is,
//     so a reader can tell the words are this video's words.
// A transcript is held only under a customer's own file, never under a public
// post (./keys.ts mayHold). What the words mean is never decided here.
//
// A transcript is a recogniser's output: what is counted from it is "counted
// from the transcript", never measured. Words that are sung are written down
// like words that are spoken; ./speech.ts restsOnSpeech says when the words
// may be taken as said.

import { z } from "zod";
import { covers } from "@/lib/editingDna/measure";

export const TRANSCRIPT_VERSION = 1;

/** SOCIA's own limits for a transcript it keeps. */
export const TRANSCRIPT_LIMITS = {
  /** More words than this is not a short video's speech: the try fails and nothing is kept. */
  maxWords: 3000,
  /** The longest one word may be, in characters. */
  maxWordChars: 100,
  /** The most the length the recogniser reports may be rounded by, in seconds (see transcriptFrom's `heardStepSec`). */
  maxHeardStepSec: 1,
  /**
   * How far the length the recogniser reports may be from the length of the sound that was sent, when the recogniser
   * does not round: a tenth of a second, for how a decoder ends a stream. With rounding, the rounding (at most 1 s).
   */
  soundSlackSec: 0.1,
} as const;

/** Where a transcript came from: the recogniser was paid for this video's sound, or an editor clip of the same file already had one. */
export const TRANSCRIPT_SOURCES = ["transcribed", "editor_clip"] as const;
export type TranscriptSource = (typeof TRANSCRIPT_SOURCES)[number];

const seconds = z.number().finite().min(0).max(36_000);
/** One word: its text, its start and end in seconds, and the recogniser's confidence (0 to 1), or null when it gave none. */
export const heardWord = z.object({
  t: z.string().min(1).max(TRANSCRIPT_LIMITS.maxWordChars),
  s: seconds,
  e: seconds,
  c: z.number().min(0).max(1).nullable(),
}).strict().refine((w) => w.e >= w.s, { message: "A word ends before it starts." });
export type HeardWord = z.infer<typeof heardWord>;

/** The shape a transcript is kept in. A row's observations that do not parse against it are not a transcript. */
export const transcriptSchema = z.object({
  version: z.literal(TRANSCRIPT_VERSION),
  source: z.enum(TRANSCRIPT_SOURCES),
  provider: z.string().regex(/^[a-z0-9_-]{1,40}$/),
  language: z.string().regex(/^[a-z]{2,3}([-_][a-z0-9]{2,8})*$/i).nullable(),
  heardSec: z.number().finite().positive().max(36_000),
  videoSec: z.number().finite().positive().max(36_000),
  words: z.array(heardWord).max(TRANSCRIPT_LIMITS.maxWords),
  notes: z.array(z.string().max(300)).max(10),
}).strict();
export type Transcript = z.infer<typeof transcriptSchema>;

/** A kept transcript read back from a row, or null when it is not one. */
export function readTranscript(v: unknown): Transcript | null {
  const r = transcriptSchema.safeParse(v);
  return r.success ? r.data : null;
}

export const TRANSCRIPT_NOTES = {
  noWords: "No words were recognised in the sound.",
} as const;
/** Why a recogniser's answer was not kept. Each is a failed try: nothing of it is kept. */
export const TRANSCRIPT_REFUSALS = {
  shape: "The transcript is not in the shape a recogniser's answer comes in, so nothing of it was kept.",
  noLength: "The transcript does not say how long the sound it heard was, so nothing says it is this video's sound.",
  noVideoLength: "The video's length is not known, so nothing says the transcript is of this video.",
  heardNotSent: (heard: number, sent: number) => `The recogniser heard ${heard} s of sound and ${sent} s was sent, so the transcript is not of the sound that was sent.`,
  heardNotVideo: (heard: number, video: number) => `The recogniser heard ${heard} s of sound and the video is ${video} s long, so the transcript is not of this video's sound.`,
  pastEnd: (at: number, video: number) => `A word ends at ${at} s and the video is ${video} s long, so the transcript is not of this video.`,
  tooMany: (n: number) => `The transcript has ${n} words, more than the ${TRANSCRIPT_LIMITS.maxWords} SOCIA keeps for one video.`,
  outOfOrder: "The transcript's words are not in the order they were said, so nothing of it was kept.",
} as const;

/**
 * What a recogniser gives back, in the shape SOCIA's transcription code already uses (lib/transcribe/types.ts
 * Transcript; an editor clip keeps the same object in studio_clips.transcript). Times in milliseconds.
 */
const rawWord = z.object({
  text: z.string(),
  startMs: z.number().finite().min(0),
  endMs: z.number().finite().min(0),
  confidence: z.number().min(0).max(1).nullable().optional(),
}).passthrough();
const rawTranscript = z.object({
  provider: z.string(),
  language: z.string().nullable().optional(),
  words: z.array(rawWord),
  durationMs: z.number().finite().nullable().optional(),
}).passthrough();

export type TranscriptOutcome = { ok: true; transcript: Transcript } | { ok: false; error: string };

const r3 = (n: number) => Math.round(n * 1000) / 1000;
/** Two lengths are the same length by the reader's own rule (lib/editingDna/measure.ts covers), each way, widened by how much either may be rounded. */
const same = (a: number, b: number, step: number) => covers(a + step, b) && covers(b + step, a);

/**
 * The transcript to keep from a recogniser's answer, or why none is kept. Nothing of an answer is kept when:
 *   - it is not in the shape a recogniser's answer comes in, a word has no text, ends before it starts, or the words
 *     are not in the order they were said (by their starts);
 *   - it does not say how long the sound it heard was, or the video's length is not known;
 *   - the sound it heard is not the length of the video, by the reader's rule, each way; nor, when `soundSec` is
 *     given (the seconds of the sound that was sent), within `heardStepSec` of the sound sent (a tenth of a second
 *     when it does not round; never more than a second);
 *   - a word ends after the video does, by the same rule;
 *   - it has more than 3,000 words.
 * No words at all is a finished transcript, with a note that no words were recognised: that is not the same as no
 * speech (a recogniser can miss quiet or overlaid speech), and it is never said as such.
 *
 * `heardStepSec`: how much the length the recogniser reports may be rounded by, at most 1 s (a recogniser that
 * reports whole seconds). 0 unless the caller knows its recogniser rounds.
 */
export function transcriptFrom(raw: unknown, a: { videoSec: number | null | undefined; source: TranscriptSource; soundSec?: number | null; heardStepSec?: number }): TranscriptOutcome {
  const parsed = rawTranscript.safeParse(raw);
  if (!parsed.success) return { ok: false, error: TRANSCRIPT_REFUSALS.shape };
  const t = parsed.data;
  const provider = t.provider.trim().toLowerCase();
  if (!/^[a-z0-9_-]{1,40}$/.test(provider)) return { ok: false, error: TRANSCRIPT_REFUSALS.shape };
  if (!(typeof a.videoSec === "number" && Number.isFinite(a.videoSec) && a.videoSec > 0)) return { ok: false, error: TRANSCRIPT_REFUSALS.noVideoLength };
  if (!(typeof t.durationMs === "number" && t.durationMs > 0)) return { ok: false, error: TRANSCRIPT_REFUSALS.noLength };
  const step = Math.min(TRANSCRIPT_LIMITS.maxHeardStepSec, Math.max(0, Number.isFinite(a.heardStepSec) ? a.heardStepSec! : 0));
  const videoSec = r3(a.videoSec);
  const heardSec = r3(t.durationMs / 1000);
  // The sound sent is known exactly (its own length): what the recogniser heard is within its rounding of it, never
  // more than a second, and never by the wider rule used for a video's length below.
  if (a.soundSec != null) {
    const off = Number.isFinite(a.soundSec) ? Math.abs(heardSec - a.soundSec) : Number.NaN;
    if (!(Number.isFinite(a.soundSec) && a.soundSec > 0) || !(off <= Math.max(step, TRANSCRIPT_LIMITS.soundSlackSec) + 1e-6)) return { ok: false, error: TRANSCRIPT_REFUSALS.heardNotSent(heardSec, r3(Number(a.soundSec) || 0)) };
  }
  if (!same(heardSec, videoSec, step)) return { ok: false, error: TRANSCRIPT_REFUSALS.heardNotVideo(heardSec, videoSec) };
  if (t.words.length > TRANSCRIPT_LIMITS.maxWords) return { ok: false, error: TRANSCRIPT_REFUSALS.tooMany(t.words.length) };

  const words: HeardWord[] = [];
  for (const w of t.words) {
    const text = w.text.trim();
    if (!text || text.length > TRANSCRIPT_LIMITS.maxWordChars || w.endMs < w.startMs) return { ok: false, error: TRANSCRIPT_REFUSALS.shape };
    const word = { t: text, s: r3(w.startMs / 1000), e: r3(w.endMs / 1000), c: typeof w.confidence === "number" ? r3(w.confidence) : null };
    const before = words[words.length - 1];
    if (before && word.s < before.s) return { ok: false, error: TRANSCRIPT_REFUSALS.outOfOrder };
    if (!covers(videoSec, word.e)) return { ok: false, error: TRANSCRIPT_REFUSALS.pastEnd(word.e, videoSec) };
    words.push(word);
  }
  const language = typeof t.language === "string" && /^[a-z]{2,3}([-_][a-z0-9]{2,8})*$/i.test(t.language.trim()) ? t.language.trim().toLowerCase() : null;
  const kept: Transcript = { version: TRANSCRIPT_VERSION, source: a.source, provider, language, heardSec, videoSec, words, notes: words.length ? [] : [TRANSCRIPT_NOTES.noWords] };
  // What is kept is held to the kept shape itself, so nothing that passed the rules above can be kept in another shape.
  const check = transcriptSchema.safeParse(kept);
  return check.success ? { ok: true, transcript: check.data } : { ok: false, error: TRANSCRIPT_REFUSALS.shape };
}
