// A run: studying a brand's sample of its own videos (brief sections 4 to 7).
// Server only. Nothing here fetches a platform or opens a file by itself: the
// caller passes in what the brand's connections already hold, a reader for one
// file (./readFile.ts) and a way to find a video's file, so a run is the same
// whoever starts it and can be tested without a network or a video.
//
// Where a run lives. There is no job table. The brand's profile row is the
// run (its status, its progress, its sample, when it started and ended, what
// went wrong) and the brand's video rows are its work list: a video still to
// read is `pending`. So a run that stops part way loses nothing and the next
// pick-up carries on from the rows as they are.
//
// How it moves. `startRun` takes the run, lists the sample as rows and leaves
// it `queued`. `runSlice` picks it up, reads a few files, writes each reading
// as soon as it has it, and leaves the run `queued` again, or ends it. A run
// is held by whoever last wrote its progress: `running` and heard from within
// RUN.leaseMs means someone has it. Taking a run, and every write to it after,
// lands only if the profile is still the version that writer last wrote, so
// two pick-ups at the same moment cannot both have it.
//
// What a crash leaves, and who clears it. A process can die at any line. What
// it leaves is a run still `running` that nobody is working on; once the lease
// has passed, the next pick-up or the next start takes it:
//   - a start that died before it had listed its sample: the run is closed as
//     failed, saying so, and can be started again;
//   - a pick-up that died mid-work: the next pick-up carries on from the rows;
//   - a run picked up too many times, or begun too long ago: closed with what
//     it read kept, even when its rows can no longer be read.
// Every state a crash can leave is one of these, and each is ended by the next
// pick-up or start. (supabase/tests/editingDnaRun.test.ts stops the process at
// every write of a start and its pick-ups, one after the other.)
//
// What a run cost. Each try at a file adds what it measured to the run's
// progress before anything else is written about that file, so a try whose
// reading was then lost is still counted. The run's cost goes onto the
// profile's total in the same write that ends the run: either the run ended
// and its cost is on the total, or neither happened. There is no second write
// that could be missed.
//
// Progress is what was done. Every count on a step is a count of rows, taken
// when it is written: videos found, videos chosen, files read, sound heard.
// Finding patterns is done when a run reaches its end, in the brand's rows as
// they then stand, and the step says what it found; with nothing to look in
// it is written as skipped, saying why. Steps this build cannot do yet
// (building the profile, preparing recommendations, the review) are written
// as skipped, with that reason, never as done.

import type { BrandCtx, StoreResult } from "@/lib/editingKnowledge/store";
import type { IgMediaItem } from "@/lib/instagramSync";
import { readableVideo } from "@/lib/nicheScan/frames";
import { wasRead } from "./evidence";
import { MEASURES, PATTERN_NOTES, patternsOf } from "./patterns";
import { readingInput, type FileReading, type ReadDeps, type ReadResult } from "./readFile";
import { planSample, type SampleSources } from "./samplePlan";
import { DEFAULT_SAMPLING, type SamplingConfig } from "./sampling";
import { VIDEO_EXCLUDED, ensureProfile, getProfile, listVideoForStudy, listVideos, requeueVideo, saveReadFailure, saveReading, updateProfileAt } from "./store";
import { ANALYSIS_STEPS, addCost, freshProgress, totalWithRun, type AnalysisProgress, type AnalysisStep, type Cost, type DnaProfile, type DnaVideo, type Measurements, type ProfileStatus, type StepProgress } from "./types";

export const RUN = {
  /** A run not heard from for this long may be taken by another pick-up. A pick-up writes after every file, so this only has to outlast one file. */
  leaseMs: 280_000,
  /** The most files one pick-up reads. */
  sliceVideos: 4,
  /** A run is picked up at most this many times; the pick-up after that stops it. */
  maxSlices: 16,
  /** A run not ended after this long is stopped. */
  maxAgeMs: 6 * 3_600_000,
  /** The most videos one run studies: what the sample record kept on the profile holds, so every chosen video is on record. */
  maxSample: 60,
} as const;

export const RUN_NOTES = {
  notBuilt: "This step is not built yet.",
  noReview: "There is nothing to review yet: the screen that shows what SOCIA found, and the way to confirm it, are not built.",
  noFiles: "SOCIA could not read any of these videos' files, so only what the platforms publish about each post is listed.",
  nothingToRead: "No video was left to read.",
  noVideos: "There are no videos to study yet.",
  noneListed: "None of the chosen videos could be listed for study.",
  noFile: "The platform gave no file for this post that SOCIA may read.",
  notHeld: "This post is not among the posts SOCIA holds from Instagram right now, so its file could not be looked up.",
  notConnected: "Instagram is no longer connected for this brand, so this post's file cannot be read.",
  lookupFailed: "Where this video's file is could not be looked up.",
  readStopped: "Reading this file stopped unexpectedly.",
  stopped: "The run did not finish: it was picked up too many times or ran too long. What was read is kept.",
  startStopped: "The run stopped while it was still choosing the videos to study. Nothing was read. Start it again.",
  noTool: "The tool that reads video files is not available here. The videos not yet read are still waiting.",
  rowsNotRead: "SOCIA could not read its own list of this brand's videos, so the run stopped before choosing any. Start it again.",
  notKept: "What was read from this file could not be kept, so it counts as not read.",
  noneRead: "No file could be read for any chosen video that is still in the profile.",
  allExcluded: "Every chosen video has been taken out of the profile, so nothing of this run is left to study.",
} as const;

const iso = (d: Date) => d.toISOString();
const step = (p: AnalysisProgress, name: AnalysisStep, s: StepProgress): AnalysisProgress => ({ ...p, steps: { ...p.steps, [name]: s } });
const underWay = (p: DnaProfile): boolean => p.analysisStatus === "queued" || p.analysisStatus === "running";
/** Someone has the run: it is running and was heard from within the lease. A queued run is held by nobody. */
const held = (p: DnaProfile, now: Date): boolean =>
  p.analysisStatus === "running" && p.progress != null && now.getTime() - Date.parse(p.progress.updatedAt) < RUN.leaseMs;
/** A run that began too long ago to still be going, or that has no progress to go on from. */
const expired = (p: DnaProfile, now: Date): boolean => p.progress == null || now.getTime() - Date.parse(p.progress.startedAt) > RUN.maxAgeMs;
/** A run whose start never finished listing its sample: there is nothing for a pick-up to work from. */
const startUnfinished = (p: DnaProfile): boolean => p.progress == null || p.progress.steps.sampling.state !== "done";
const pending = (rows: DnaVideo[]) => rows.filter((r) => r.analysisStatus === "pending").length;
const unreadOf = (rows: DnaVideo[]) => rows.filter((r) => r.analysisStatus === "failed" || r.analysisStatus === "unavailable").length;
const many = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
/** The first step that has not ended: the one a run that stops is stopped in. */
const openStep = (p: AnalysisProgress): AnalysisStep | undefined => ANALYSIS_STEPS.find((s) => p.steps[s].state === "running" || p.steps[s].state === "waiting");

/**
 * How a run went, from the videos it chose that are still in the profile (a
 * video the customer has since excluded counts for nothing, read or not):
 * `completed` only when every one of them has a row and that row was read
 * whole; `failed` when none of them was read; `partial` otherwise. A
 * chosen video that could not even be listed has no row, so it keeps a run
 * from being called completed. Pure.
 */
export function outcome(chosen: Iterable<string>, rows: Pick<DnaVideo, "sourceRef" | "analysisStatus">[], excluded: ReadonlySet<string> = new Set()): ProfileStatus {
  const by = new Map(rows.map((r) => [r.sourceRef, r.analysisStatus]));
  const wanted = [...new Set(chosen)].filter((ref) => !excluded.has(ref));
  if (!wanted.some((ref) => by.get(ref) === "completed" || by.get(ref) === "partial")) return "failed";
  return wanted.every((ref) => by.get(ref) === "completed") ? "completed" : "partial";
}

/**
 * Why a video has no file to read, when it is not simply that the platform gave none: the post is not among the
 * posts SOCIA holds (it holds an account's newest posts only, so a post can leave that list while a run waits), or
 * Instagram is no longer connected. Each is written on the video as what it is.
 */
export type NoFile = { none: "notHeld" | "notConnected" };

/** Where each of the account's Instagram videos can be fetched from now, by the post's id. Only addresses SOCIA may read. Pure. */
export function instagramFiles(media: IgMediaItem[]): (video: Pick<DnaVideo, "platform" | "sourceRef">) => string | null | NoFile {
  const urls = new Map<string, string | null>();
  for (const m of media) if (m.id) urls.set(m.id, m.media_url && readableVideo(m.media_url) ? m.media_url : null);
  return (v) => (v.platform !== "instagram" ? null : urls.has(v.sourceRef) ? urls.get(v.sourceRef) ?? null : { none: "notHeld" });
}

/** The look-up for a brand whose Instagram is not connected any more: its Instagram posts say so. Pure. */
export const instagramGone = (v: Pick<DnaVideo, "platform">): null | NoFile => (v.platform === "instagram" ? { none: "notConnected" } : null);

/** Every step from `from` on that has not ended is written as skipped, with the reason. */
function skipFrom(p: AnalysisProgress, from: AnalysisStep, note: string, now: Date): AnalysisProgress {
  let out = p;
  for (const s of ANALYSIS_STEPS.slice(ANALYSIS_STEPS.indexOf(from))) {
    const had = out.steps[s];
    if (had.state === "done" || had.state === "skipped" || had.state === "failed") continue;
    out = step(out, s, { state: "skipped", note, ...(had.startedAt ? { startedAt: had.startedAt } : {}), endedAt: iso(now) });
  }
  return out;
}

/**
 * A run this writer has taken. Every write to the profile goes through here
 * and lands only if the profile is still the version this writer last wrote:
 * if someone else has taken the run since, the write does not land, `lost` is
 * set, and this writer writes nothing more.
 */
function holding(ctx: BrandCtx, profile: DnaProfile) {
  const h = {
    profile,
    lost: false,
    async write(patch: Parameters<typeof updateProfileAt>[2]): Promise<StoreResult<DnaProfile | null>> {
      if (h.lost) return { ok: true, data: null };
      const r = await updateProfileAt(ctx, h.profile.version, patch);
      if (!r.ok) return r;
      if (!r.data) h.lost = true; else h.profile = r.data;
      return r;
    },
    /**
     * Ends the run in one write: the last progress, the status, the time and,
     * when the run measured any cost, the profile's new total with that cost
     * in it. The total is worked out from the profile as this writer last
     * wrote it, which is the version the write lands on or not at all.
     */
    async end(progress: AnalysisProgress, status: ProfileStatus, now: Date, o: { error?: string | null; failedStep?: AnalysisStep; sampling?: DnaProfile["sampling"] } = {}): Promise<StoreResult<DnaProfile | null>> {
      const had = o.failedStep ? progress.steps[o.failedStep] : null;
      let p = o.failedStep && had ? step(progress, o.failedStep, { state: "failed", note: (o.error ?? "The step failed.").slice(0, 300), ...(had.done != null ? { done: had.done } : {}), ...(had.total != null ? { total: had.total } : {}), ...(had.startedAt ? { startedAt: had.startedAt } : {}), endedAt: iso(now) }) : progress;
      p = { ...p, updatedAt: iso(now) };
      const spent = p.cost && Object.keys(p.cost).length ? p.cost : null;
      return h.write({ analysisStatus: status, progress: p, analysisFinishedAt: iso(now), analysisError: o.error ?? null, ...(o.sampling ? { sampling: o.sampling } : {}), ...(spent ? { cost: totalWithRun(h.profile.cost, spent) } : {}) });
    },
  };
  return h;
}
type Hold = ReturnType<typeof holding>;

/** The videos a run chose, by id, each with the platform it is a post on (absent on a record kept before platforms were). */
type Chosen = ReadonlyMap<string, string | null | undefined>;
const chosenOf = (p: DnaProfile): Chosen => new Map((p.sampling.chosen ?? []).map((c) => [c.ref, c.platform]));
/**
 * Why a run counts as having read nothing. Both reasons are about the chosen
 * videos still in the profile, because a video the customer has taken out
 * counts for nothing, read or not: either none is left, or none of those left
 * was read. Neither says no file was ever read. Pure.
 */
export const nothingRead = (chosen: Iterable<string>, excluded: ReadonlySet<string>): string => {
  const all = [...new Set(chosen)];
  return all.length > 0 && all.every((ref) => excluded.has(ref)) ? RUN_NOTES.allExcluded : RUN_NOTES.noneRead;
};

/** The run's chosen videos as their rows stand: the ones still to count, and the refs the customer has excluded. */
async function sampleRows(ctx: BrandCtx, chosen: Chosen): Promise<StoreResult<{ rows: DnaVideo[]; excluded: Set<string> }>> {
  const all = await listVideos(ctx, { origin: "connected" });
  if (!all.ok) return all;
  // A row is a chosen video's only when it is that post: the same id on the same platform. A row another platform
  // holds under that id is another post, which this run did not choose and does not read.
  const mine = all.data.filter((v) => chosen.has(v.sourceRef) && (chosen.get(v.sourceRef) == null || chosen.get(v.sourceRef) === v.platform));
  // A video the customer has excluded is not counted and is not on the work list. The list is read again before
  // every file, so this holds for an exclusion made at any time before that file is fetched.
  return { ok: true, data: { rows: mine.filter((v) => !v.excludedAt), excluded: new Set(mine.filter((v) => v.excludedAt).map((v) => v.sourceRef)) } };
}

/**
 * Closes a run that nobody will finish: one whose start died before listing
 * its sample, or one that has gone on too long. The step it stopped in is
 * written as failed with the reason, what it cost is added to the profile's
 * total, and what it read is kept. Works even when the rows cannot be read.
 */
async function close(ctx: BrandCtx, run: Hold, now: Date, why: "start" | "long" | { reason: string }): Promise<StoreResult<{ profile: DnaProfile | null; status: ProfileStatus; rows: DnaVideo[] }>> {
  const p = run.profile;
  const progress = p.progress ?? freshProgress(iso(now));
  const got = why === "start" ? null : await sampleRows(ctx, chosenOf(p));
  const rows = got?.ok ? got.data.rows : [];
  const status: ProfileStatus = rows.some(wasRead) ? "partial" : "failed";
  const error = why === "start" ? RUN_NOTES.startStopped : why === "long" ? RUN_NOTES.stopped : why.reason.trim().slice(0, 300) || RUN_NOTES.stopped;
  const ended = await run.end(progress, status, now, { error, failedStep: openStep(progress) });
  if (!ended.ok) return ended;
  return { ok: true, data: { profile: ended.data, status, rows } };
}

/**
 * Stops the brand's run for a stated reason (the account is no longer switched
 * on, say): the step it was in is written as failed with that reason, what it
 * cost is added to the profile's total, and what it read is kept. A run
 * someone is working on right now is left to them (`held`); there being no run
 * under way is not an error.
 */
export async function stopRun(ctx: BrandCtx, reason: string, now: Date = new Date()): Promise<StoreResult<{ stopped: boolean; why?: "no_run" | "held"; status?: ProfileStatus }>> {
  const got = await getProfile(ctx);
  if (!got.ok) return got;
  if (!got.data || !underWay(got.data)) return { ok: true, data: { stopped: false, why: "no_run" } };
  if (held(got.data, now)) return { ok: true, data: { stopped: false, why: "held" } };
  const closed = await close(ctx, holding(ctx, got.data), now, { reason });
  if (!closed.ok) return closed;
  return closed.data.profile ? { ok: true, data: { stopped: true, status: closed.data.status } } : { ok: true, data: { stopped: false, why: "held" } };
}

export type StartResult =
  | { started: true; profile: DnaProfile; listed: number; toRead: number; refused: { ref: string; error: string }[] }
  | { started: false; reason: "already_running" };

/**
 * Starts a run for the brand: takes it, chooses the sample from what the
 * brand's connections hold, lists each chosen video as a row, and leaves the
 * run waiting to be picked up. A row whose last read failed is put back in
 * line; a row that was read is not read again.
 *
 * A run already under way is left alone while someone holds it, and while it
 * is only waiting or part way through its files (a pick-up carries on). It is
 * closed first, with its cost, and then replaced when nobody holds it and
 * either its own start never finished or it began longer ago than a run may
 * last.
 */
export async function startRun(ctx: BrandCtx, sources: Omit<SampleSources, "existing">, opts: { now?: Date; config?: Partial<SamplingConfig> } = {}): Promise<StoreResult<StartResult>> {
  const now = opts.now ?? new Date();
  const ALREADY: StoreResult<StartResult> = { ok: true, data: { started: false, reason: "already_running" } };
  const made = await ensureProfile(ctx);
  if (!made.ok) return made;
  const run = holding(ctx, made.data);
  if (underWay(made.data)) {
    if (held(made.data, now)) return ALREADY;
    const unfinished = made.data.analysisStatus === "running" && startUnfinished(made.data);
    if (!unfinished && !expired(made.data, now)) return ALREADY;
    const closed = await close(ctx, run, now, unfinished ? "start" : "long");
    if (!closed.ok) return closed;
    if (!closed.data.profile) return ALREADY;
  }

  // Take the run, as running, so nothing picks it up while it is being listed. If the profile changed since it was
  // read, someone else took it, and this start steps back.
  let progress = step(freshProgress(iso(now)), "retrieving", { state: "running", startedAt: iso(now) });
  const taken = await run.write({ analysisStatus: "running", progress, analysisStartedAt: iso(now), analysisFinishedAt: null, analysisError: null });
  if (!taken.ok) return taken;
  if (!taken.data) return ALREADY;

  const existing = await listVideos(ctx);
  // What the database said goes back to the caller, for the server's log. The run a person sees says it in plain words.
  if (!existing.ok) { await run.end(progress, "failed", now, { error: RUN_NOTES.rowsNotRead, failedStep: "retrieving" }); return existing; }
  // Never more videos than the sample record on the profile can name: every chosen video is on record.
  const config = { ...opts.config, ceiling: Math.min(RUN.maxSample, typeof opts.config?.ceiling === "number" && opts.config.ceiling > 0 ? opts.config.ceiling : DEFAULT_SAMPLING.ceiling) };
  const plan = planSample({ ...sources, existing: existing.data }, config);
  const found = Object.values(plan.retrieved).reduce((a, b) => a + (b ?? 0), 0);
  progress = step(progress, "retrieving", {
    state: "done", done: found, total: found, startedAt: iso(now), endedAt: iso(now),
    note: (found ? `${many(found, "video")} found: ${Object.entries(plan.retrieved).map(([k, v]) => `${k} ${v}`).join(", ")}.` : RUN_NOTES.noVideos).slice(0, 300),
  });
  // The sample goes on record before any row is listed, so a start that dies while listing leaves a run that says
  // what it had chosen and that it had not finished choosing.
  progress = step(progress, "sampling", { state: "running", done: 0, total: plan.sample.considered, startedAt: iso(now) });
  const recorded = await run.write({ progress, sampling: plan.record });
  if (!recorded.ok) return recorded;
  if (!recorded.data) return ALREADY;

  // List the sample. A video that cannot be listed, or put back in line, is named; the others go on.
  const refused: { ref: string; error: string }[] = [];
  const rows: DnaVideo[] = [];
  for (const v of plan.videos) {
    const listed = await listVideoForStudy(ctx, v);
    if (!listed.ok) { refused.push({ ref: v.sourceRef, error: listed.error }); continue; }
    let row: DnaVideo = listed.data;
    if (row.analysisStatus === "failed" || row.analysisStatus === "unavailable") {
      const again = await requeueVideo(ctx, row.id);
      if (again.ok) row = again.data; else refused.push({ ref: v.sourceRef, error: `It could not be put back in line: ${again.error}` });
    }
    rows.push(row);
  }
  const toRead = pending(rows);
  const chosen = plan.sample.chosen.map((c) => c.ref);
  progress = step(progress, "sampling", {
    state: "done", done: rows.length, total: plan.sample.considered, startedAt: iso(now), endedAt: iso(now),
    note: `${rows.length} of ${many(plan.sample.considered, "video")} listed to study${chosen.length !== rows.length ? `; ${chosen.length - rows.length} more ${chosen.length - rows.length === 1 ? "was" : "were"} chosen and could not be listed` : ""}.`,
  });
  progress = { ...progress, updatedAt: iso(now) };

  // Nothing to open: the run ends here, saying why. Otherwise it waits to be picked up.
  const readable = plan.sample.access === "audiovisual";
  if (!rows.length || !readable || toRead === 0) {
    const reason = !chosen.length ? RUN_NOTES.noVideos : !rows.length ? RUN_NOTES.noneListed : !readable ? RUN_NOTES.noFiles : RUN_NOTES.nothingToRead;
    const status = outcome(chosen, rows);
    const ended = await run.end(skipFrom(progress, "footage", reason, now), status, now, { error: status === "failed" ? reason === RUN_NOTES.nothingToRead ? RUN_NOTES.noneRead : reason : null });
    if (!ended.ok) return ended;
    if (!ended.data) return ALREADY;
    return { ok: true, data: { started: true, profile: ended.data, listed: rows.length, toRead: 0, refused } };
  }
  progress = step(progress, "footage", { state: "waiting", done: rows.length - toRead, total: rows.length });
  const queued = await run.write({ analysisStatus: "queued", progress });
  if (!queued.ok) return queued;
  if (!queued.data) return ALREADY;
  return { ok: true, data: { started: true, profile: queued.data, listed: rows.length, toRead, refused } };
}

/** What a look at one video's frames came to, for the server's log and the run's cost. Never shown. */
export type LookOutcome = { status: string; costUsd?: number; note?: string };

export type RunDeps = {
  /** Reads one file (./readFile.ts readVideoFile). `stills`: the reader's own option of that name, when a look is wanted. */
  read: (url: string, opts?: { stills?: NonNullable<ReadDeps["stills"]> }) => Promise<ReadResult>;
  /**
   * A look at the text on screen in a video's frames (Phase 3, part 14; ./studyLook.ts). Not passed: no still is
   * taken, no model is asked, and a pick-up is what it was. `choose` is asked while the reader still holds the
   * file (the one moment a still can be taken) and answers with the moments to take stills at, or none. `see` is
   * called only for a reading that was kept and has stills. Neither may stop a file from being read or its reading
   * from being kept: a throw from either is that look's failure and nothing else's.
   */
  look?: {
    choose: (video: DnaVideo, a: { measurements: Measurements; fingerprint: string }) => number[] | Promise<number[]>;
    see: (video: DnaVideo, reading: FileReading) => Promise<LookOutcome>;
  };
  /**
   * Where a video's file can be fetched from now; null when there is none SOCIA may read. The whole look-up is null
   * when it could not be loaded at all this time (the brand's media could not be read): the pick-up is still counted
   * and an over-long run is still stopped, but no video is touched, because nothing is known about any file.
   */
  fileFor: ((video: DnaVideo) => string | null | NoFile | Promise<string | null | NoFile>) | null;
  now?: () => Date;
  /** Stop starting new files once this much time has passed in this pick-up. */
  budgetMs?: number;
};

export type SliceResult =
  | { ran: false; reason: "no_run" | "held" }
  /** read: files read in this pick-up. unread: videos of the sample whose file could not be read, in this run so far. left: still waiting. */
  | { ran: true; read: number; unread: number; left: number; ended: boolean; status: ProfileStatus; /** What went wrong inside, for the server's log only. Never stored and never shown. */ trouble?: string[] };

/**
 * Picks the brand's run up, reads a few of the files still waiting, and
 * leaves it for the next pick-up or ends it. Each reading is saved as soon as
 * it is made, on its own row, and the run's progress is rewritten after each
 * file from the rows themselves, so stopping at any point loses nothing that
 * was read and counts nothing that was not. Never throws for a file: a reader
 * or a look-up that throws is that file's failure, and the next one is tried.
 */
export async function runSlice(ctx: BrandCtx, deps: RunDeps): Promise<StoreResult<SliceResult>> {
  const clock = deps.now ?? (() => new Date());
  const began = clock();
  const HELD: StoreResult<SliceResult> = { ok: true, data: { ran: false, reason: "held" } };
  const got = await getProfile(ctx);
  if (!got.ok) return got;
  const profile = got.data;
  if (!profile || !underWay(profile)) return { ok: true, data: { ran: false, reason: "no_run" } };
  if (held(profile, began)) return HELD;

  const run = holding(ctx, profile);
  // A start that died before it had listed its sample left nothing to work from: close it, so it can be started again.
  if (startUnfinished(profile)) {
    const closed = await close(ctx, run, began, "start");
    if (!closed.ok) return closed;
    return closed.data.profile ? { ok: true, data: { ran: true, read: 0, unread: 0, left: 0, ended: true, status: closed.data.status } } : HELD;
  }

  // Take it: only if the profile is still as it was read. Each pick-up is counted, whatever happens next.
  const slices = (profile.progress!.slices ?? 0) + 1;
  let progress: AnalysisProgress = { ...profile.progress!, updatedAt: iso(began), slices };
  const taken = await run.write({ analysisStatus: "running", progress });
  if (!taken.ok) return taken;
  if (!taken.data) return HELD;

  // A run that has gone on too long is stopped, with what it read kept. This comes before the rows are read, so a
  // run whose rows cannot be read is still stopped in the end.
  if (slices > RUN.maxSlices || expired(profile, began)) {
    const closed = await close(ctx, run, began, "long");
    if (!closed.ok) return closed;
    return closed.data.profile ? { ok: true, data: { ran: true, read: 0, unread: unreadOf(closed.data.rows), left: pending(closed.data.rows), ended: true, status: closed.data.status } } : HELD;
  }

  const chosen = chosenOf(profile);
  let cost: Cost = progress.cost ?? {};
  /** The run's progress as the rows stand: the footage step counts the videos no longer waiting. */
  const counted = (rows: DnaVideo[], at: Date): AnalysisProgress => {
    const left = pending(rows);
    const startedAt = progress.steps.footage.startedAt ?? iso(began);
    const footage: StepProgress = left
      ? { state: "running", done: rows.length - left, total: rows.length, startedAt }
      : { state: "done", done: rows.length, total: rows.length, startedAt, endedAt: iso(at), note: `${rows.filter(wasRead).length} of ${many(rows.length, "file")} read.` };
    return { ...step(progress, "footage", footage), updatedAt: iso(at), ...(Object.keys(cost).length ? { cost } : {}) };
  };

  const first = await sampleRows(ctx, chosen);
  if (!first.ok) return first;

  let read = 0;
  // The work list is read again before every file, so each file is chosen from the rows as they stand at that
  // moment: a video the customer has excluded since, or that someone else has read, is not fetched.
  let rows = first.data.rows;
  /** A save that was refused because the video is no longer the run's to write: taken out by the customer, or gone. Nothing is kept and the run goes on. */
  const notWanted = (r: { ok: false; code: string; error: string }) => r.error === VIDEO_EXCLUDED || r.code === "not_found";
  const trouble: string[] = [];
  const fileFor = deps.fileFor;
  for (let n = 0; fileFor && n < RUN.sliceVideos; n++) {
    if (deps.budgetMs != null && clock().getTime() - began.getTime() >= deps.budgetMs) break;
    const video = rows.find((r) => r.analysisStatus === "pending");
    if (!video) break;
    let url: string | null = null;
    let lookedUp = true;
    let why: "noFile" | NoFile["none"] = "noFile";
    try { const f = await fileFor(video); if (typeof f === "string") url = f; else if (f) why = f.none; } catch { lookedUp = false; }
    if (!url) {
      const saved = await saveReadFailure(ctx, video.id, lookedUp ? { status: "unavailable", reason: RUN_NOTES[why] } : { status: "failed", reason: RUN_NOTES.lookupFailed });
      if (!saved.ok && !notWanted(saved)) return saved;
    } else {
      let r: ReadResult;
      const look = deps.look;
      try { r = await (look ? deps.read(url, { stills: (a) => look.choose(video, a) }) : deps.read(url)); } catch { r = { ok: false, reason: "read_failed", detail: RUN_NOTES.readStopped, cost: {} }; }
      const spent = r.ok ? r.data.cost : r.cost;
      // What the try cost goes on the run first, before anything is written about the file: if this process dies on
      // the next line, the cost was still spent and is still counted.
      cost = addCost(cost, spent);
      progress = { ...progress, updatedAt: iso(clock()), ...(Object.keys(cost).length ? { cost } : {}) };
      const costed = await run.write({ progress });
      if (!costed.ok) return costed;
      if (!r.ok && r.reason === "no_ffmpeg") {
        // Not this video's fault: nothing can be read here at all. The run stops and the videos stay waiting.
        if (!costed.data) return HELD;
        const now = await sampleRows(ctx, chosen);
        if (!now.ok) return now;
        const status: ProfileStatus = now.data.rows.some(wasRead) ? "partial" : "failed";
        const ended = await run.end(counted(now.data.rows, clock()), status, clock(), { error: RUN_NOTES.noTool, failedStep: "footage" });
        if (!ended.ok) return ended;
        return ended.data ? { ok: true, data: { ran: true, read, unread: unreadOf(now.data.rows), left: pending(now.data.rows), ended: true, status } } : HELD;
      }
      // The reading is kept on the video's row even if this pick-up has just found it no longer holds the run: the
      // file was read, and the next run will not read it again. The one case in which nothing is kept is a video the
      // customer took out of the profile while its file was being read: the save itself refuses that, on the row as
      // it stands at the moment of the write. What the try cost is on the run either way.
      if (r.ok) {
        const kept = await saveReading(ctx, video.id, readingInput(r.data, iso(clock())));
        if (kept.ok) {
          read++;
          // The look, only for a reading that was kept, only with stills in hand, and only while this pick-up still
          // holds the run (`costed.data`: a pick-up that has lost the run pays for nothing more). What it really
          // cost is added to the run's cost as money spent on vision and written on the run at once, so that it is
          // there whatever the next steps do; the heartbeat below writes it again with the count. Nothing about
          // that first write can end a pick-up: if it fails, the server's log is told and the heartbeat is its
          // second chance. The cost is not on the run only if this pick-up has lost the run, or if both writes
          // fail; it is on the video's own row of what was seen and on the day's total either way (./studyLook.ts).
          if (look && costed.data && r.data.stills?.taken.length) {
            let seen: LookOutcome;
            try { seen = await look.see(video, r.data); } catch (e) { seen = { status: "error", note: (e as Error)?.message ?? String(e) }; }
            if (seen.costUsd && seen.costUsd > 0) {
              cost = addCost(cost, { vision: Math.round(seen.costUsd * 1e6) / 1e6 });
              progress = { ...progress, updatedAt: iso(clock()), cost };
              const noted = await run.write({ progress }).catch((e: unknown) => ({ ok: false as const, error: (e as Error)?.message ?? String(e) }));
              if (!noted.ok) trouble.push(`the cost of the look at ${video.id} is not on the run yet: ${noted.error}`);
            }
            if (seen.status === "failed" || seen.status === "error") trouble.push(`look at ${video.id} ${seen.status}${seen.note ? `: ${seen.note}` : ""}`);
          }
        } else if (!notWanted(kept)) {
          // A reading the row cannot hold is recorded as a failed read, with why and with what it cost, rather than lost.
          trouble.push(`reading of ${video.id} not kept: ${kept.error}`);
          const saved = await saveReadFailure(ctx, video.id, { status: "failed", reason: RUN_NOTES.notKept, cost: r.data.cost });
          if (!saved.ok && !notWanted(saved)) return saved;
        }
      } else {
        const saved = await saveReadFailure(ctx, video.id, { status: r.reason === "not_allowed" ? "unavailable" : "failed", reason: r.detail, cost: r.cost });
        if (!saved.ok && !notWanted(saved)) return saved;
      }
      if (!costed.data) return HELD;
    }
    // The heartbeat, with the count as the rows now stand. If the run is no longer this pick-up's, stop here.
    const now = await sampleRows(ctx, chosen);
    if (!now.ok) return now;
    rows = now.data.rows;
    progress = counted(rows, clock());
    const beat = await run.write({ progress });
    if (!beat.ok) return beat;
    if (!beat.data) return HELD;
  }

  const last = await sampleRows(ctx, chosen);
  if (!last.ok) return last;
  const at = clock();
  rows = last.data.rows;
  const left = pending(rows);
  progress = counted(rows, at);
  if (left) {
    // Left for the next pick-up: queued means nobody holds it.
    const waiting = await run.write({ analysisStatus: "queued", progress });
    if (!waiting.ok) return waiting;
    return waiting.data ? { ok: true, data: { ran: true, read, unread: unreadOf(rows), left, ended: false, status: "queued", ...(trouble.length ? { trouble } : {}) } } : HELD;
  }

  // Every file was tried. Sound is read in the same pass as the picture.
  const readRows = rows.filter(wasRead);
  const heard = readRows.filter((r) => r.availability.audio).length;
  progress = step(progress, "audio", { state: "done", done: heard, total: readRows.length, startedAt: progress.steps.footage.startedAt ?? iso(at), endedAt: iso(at), note: `Sound was read in ${heard} of the ${many(readRows.length, "file")} read.` });
  // Patterns: what the brand's own videos have in common, from every row of the brand that counts, not this run's
  // sample only (./patterns.ts). They are worked out again whenever they are asked for and are not stored: the step
  // records that the work was done now, and what it found now.
  const whole = await listVideos(ctx);
  if (!whole.ok) return whole;
  const found = patternsOf(whole.data);
  const usual = found.patterns.filter((p) => p.usual).length;
  const vary = found.patterns.length - usual;
  const few = MEASURES.length - found.patterns.length;
  progress = step(progress, "patterns", found.videos
    ? { state: "done", done: MEASURES.length, total: MEASURES.length, startedAt: iso(at), endedAt: iso(at),
        note: `Looked at ${MEASURES.length} measures of length, pace, picture and sound across ${many(found.videos, "video")}: ${usual} with a usual value, ${vary} that vary, ${few} with too few videos to say.` }
    : { state: "skipped", note: found.notes[0] ?? PATTERN_NOTES.noVideos, endedAt: iso(at) });
  for (const s of ["profile", "recommendations"] as const) progress = step(progress, s, { state: "skipped", note: RUN_NOTES.notBuilt, endedAt: iso(at) });
  progress = step(progress, "review", { state: "skipped", note: RUN_NOTES.noReview, endedAt: iso(at) });
  const status = outcome(chosen.keys(), rows, last.data.excluded);
  const ended = await run.end(progress, status, at, { error: status === "failed" ? nothingRead(chosen.keys(), last.data.excluded) : null });
  if (!ended.ok) return ended;
  return ended.data ? { ok: true, data: { ran: true, read, unread: unreadOf(rows), left: 0, ended: true, status, ...(trouble.length ? { trouble } : {}) } } : HELD;
}
