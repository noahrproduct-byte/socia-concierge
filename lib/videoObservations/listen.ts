// The transcript of one of a customer's videos, made once and kept on the
// shared store of what is known about a video (./store.ts, kind "transcript";
// the shape is ./transcript.ts). Server only. Everything that touches the
// outside world is handed in (the switch, the editor's transcripts, the sound,
// the private bucket, the recogniser, the clock), so every path is tested with
// stand-ins and nothing in this file can spend money by itself.
//
// OFF unless a server setting turns it on (EDITING_DNA_TRANSCRIPT: "reuse"
// copies a transcript the editor already has of the same file, at no cost;
// "1" also pays the recogniser). No setting on any server turns it on today.
// The one caller is lib/editingDna/listenAgain.ts, inside the editing DNA job.
//
// The order that keeps a transcript from being paid for twice:
//   1. the row is read: a transcript on record is given back, and a video that
//      is being transcribed, failed a short while ago or is out of tries is left;
//   2. a recogniser's job that an earlier try sent and did not collect (its id
//      is noted on the row) is collected, never sent again. A new job is sent
//      only when no job is noted, or the one noted ended in the recogniser's
//      own error;
//   3. an editor clip of the same file, of the same customer, whose transcript
//      covers this video, is copied at no cost;
//   4. otherwise, only when paying is allowed: the estimate from the video's
//      length is checked against the ceiling, the sound is taken from the very
//      file that was read, the estimate is checked again from the sound's own
//      length, and only then is the video claimed;
//   5. the sound is put in the private bucket, noted on the try, signed for ten
//      minutes, and sent; the job's id is noted on the try at once; the job is
//      waited for within the time the call has;
//   6. the answer is kept only if it is this sound's (./transcript.ts
//      transcriptFrom), and the try is closed with what the job cost. The sound
//      is removed from the bucket whatever happens;
//   7. once a job has given its final answer (kept, or refused), the
//      recogniser's copy is deleted, best effort: after the transcript is
//      stored, never before. A delete that fails fails nothing and costs
//      nothing; it is noted on the row, and tried again once by a later try
//      (at most REMOVE_TRIES in all). A job that answered is never asked about
//      again, so a deleted job is never read as one that failed.
//
// Nothing is counted against the customer's monthly AI allowance or credits.
// What a try cost the day's automatic jobs (spendMicros) is handed back to the
// caller, which adds it to the day's total (lib/jobBudget.ts addJobSpend):
// the recogniser's real price where it answered, its estimate where a job was
// sent and not answered. Nothing a recogniser wrote down, and no address of the
// sound, is ever put in a note, an error or a log here.

import type { createServiceClient } from "@/lib/supabase/service";
import { transcriptionMicros } from "@/lib/aiSpend";
import { covers } from "@/lib/editingDna/measure";
import type { TranscriptionJob, TranscriptionPoll } from "@/lib/transcribe/types";
import { estimateTranscript } from "./cost";
import { fileKey, notNow, ownerOfKey, type NotNow } from "./keys";
import { claimObservation, failObservation, finishObservation, noteDone, noteTry, readObservation, type Claim } from "./store";
import { TRANSCRIPT_VERSION, readTranscript, transcriptFrom, type Transcript } from "./transcript";

type Svc = NonNullable<ReturnType<typeof createServiceClient>>;

/** What the setting allows: nothing; copying an editor clip's transcript; or that and paying the recogniser. */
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
  /** Nothing is sent with less than this to wait for the answer. */
  minWaitMs: 20_000,
  /** Kept back from what is left of the call for the writes after the answer. */
  afterMs: 5_000,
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
  takenOver: "Another try took this video over before the sound was sent, so this one sent nothing.",
  notSent: "The sound could not be sent to the recogniser. Whether it was received is not known, so its estimate was counted toward the day's total.",
  recogniserError: "The recogniser could not transcribe the sound.",
  notAnswered: "The recogniser did not answer in the time this call had. Its job is noted on the video, so the next try collects it and sends nothing.",
  lateWrite: "The transcript was made, but this try was no longer the one on record, so it was not kept; what it cost is counted.",
  refusedBefore: "The recogniser's answer for this video was refused by an earlier try, so it is not asked for again and nothing is sent again.",
} as const;

/** What a try notes on its row while it waits (./store.ts noteTry), and closes with. */
export type TryNote = {
  /** The sound sent, by its length. */
  sound?: { seconds: number };
  /** Where the sound was put in the private bucket (removed when the try ends). */
  wavPath?: string;
  /**
   * The recogniser's job. `ended`: "error" when the recogniser said it failed (a new job may be sent); "answered" when
   * it answered (it is never asked about again). `removed`: whether the recogniser's copy was deleted ("not_yet"
   * before the first try to, "yes", or "failed"), and `removeTries` how many times that was asked.
   */
  job?: { provider: string; id: string; ended?: "error" | "answered"; removed?: "not_yet" | "yes" | "failed"; removeTries?: number };
  /** What has been added to the day's total for this job already, in millionths of a dollar. */
  counted?: number;
};

/** The note on a row, as far as it is one: anything else in it is not taken. Pure. */
export function noteOf(frames: unknown): TryNote {
  if (!frames || typeof frames !== "object" || Array.isArray(frames)) return {};
  const f = frames as Record<string, unknown>;
  const out: TryNote = {};
  const s = f.sound as { seconds?: unknown } | undefined;
  if (s && typeof s.seconds === "number" && Number.isFinite(s.seconds) && s.seconds > 0) out.sound = { seconds: s.seconds };
  if (typeof f.wavPath === "string") out.wavPath = f.wavPath;
  const j = f.job as { provider?: unknown; id?: unknown; ended?: unknown; removed?: unknown; removeTries?: unknown } | undefined;
  if (j && typeof j.provider === "string" && typeof j.id === "string" && j.id) {
    out.job = {
      provider: j.provider, id: j.id,
      ...(j.ended === "error" || j.ended === "answered" ? { ended: j.ended } : {}),
      ...(j.removed === "not_yet" || j.removed === "yes" || j.removed === "failed" ? { removed: j.removed } : {}),
      ...(typeof j.removeTries === "number" && Number.isInteger(j.removeTries) && j.removeTries > 0 ? { removeTries: j.removeTries } : {}),
    };
  }
  if (typeof f.counted === "number" && Number.isFinite(f.counted) && f.counted > 0) out.counted = Math.round(f.counted);
  return out;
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

/** The recogniser as a transcript needs it (lib/transcribe/types.ts TranscriptionProvider). */
export type Recogniser = {
  readonly name: string;
  submit: (audioUrl: string) => Promise<TranscriptionJob>;
  poll: (job: TranscriptionJob) => Promise<TranscriptionPoll>;
  /** Deletes the recogniser's copy of a job that answered; `ok` false when it could not. Never throws. */
  remove: (job: TranscriptionJob) => Promise<{ ok: boolean }>;
};

/**
 * Whether the recogniser's copy of this note's job is still to be deleted: the job answered, its copy is not known to
 * be deleted, and it has been asked fewer than TRANSCRIBE.removeTries times. Pure.
 */
export function copyToRemove(frames: unknown): boolean {
  const j = noteOf(frames).job;
  return Boolean(j && j.ended === "answered" && j.removed !== "yes" && (j.removeTries ?? 0) < TRANSCRIBE.removeTries);
}

/**
 * Asks the recogniser, once, to delete its copy of an answered job, and gives back the note with the outcome. Never
 * throws. A failure is logged with no content, and the note says so in one fixed word.
 */
async function removeCopy(provider: Recogniser | null, note: TryNote & { job: NonNullable<TryNote["job"]> }): Promise<TryNote & { job: NonNullable<TryNote["job"]> }> {
  if (!provider || provider.name !== note.job.provider) return note;
  let ok = false;
  try { ok = (await provider.remove({ provider: note.job.provider, id: note.job.id }))?.ok === true; } catch { ok = false; }
  if (!ok) console.error("[editing-dna heard] the recogniser's copy of a transcript could not be deleted; it is tried again later");
  return { ...note, job: { ...note.job, removed: ok ? "yes" : "failed", removeTries: (note.job.removeTries ?? 0) + 1 } };
}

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
  sleep: (ms: number) => Promise<void>;
  /** What is left of the job's call, in ms. */
  leftMs: () => number;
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
  | "transcribed" | "copied" | "already"
  | "off" | "no_key" | "not_possible" | "nothing_held" | "no_provider" | "no_time" | "over_budget"
  | "not_now" | "no_sound" | "no_media" | "server" | "failed" | "error";

/**
 * What came of one try. `transcript` where one is on record now. `costMicros`: what this try cost, as written on the
 * row. `spendMicros`: what the caller adds to the day's total for automatic jobs (the real cost, or the estimate of a
 * job sent and not answered, less what was already added for that job).
 */
export type Listened = { status: ListenStatus; transcript?: Transcript; note?: string; why?: NotNow | "taken"; costMicros: number; spendMicros: number };

const V = TRANSCRIPT_VERSION;
const nothing = (status: ListenStatus, more: Partial<Listened> = {}): Listened => ({ status, costMicros: 0, spendMicros: 0, ...more });
/** The ceiling for one transcript: the caller's where it is lower than the built-in one. */
const ceiling = (maxUsd: number | undefined): number => (typeof maxUsd === "number" && Number.isFinite(maxUsd) && maxUsd > 0 && maxUsd < TRANSCRIBE.maxUsdPerVideo ? maxUsd : TRANSCRIBE.maxUsdPerVideo);
/** Where the sound of this file is put: under the customer's own folder of the private bucket. */
export const soundPath = (ownerId: string, fingerprint: string): string => `${ownerId}/dna/${fingerprint}.wav`;
/** A claim that was not won, as an outcome. */
const notClaimed = (c: Extract<Claim, { claimed: false }>): Listened => {
  if (c.why === "done") { const t = readTranscript(c.row?.observations); return t ? nothing("already", { transcript: t }) : nothing("error", { note: LISTEN_NOTES.stored }); }
  if (c.why === "error") return nothing("error", { note: c.error ?? "The video could not be claimed." });
  return nothing("not_now", { why: c.why });
};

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
  const why = notNow(read.data, deps.now());
  if (why === "done") {
    const t = readTranscript(read.data?.observations);
    if (!t) return nothing("error", { note: LISTEN_NOTES.stored });
    // The recogniser's copy of a stored transcript that could not be deleted before: asked once more.
    if (copyToRemove(read.data?.frames)) {
      const was = noteOf(read.data?.frames) as TryNote & { job: NonNullable<TryNote["job"]> };
      const now = await removeCopy(deps.provider(), was);
      if (now !== was) await noteDone(deps.svc, a.key, "transcript", V, now).catch(() => undefined);
    }
    return nothing("already", { transcript: t });
  }
  if (why) return nothing("not_now", { why });
  const before = noteOf(read.data?.frames);
  // A job an earlier try sent and that has not ended: collected, never sent again.
  const pending = before.job && !before.job.ended ? before.job : null;

  // A job that answered an earlier try and whose answer was refused: never asked about again and never sent again.
  // Its copy is deleted if it is not yet, and the try closes at no cost, so the video is given up on in the end.
  if (before.job?.ended === "answered") {
    const claim = await claimObservation(deps.svc, a.key, "transcript", V, deps.now());
    if (!claim.claimed) return notClaimed(claim);
    let note = before as TryNote & { job: NonNullable<TryNote["job"]> };
    if (copyToRemove(note)) {
      note = await removeCopy(deps.provider(), note);
      await noteTry(deps.svc, a.key, "transcript", V, claim, note).catch(() => undefined);
    }
    await failObservation(deps.svc, a.key, "transcript", V, claim, { error: LISTEN_NOTES.refusedBefore, costMicros: 0 }).catch(() => undefined);
    return nothing("failed", { note: LISTEN_NOTES.refusedBefore });
  }

  if (pending && deps.mode() === "pay") {
    const provider = deps.provider();
    if (!provider || provider.name !== pending.provider) return nothing("no_provider", { note: LISTEN_NOTES.noProvider });
    if (waitFrom(deps) < TRANSCRIBE.minWaitMs) return nothing("no_time", { note: LISTEN_NOTES.noTime });
    const claim = await claimObservation(deps.svc, a.key, "transcript", V, deps.now());
    if (!claim.claimed) return notClaimed(claim);
    try {
      return await collect(deps, a, claim, provider, { ...before, job: pending });
    } finally {
      if (before.wavPath) await deps.bucket.remove(before.wavPath).catch(() => undefined);
    }
  }

  // An editor clip of the same file, of the same customer, already has a transcript: copied at no cost, if it covers this video.
  const held = await deps.held(owner, a.fingerprint).catch(() => null);
  if (held != null) {
    const copied = transcriptFrom(held, { videoSec: a.videoSec, source: "editor_clip", heardStepSec: TRANSCRIBE.heardStepSec });
    if (copied.ok) {
      const claim = await claimObservation(deps.svc, a.key, "transcript", V, deps.now());
      if (!claim.claimed) return notClaimed(claim);
      const done = await finishObservation(deps.svc, a.key, "transcript", V, claim, { observations: copied.transcript, frames: { from: "editor_clip" }, model: copied.transcript.provider, costMicros: 0 }, deps.now());
      if (!done.ok) return nothing("error", { note: done.error });
      return done.data ? nothing("copied", { transcript: copied.transcript }) : nothing("not_now", { why: "taken" });
    }
  }
  if (deps.mode() !== "pay") return nothing("nothing_held", { note: LISTEN_NOTES.nothingHeld });

  // Paying. The estimate from the video's length first: a video that would cost too much is not even fetched.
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
  const fail = async (error: string, costMicros: number, spendMicros: number, note?: TryNote): Promise<Listened> => {
    if (note) await noteTry(deps.svc, a.key, "transcript", V, claim, note).catch(() => undefined);
    const wrote = await failObservation(deps.svc, a.key, "transcript", V, claim, { error, costMicros, model: provider.name }).catch(() => null);
    return nothing(wrote && !wrote.ok ? "error" : "failed", { note: wrote && !wrote.ok ? `${error} ${wrote.error}` : error, costMicros, spendMicros });
  };
  try {
    try { await deps.bucket.put(path, sound.wav); } catch { return await fail(LISTEN_NOTES.notPut, 0, 0); }
    const note: TryNote = { sound: { seconds: sound.seconds }, wavPath: path };
    const noted = await noteTry(deps.svc, a.key, "transcript", V, claim, note);
    if (!noted.ok) return await fail(noted.error, 0, 0);
    if (!noted.data) return nothing("not_now", { why: "taken", note: LISTEN_NOTES.takenOver });
    const url = await deps.bucket.sign(path, TRANSCRIBE.signSec).catch(() => null);
    if (!url) return await fail(LISTEN_NOTES.notSigned, 0, 0);
    let job: TranscriptionJob;
    try {
      job = await provider.submit(url);
      if (!job || typeof job.id !== "string" || !job.id) throw new Error("no job");
    } catch {
      // Sent, and whether it was received is not known: the day's total takes the estimate.
      return await fail(LISTEN_NOTES.notSent, 0, estimate.micros, { ...note, counted: estimate.micros });
    }
    const sent = { ...note, job: { provider: provider.name, id: job.id } };
    // Noted at once, so a try that dies from here leaves the job for the next one to collect.
    await noteTry(deps.svc, a.key, "transcript", V, claim, sent).catch(() => undefined);
    return await collect(deps, a, claim, provider, sent);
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
 * Waits for the job on `note` and closes the claimed try with what came of it. The cost written on the row is the
 * recogniser's price for the sound it heard, once for a job (a job that answered an earlier try adds nothing); the
 * day's total takes that price less what was already added for this job.
 */
async function collect(deps: ListenDeps, a: ListenInput, claim: { attempt: number }, provider: Recogniser, note: TryNote & { job: NonNullable<TryNote["job"]> }): Promise<Listened> {
  const counted = note.counted ?? 0;
  const soundSec = note.sound?.seconds ?? null;
  const estimate = estimateTranscript(soundSec ?? a.videoSec).micros;
  const close = async (ok: boolean, error: string | null, costMicros: number, spendMicros: number, next: TryNote, transcript?: Transcript): Promise<Listened> => {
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
    try { r = await provider.poll({ provider: note.job.provider, id: note.job.id }); } catch { r = null; }
    if (r?.status === "done") {
      const heard = typeof r.transcript?.durationMs === "number" && r.transcript.durationMs > 0 ? r.transcript.durationMs / 1000 : soundSec ?? a.videoSec;
      const cost = transcriptionMicros(heard);
      // Only a job that has not answered is collected (a job that answered is never asked about again), so its cost
      // is written on the row once, here.
      const rowCost = cost;
      const spend = Math.max(0, cost - counted);
      const answered: TryNote = { ...note, job: { ...note.job, ended: "answered" }, counted: counted + spend };
      const kept = transcriptFrom(r.transcript, { videoSec: a.videoSec, source: "transcribed", soundSec, heardStepSec: TRANSCRIBE.heardStepSec });
      // Refused: it is never asked for again, so the recogniser's copy is deleted now, and the outcome noted with the try.
      if (!kept.ok) return close(false, kept.error, rowCost, spend, await removeCopy(provider, answered as TryNote & { job: NonNullable<TryNote["job"]> }));
      // What it was made from, kept with it: the sound by its length and the job. The sound itself is gone.
      const made = { sound: answered.sound, job: { ...note.job, ended: "answered" as const, removed: "not_yet" as const }, counted: answered.counted };
      const out = await close(true, null, rowCost, spend, made, kept.transcript);
      // Only once the transcript is stored: the recogniser's copy is deleted, and the outcome noted on the row.
      if (out.status === "transcribed") {
        const after = await removeCopy(provider, made);
        await noteDone(deps.svc, a.key, "transcript", V, after).catch(() => undefined);
      }
      return out;
    }
    // The recogniser's own words are not kept: they can hold the address it was given.
    if (r?.status === "error") return close(false, LISTEN_NOTES.recogniserError, 0, 0, { ...note, job: { ...note.job, ended: "error" } });
    wait = Math.min(TRANSCRIBE.longestWaitMs, Math.round(wait * 1.4));
  }
  // Not answered in time: the day's total takes the estimate, once for this job, and the job stays noted for the next try.
  const spend = counted > 0 ? 0 : estimate;
  return close(false, LISTEN_NOTES.notAnswered, 0, spend, { ...note, counted: counted + spend });
}
