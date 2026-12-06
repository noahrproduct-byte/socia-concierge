// How often speech and music are likely across a brand's own videos (Phase 3,
// workstream A, item A5). Pure: nothing is read or stored here, no model is
// called, nothing calls this yet, and no pattern here suggests a preference or
// reaches a cut.
//
// The evidence is what two detectors judged of each video's sound when its file
// was read (./readFile.ts, reader version 4): whether someone likely speaks
// (lib/voiceRead.ts) and whether music likely plays (lib/audio/features.ts).
// Those are likelihoods, not measurements, so every sentence here says
// "likely", and none says a video has speech or has music. A video the speech
// detector did not call speech may still have someone speaking in it: how often
// either detector is right over a whole video is not known.
//
// Which videos: the same ones the measured patterns count, chosen by the same
// function (./patterns.ts measuredVideos): the brand's own, each file once,
// none the customer took out, only those whose file SOCIA read. Of those, a
// video counts for speech only where its reading holds the speech judgement,
// and for music only where it holds the music one.
//
// The count, as for a thing seen or not in the frames (./visualPatterns.ts,
// the counting itself in ./countRule.ts): M is the videos with a judgement;
// fewer than PATTERN_RULE.minVideos state no pattern; N is the videos judged
// likely; the usual value ("likely") needs at least PATTERN_RULE.usualShare of
// them; the confidence word is PATTERN_RULE's. A video judged not likely is
// never in N, and "not likely" is never a usual value: a detector of unknown
// accuracy saying no in most videos is not a finding that they have none. The thresholds are SOCIA's own and were not tuned on real accounts.

import { MEASURE_LIMITS } from "./measure";
import { MORE_THAN_ONE, countOf, type Had } from "./countRule";
import { wasRead } from "./evidence";
import { PATTERN_RULE, confidenceOf, measuredVideos, type MeasuredVideo, type PatternConfidence } from "./patterns";
import { OWN_ORIGINS, type DnaVideo, type Measurements } from "./types";

export const AUDIO_KINDS = ["speech", "music"] as const;
export type AudioKind = (typeof AUDIO_KINDS)[number];

/** The two values a video can have for a kind. */
export const LIKELY = "likely";
export const NOT_LIKELY = "not_likely";

const PROPERTY: Record<AudioKind, "speechLikely" | "musicLikely"> = { speech: "speechLikely", music: "musicLikely" };
const NAME: Record<AudioKind, string> = { speech: "Speech", music: "Music" };
const nVideos = (n: number) => (n === 1 ? "1 video" : `${n} videos`);

export const AUDIO_NOTES = {
  noneRead: "None of the brand's own videos has been read, so nothing is known about whether speech or music is likely in them.",
  allTakenOut: "The brand's own videos that were read have all been taken out of the profile, so there is nothing to count.",
  notJudged: (k: AudioKind, n: number, of: number) => `${n} of the ${of} videos counted ${n === 1 ? "has" : "have"} no judgement of whether ${k} is likely on record, so ${n === 1 ? "it is" : "they are"} not counted for ${k}.`,
  tooFew: (k: AudioKind, n: number) => `Whether ${k} is likely was judged for ${n === 0 ? "none of the videos" : `only ${nVideos(n)}`}, so no pattern is stated for it.`,
  basis: "These counts come from two detectors' judgements of each video's sound, not from measurements. A video not judged likely may still have speech or music in it.",
  speech: MEASURE_LIMITS.speech,
  music: MEASURE_LIMITS.music,
} as const;

export type AudioPattern = {
  kind: AudioKind;
  /** The judgement counted: "speechLikely" or "musicLikely" (./types.ts measurements). */
  property: "speechLikely" | "musicLikely";
  /** In words: "Speech". */
  what: string;
  /** Observed, and not confirmed by anyone: it reaches no cut and suggests no preference. */
  status: "observed";
  /** At least three in five of the videos judged were judged likely. */
  usual: boolean;
  /** "likely" when usual, else null; never "not_likely". */
  value: typeof LIKELY | null;
  /** N of M: N judged likely, M judged at all. */
  seen: number;
  of: number;
  confidence: PatternConfidence;
  /** Both values as judged, most first. */
  counts: { value: string; videos: number }[];
  /** The videos judged likely, and the ones judged not likely. */
  agreeing: string[];
  differing: string[];
  /** Among the newest third of the videos judged that have a date, how many were judged likely; null under three dated. */
  recent: { seen: number; of: number } | null;
  says: string;
};

export type AudioPatterns = {
  /** The brand's own videos that count (./patterns.ts measuredVideos). */
  videos: number;
  patterns: AudioPattern[];
  notes: string[];
};

/** One video's value for a kind: likely, not likely, or null where its reading holds no judgement. */
function valueOf(m: Measurements | null | undefined, k: AudioKind): string | null {
  const v = m && typeof m === "object" ? (m as Record<string, unknown>)[PROPERTY[k]] : undefined;
  return v === true ? LIKELY : v === false ? NOT_LIKELY : null;
}

/** How often speech and music are likely across videos already chosen as evidence (measuredVideos). Pure; never throws. */
export function audioPatternsFrom(videos: MeasuredVideo[]): AudioPatterns {
  const list = Array.isArray(videos) ? videos.filter((v) => v && typeof v === "object") : [];
  if (!list.length) return { videos: 0, patterns: [], notes: [AUDIO_NOTES.noneRead] };
  const patterns: AudioPattern[] = [];
  const notes: string[] = [];
  for (const k of AUDIO_KINDS) {
    const had: Had[] = list.flatMap((v) => { const value = valueOf(v.measurements, k); return value ? [{ id: String(v.id), publishedAt: typeof v.publishedAt === "string" ? v.publishedAt : null, value }] : []; });
    if (had.length < list.length) notes.push(AUDIO_NOTES.notJudged(k, list.length - had.length, list.length));
    if (had.length < PATTERN_RULE.minVideos) { notes.push(AUDIO_NOTES.tooFew(k, had.length)); continue; }
    // As for a thing seen or not: "not likely" is counted as no single value, which is never in N and never usual.
    const tally = countOf(had, false);
    const { agreeing, differing, share, usual, recent } = countOf(had.map((x) => (x.value === LIKELY ? x : { ...x, value: MORE_THAN_ONE })), false);
    const counts = tally.counts;
    const n = agreeing.length;
    const says = `${NAME[k]} is likely in ${n === 0 ? "none" : n} of ${had.length} videos, by a detector's judgement of the sound.`;
    patterns.push({
      kind: k, property: PROPERTY[k], what: NAME[k], status: "observed", usual, value: usual && n > 0 ? LIKELY : null,
      seen: n, of: had.length, confidence: confidenceOf(had.length, share), counts,
      agreeing: agreeing.map((x) => x.id), differing: differing.map((x) => x.id), recent, says,
    });
  }
  notes.push(AUDIO_NOTES.basis, AUDIO_NOTES.speech, AUDIO_NOTES.music);
  return { videos: list.length, patterns, notes };
}

type Row = Pick<DnaVideo, "id" | "origin" | "fingerprint" | "excludedAt" | "createdAt" | "analysisStatus" | "measurements" | "publishedAt">;

/** How often speech and music are likely across a brand's own videos, from the rows as they stand. Pure; never throws. */
export function audioPatternsOf(rows: Row[]): AudioPatterns {
  const list = Array.isArray(rows) ? rows : [];
  const videos = measuredVideos(list);
  if (!videos.length && list.some((r) => OWN_ORIGINS.includes(r.origin) && wasRead(r))) return { videos: 0, patterns: [], notes: [AUDIO_NOTES.allTakenOut] };
  return audioPatternsFrom(videos);
}
