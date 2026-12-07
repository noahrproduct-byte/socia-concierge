// What a brand's own videos have in common in what was HEARD in them and in how
// they are told, with the evidence for it, as four findings a customer can
// answer (heard step 2b). Pure: nothing is read or stored here and no model is
// called.
//
// The evidence, for each video:
//   - its transcript (lib/videoObservations/transcript.ts): the words a speech
//     recogniser wrote down, with their times. What is counted from it
//     (lib/videoObservations/speech.ts speechFacts) is "counted from the
//     transcript": a count of a recogniser's output, never a measurement;
//   - a model's reading of that transcript (lib/videoObservations/story.ts):
//     the spoken hook's angle, the roles of the parts in order, and whether a
//     call to action is said, what it asks for and where. Every time in it was
//     worked out from the words' own times; no time or quote of the model's is
//     kept, and none is used here;
//   - for the opening and a call to action on screen, what a model said it saw
//     in still frames (the stored typography and composition observations).
//
// Which videos: the brand's own that count, each file once, read, none taken
// out (./patterns.ts measuredVideos, as for every other pattern), of which
// those with a transcript on record.
//
// When a video counts for anything SAID (the speech numbers, words in the
// first seconds, the hook's angle, the parts, a call to action said): only
// where its transcript has at least 10 words AND the reader judged speech
// likely in its sound (speech.ts restsOnSpeech). A recogniser writes down the
// words of a song as it does speech, so a video with words and no likely
// speech counts for nothing said. "No words were recognised" is not "no
// speech", and is never said as such: such a video is simply not counted.
//
// What one video says about one part:
//   - A number (the share of the video with words said, words a minute, when
//     the first word comes, pauses a minute): speech.ts speechFacts. Words a
//     minute and pauses a minute are not given from too little speech, so a
//     video can have the share and not the rate.
//   - A word from a fixed list (the hook's angle, what the first frame is of,
//     what a call to action said asks for, when it comes, the role the video
//     ends on). A reading the model marked as low confidence is not counted,
//     and "cannot tell" is not a value. The first frame's subject is the first
//     frame looked at, only where it is within the opening (TOLD_RULE) and the
//     model did not mark it as unsure.
//   - A structure: the roles of the parts, in order, two parts in a row with
//     the same role counted as one (one stretch said in two pieces is the same
//     structure). Two videos agree only where the whole sequence is the same.
//   - A sighting (words said in the opening, text on screen in the opening, a
//     call to action said, a call to action on screen): "seen" or "not seen".
//     "Not seen" is never a usual value: it is counted among the videos that
//     tell the part and never among those that agree. Text on screen is "not
//     seen" in the opening only where a frame within the opening was looked at
//     and the look kept no text there; a call to action is "not seen" on screen
//     only where the look kept no call to action or end card anywhere. "Not
//     seen" in still frames is not "absent from the video".
//   - When a call to action comes: the third of the video its first word is
//     said in, or the third of the first frame it was seen on screen in. Where
//     a video has both and they differ, it has more than one value, which is
//     never the usual value.
//
// The count, for one part, is the rule every pattern has (./countRule.ts):
// at least PATTERN_RULE.minVideos videos tell it, and a usual value needs at
// least three in five of them to agree. Words and sightings by countOf; numbers
// by countNear (the middle value, and a fixed distance either side of it:
// TOLD_RULE.near; words a minute a quarter either side, as the length and the
// pace are).
//
// One finding for each place of the schema (lib/editingKnowledge/style.ts
// TOLD_LEAVES), with its parts. As for what a look saw (./seenFindings.ts,
// whose header says the rule in full), the answer AS A WHOLE is counted too: M
// the videos that tell every kept part, N those that agree on every kept part,
// and a part is kept only where the set with it still stands (M at least three,
// N at least three in five of M) and does not go from five videos or more to
// fewer. The parts most videos agree on are tried first, ties in their order
// here.
//
// What a confirmed finding does on a cut: nothing. The editor has no operation
// that takes any of it (lib/editingKnowledge/capabilities.ts as_told), so a
// customer is told it is "Learned and saved, but not yet supported by the
// editor", and what a preference says at these places is taken out before a
// cut's knowledge is put together (lib/editingKnowledge/conflicts.ts
// withoutSeen). The thresholds are SOCIA's own and are stated; none was tuned
// on a real account, and no real transcript or reading has been counted yet.

import { z } from "zod";
import { TOLD_LEAVES, VIDEO_THIRDS, styleSpec, type FoundFrom, type StyleSpec } from "@/lib/editingKnowledge/style";
import { restsOnSpeech, speechFacts, type SpeechFacts } from "@/lib/videoObservations/speech";
import { readStory, type Story } from "@/lib/videoObservations/story";
import { readTranscript, type Transcript } from "@/lib/videoObservations/transcript";
import { TYPOGRAPHY_VERSION, textElement } from "@/lib/videoObservations/typography";
import { COMPOSITION_VERSION, framedFrame } from "@/lib/videoObservations/visual";
import type { ASK_KINDS, StoryRole } from "@/lib/videoObservations/vocab";
import { MORE_THAN_ONE, countNear, countOf, type Had, type HadNumber, type NearScale } from "./countRule";
import { wasRead } from "./evidence";
import { PATTERN_RULE, confidenceOf, measuredVideos, type PatternConfidence } from "./patterns";
import type { SeenPart } from "./seenFindings";
import { OWN_ORIGINS, type DnaVideo } from "./types";

export const TOLD_RULE = {
  /** The opening, in seconds from the start: words said in it, text on screen in it, the first frame looked at in it. */
  openingSec: 3,
  /** For a number, how far either side of the middle value a video may be and agree. Words a minute: a quarter either side. */
  near: { share: 0.15, startsSec: 0.5, pausesPerMin: 2 },
} as const;

export type ToldOf = (typeof TOLD_LEAVES)[string]["of"];
/** The place each finding is kept at ("heard" → "audio.heard"). */
export const TOLD_PATH = Object.fromEntries(Object.entries(TOLD_LEAVES).map(([path, v]) => [v.of, path])) as Record<ToldOf, string>;
const TOLD_ORDER: readonly ToldOf[] = ["heard", "hook", "story", "ask"];

/** What each finding is called. It becomes the name of the preference an answer makes. */
export const TOLD_NAMES: Record<ToldOf, string> = {
  heard: "Speech, as counted from this brand's transcripts",
  hook: "Openings, as found in this brand's videos",
  story: "How videos are told, as read from this brand's transcripts",
  ask: "Calls to action said or shown, as found in this brand's videos",
};
/** How each finding's parts are named in a sentence about one of them: "Speech: the pace of speech ...". */
const LEAD: Record<ToldOf, string> = { heard: "Speech", hook: "Openings", story: "How videos are told", ask: "Calls to action" };

export const SEEN = "seen";
export const NOT_SEEN = "not_seen";
const NO = "cannot_tell";
const OPENING = TOLD_RULE.openingSec;

const ROLE_WORDS: Record<StoryRole, string> = { hook: "hook", setup: "setup", problem: "problem", main_points: "main points", payoff: "payoff", call_to_action: "call to action", sign_off: "sign off", other: "something else" };
const ASK_WORDS: Record<(typeof ASK_KINDS)[number], string> = { follow: "to follow", comment: "to comment", save: "to save", share: "to share", visit: "to visit", buy: "to buy", book: "to book", dm: "to send a direct message" };
const THIRD_WORDS: Record<(typeof VIDEO_THIRDS)[number], string> = { start: "the first third", middle: "the middle third", end: "the last third" };
/** The role a video ends on, as it reads after "the last part is". */
const END_WORDS: Record<StoryRole, string> = { hook: "the hook", setup: "the setup", problem: "the problem", main_points: "the main points", payoff: "the payoff", call_to_action: "a call to action", sign_off: "a sign off", other: "something else" };
const SUBJECT_WORDS: Record<string, string> = { person_to_camera: "a person to camera", person_not_to_camera: "a person not to camera", hands_or_process: "hands or a process", product_or_object: "a product or object", food_or_drink: "food or drink", place: "a place", screen_or_graphic: "a screen or graphic", text_only: "text only" };

// --- one video ----------------------------------------------------------------------------------------------------

/** One video, with what is on record for it, read and checked. */
type Heard = {
  id: string;
  publishedAt: string | null;
  /** The video's length: the reading of its file's, else the transcript's. */
  lengthSec: number | null;
  transcript: Transcript;
  facts: SpeechFacts;
  /** Its words may be taken as said (speech.ts restsOnSpeech). */
  said: boolean;
  /** The reading of how it is told, where it is of this transcript. */
  story: Story | null;
  /** The text a look kept, where it is in the shape a look keeps, with the times of the frames that look was given. */
  text: { elements: z.infer<typeof keptElement>[]; frameTimes: number[] | null } | null;
  /** The first frame a look described the composition of, where in the shape a look keeps. */
  firstFrame: z.infer<typeof keptFramed> | null;
};

const keptElement = textElement.extend({ seen: z.object({ firstSec: z.number(), lastSec: z.number(), frames: z.number().int().min(1) }) });
const keptFramed = framedFrame.extend({ atSec: z.number() });

/** The text a look kept, or null where the observation is not in that shape (one element that is not is enough: what it said cannot be ruled out). */
function textOf(obs: unknown, frames: unknown): Heard["text"] {
  const o = obs as { version?: unknown; elements?: unknown } | null;
  if (!o || typeof o !== "object" || o.version !== TYPOGRAPHY_VERSION || !Array.isArray(o.elements) || o.elements.length > 12) return null;
  const elements: z.infer<typeof keptElement>[] = [];
  for (const e of o.elements) { const p = keptElement.safeParse(e); if (!p.success) return null; elements.push(p.data); }
  // The frames the look was given (the row's own record of them): only these say what was looked at and when.
  const times = Array.isArray(frames) ? frames.map((f) => (f && typeof f === "object" ? (f as { atSec?: unknown }).atSec : undefined)) : null;
  const frameTimes = times && times.length && times.every((t): t is number => typeof t === "number" && Number.isFinite(t) && t >= 0) ? times : null;
  return { elements, frameTimes };
}

/** The earliest frame a look described the composition of, or null where the observation is not in the shape a look keeps. */
function firstFrameOf(obs: unknown): Heard["firstFrame"] {
  const o = obs as { version?: unknown; frames?: unknown } | null;
  if (!o || typeof o !== "object" || o.version !== COMPOSITION_VERSION || !Array.isArray(o.frames) || !o.frames.length || o.frames.length > 60) return null;
  const kept: z.infer<typeof keptFramed>[] = [];
  for (const f of o.frames) { const p = keptFramed.safeParse(f); if (!p.success) return null; kept.push(p.data); }
  return kept.reduce((a, b) => (b.atSec < a.atSec ? b : a));
}

/** What is on record for each file, by its fingerprint (the caller reads it for this customer's files only). */
export type ToldByFile = {
  transcript: ReadonlyMap<string, unknown>;
  storytelling: ReadonlyMap<string, unknown>;
  /** The typography observation and the frames the look was given (the row's `frames`). */
  typography: ReadonlyMap<string, { observations: unknown; frames: unknown }>;
  composition: ReadonlyMap<string, unknown>;
};
export const emptyToldByFile = (): ToldByFile => ({ transcript: new Map(), storytelling: new Map(), typography: new Map(), composition: new Map() });

type Row = Pick<DnaVideo, "id" | "origin" | "fingerprint" | "excludedAt" | "createdAt" | "analysisStatus" | "measurements" | "publishedAt">;

/** Counts kept while the videos are read, for the notes. */
type Read = { videos: Heard[]; notOfTranscript: number };

function heardVideos<T extends Row>(rows: T[], by: ToldByFile): Read {
  const fingerprints = new Map(rows.map((r) => [r.id, r.fingerprint]));
  let notOfTranscript = 0;
  const videos = measuredVideos(rows).flatMap((v): Heard[] => {
    const fp = fingerprints.get(v.id);
    const transcript = fp ? readTranscript(by.transcript.get(fp)) : null;
    if (!fp || !transcript) return [];
    const m = v.measurements ?? {};
    const facts = speechFacts(transcript);
    const said = restsOnSpeech({ words: facts.words, speechLikely: m.speechLikely });
    let story = by.storytelling.has(fp) ? readStory(by.storytelling.get(fp)) : null;
    // A reading counts only as a reading of the transcript on record: the same version, the same number of words.
    if (story && (story.rests.transcript.version !== transcript.version || story.rests.transcript.words !== transcript.words.length)) { story = null; notOfTranscript++; }
    const typo = by.typography.get(fp);
    const lengthSec = typeof m.durationSec === "number" && m.durationSec > 0 ? m.durationSec : transcript.videoSec;
    return [{ id: v.id, publishedAt: v.publishedAt, lengthSec, transcript, facts, said, story, text: typo ? textOf(typo.observations, typo.frames) : null, firstFrame: by.composition.has(fp) ? firstFrameOf(by.composition.get(fp)) : null }];
  });
  return { videos, notOfTranscript };
}

const third = (atSec: number, lengthSec: number | null): (typeof VIDEO_THIRDS)[number] | null => {
  if (!(typeof lengthSec === "number" && lengthSec > 0) || atSec < 0 || atSec > lengthSec) return null;
  return atSec < lengthSec / 3 ? "start" : atSec < (2 * lengthSec) / 3 ? "middle" : "end";
};
const sure = (c: string) => c !== "low";
const ASKED = new Set(["call_to_action", "end_card"]);

/** Text on screen in the opening: seen (a sure element first seen in it), not seen (a frame in it was looked at and no text was kept there), else nothing to say. */
function textAtOpening(v: Heard): string | null {
  if (!v.text) return null;
  const early = v.text.elements.filter((e) => e.seen.firstSec <= OPENING);
  if (early.some((e) => sure(e.confidence))) return SEEN;
  if (early.length) return null;
  return v.text.frameTimes?.some((t) => t <= OPENING) ? NOT_SEEN : null;
}
/** A call to action on screen: seen (a sure call to action or end card), not seen (the look kept none at all), else nothing to say. */
function askOnScreen(v: Heard): string | null {
  if (!v.text) return null;
  const asks = v.text.elements.filter((e) => ASKED.has(e.role));
  if (asks.some((e) => sure(e.confidence))) return SEEN;
  return asks.length ? null : NOT_SEEN;
}
/** A call to action said, by a reading not marked unsure: seen, not seen, else nothing to say. */
function askSaid(v: Heard): string | null {
  const a = v.said ? v.story?.ask : null;
  if (!a || !sure(a.confidence)) return null;
  return a.said === "yes" ? SEEN : a.said === "no" ? NOT_SEEN : null;
}
/** When a call to action comes: the third its first word is said in, or the third of the first frame it was seen on screen in; both and different, more than one. */
function askWhen(v: Heard): string | null {
  const at: string[] = [];
  const a = v.said ? v.story?.ask : null;
  if (a && a.said === "yes" && sure(a.confidence)) { const t = third(a.startSec, v.lengthSec); if (t) at.push(t); }
  if (askOnScreen(v) === SEEN) {
    const first = Math.min(...v.text!.elements.filter((e) => ASKED.has(e.role) && sure(e.confidence)).map((e) => e.seen.firstSec));
    const t = third(first, v.lengthSec);
    if (t) at.push(t);
  }
  if (!at.length) return null;
  return new Set(at).size === 1 ? at[0] : MORE_THAN_ONE;
}
/** The roles of the parts in order, two in a row with the same role as one. */
function rolesOf(v: Heard): StoryRole[] | null {
  const parts = v.said ? v.story?.parts : null;
  if (!parts || parts === "cannot_tell") return null;
  return parts.map((p) => p.role).filter((r, i, all) => i === 0 || all[i - 1] !== r);
}

// --- the parts ------------------------------------------------------------------------------------------------------

type Part = {
  of: ToldOf;
  /** The part's key: the leaf's own key, or "opensWith.speech" for one value of a list. */
  key: string;
  /** In words, lower case: "the pace of speech". */
  label: string;
  /** A number (counted by countNear), a word (countOf), or a sighting (countOf, "not seen" never in N). */
  kind: "number" | "word" | "sighting";
  value: (v: Heard) => string | number | null;
  scale?: NearScale;
  /** A number's range in words: "between 140 and 180 words a minute". */
  rangeWords?: (r: { min: number; max: number }) => string;
  /** A word as said. */
  words?: (v: string) => string;
  /** A sighting, said: what is found in some videos, what is said of the others, and what is said when no video has it (of `m` videos counted). */
  sightingWords?: { yes: string; no: string; none: (m: number) => string };
};

const said = (f: (v: Heard) => number | null) => (v: Heard) => (v.said ? f(v) : null);
const nonNegative = (n: number | null) => (typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : null);
const secs = (n: number) => (n === 1 ? "1 second" : `${n} seconds`);

export const TOLD_PARTS: readonly Part[] = [
  // Counted from the transcript.
  { of: "heard", key: "share", label: "the share of the video with words said", kind: "number", scale: { near: TOLD_RULE.near.share, min: 0, max: 1 }, value: said((v) => nonNegative(v.facts.share)), rangeWords: (r) => `between ${r.min} and ${r.max} of its length` },
  { of: "heard", key: "wordsPerMin", label: "the pace of speech", kind: "number", value: said((v) => nonNegative(v.facts.wordsPerMin)), rangeWords: (r) => `between ${r.min} and ${r.max} words a minute` },
  { of: "heard", key: "startsSec", label: "the time of the first word", kind: "number", scale: { near: TOLD_RULE.near.startsSec, min: 0, max: 3600 }, value: said((v) => nonNegative(v.facts.firstWordSec)), rangeWords: (r) => `between ${r.min} and ${r.max} seconds from the start` },
  { of: "heard", key: "pausesPerMin", label: "the number of pauses", kind: "number", scale: { near: TOLD_RULE.near.pausesPerMin, min: 0, max: 600 }, value: said((v) => nonNegative(v.facts.pausesPerMin)), rangeWords: (r) => `between ${r.min} and ${r.max} a minute` },
  // The opening.
  {
    of: "hook", key: "opensWith.speech", label: "words said in the first seconds", kind: "sighting",
    value: (v) => (v.said && v.facts.firstWordSec != null ? (v.facts.firstWordSec <= OPENING ? SEEN : NOT_SEEN) : null),
    sightingWords: { yes: `words are said in the first ${secs(OPENING)}`, no: "and in the others the first word recognised comes later", none: (m) => `in none of the ${m} videos counted is a word recognised in the first ${secs(OPENING)}` },
  },
  {
    of: "hook", key: "opensWith.text_on_screen", label: "text on screen in the first seconds", kind: "sighting", value: textAtOpening,
    sightingWords: { yes: `text is seen on screen in the first ${secs(OPENING)}`, no: "and not in the frames looked at of the others", none: (m) => `text was not seen on screen in the first ${secs(OPENING)} in the frames looked at of any of the ${m} videos counted` },
  },
  { of: "hook", key: "angle", label: "the spoken hook's angle", kind: "word", value: (v) => { const h = v.said ? v.story?.hook : null; return h && sure(h.confidence) && h.angle !== NO ? h.angle : null; }, words: (x) => x.replace(/_/g, " ") },
  { of: "hook", key: "shows", label: "what the first frame is mainly of", kind: "word", value: (v) => { const f = v.firstFrame; return f && f.atSec <= OPENING && sure(f.confidence) && f.subject !== NO ? f.subject : null; }, words: (x) => SUBJECT_WORDS[x] ?? x.replace(/_/g, " ") },
  // How it is told.
  { of: "story", key: "parts", label: "the order of the parts", kind: "word", value: (v) => rolesOf(v)?.join(",") ?? null, words: (x) => x.split(",").map((r) => ROLE_WORDS[r as StoryRole] ?? r).join(", ") },
  { of: "story", key: "ends", label: "the last part", kind: "word", value: (v) => rolesOf(v)?.at(-1) ?? null, words: (x) => END_WORDS[x as StoryRole] ?? x },
  // A call to action.
  { of: "ask", key: "how.said", label: "a call to action said", kind: "sighting", value: askSaid, sightingWords: { yes: "a call to action is said", no: "and the reading found none said in the others", none: (m) => `the reading found no call to action said in any of the ${m} videos counted` } },
  { of: "ask", key: "how.on_screen", label: "a call to action on screen", kind: "sighting", value: askOnScreen, sightingWords: { yes: "a call to action is seen on screen", no: "and not in the frames looked at of the others", none: (m) => `a call to action was not seen on screen in the frames looked at of any of the ${m} videos counted` } },
  { of: "ask", key: "kind", label: "what a call to action said asks for", kind: "word", value: (v) => { const a = v.said ? v.story?.ask : null; return a && a.said === "yes" && sure(a.confidence) && a.kind !== NO ? a.kind : null; }, words: (x) => ASK_WORDS[x as (typeof ASK_KINDS)[number]] ?? x },
  { of: "ask", key: "when", label: "the third a call to action comes in", kind: "word", value: askWhen, words: (x) => THIRD_WORDS[x as (typeof VIDEO_THIRDS)[number]] ?? x },
];

const nVideos = (n: number) => (n === 1 ? "1 video" : `${n} videos`);

export const TOLD_NOTES = {
  noneHeard: "None of the brand's own videos that count here has a transcript on record, so nothing is counted from what was heard in them.",
  allTakenOut: "The brand's own videos that were read and have a transcript have all been taken out of the profile, so there is nothing to count.",
  notSaid: (n: number) => `${nVideos(n)} ${n === 1 ? "has" : "have"} fewer than 10 words in the transcript, or speech was not judged likely in the sound, so nothing said in ${n === 1 ? "it" : "them"} is counted. A recogniser writes down sung words too.`,
  notOfTranscript: (n: number) => `The reading of how ${nVideos(n)} ${n === 1 ? "is" : "are"} told was not made from the transcript on record, so it was not counted.`,
  unsure: (n: number) => `In ${nVideos(n)} the model marked its reading of the hook or of a call to action as unsure, and that part was not counted.`,
  tooFew: (of: ToldOf, label: string, n: number, m: number) => `${LEAD[of]}: ${label} has a value in ${n === 0 ? "none" : n === 1 ? "only 1" : `only ${n}`} of the ${m} videos counted, so no pattern is stated for it.`,
  basis: `Numbers about speech are counted from each video's transcript, the words a speech recogniser wrote down with their times. A video is counted for anything said only where its transcript has at least 10 words and speech was judged likely in its sound, because a recogniser writes down sung words too. The hook's angle, the parts of a video and a call to action said are a model's reading of the transcript, and a reading the model marked as unsure is not counted. Text on screen, what the first frame is of and a call to action on screen are what a model said it saw in still frames; something not seen in them may still be in the video. The first ${secs(OPENING)} are SOCIA's own choice of what the opening is. Nothing here changes a cut.`,
} as const;

/** A part as it was counted across the videos: the fields of a pattern from what a look saw, and a number's range. */
export type ToldPattern = {
  leaf: ToldOf;
  /** "share", "opensWith.speech", "kind". */
  property: string;
  /** In words: "Speech: the pace of speech". */
  what: string;
  status: "observed";
  usual: boolean;
  /** The usual value as it was counted ("curiosity", "hook,main_points", "seen", "0.4 to 0.6"); null when there is none. "Not seen" is never one. */
  value: string | null;
  /** A number's range a video agrees within, as stated; null for anything else. */
  range: { min: number; max: number } | null;
  seen: number;
  of: number;
  confidence: PatternConfidence;
  /** Every value as it was counted, with how many videos have it, most first. For a number, empty: its spread is in `says`. */
  counts: { value: string; videos: number }[];
  agreeing: string[];
  differing: string[];
  recent: { seen: number; of: number } | null;
  says: string;
};

// --- the findings ---------------------------------------------------------------------------------------------------

/** A part of a finding: exactly the fields of a part of a finding from what a look saw (./seenFindings.ts SeenPart), and a number's range. */
export type ToldPart = SeenPart & { range: { min: number; max: number } | null };
/**
 * One finding from what was heard: exactly the fields of a finding from what a look saw (./seenFindings.ts
 * SeenFinding) but `of`, which is one of the four here, and `from`, what it was found in (style.ts TOLD_LEAVES).
 * Nothing in it needs counting again: `value`, `count`, `together`, `confidence`, `rule` and `says` are final.
 */
export type ToldFinding = {
  path: string;
  of: ToldOf;
  from: Exclude<FoundFrom, "look">;
  what: string;
  status: "observed";
  usual: boolean;
  value: StyleSpec | null;
  parts: ToldPart[];
  count: number;
  together: number;
  confidence: PatternConfidence;
  rule: string;
  says: string;
};

export type ToldPatterns = {
  /** The brand's own videos that count and have a transcript on record. */
  heard: number;
  /** Of those, the ones whose words are taken as said (at least 10 words, and speech judged likely). */
  said: number;
  /** Of those, the ones with a reading of how they are told that is counted. */
  told: number;
  patterns: ToldPattern[];
  findings: ToldFinding[];
  notes: string[];
};

/**
 * What the confidence word of a whole finding rests on: the rule of a finding from what a look saw
 * (./seenFindings.ts SEEN_CONFIDENCE), word for word. These are counts, so none says "measured".
 */
export const TOLD_CONFIDENCE: Record<PatternConfidence, string> = {
  high: `At least ${PATTERN_RULE.high.videos} of the brand's own videos tell every part in the answer, and at least three in four of them agree on all of it.`,
  medium: `At least ${PATTERN_RULE.medium.videos} of the brand's own videos tell every part in the answer, and at least three in five of them agree on all of it.`,
  low: `Fewer than ${PATTERN_RULE.medium.videos} of the brand's own videos tell every part in the answer.`,
};
export const TOLD_WHY = {
  notTogether: "Left out of the answer: too few videos have it together with the parts that are in it.",
  refused: "Left out of the answer: the value could not be kept in the form SOCIA keeps what was found.",
} as const;
export const TOLD_NOTHING_KEPT = "nothing here can be kept as usual across the videos counted.";
/** The longest a finding's one-line account may be (as ./seenFindings.ts SEEN_SAYS_MAX). */
export const TOLD_SAYS_MAX = 440;

type Whole = { told: string[]; agree: string[] };
const stands = (w: Whole): boolean => w.told.length >= PATTERN_RULE.minVideos && w.agree.length / w.told.length >= PATTERN_RULE.usualShare;
const wholeConfidence = (told: number, agree: number): PatternConfidence => (told > 0 ? confidenceOf(told, agree / told) : "low");

/** The parts that are kept and the whole they make: the rule of ./seenFindings.ts choose, for parts that belong to nothing. */
function choose(cands: { key: string; agreeing: string[]; told: string[] }[]): { kept: Set<string>; why: Map<string, string>; whole: Whole } {
  const kept = new Set<string>();
  const why = new Map<string, string>();
  let whole: Whole | null = null;
  const order = cands.map((c, i) => ({ c, i })).sort((a, b) => b.c.agreeing.length - a.c.agreeing.length || a.i - b.i).map((x) => x.c);
  for (const c of order) {
    const next: Whole = whole === null ? { told: [...new Set(c.told)], agree: [...new Set(c.agreeing)] } : { told: whole.told.filter((id) => c.told.includes(id)), agree: whole.agree.filter((id) => c.agreeing.includes(id)) };
    const thinner = whole !== null && whole.told.length >= PATTERN_RULE.medium.videos && next.told.length < PATTERN_RULE.medium.videos;
    if (!stands(next) || thinner) { why.set(c.key, TOLD_WHY.notTogether); continue; }
    kept.add(c.key);
    whole = next;
  }
  return { kept, why, whole: whole ?? { told: [], agree: [] } };
}

/** The value of the kept parts as the schema's place holds it. */
function innerOf(of: ToldOf, kept: readonly { property: string; value: string | null; range: { min: number; max: number } | null }[]): Record<string, unknown> {
  const inner: Record<string, unknown> = {};
  const list = (prefix: string, key: string) => { const xs = kept.filter((p) => p.property.startsWith(`${prefix}.`)).map((p) => p.property.slice(prefix.length + 1)); if (xs.length) inner[key] = xs; };
  if (of === "hook") list("opensWith", "opensWith");
  if (of === "ask") list("how", "how");
  for (const p of kept) {
    if (p.property.includes(".")) continue;
    if (p.range) inner[p.property] = { min: p.range.min, max: p.range.max };
    else if (p.property === "parts" && p.value) inner.parts = p.value.split(",");
    else if (p.value != null) inner[p.property] = p.value;
  }
  return inner;
}
function valueAt(path: string, inner: Record<string, unknown>): StyleSpec | null {
  if (!Object.keys(inner).length) return null;
  const [section, leaf] = path.split(".");
  const parsed = styleSpec.safeParse({ [section]: { [leaf]: inner } });
  return parsed.success ? parsed.data : null;
}

/** "the pace of speech is between 140 and 180 words a minute (4 of 5 videos)"; a sighting: "words are said in the first 3 seconds (4 of 5 videos)". */
const partLine = (p: ToldPart, part: Part): string => (part.kind === "sighting" ? `${part.sightingWords!.yes} (${p.seen} of ${p.of} videos)` : `${p.label} is ${p.words} (${p.seen} of ${p.of} videos)`);

function toldSays(of: ToldOf, kept: { p: ToldPart; part: Part }[], whole: { together: number; count: number }): string {
  const name = TOLD_NAMES[of];
  if (!kept.length) return `${name}: ${TOLD_NOTHING_KEPT}`;
  const lines = kept.map(({ p, part }) => partLine(p, part));
  const tail = kept.length > 1 ? ` ${whole.together} of the ${whole.count} videos that tell all of these agree on all of them.` : "";
  const text = (k: number) => `${name}: ${lines.slice(0, k).join("; ")}${k < lines.length ? `; and ${lines.length - k} more, counted the same way` : ""}.${tail}`;
  let n = lines.length;
  while (n > 1 && text(n).length > TOLD_SAYS_MAX) n--;
  return text(n);
}

/** One part counted across the videos, or a note that too few tell it. */
function countPart(part: Part, videos: Heard[], notes: string[]): { pattern: ToldPattern; told: string[] } | null {
  const what = `${LEAD[part.of]}: ${part.label}`;
  if (part.kind === "number") {
    const had: HadNumber[] = videos.flatMap((v) => { const n = part.value(v); return typeof n === "number" ? [{ id: v.id, publishedAt: v.publishedAt, n }] : []; });
    if (had.length < PATTERN_RULE.minVideos) { notes.push(TOLD_NOTES.tooFew(part.of, part.label, had.length, videos.length)); return null; }
    const c = countNear(had, part.scale);
    const ok = c.usual && c.range.min <= c.range.max;
    const says = ok
      ? `${what} is ${part.rangeWords!(c.range)}, in ${c.agreeing.length} of ${had.length} videos, counted from the transcript.`
      : `${what} has no usual value across ${had.length} videos: it ranges from ${c.spread.min} to ${c.spread.max}, counted from the transcript.`;
    return {
      told: had.map((x) => x.id),
      pattern: {
        leaf: part.of, property: part.key, what, status: "observed", usual: ok, value: ok ? `${c.range.min} to ${c.range.max}` : null, range: ok ? c.range : null,
        seen: c.agreeing.length, of: had.length, confidence: confidenceOf(had.length, c.share), counts: [],
        agreeing: c.agreeing.map((x) => x.id), differing: c.differing.map((x) => x.id), recent: c.recent, says,
      },
    };
  }
  const had: Had[] = videos.flatMap((v) => { const x = part.value(v); return typeof x === "string" ? [{ id: v.id, publishedAt: v.publishedAt, value: x }] : []; });
  if (had.length < PATTERN_RULE.minVideos) { notes.push(TOLD_NOTES.tooFew(part.of, part.label, had.length, videos.length)); return null; }
  // A sighting: "not seen" is counted as no single value, so it is in M and never in N, never the usual value.
  const tally = countOf(had, false);
  const c = part.kind === "sighting" ? { ...countOf(had.map((x) => (x.value === SEEN ? x : { ...x, value: MORE_THAN_ONE })), false), counts: tally.counts } : tally;
  const usual = c.usual && c.group != null;
  const words = (v: string) => (v === MORE_THAN_ONE ? "more than one value" : part.words ? part.words(v) : v.replace(/_/g, " "));
  let says: string;
  if (part.kind === "sighting") {
    const n = had.filter((x) => x.value === SEEN).length;
    says = n === 0
      ? `${LEAD[part.of]}: ${part.sightingWords!.none(had.length)}.`
      : `${LEAD[part.of]}: ${part.sightingWords!.yes} in ${n} of ${had.length} videos${n < had.length ? `, ${part.sightingWords!.no}` : ""}.`;
  } else says = usual
    ? `${what} is ${words(c.group!.value)} in ${c.agreeing.length} of ${had.length} videos.`
    : `${what} has no usual value across ${had.length} videos: ${c.counts.map((x) => `${words(x.value)} in ${x.videos}`).join(", ")}.`;
  return {
    told: had.map((x) => x.id),
    pattern: {
      leaf: part.of, property: part.key, what, status: "observed", usual, value: usual ? c.group!.value : null, range: null,
      seen: c.agreeing.length, of: had.length, confidence: confidenceOf(had.length, c.share), counts: c.counts,
      agreeing: c.agreeing.map((x) => x.id), differing: c.differing.map((x) => x.id), recent: c.recent, says,
    },
  };
}

/** The patterns and findings across videos already read (heardVideos). Pure; never throws. */
function toldFrom(read: Read): ToldPatterns {
  const { videos } = read;
  if (!videos.length) return { heard: 0, said: 0, told: 0, patterns: [], findings: [], notes: [TOLD_NOTES.noneHeard] };
  const notes: string[] = [];
  const said = videos.filter((v) => v.said);
  const notSaid = videos.length - said.length;
  if (notSaid) notes.push(TOLD_NOTES.notSaid(notSaid));
  if (read.notOfTranscript) notes.push(TOLD_NOTES.notOfTranscript(read.notOfTranscript));
  const unsure = said.filter((v) => (v.story?.hook && !sure(v.story.hook.confidence)) || (v.story?.ask && !sure(v.story.ask.confidence))).length;
  if (unsure) notes.push(TOLD_NOTES.unsure(unsure));

  const patterns: ToldPattern[] = [];
  const findings: ToldFinding[] = [];
  for (const of of TOLD_ORDER) {
    const counted = TOLD_PARTS.filter((p) => p.of === of).flatMap((part) => { const r = countPart(part, videos, notes); return r ? [{ part, ...r }] : []; });
    patterns.push(...counted.map((c) => c.pattern));
    if (!counted.length) continue;
    // A sighting can be kept only where it was seen.
    const chosen = choose(counted.filter(({ pattern: p }) => p.usual && p.value != null && p.value !== NOT_SEEN).map(({ pattern: p, told }) => ({ key: p.property, agreeing: p.agreeing, told })));
    let parts: ToldPart[] = counted.map(({ part, pattern: p }) => {
      const kept = chosen.kept.has(p.property);
      const words = p.value == null ? null : part.kind === "number" ? part.rangeWords!(p.range!) : part.kind === "sighting" ? "found" : part.words ? part.words(p.value) : p.value;
      return {
        property: p.property, label: part.label, usual: p.usual, value: p.value, words, close: false, seen: p.seen, of: p.of, confidence: p.confidence, says: p.says,
        agreeing: p.agreeing, differing: p.differing, recent: p.recent, kept, why: kept ? null : p.usual ? (chosen.why.get(p.property) ?? null) : null, owner: null, range: p.range,
      };
    });
    const path = TOLD_PATH[of];
    const value = valueAt(path, innerOf(of, parts.filter((p) => p.kept)));
    // Not reachable from what is counted here (every value is from the schema's own lists); if it were, nothing is kept and each part says so.
    if (!value) parts = parts.map((p) => ({ ...p, kept: false, why: p.kept ? TOLD_WHY.refused : p.why }));
    const [count, together] = value ? [chosen.whole.told.length, chosen.whole.agree.length] : [0, 0];
    const keptParts = parts.filter((p) => p.kept);
    const confidence = keptParts.length ? wholeConfidence(count, together) : "low";
    const byKey = new Map(counted.map((c) => [c.pattern.property, c.part]));
    findings.push({
      path, of, from: TOLD_LEAVES[path].from, what: TOLD_NAMES[of], status: "observed", usual: keptParts.length > 0, value, parts,
      count, together, confidence, rule: TOLD_CONFIDENCE[confidence],
      says: toldSays(of, keptParts.map((p) => ({ p, part: byKey.get(p.property)! })), { together, count }),
    });
  }
  notes.push(TOLD_NOTES.basis);
  return { heard: videos.length, said: said.length, told: said.filter((v) => v.story).length, patterns, findings, notes };
}

/**
 * What was heard in a brand's own videos and how they are told, counted across them, from the rows as they stand
 * and what is on record for each file (`by`, read for this customer's files only). Pure; never throws.
 */
export function toldPatternsOf(rows: Row[], by: ToldByFile): ToldPatterns {
  const read = heardVideos(rows, by);
  // As for the text on screen: "taken out" only where one of the brand's own rows was read and its file has a transcript, and yet nothing is counted.
  const takenOut = (r: Row) => OWN_ORIGINS.includes(r.origin) && wasRead(r) && r.fingerprint != null && readTranscript(by.transcript.get(r.fingerprint)) != null;
  if (!read.videos.length && rows.some(takenOut)) return { heard: 0, said: 0, told: 0, patterns: [], findings: [], notes: [TOLD_NOTES.allTakenOut] };
  return toldFrom(read);
}
