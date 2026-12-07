// Where each kind of analysis stands for one video (Phase 3, workstream A).
// Pure: nothing is read or written here.
//
// Noah, 2026-12-05: "Track analysis capabilities independently, including:
// Technical measurements. Typography and captions. Visual composition. Editing
// techniques. Color and aesthetics. Audio. Storytelling. A video that has
// completed one analysis should remain eligible for another analysis
// capability when needed." "Only execute missing, outdated or explicitly
// requested analysis."
//
// No new table holds this. A capability's state is worked out, whenever it is
// asked for, from what is already on record:
//   - technical measurements: the video's own row (its reading, and the
//     version of the reader that made it, ./readFile.ts READER_VERSION);
//   - the four kinds a model sees in the video's frames: the rows of the store
//     of what was seen (lib/videoObservations/store.ts), one for each kind at
//     each version of its shape (lib/videoObservations/look.ts LOOK_VERSION).
// So a video that was read long ago is "missing" for a kind nobody has looked
// at yet, and "outdated" for one that was looked at when its shape was
// another: each can be run by itself, without the others and without reading
// the study again.
//
// Audio is whether speech and music are likely: two detectors' judgements that
// the reader keeps on the video's row from reader version 4 (./readFile.ts,
// AUDIO_READER_VERSION), so audio is worked out from that row as the technical
// measurements are. A later reader that changed something else (version 5 added
// where text likely changes inside a shot) leaves audio as it was: a row read at
// version 4 holds the same judgements as one read today. No
// look, no model and nothing paid is behind it, and nothing runs it by itself:
// it comes with a reading of the file.
//
// The transcript (the words a speech recogniser wrote down, with their times)
// and the storytelling (a model's reading of those words for how the video is
// told) are worked out from their rows in the same store, as the looks are
// (lib/videoObservations/transcript.ts, story.ts). heardNeeded is read by one
// pass only, behind settings that are off (./listenAgain.ts;
// docs/editing-knowledge/PERSONAL-DNA.md, "Heard in a brand's videos").

import { LOOK_KINDS, notNow, type HeardKind, type LookKind, type ObservationKind } from "@/lib/videoObservations/keys";
import { LOOK_VERSION } from "@/lib/videoObservations/look";
import { restsOnSpeech } from "@/lib/videoObservations/speech";
import { STORY_VERSION } from "@/lib/videoObservations/story";
import type { ObservationState } from "@/lib/videoObservations/store";
import { TRANSCRIPT_VERSION } from "@/lib/videoObservations/transcript";
import { wasRead } from "./evidence";
import { READ_LIMITS, READER_VERSION } from "./readFile";
import type { DnaVideo } from "./types";

export const ANALYSIS_CAPABILITIES = ["technical", "typography", "composition", "techniques", "color", "audio", "transcript", "storytelling"] as const;
export type AnalysisCapability = (typeof ANALYSIS_CAPABILITIES)[number];
/** The capabilities a model's look at the video's frames gives: one kind of observation each. */
export const LOOKED_CAPABILITIES: readonly LookKind[] = LOOK_KINDS;
/** The capabilities heard in the video's sound, in the order they are made: the transcript, then the reading of it. One kind of observation each. */
export const HEARD_CAPABILITIES: readonly HeardKind[] = ["transcript", "storytelling"];
/** The version of each heard kind's shape that is written today. A row at another version is another row. */
export const HEARD_VERSION: Record<HeardKind, number> = { transcript: TRANSCRIPT_VERSION, storytelling: STORY_VERSION };

export const CAPABILITY_WORDS: Record<AnalysisCapability, string> = {
  technical: "Technical measurements", typography: "Typography and captions", composition: "Visual composition", techniques: "Editing techniques",
  color: "Colour and aesthetics", audio: "Audio", transcript: "Transcript", storytelling: "Storytelling",
};

/**
 *   current      on record at today's version (for audio: both judgements on a reading by AUDIO_READER_VERSION or later)
 *   missing      not on record (for audio: not both judgements on a reading made by AUDIO_READER_VERSION or later)
 *   outdated     done, at an older version of the reader or of the kind's shape (for audio: read by an older
 *                reader, which listened to the sound and did not keep these judgements)
 *   in_progress  being done now
 *   failed       the last try failed; it may be tried again (after a wait, for a look)
 *   gave_up      tried as often as is allowed; not tried again by itself
 *   not_possible there is no file SOCIA read to do it from (for audio, also: the file has no sound track; for
 *                the transcript, also: no sound track, sound that did not cover the video, or a video over 300 s;
 *                for storytelling, also: the transcript is not possible, or its words are not taken as said)
 *   not_built    SOCIA has no analyser for it yet (no capability is in this state today; kept so a new one can be)
 */
export const CAPABILITY_STATES = ["current", "missing", "outdated", "in_progress", "failed", "gave_up", "not_possible", "not_built"] as const;
export type CapabilityState = (typeof CAPABILITY_STATES)[number];
export type CapabilityStanding = { state: CapabilityState; /** The version on record, where there is one. */ version: number | null; /** When it was done, where it was. */ at: string | null };
export type VideoCapabilities = Record<AnalysisCapability, CapabilityStanding>;

type Video = Pick<DnaVideo, "analysisStatus" | "analysisVersion" | "analyzedAt" | "fingerprint" | "availability"> & { measurements?: DnaVideo["measurements"] };

/** The first version of the reader that keeps whether speech and music are likely. */
export const AUDIO_READER_VERSION = 4;

/** Where the technical measurements of a video stand. */
function technicalOf(v: Video): CapabilityStanding {
  const at = v.analyzedAt ?? null;
  if (wasRead(v)) return { state: v.analysisVersion >= READER_VERSION ? "current" : "outdated", version: v.analysisVersion, at };
  if (v.analysisStatus === "pending") return { state: "missing", version: null, at: null };
  if (v.analysisStatus === "processing") return { state: "in_progress", version: null, at: null };
  if (v.analysisStatus === "unavailable") return { state: "not_possible", version: null, at: null };
  if (v.analysisStatus === "outdated") return { state: "outdated", version: v.analysisVersion || null, at };
  return { state: "failed", version: null, at: null };
}

/**
 * Where the audio (whether speech and whether music are likely) stands, from the video's own reading:
 *   not_possible  the video was not read (no reading to have them), or its file has no sound track;
 *   outdated      read by a reader older than the one that keeps them (AUDIO_READER_VERSION: they are not on the row);
 *   current       a reading by that reader or a later one holds both;
 *   missing       a reading by that reader or a later one holds one or neither. Why is in the reading's own notes, not in this
 *                 state: among the reasons, its sound did not cover the video, was longer than is heard at once, was
 *                 too short for the speech detector or could not be read, the video's length is not known, the
 *                 speech detector ran out of time, or a detector gave something outside what is recorded. Some of
 *                 these can never change for the same file, so "missing" is not a promise that a later reading has it.
 */
function audioOf(v: Video): CapabilityStanding {
  if (!wasRead(v)) return { state: "not_possible", version: null, at: null };
  const m = v.measurements ?? {};
  if (m.hasAudio === false) return { state: "not_possible", version: null, at: null };
  const at = v.analyzedAt ?? null;
  if (v.analysisVersion < AUDIO_READER_VERSION) return { state: "outdated", version: v.analysisVersion, at };
  if (m.speechLikely != null && m.musicLikely != null) return { state: "current", version: v.analysisVersion, at };
  return { state: "missing", version: null, at: null };
}

/** Where one kind of observation stands from its rows for the video (every version), at the version written today. */
function rowsOf(kind: ObservationKind, today: number, rows: ObservationState[], now: Date): CapabilityStanding {
  const mine = rows.filter((r) => r.kind === kind);
  const current = mine.find((r) => r.version === today);
  if (current?.status === "ok") return { state: "current", version: current.version, at: current.observedAt };
  if (current) {
    const why = notNow(current, now);
    if (why === "busy") return { state: "in_progress", version: null, at: null };
    if (why === "out_of_tries") return { state: "gave_up", version: null, at: null };
    // Failed (whether or not its wait is over), or abandoned and stale: a try that did not finish.
    return { state: "failed", version: null, at: null };
  }
  const older = mine.filter((r) => r.status === "ok" && r.version < today).sort((a, b) => b.version - a.version)[0];
  return older ? { state: "outdated", version: older.version, at: older.observedAt } : { state: "missing", version: null, at: null };
}

/** Where one kind of look stands, from that kind's rows for the video (every version). */
function lookedOf(kind: LookKind, v: Video, rows: ObservationState[], now: Date): CapabilityStanding {
  // A look needs the file SOCIA read: a video that was not read, or has no fingerprint, cannot be looked at.
  if (!wasRead(v) || !v.fingerprint || !v.availability.footage) return { state: "not_possible", version: null, at: null };
  return rowsOf(kind, LOOK_VERSION[kind], rows, now);
}

/**
 * Whether the video's sound can be transcribed: the file SOCIA read (with a fingerprint), with a sound track that
 * the reader heard over the whole video, and no longer than the reader hears at once (READ_LIMITS.listenMaxSec). The
 * reader keeps how much of the sound is silent, and its judgement of music, only for sound that covered the video
 * (./readFile.ts), so a reading with neither is taken as sound that did not cover it. Unknown is never possible:
 * nothing is paid for on a guess.
 */
function canHear(v: Video): boolean {
  if (!wasRead(v) || !v.fingerprint || !v.availability.footage) return false;
  const m = v.measurements ?? {};
  if (m.hasAudio !== true) return false;
  if (!(typeof m.durationSec === "number" && m.durationSec > 0 && m.durationSec <= READ_LIMITS.listenMaxSec)) return false;
  return m.silenceShare != null || m.musicLikely != null;
}

/**
 * What a reading of how the video is told could rest on: how many words its transcript has, and whether the reader
 * judged speech likely (./readFile.ts). Given only once the transcript is read.
 */
export type Told = { words: number; speechLikely: boolean | null | undefined };

/** Where the transcript stands: not possible when the sound cannot be heard (canHear), otherwise from its rows. */
function transcriptOf(v: Video, rows: ObservationState[], now: Date): CapabilityStanding {
  if (!canHear(v)) return { state: "not_possible", version: null, at: null };
  return rowsOf("transcript", HEARD_VERSION.transcript, rows, now);
}

/**
 * Where the storytelling stands: not possible when the transcript is, or, given `told`, when its words are not taken
 * as said (fewer than 10, or speech not judged likely: lib/videoObservations/speech.ts restsOnSpeech); otherwise from
 * its rows.
 */
function storytellingOf(v: Video, rows: ObservationState[], now: Date, told?: Told): CapabilityStanding {
  if (!canHear(v)) return { state: "not_possible", version: null, at: null };
  if (told && !restsOnSpeech(told)) return { state: "not_possible", version: null, at: null };
  return rowsOf("storytelling", HEARD_VERSION.storytelling, rows, now);
}

/**
 * Where every capability stands for one video. `rows`: the rows of the store of what was seen for THIS video's key
 * (lib/videoObservations/store.ts readObservationStates), any state and version. `told`: what a reading of how it is
 * told could rest on, where the transcript is known (see Told).
 */
export function capabilitiesOf(video: Video, rows: ObservationState[], now: Date, told?: Told): VideoCapabilities {
  const looked = Object.fromEntries(LOOKED_CAPABILITIES.map((k) => [k, lookedOf(k, video, rows, now)])) as Record<LookKind, CapabilityStanding>;
  return { technical: technicalOf(video), ...looked, audio: audioOf(video), transcript: transcriptOf(video, rows, now), storytelling: storytellingOf(video, rows, now, told) };
}

/** Whether a kind in this state is to be run now: missing, outdated, or failed with its wait over. */
function due(state: CapabilityState, kind: ObservationKind, today: number, rows: ObservationState[], now: Date): boolean {
  if (state === "missing" || state === "outdated") return true;
  if (state === "failed") return notNow(rows.find((r) => r.kind === kind && r.version === today) ?? null, now) === null;
  return false;
}

/**
 * The kinds of look a video still needs: missing, outdated, or failed and allowed another try now. Not the ones
 * that are current, being done, given up on or not possible. (Looking again at a kind that is current is not
 * something the store does: what was seen at one version of a shape is kept, never rewritten.)
 */
export function looksNeeded(video: Video, rows: ObservationState[], now: Date): LookKind[] {
  const caps = capabilitiesOf(video, rows, now);
  return LOOKED_CAPABILITIES.filter((k) => due(caps[k].state, k, LOOK_VERSION[k], rows, now));
}

/**
 * The heard kinds a video still needs, in the order they are made: the transcript when it is missing, outdated, or
 * failed and allowed another try now; the storytelling the same way, but only once the transcript is current and
 * `told` says its words are taken as said. Without `told`, the storytelling is never needed: whether its words were
 * said is not known until the transcript is read. Read by ./listenAgain.ts.
 */
export function heardNeeded(video: Video, rows: ObservationState[], now: Date, told?: Told): HeardKind[] {
  const caps = capabilitiesOf(video, rows, now, told);
  const out: HeardKind[] = [];
  if (due(caps.transcript.state, "transcript", HEARD_VERSION.transcript, rows, now)) out.push("transcript");
  if (caps.transcript.state === "current" && told && due(caps.storytelling.state, "storytelling", HEARD_VERSION.storytelling, rows, now)) out.push("storytelling");
  return out;
}
