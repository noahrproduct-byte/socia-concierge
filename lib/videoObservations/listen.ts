// The transcript of one of a customer's videos, made once and kept on the
// shared store of what is known about a video (./store.ts, kind "transcript";
// the shape is ./transcript.ts). Server only. Everything that touches the
// outside world is handed in (the switch, the editor's transcripts, the sound,
// the private bucket, the recogniser, the day's total, the clock), so every
// path is tested with stand-ins and nothing in this file can spend money by
// itself.
//
// OFF unless a server setting turns it on (EDITING_DNA_TRANSCRIPT: "reuse"
// copies a transcript the editor already has of the same file, and collects
// and deletes a job already sent, all at no cost; "1" also pays the
// recogniser). No setting on any server turns it on today. With the setting
// off nothing here runs at all, so a job noted on a row stays noted until a
// setting that allows collecting is back. The one caller is
// lib/editingDna/listenAgain.ts, inside the editing DNA job.
//
// The rules that keep a transcript from being paid for twice, and a job from
// being left behind:
//   1. a transcript on record is given back; nobody pays again;
//   2. a job an earlier try sent and did not collect (its id is noted on the
//      row) is always followed to an end, whatever the row's count of tries
//      (that count limits new sends, never the collecting of one already paid
//      for): it is collected every TRANSCRIBE.collectEveryMs, and given up on
//      after TRANSCRIBE.collectForMs, when its copy is deleted and the row says
//      so. Collecting is allowed under "reuse" too;
//   3. a job that answered is never asked about again, and a refused answer is
//      never sent again;
//   4. a new job is sent only when no job is noted, or the one noted ended in
//      the recogniser's error or was given up on, and only within the row's
//      count of tries;
//   5. an editor clip of the same file, of the same customer, whose transcript
//      covers this video, is copied at no cost; a job noted before is kept on
//      the row;
//   6. paying: the estimate from the video's length; the sound from the very
//      file that was read; the estimate again from the sound's own length; the
//      claim; the sound in the private bucket; the estimate noted on the try
//      and added to the day's total BEFORE the send; the send, held to a time
//      limit; the job's id noted at once (a note that cannot be written is
//      tried once more, and if it still cannot, the recogniser is asked to
//      delete the job, up to TRANSCRIBE.removeTries times, and the try
//      fails); the wait, within the call's time;
//   7. the answer is kept only if it is this sound's (./transcript.ts
//      transcriptFrom); the row gets the job's real cost once, and the day's
//      total what the real cost is above the estimate;
//   8. once a job's answer is final (kept, refused) or the job is given up on,
//      the recogniser's copy is deleted, best effort: after a kept transcript
//      is on the row, never before, and never after a wait that ran out (the
//      job is collected next time) or the recogniser's own error. A delete
//      that fails fails nothing and costs nothing; the row says so in one word,
//      and later calls ask again, TRANSCRIBE.removeTries times in all, whatever
//      the row's state.
// The sound is removed from the bucket whatever happens.
//
// What remains possible: the platform can stop the call between the
// recogniser accepting a job and its id being noted (or a send that times out
// after being accepted). That job is then not known here: it is paid for (its
// estimate is already on the day's total), its copy is not deleted, and a
// later try may send another. The app's AssemblyAI module sets nothing at
// submit time that would let such a job be found again.
//
// Nothing is counted against the customer's monthly AI allowance or credits.
// Nothing a recogniser wrote down, and no address of the sound, is ever put in
// a note, an error or a log here.

import type { createServiceClient } from "@/lib/supabase/service";
import { transcriptionMicros } from "@/lib/aiSpend";
import { covers } from "@/lib/editingDna/measure";
import type { TranscriptionJob, TranscriptionPoll } from "@/lib/transcribe/types";
import { estimateTranscript } from "./cost";
import { OBSERVATION_LIMITS, fileKey, notNow, ownerOfKey, type NotNow } from "./keys";
import { claimObservation, claimToCollect, failObservation, finishObservation, noteClosed, noteTry, readObservation, type Claim, type ObservationRow } from "./store";
import { TRANSCRIPT_VERSION, readTranscript, transcriptFrom, type Transcript } from "./transcript";
import { RESERVE_BUDGET_MS, withCostContext } from "@/lib/costLedger/guard";

type Svc = NonNullable<ReturnType<typeof createServiceClient>>;

/** What the setting allows: nothing; copying an editor clip's transcript and collecting a job already sent; or that and paying the recogniser. */
export type TranscriptMode = "off" | "reuse" | "pay";

export const TRANSCRIBE = {
  /** The most one transcript may cost by its estimate; one that would cost more is not started. */
  maxUsdPerVideo: 0.02,
  /** The longest video whose sound is sent: the most the reader hears at once (lib/editingDna/readFile.ts READ_LIMITS.listenMaxSec). */
  maxSec: 300,
  /**
   * How much the length the recogniser reports may be rounded by. AssemblyAI's API reference gives `audio_duration`
   * as an integer, "in seconds" (lib/transcribe/assemblyai.ts turns it into milliseconds), so a length it reports
   * can be up to a second off the sound's own. To be confirmed against a first real answer before any switch is set.
   */
  heardStepSec: 1,
  /** How long the signed address of the sound lasts, in seconds. */
  signSec: 600,
  /** The first wait before the job is asked about, and the longest between two asks. */
  firstWaitMs: 2_000,
  longestWaitMs: 6_000,
  /**
   * The longest a job is waited for in one try. Well under the time after which a try counts as abandoned
   * (./keys.ts OBSERVATION_LIMITS.staleClaimMinutes, 10 minutes), so a try that is still waiting is never taken over by another.
   */
  maxWaitMs: 150_000,
  /** Nothing is sent, or collected, with less than this to wait for the answer. */
  minWaitMs: 20_000,
  /** Kept back from what is left of the call for the writes after the answer. */
  afterMs: 5_000,
  /** The longest a send, one ask about a job, and one delete are each waited for. */
  submitMs: 20_000,
  pollMs: 15_000,
  removeMs: 15_000,
  /** A job left uncollected is collected again no sooner than this after the last try. */
  collectEveryMs: 2 * 3_600_000,
  /** A job the recogniser has not finished this long after it was sent is given up on: deleted, and noted as such. */
  collectForMs: 24 * 3_600_000,
  /** The most tries a row may have in all, sends and collections together (the table allows 20). */
  collectAttempts: 18,
  /** The most times the recogniser is asked to delete its copy of one job, over every try. */
  removeTries: 3,
} as const;

export const LISTEN_NOTES = {
  noKey: "The video has no key of its customer's own, so it is not transcribed.",
  notPossible: "The video's length is not known, or it is longer than SOCIA hears at once, so it is not transcribed.",
  stored: "What is on record for this video could not be read as a transcript.",
  nothingHeld: "No editor clip of this file has a transcript that covers the video, and paying for one is not allowed.",
  noProvider: "No speech recogniser is set up on this server.",
  soundNotVideo: (sound: number, video: number) => `The sound taken is ${sound} s and the video is ${video} s, so it is not this video's sound and nothing was sent.`,
  noTime: "Too little of the job's call was left to wait for the recogniser, so nothing was sent.",
  notPut: "The sound could not be put where the recogniser fetches it, so nothing was sent.",
  notSigned: "The sound's address could not be made for the recogniser, so nothing was sent.",
  notNoted: "What this try was about to send could not be noted on the video, so nothing was sent.",
  takenOver: "Another try took this video over before the sound was sent, so this one sent nothing.",
  notSent: "The sound could not be sent to the recogniser. Whether it was received is not known; its estimate is on the day's total.",
  jobNotNoted: "The recogniser's job could not be noted on the video, so the recogniser was asked to delete it at once and this try failed; its estimate is on the day's total.",
  leftUnfinished: "The last try for this video stopped before it ended. Its sound file was removed from SOCIA's storage and the video is not sent again.",
  recogniserError: "The recogniser could not transcribe the sound.",
  notAnswered: "The recogniser did not answer in the time this call had. Its job is noted on the video, so a later try collects it and sends nothing.",
  lateWrite: "The transcript was made, but this try was no longer the one on record, so it was not kept; what it cost is counted.",
  refusedBefore: "The recogniser's answer for this video was refused by an earlier try, so it is not asked for again and nothing is sent again.",
  abandoned: "The recogniser had not finished the job a day after it was sent, or the video has had as many tries as it may, so the job was given up on and deleted at the recogniser.",
} as const;

/** What a try notes on its row while it waits (./store.ts noteTry), and closes with. */
export type TryNote = {
  /** The sound sent, by its length. */
  sound?: { seconds: number };
  /** Where the sound was put in the private bucket (removed when the try ends). */
  wavPath?: string;
  /**
   * The recogniser's job. `sentAt`: when it was sent. `ended`: "error" when the recogniser said it failed, "abandoned"
   * when it was given up on (for both, a new job may be sent within the row's tries); "answered" when it answered (it
   * is never asked about again). `removed`: whether the recogniser's copy was deleted ("not_yet", "yes", or
   * "failed"), and `removeTries` how many times that was asked.
   */
  job?: { provider: string; id: string; sentAt?: string; ended?: "error" | "answered" | "abandoned"; removed?: "not_yet" | "yes" | "failed"; removeTries?: number };
  /** What has been added to the day's total for this job already, in millionths of a dollar. */
  counted?: number;
};
type JobNote = TryNote & { job: NonNullable<TryNote["job"]> };

/** The note on a row, as far as it is one: anything else in it is not taken. Pure. */
export function noteOf(frames: unknown): TryNote {
  if (!frames || typeof frames !== "object" || Array.isArray(frames)) return {};
  const f = frames as Record<string, unknown>;
  const out: TryNote = {};
  const s = f.sound as { seconds?: unknown } | undefined;
  if (s && typeof s.seconds === "number" && Number.isFinite(s.seconds) && s.seconds > 0) out.sound = { seconds: s.seconds };
  if (typeof f.wavPath === "string") out.wavPath = f.wavPath;
  const j = f.job as { provider?: unknown; id?: unknown; sentAt?: unknown; ended?: unknown; removed?: unknown; removeTries?: unknown } | undefined;
  if (j && typeof j.provider === "string" && typeof j.id === "string" && j.id) {
    out.job = {
      provider: j.provider, id: j.id,
      ...(typeof j.sentAt === "string" && Number.isFinite(Date.parse(j.sentAt)) ? { sentAt: j.sentAt } : {}),
      ...(j.ended === "error" || j.ended === "answered" || j.ended === "abandoned" ? { ended: j.ended } : {}),
      ...(j.removed === "not_yet" || j.removed === "yes" || j.removed === "failed" ? { removed: j.removed } : {}),
      ...(typeof j.removeTries === "number" && Number.isInteger(j.removeTries) && j.removeTries > 0 ? { removeTries: j.removeTries } : {}),
    };
  }
  if (typeof f.counted === "number" && Number.isFinite(f.counted) && f.counted > 0) out.counted = Math.round(f.counted);
  return out;
}

/** A job noted on the row that has not ended: it must be collected, never sent again. Pure. */
export const openJob = (frames: unknown): boolean => { const j = noteOf(frames).job; return Boolean(j && !j.ended); };

/**
 * Whether a row's last try stopped before it ended with no later send to come: still pending, out of tries, its claim
 * old enough that no call can still be working on it, and no job noted that is still to be collected. Its sound file
 * may then still be in the bucket (the try's own removal never ran). Pure.
 */
export function soundLeft(row: Pick<ObservationRow, "status" | "attempts" | "claimedAt"> | null | undefined, frames: unknown, now: Date): boolean {
  if (!row || row.status !== "pending" || row.attempts < OBSERVATION_LIMITS.maxAttempts) return false;
  const job = noteOf(frames).job;
  if (job && !job.ended) return false;
  return now.getTime() - Date.parse(row.claimedAt) >= OBSERVATION_LIMITS.staleClaimMinutes * 60_000;
}

/**
 * Whether the recogniser's copy of this note's job is still to be deleted: the job answered or was given up on, its
 * copy is not known to be deleted, and it has been asked fewer than TRANSCRIBE.removeTries times. Pure.
 */
export function copyToRemove(frames: unknown): boolean {
  const j = noteOf(frames).job;
  return Boolean(j && (j.ended === "answered" || j.ended === "abandoned") && j.removed !== "yes" && (j.removeTries ?? 0) < TRANSCRIBE.removeTries);
}

type RowState = Pick<ObservationRow, "status" | "attempts" | "claimedAt">;
/**
 * Whether a job noted on this row is to be collected (or given up on) now: there is one; the row is not done; no try
 * holds it now; and the last try is at least TRANSCRIBE.collectEveryMs old. Pure.
 */
export function collectDue(row: RowState | null | undefined, frames: unknown, now: Date): boolean {
  if (!row || row.status === "ok" || !openJob(frames)) return false;
  const age = now.getTime() - Date.parse(row.claimedAt);
  if (row.status === "pending") return age >= OBSERVATION_LIMITS.staleClaimMinutes * 60_000;
  return age >= TRANSCRIBE.collectEveryMs;
}

/** The sound for a transcript, or why there is none. */
export type SoundFor =
  | { ok: true; wav: Uint8Array; seconds: number }
  /**
   * `unavailable`: the file's own trouble (not held now, not the file that was read, no sound, too long...): written
   * as a failed try at no cost. `no_media` and `server`: not the file's (media that could not be loaded, a fault of
   * this server): nothing is written.
   */
  | { ok: false; why: "unavailable" | "no_media" | "server"; note: string };

/** The recogniser as a transcript needs it (lib/transcribe/types.ts TranscriptionProvider), each call held to the time it is given. */
export type Recogniser = {
  readonly name: string;
  submit: (audioUrl: string, opts: { timeoutMs: number }) => Promise<TranscriptionJob>;
  poll: (job: TranscriptionJob, opts: { timeoutMs: number }) => Promise<TranscriptionPoll>;
  /** Deletes the recogniser's copy of a job; `ok` false when it could not. */
  remove: (job: TranscriptionJob) => Promise<{ ok: boolean }>;
};

export type ListenDeps = {
  svc: Svc;
  now: () => Date;
  /** The setting, read at the moment of use: asked before anything, and again just before the video is claimed for paying. */
  mode: () => TranscriptMode;
  /** The transcript an editor clip of this file has, of this customer only (studio_clips, by user and fingerprint); null when none. */
  held: (ownerId: string, fingerprint: string) => Promise<unknown | null>;
  /** The video's sound, taken from the very file that was read. Asked only when paying is allowed. */
  sound: () => Promise<SoundFor>;
  /** The private bucket the recogniser fetches the sound from. */
  bucket: { put: (path: string, wav: Uint8Array) => Promise<void>; sign: (path: string, seconds: number) => Promise<string | null>; remove: (path: string) => Promise<void> };
  /** The recogniser, or null when none is set up. */
  provider: () => Recogniser | null;
  /** Adds to today's total for automatic jobs (lib/jobBudget.ts addJobSpend), in millionths of a dollar. */
  addSpend: (micros: number) => Promise<void>;
  sleep: (ms: number) => Promise<void>;
  /** What is left of the job's call, in ms. */
  leftMs: () => number;
  /** Shorter limits than TRANSCRIBE's for the send, an ask and a delete (tests); a longer one is ignored. */
  limits?: Partial<Record<"submitMs" | "pollMs" | "removeMs", number>>;
};

export type ListenInput = {
  /** The video's key: the customer's own file (./keys.ts fileKey). Checked against the two below. */
  key: string;
  ownerId: string;
  fingerprint: string;
  /** The video's length on record. */
  videoSec: number;
  /** The most this transcript may cost by its estimate; never more than TRANSCRIBE.maxUsdPerVideo. */
  maxUsd?: number;
};

export type ListenStatus =
  | "transcribed" | "copied" | "already" | "abandoned"
  | "off" | "no_key" | "not_possible" | "nothing_held" | "no_provider" | "no_time" | "over_budget"
  | "not_now" | "no_sound" | "no_media" | "server" | "failed" | "error";

/**
 * What came of one try. `transcript` where one is on record now. `costMicros`: what this try cost, as written on the
 * row. `spendMicros`: what this try added to the day's total for automatic jobs (deps.addSpend): the estimate before
 * a send, and what the real cost was above it.
 */
export type Listened = { status: ListenStatus; transcript?: Transcript; note?: string; why?: NotNow | "taken"; costMicros: number; spendMicros: number };

const V = TRANSCRIPT_VERSION;
const nothing = (status: ListenStatus, more: Partial<Listened> = {}): Listened => ({ status, costMicros: 0, spendMicros: 0, ...more });
/** The ceiling for one transcript: the caller's where it is lower than the built-in one. */
const ceiling = (maxUsd: number | undefined): number => (typeof maxUsd === "number" && Number.isFinite(maxUsd) && maxUsd > 0 && maxUsd < TRANSCRIBE.maxUsdPerVideo ? maxUsd : TRANSCRIBE.maxUsdPerVideo);
const limit = (deps: Pick<ListenDeps, "limits">, k: "submitMs" | "pollMs" | "removeMs"): number => { const v = deps.limits?.[k]; return typeof v === "number" && v > 0 && v < TRANSCRIBE[k] ? v : TRANSCRIBE[k]; };
/** What `p` gives, or a throw after `ms`. */
const within = <T>(p: Promise<T>, ms: number): Promise<T> => new Promise<T>((resolve, reject) => {
  const t = setTimeout(() => reject(new Error("timed out")), ms);
  p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
});
/** Where the sound of this file is put: under the customer's own folder of the private bucket. */
export const soundPath = (ownerId: string, fingerprint: string): string => `${ownerId}/dna/${fingerprint}.wav`;
/** A claim that was not won, as an outcome. */
const notClaimed = (c: Extract<Claim, { claimed: false }>): Listened => {
  if (c.why === "done") { const t = readTranscript(c.row?.observations); return t ? nothing("already", { transcript: t }) : nothing("error", { note: LISTEN_NOTES.stored }); }
  if (c.why === "error") return nothing("error", { note: c.error ?? "The video could not be claimed." });
  return nothing("not_now", { why: c.why });
};

/**
 * Asks the recogniser, once, to delete its copy of a job, and gives back the note with the outcome. Never throws. A
 * failure is logged with no content, and the note says so in one fixed word.
 */
async function removeCopy(deps: Pick<ListenDeps, "limits">, provider: Recogniser | null, note: JobNote): Promise<JobNote> {
  if (!provider || provider.name !== note.job.provider) return note;
  let ok = false;
  try { ok = (await within(provider.remove({ provider: note.job.provider, id: note.job.id }), limit(deps, "removeMs")))?.ok === true; } catch { ok = false; }
  if (!ok) console.error("[editing-dna heard] the recogniser's copy of a transcript could not be deleted; it is tried again later");
  return { ...note, job: { ...note.job, removed: ok ? "yes" : "failed", removeTries: (note.job.removeTries ?? 0) + 1 } };
}

/**
 * Makes the transcript of one video, or gives back the one on record, under every rule in the header. Never throws
 * for anything that comes from outside: the recogniser, the bucket and the sound are each caught.
 */
export async function transcribeVideo(deps: ListenDeps, a: ListenInput): Promise<Listened> {
  if (deps.mode() === "off") return nothing("off");
  const owner = ownerOfKey(a.key);
  if (!owner || fileKey(a.ownerId, a.fingerprint) !== a.key) return nothing("no_key", { note: LISTEN_NOTES.noKey });
  if (!(Number.isFinite(a.videoSec) && a.videoSec > 0 && a.videoSec <= TRANSCRIBE.maxSec)) return nothing("not_possible", { note: LISTEN_NOTES.notPossible });

  const read = await readObservation(deps.svc, a.key, "transcript", V);
  if (!read.ok) return nothing("error", { note: read.error });
  const row = read.data;
  const now = deps.now();
  const before = noteOf(row?.frames);

  // 1. On record. The recogniser's copy is asked once more to be deleted if that is still to be done.
  if (row?.status === "ok") {
    const t = readTranscript(row.observations);
    if (!t) return nothing("error", { note: LISTEN_NOTES.stored });
    if (copyToRemove(before)) {
      const after = await removeCopy(deps, deps.provider(), before as JobNote);
      await noteClosed(deps.svc, a.key, "transcript", V, { status: "ok", attempts: row.attempts }, after).catch(() => undefined);
    }
    return nothing("already", { transcript: t });
  }

  // 2. A job sent and not collected: followed to an end, whatever the row's count of tries.
  if (row && before.job && !before.job.ended) {
    const job = before as JobNote;
    if (!collectDue(row, before, now)) return nothing("not_now", { why: row.status === "pending" ? "busy" : "failed_recently" });
    const provider = deps.provider();
    const sentAt = job.job.sentAt ? Date.parse(job.job.sentAt) : Number.NaN;
    const giveUp = row.attempts >= TRANSCRIBE.collectAttempts || !Number.isFinite(sentAt) || now.getTime() - sentAt >= TRANSCRIBE.collectForMs;
    if (giveUp) return abandon(deps, a, row, provider, job);
    if (!provider || provider.name !== job.job.provider) return nothing("no_provider", { note: LISTEN_NOTES.noProvider });
    if (waitFrom(deps) < TRANSCRIBE.minWaitMs) return nothing("no_time", { note: LISTEN_NOTES.noTime });
    const claim = await claimToCollect(deps.svc, a.key, "transcript", V, now, TRANSCRIBE.collectAttempts);
    if (!claim.claimed) return notClaimed(claim);
    try {
      return await collect(deps, a, claim, provider, job);
    } finally {
      if (before.wavPath) await deps.bucket.remove(before.wavPath).catch(() => undefined);
    }
  }

  // A last try that stopped before it ended, with no later send to come, may have left its sound file behind: the
  // file is removed and the try closed at no cost, once, whatever note the try left (a job that answered or was given
  // up on included; its note stays on the row, so a copy still to be deleted is asked about by the next call).
  if (row && soundLeft(row, before, now)) {
    await deps.bucket.remove(soundPath(owner, a.fingerprint)).catch(() => undefined);
    await failObservation(deps.svc, a.key, "transcript", V, { attempt: row.attempts }, { error: LISTEN_NOTES.leftUnfinished, costMicros: 0 }).catch(() => undefined);
    return nothing("not_now", { why: "out_of_tries" });
  }

  // 3. A refused answer: never asked about again and never sent again. Its copy is deleted if that is still to be
  //    done (whatever the row's tries); the try is closed at no cost while tries remain, so the row is given up on.
  if (row && before.job?.ended === "answered") {
    let note = before as JobNote;
    if (copyToRemove(note) && row.status === "failed") {
      note = await removeCopy(deps, deps.provider(), note);
      await noteClosed(deps.svc, a.key, "transcript", V, { status: "failed", attempts: row.attempts }, note).catch(() => undefined);
    }
    if (notNow(row, now)) return nothing("not_now", { why: notNow(row, now)!, note: LISTEN_NOTES.refusedBefore });
    const claim = await claimObservation(deps.svc, a.key, "transcript", V, now);
    if (!claim.claimed) return notClaimed(claim);
    await failObservation(deps.svc, a.key, "transcript", V, claim, { error: LISTEN_NOTES.refusedBefore, costMicros: 0 }).catch(() => undefined);
    return nothing("failed", { note: LISTEN_NOTES.refusedBefore });
  }

  // 4. A job given up on whose copy is still to be deleted: asked once more; then on as for any failed try.
  if (row && row.status === "failed" && before.job?.ended === "abandoned" && copyToRemove(before)) {
    const after = await removeCopy(deps, deps.provider(), before as JobNote);
    await noteClosed(deps.svc, a.key, "transcript", V, { status: "failed", attempts: row.attempts }, after).catch(() => undefined);
  }

  // 5. The row's count of tries, and its wait after a failed try, limit new sends (and copies).
  const why = notNow(row, now);
  if (why) return nothing("not_now", { why });

  // 6. An editor clip of the same file, of the same customer, already has a transcript: copied at no cost, if it
  //    covers this video. A job noted before (ended) is kept on the row with it.
  const held = await deps.held(owner, a.fingerprint).catch(() => null);
  if (held != null) {
    const copied = transcriptFrom(held, { videoSec: a.videoSec, source: "editor_clip", heardStepSec: TRANSCRIBE.heardStepSec });
    if (copied.ok) {
      const claim = await claimObservation(deps.svc, a.key, "transcript", V, deps.now());
      if (!claim.claimed) return notClaimed(claim);
      const frames = { from: "editor_clip", ...(before.job ? { job: before.job } : {}) };
      const done = await finishObservation(deps.svc, a.key, "transcript", V, claim, { observations: copied.transcript, frames, model: copied.transcript.provider, costMicros: 0 }, deps.now());
      if (!done.ok) return nothing("error", { note: done.error });
      return done.data ? nothing("copied", { transcript: copied.transcript }) : nothing("not_now", { why: "taken" });
    }
  }
  if (deps.mode() !== "pay") return nothing("nothing_held", { note: LISTEN_NOTES.nothingHeld });

  // 7. Paying. The estimate from the video's length first: a video that would cost too much is not even fetched.
  const max = ceiling(a.maxUsd);
  if (!(estimateTranscript(a.videoSec).usd <= max)) return nothing("over_budget");
  const provider = deps.provider();
  if (!provider) return nothing("no_provider", { note: LISTEN_NOTES.noProvider });
  let sound: SoundFor;
  try { sound = await deps.sound(); } catch { sound = { ok: false, why: "unavailable", note: "The video's sound could not be taken." }; }
  if (!sound.ok) {
    if (sound.why === "unavailable") return failAtNoCost(deps, a, "no_sound", sound.note);
    return nothing(sound.why, { note: sound.note });
  }
  // The sound must be this video's: its length covers the length on record, each way.
  const r2 = (n: number) => Math.round(n * 100) / 100;
  if (!covers(sound.seconds, a.videoSec) || !covers(a.videoSec, sound.seconds)) return failAtNoCost(deps, a, "no_sound", LISTEN_NOTES.soundNotVideo(r2(sound.seconds), r2(a.videoSec)));
  const estimate = estimateTranscript(sound.seconds);
  if (!(estimate.usd <= max)) return nothing("over_budget");
  if (waitFrom(deps) < TRANSCRIBE.minWaitMs) return nothing("no_time", { note: LISTEN_NOTES.noTime });
  // The setting again, at the moment of paying.
  if (deps.mode() !== "pay") return nothing("off");

  const claim = await claimObservation(deps.svc, a.key, "transcript", V, deps.now());
  if (!claim.claimed) return notClaimed(claim);
  const path = soundPath(owner, a.fingerprint);
  let spent = 0;
  const fail = async (error: string, note?: TryNote): Promise<Listened> => {
    if (note) await noteTry(deps.svc, a.key, "transcript", V, claim, note).catch(() => undefined);
    const wrote = await failObservation(deps.svc, a.key, "transcript", V, claim, { error, costMicros: 0, model: provider.name }).catch(() => null);
    return nothing(wrote && !wrote.ok ? "error" : "failed", { note: wrote && !wrote.ok ? `${error} ${wrote.error}` : error, spendMicros: spent });
  };
  try {
    try { await deps.bucket.put(path, sound.wav); } catch { return await fail(LISTEN_NOTES.notPut); }
    // The estimate is noted on the try and added to the day's total BEFORE the send, so a send that is never heard of
    // again is counted all the same.
    const note: TryNote = { sound: { seconds: sound.seconds }, wavPath: path, counted: estimate.micros };
    const noted = await noteTry(deps.svc, a.key, "transcript", V, claim, note).catch(() => ({ ok: false as const, error: LISTEN_NOTES.notNoted }));
    if (!noted.ok) return await fail(LISTEN_NOTES.notNoted);
    if (!noted.data) return nothing("not_now", { why: "taken", note: LISTEN_NOTES.takenOver });
    const url = await deps.bucket.sign(path, TRANSCRIBE.signSec).catch(() => null);
    if (!url) return await fail(LISTEN_NOTES.notSigned, { ...note, counted: undefined });
    await deps.addSpend(estimate.micros).catch(() => undefined);
    spent = estimate.micros;
    let job: TranscriptionJob;
    try {
      const ms = limit(deps, "submitMs");
      // The cost guard reserves the sound's own length for this owner (lib/transcribe/cost.ts); the recogniser gets only the address.
      // The guard may wait up to RESERVE_BUDGET_MS before the submission is sent; the submission keeps its own ms.
      job = await within(withCostContext({ ownerId: owner, mediaSeconds: sound.seconds }, () => provider.submit(url, { timeoutMs: ms })), ms + RESERVE_BUDGET_MS);
      if (!job || typeof job.id !== "string" || !job.id) throw new Error("no job");
    } catch {
      // Sent, and whether it was received is not known: the estimate is on the day's total already.
      return await fail(LISTEN_NOTES.notSent);
    }
    const sent: JobNote = { ...note, job: { provider: provider.name, id: job.id, sentAt: deps.now().toISOString() } };
    // Noted at once, so a try that dies from here leaves the job for the next one to collect. A note that cannot be
    // written is tried once more; if it still cannot, the recogniser is asked to delete the job now rather than leave
    // it unknown.
    let jobNoted = false;
    for (let i = 0; i < 2 && !jobNoted; i++) {
      const r = await noteTry(deps.svc, a.key, "transcript", V, claim, sent).catch(() => null);
      jobNoted = Boolean(r?.ok && r.data);
    }
    if (!jobNoted) {
      // Nothing on record can ask again later, so the delete is asked here up to TRANSCRIBE.removeTries times.
      let gone: JobNote = sent;
      for (let i = 0; i < TRANSCRIBE.removeTries && gone.job.removed !== "yes"; i++) gone = await removeCopy(deps, provider, gone);
      return await fail(LISTEN_NOTES.jobNotNoted);
    }
    const out = await collect(deps, a, claim, provider, sent);
    return { ...out, spendMicros: out.spendMicros + spent };
  } finally {
    await deps.bucket.remove(path).catch(() => undefined);
  }
}

/** How long a job may be waited for now: what is left of the call less what the writes after it need, at most TRANSCRIBE.maxWaitMs. */
const waitFrom = (deps: Pick<ListenDeps, "leftMs">): number => Math.min(TRANSCRIBE.maxWaitMs, deps.leftMs() - TRANSCRIBE.afterMs);

/** A failed try at no cost: the video is claimed only to say that its sound could not be had. */
async function failAtNoCost(deps: ListenDeps, a: ListenInput, status: ListenStatus, note: string): Promise<Listened> {
  const claim = await claimObservation(deps.svc, a.key, "transcript", V, deps.now());
  if (!claim.claimed) return notClaimed(claim);
  await failObservation(deps.svc, a.key, "transcript", V, claim, { error: note, costMicros: 0 }).catch(() => undefined);
  return nothing(status, { note });
}

/**
 * Gives a job up: deleted at the recogniser (best effort), noted as given up on, at no cost on the row (what it cost
 * is not known; its estimate is on the day's total already). A row that failed is noted as it stands; one whose try
 * was abandoned is claimed first.
 */
async function abandon(deps: ListenDeps, a: ListenInput, row: RowState, provider: Recogniser | null, note: JobNote): Promise<Listened> {
  const removed = await removeCopy(deps, provider, note);
  const ended: JobNote = { sound: removed.sound, job: { ...removed.job, ended: "abandoned" }, counted: removed.counted };
  if (row.status === "failed") {
    const wrote = await noteClosed(deps.svc, a.key, "transcript", V, { status: "failed", attempts: row.attempts }, ended).catch(() => null);
    return wrote?.ok && wrote.data ? nothing("abandoned", { note: LISTEN_NOTES.abandoned }) : nothing("error", { note: LISTEN_NOTES.abandoned });
  }
  const claim = await claimToCollect(deps.svc, a.key, "transcript", V, deps.now(), 20);
  if (!claim.claimed) return notClaimed(claim);
  await noteTry(deps.svc, a.key, "transcript", V, claim, ended).catch(() => undefined);
  await failObservation(deps.svc, a.key, "transcript", V, claim, { error: LISTEN_NOTES.abandoned, costMicros: 0 }).catch(() => undefined);
  return nothing("abandoned", { note: LISTEN_NOTES.abandoned });
}

/**
 * Waits for the job on `note` and closes the claimed try with what came of it. A job is collected only while it has
 * not ended, so its real cost is written on the row once, here; the day's total gets what that is above what was
 * already added for it.
 */
async function collect(deps: ListenDeps, a: ListenInput, claim: { attempt: number }, provider: Recogniser, note: JobNote): Promise<Listened> {
  const counted = note.counted ?? 0;
  const soundSec = note.sound?.seconds ?? null;
  const estimate = estimateTranscript(soundSec ?? a.videoSec).micros;
  const close = async (ok: boolean, error: string | null, costMicros: number, spendMicros: number, next: TryNote, transcript?: Transcript): Promise<Listened> => {
    if (spendMicros > 0) await deps.addSpend(spendMicros).catch(() => undefined);
    if (!ok) await noteTry(deps.svc, a.key, "transcript", V, claim, next).catch(() => undefined);
    const wrote = ok
      ? await finishObservation(deps.svc, a.key, "transcript", V, claim, { observations: transcript, frames: next, model: provider.name, costMicros }, deps.now()).catch((e) => ({ ok: false as const, error: (e as Error)?.message ?? "The try could not be closed." }))
      : await failObservation(deps.svc, a.key, "transcript", V, claim, { error: error!, costMicros, model: provider.name }).catch((e) => ({ ok: false as const, error: (e as Error)?.message ?? "The try could not be closed." }));
    if (!wrote.ok) return nothing("error", { note: error ? `${error} ${wrote.error}` : wrote.error, costMicros, spendMicros });
    if (ok && !wrote.data) return nothing("failed", { note: LISTEN_NOTES.lateWrite, costMicros, spendMicros });
    return ok ? nothing("transcribed", { transcript, costMicros, spendMicros }) : nothing("failed", { note: error!, costMicros, spendMicros });
  };

  const until = deps.now().getTime() + Math.max(0, waitFrom(deps));
  let wait: number = TRANSCRIBE.firstWaitMs;
  for (;;) {
    const left = until - deps.now().getTime();
    if (left <= 0) break;
    await deps.sleep(Math.min(wait, Math.max(250, left)));
    let r: TranscriptionPoll | null = null;
    // A failed ask is asked again at the next turn: it says nothing about the job.
    try { const ms = limit(deps, "pollMs"); r = await within(provider.poll({ provider: note.job.provider, id: note.job.id }, { timeoutMs: ms }), ms); } catch { r = null; }
    if (r?.status === "done") {
      const heard = typeof r.transcript?.durationMs === "number" && r.transcript.durationMs > 0 ? r.transcript.durationMs / 1000 : soundSec ?? a.videoSec;
      const cost = transcriptionMicros(heard);
      const spend = Math.max(0, cost - counted);
      const answered: JobNote = { ...note, job: { ...note.job, ended: "answered" }, counted: counted + spend };
      const kept = transcriptFrom(r.transcript, { videoSec: a.videoSec, source: "transcribed", soundSec, heardStepSec: TRANSCRIBE.heardStepSec });
      // Refused: it is never asked for again, so the recogniser's copy is deleted now, and the outcome noted with the try.
      if (!kept.ok) return close(false, kept.error, cost, spend, await removeCopy(deps, provider, answered));
      // What it was made from, kept with it: the sound by its length and the job. The sound itself is gone.
      const made: JobNote = { sound: answered.sound, job: { ...answered.job, removed: "not_yet" }, counted: answered.counted };
      const out = await close(true, null, cost, spend, made, kept.transcript);
      // Only once the transcript is stored: the recogniser's copy is deleted, and the outcome noted on the row.
      if (out.status === "transcribed") {
        const after = await removeCopy(deps, provider, made);
        await noteClosed(deps.svc, a.key, "transcript", V, { status: "ok", attempts: claim.attempt }, after).catch(() => undefined);
      }
      return out;
    }
    // The recogniser's own words are not kept: they can hold the address it was given.
    if (r?.status === "error") return close(false, LISTEN_NOTES.recogniserError, 0, 0, { ...note, job: { ...note.job, ended: "error" } });
    wait = Math.min(TRANSCRIBE.longestWaitMs, Math.round(wait * 1.4));
  }
  // Not answered in time: the job stays noted for a later try. A job sent before its estimate was noted (none is now)
  // has the estimate added once.
  const spend = counted > 0 ? 0 : estimate;
  return close(false, LISTEN_NOTES.notAnswered, 0, spend, { ...note, counted: counted + spend });
}
