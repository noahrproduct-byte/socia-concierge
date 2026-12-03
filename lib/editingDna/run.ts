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
// RUN.leaseMs means someone has it. Taking a run is a write that only lands if
// the profile is still the version that was read, so two pick-ups at the same
// moment cannot both have it.
//
// Progress is what was done. Every count on a step is a count of rows, taken
// when it is written: videos found, videos chosen, files read, sound heard.
// Steps this build cannot do yet (finding patterns, building the profile,
// preparing recommendations, the review) are written as skipped, with that
// reason, never as done.

import type { BrandCtx, StoreResult } from "@/lib/editingKnowledge/store";
import type { IgMediaItem } from "@/lib/instagramSync";
import { readableVideo } from "@/lib/nicheScan/frames";
import { wasRead } from "./evidence";
import { readingInput, type ReadResult } from "./readFile";
import { planSample, type SampleSources } from "./samplePlan";
import type { SamplingConfig } from "./sampling";
import { addProfileCost, ensureProfile, getProfile, listVideoForStudy, listVideos, requeueVideo, saveReadFailure, saveReading, updateProfileAt } from "./store";
import { ANALYSIS_STEPS, addCost, freshProgress, type AnalysisProgress, type AnalysisStep, type Cost, type DnaProfile, type DnaVideo, type ProfileStatus, type StepProgress } from "./types";

export const RUN = {
  /** A run not heard from for this long may be taken by another pick-up. Longer than one pick-up is allowed to work. */
  leaseMs: 280_000,
  /** The most files one pick-up reads. */
  sliceVideos: 4,
  /** A run picked up this many times without ending is stopped. */
  maxSlices: 16,
  /** A run not ended after this long is stopped. */
  maxAgeMs: 6 * 3_600_000,
} as const;

export const RUN_NOTES = {
  notBuilt: "This step is not built yet.",
  noReview: "There is no profile to review yet: finding patterns in the videos is not built.",
  noFiles: "SOCIA could not read any of these videos' files, so only what the platforms publish about each post is listed.",
  nothingToRead: "No video was left to read.",
  noVideos: "There are no videos to study yet.",
  noFile: "The platform gave no file for this post that SOCIA may read.",
  stopped: "The run did not finish: it was picked up too many times or ran too long. What was read is kept.",
  noTool: "The tool that reads video files is not available here. The videos not yet read are still waiting.",
  noneRead: "None of the chosen videos' files could be read.",
} as const;

const iso = (d: Date) => d.toISOString();
const step = (p: AnalysisProgress, name: AnalysisStep, s: StepProgress): AnalysisProgress => ({ ...p, steps: { ...p.steps, [name]: s } });
const underWay = (p: DnaProfile): boolean => p.analysisStatus === "queued" || p.analysisStatus === "running";
/** Someone has the run: it is running and was heard from within the lease. A queued run is held by nobody. */
const held = (p: DnaProfile, now: Date): boolean =>
  p.analysisStatus === "running" && p.progress != null && now.getTime() - Date.parse(p.progress.updatedAt) < RUN.leaseMs;
/** A run that began too long ago to still be going, or that has no progress to go on from. */
const expired = (p: DnaProfile, now: Date): boolean => p.progress == null || now.getTime() - Date.parse(p.progress.startedAt) > RUN.maxAgeMs;
const pending = (rows: DnaVideo[]) => rows.filter((r) => r.analysisStatus === "pending").length;
const many = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** Where each of the account's Instagram videos can be fetched from now, by the post's id. Only addresses SOCIA may read. Pure. */
export function instagramFiles(media: IgMediaItem[]): (video: Pick<DnaVideo, "platform" | "sourceRef">) => string | null {
  const urls = new Map<string, string>();
  for (const m of media) if (m.id && m.media_url && readableVideo(m.media_url)) urls.set(m.id, m.media_url);
  return (v) => (v.platform === "instagram" ? urls.get(v.sourceRef) ?? null : null);
}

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
 * A run this pick-up has taken. Every write to the profile goes through here
 * and lands only if the profile is still the version this pick-up last wrote:
 * if another pick-up has taken the run since (this one was too slow), the
 * write does not land, `lost` is set, and this one stops writing.
 */
function holding(ctx: BrandCtx, version: number) {
  const h = {
    version,
    lost: false,
    async write(patch: Parameters<typeof updateProfileAt>[2]): Promise<StoreResult<DnaProfile | null>> {
      if (h.lost) return { ok: true, data: null };
      const r = await updateProfileAt(ctx, h.version, patch);
      if (!r.ok) return r;
      if (!r.data) h.lost = true; else h.version = r.data.version;
      return r;
    },
    /** Ends the run: the last progress, the status and the time; then what the run cost is added to the profile's total, once. */
    async end(progress: AnalysisProgress, status: ProfileStatus, now: Date, o: { error?: string | null; failedStep?: AnalysisStep; sampling?: DnaProfile["sampling"] } = {}): Promise<StoreResult<DnaProfile | null>> {
      const had = o.failedStep ? progress.steps[o.failedStep] : null;
      let p = o.failedStep && had ? step(progress, o.failedStep, { state: "failed", note: (o.error ?? "The step failed.").slice(0, 300), ...(had.done != null ? { done: had.done } : {}), ...(had.total != null ? { total: had.total } : {}), ...(had.startedAt ? { startedAt: had.startedAt } : {}), endedAt: iso(now) }) : progress;
      p = { ...p, updatedAt: iso(now) };
      const written = await h.write({ analysisStatus: status, progress: p, analysisFinishedAt: iso(now), analysisError: o.error ?? null, ...(o.sampling ? { sampling: o.sampling } : {}) });
      if (!written.ok || !written.data) return written;
      if (!p.cost || !Object.keys(p.cost).length) return written;
      return addProfileCost(ctx, p.cost);
    },
  };
  return h;
}

export type StartResult =
  | { started: true; profile: DnaProfile; listed: number; toRead: number; refused: { ref: string; error: string }[] }
  | { started: false; reason: "already_running" };

/**
 * Starts a run for the brand: takes it, chooses the sample from what the
 * brand's connections hold, lists each chosen video as a row, and leaves the
 * run waiting to be picked up. A run already under way is left alone, unless
 * it began longer ago than a run may last. A row whose last read failed is
 * put back in line; a row that was read is not read again.
 */
export async function startRun(ctx: BrandCtx, sources: Omit<SampleSources, "existing">, opts: { now?: Date; config?: Partial<SamplingConfig> } = {}): Promise<StoreResult<StartResult>> {
  const now = opts.now ?? new Date();
  const made = await ensureProfile(ctx);
  if (!made.ok) return made;
  if (underWay(made.data) && !expired(made.data, now)) return { ok: true, data: { started: false, reason: "already_running" } };

  // Take the run, as running, so nothing picks it up while it is being listed. If the profile changed since it was
  // read, someone else took it, and this start steps back.
  let progress = step(freshProgress(iso(now)), "retrieving", { state: "running", startedAt: iso(now) });
  const run = holding(ctx, made.data.version);
  const taken = await run.write({ analysisStatus: "running", progress, analysisStartedAt: iso(now), analysisFinishedAt: null, analysisError: null });
  if (!taken.ok) return taken;
  if (!taken.data) return { ok: true, data: { started: false, reason: "already_running" } };

  const existing = await listVideos(ctx);
  if (!existing.ok) { await run.end(progress, "failed", now, { error: existing.error, failedStep: "retrieving" }); return existing; }
  const plan = planSample({ ...sources, existing: existing.data }, opts.config);
  const found = Object.values(plan.retrieved).reduce((a, b) => a + (b ?? 0), 0);
  progress = step(progress, "retrieving", {
    state: "done", done: found, total: found, startedAt: iso(now), endedAt: iso(now),
    note: (found ? `${many(found, "video")} found: ${Object.entries(plan.retrieved).map(([k, v]) => `${k} ${v}`).join(", ")}.` : RUN_NOTES.noVideos).slice(0, 300),
  });

  // List the sample. A video that cannot be listed is named and left out; the others go on.
  const refused: { ref: string; error: string }[] = [];
  const rows: DnaVideo[] = [];
  for (const v of plan.videos) {
    const listed = await listVideoForStudy(ctx, v);
    if (!listed.ok) { refused.push({ ref: v.sourceRef, error: listed.error }); continue; }
    const again = listed.data.analysisStatus === "failed" || listed.data.analysisStatus === "unavailable" ? await requeueVideo(ctx, listed.data.id) : null;
    rows.push(again?.ok ? again.data : listed.data);
  }
  const toRead = pending(rows);
  progress = step(progress, "sampling", {
    state: "done", done: rows.length, total: plan.sample.considered, startedAt: iso(now), endedAt: iso(now),
    note: `${rows.length} of ${many(plan.sample.considered, "video")} chosen to study${refused.length ? `; ${refused.length} more could not be listed` : ""}.`,
  });
  progress = { ...progress, updatedAt: iso(now) };

  // Nothing to open: the run ends here, saying why. Otherwise it waits to be picked up.
  const readable = plan.sample.access === "audiovisual";
  if (!rows.length || !readable || toRead === 0) {
    const reason = !rows.length ? RUN_NOTES.noVideos : !readable ? RUN_NOTES.noFiles : RUN_NOTES.nothingToRead;
    const status: ProfileStatus = !rows.length ? "failed" : readable && rows.every((r) => r.analysisStatus === "completed") ? "completed" : "partial";
    const ended = await run.end(skipFrom(progress, "footage", reason, now), status, now, { error: !rows.length ? RUN_NOTES.noVideos : null, sampling: plan.record });
    if (!ended.ok) return ended;
    if (!ended.data) return { ok: true, data: { started: false, reason: "already_running" } };
    return { ok: true, data: { started: true, profile: ended.data, listed: rows.length, toRead: 0, refused } };
  }
  progress = step(progress, "footage", { state: "waiting", done: rows.length - toRead, total: rows.length });
  const queued = await run.write({ analysisStatus: "queued", progress, sampling: plan.record });
  if (!queued.ok) return queued;
  if (!queued.data) return { ok: true, data: { started: false, reason: "already_running" } };
  return { ok: true, data: { started: true, profile: queued.data, listed: rows.length, toRead, refused } };
}

export type RunDeps = {
  /** Reads one file (./readFile.ts readVideoFile). */
  read: (url: string) => Promise<ReadResult>;
  /** Where a video's file can be fetched from now; null when there is none SOCIA may read. */
  fileFor: (video: DnaVideo) => string | null | Promise<string | null>;
  now?: () => Date;
  /** Stop starting new files once this much time has passed in this pick-up. Keep it under RUN.leaseMs. */
  budgetMs?: number;
};

export type SliceResult =
  | { ran: false; reason: "no_run" | "held" }
  /** read: files read in this pick-up. unread: videos of the sample whose file could not be read, in this run so far. left: still waiting. */
  | { ran: true; read: number; unread: number; left: number; ended: boolean; status: ProfileStatus };

/**
 * Picks the brand's run up, reads a few of the files still waiting, and
 * leaves it for the next pick-up or ends it. Each reading is saved as soon as
 * it is made, on its own row, and the run's progress is rewritten after each
 * file from the rows themselves, so stopping at any point loses nothing that
 * was read and counts nothing that was not.
 */
export async function runSlice(ctx: BrandCtx, deps: RunDeps): Promise<StoreResult<SliceResult>> {
  const clock = deps.now ?? (() => new Date());
  const began = clock();
  const got = await getProfile(ctx);
  if (!got.ok) return got;
  const profile = got.data;
  if (!profile || !underWay(profile) || !profile.progress) return { ok: true, data: { ran: false, reason: "no_run" } };
  if (held(profile, began)) return { ok: true, data: { ran: false, reason: "held" } };

  // Take it: only if the profile is still as it was read.
  const slices = (profile.progress.slices ?? 0) + 1;
  let progress: AnalysisProgress = { ...profile.progress, updatedAt: iso(began), slices };
  const run = holding(ctx, profile.version);
  const taken = await run.write({ analysisStatus: "running", progress });
  if (!taken.ok) return taken;
  if (!taken.data) return { ok: true, data: { ran: false, reason: "held" } };
  const HELD: StoreResult<SliceResult> = { ok: true, data: { ran: false, reason: "held" } };

  const sample = new Set((profile.sampling.chosen ?? []).map((c) => c.ref));
  const rowsNow = async (): Promise<StoreResult<DnaVideo[]>> => {
    const all = await listVideos(ctx, { origin: "connected" });
    return all.ok ? { ok: true, data: all.data.filter((v) => sample.has(v.sourceRef)) } : all;
  };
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

  const first = await rowsNow();
  if (!first.ok) return first;

  // A run that has gone on too long is stopped, with what it read kept.
  if (slices > RUN.maxSlices || expired(profile, began)) {
    const status: ProfileStatus = first.data.some(wasRead) ? "partial" : "failed";
    const ended = await run.end(counted(first.data, began), status, began, { error: RUN_NOTES.stopped, failedStep: "footage" });
    if (!ended.ok) return ended;
    return ended.data ? { ok: true, data: { ran: true, read: 0, unread: unreadOf(first.data), left: pending(first.data), ended: true, status } } : HELD;
  }

  let read = 0;
  for (const video of first.data.filter((r) => r.analysisStatus === "pending").slice(0, RUN.sliceVideos)) {
    if (deps.budgetMs != null && clock().getTime() - began.getTime() >= deps.budgetMs) break;
    const url = await deps.fileFor(video);
    if (!url) {
      const saved = await saveReadFailure(ctx, video.id, { status: "unavailable", reason: RUN_NOTES.noFile });
      if (!saved.ok) return saved;
    } else {
      const r = await deps.read(url);
      cost = addCost(cost, r.ok ? r.data.cost : r.cost);
      if (!r.ok && r.reason === "no_ffmpeg") {
        // Not this video's fault: nothing can be read here at all. The run stops and the videos stay waiting.
        const rows = await rowsNow();
        if (!rows.ok) return rows;
        const status: ProfileStatus = rows.data.some(wasRead) ? "partial" : "failed";
        const ended = await run.end(counted(rows.data, clock()), status, clock(), { error: RUN_NOTES.noTool, failedStep: "footage" });
        if (!ended.ok) return ended;
        return ended.data ? { ok: true, data: { ran: true, read, unread: unreadOf(rows.data), left: pending(rows.data), ended: true, status } } : HELD;
      }
      if (r.ok) {
        const kept = await saveReading(ctx, video.id, readingInput(r.data, iso(clock())));
        if (kept.ok) read++;
        else {
          // A reading the row cannot hold is recorded as a failed read, with why, rather than lost. Its cost is already counted on the run.
          const saved = await saveReadFailure(ctx, video.id, { status: "failed", reason: `The reading could not be kept: ${kept.error}`.slice(0, 300), cost: r.data.cost });
          if (!saved.ok) return saved;
        }
      } else {
        const saved = await saveReadFailure(ctx, video.id, { status: r.reason === "not_allowed" ? "unavailable" : "failed", reason: r.detail, cost: r.cost });
        if (!saved.ok) return saved;
      }
    }
    // The heartbeat, with the count as the rows now stand. If the run is no longer this pick-up's, stop here.
    const rows = await rowsNow();
    if (!rows.ok) return rows;
    progress = counted(rows.data, clock());
    const beat = await run.write({ progress });
    if (!beat.ok) return beat;
    if (!beat.data) return HELD;
  }

  const last = await rowsNow();
  if (!last.ok) return last;
  const at = clock();
  const left = pending(last.data);
  progress = counted(last.data, at);
  if (left) {
    // Left for the next pick-up: queued means nobody holds it.
    const waiting = await run.write({ analysisStatus: "queued", progress });
    if (!waiting.ok) return waiting;
    return waiting.data ? { ok: true, data: { ran: true, read, unread: unreadOf(last.data), left, ended: false, status: "queued" } } : HELD;
  }

  // Every file was tried. Sound is read in the same pass as the picture; the steps after that are not built yet.
  const readRows = last.data.filter(wasRead);
  const heard = readRows.filter((r) => r.availability.audio).length;
  progress = step(progress, "audio", { state: "done", done: heard, total: readRows.length, startedAt: progress.steps.footage.startedAt ?? iso(at), endedAt: iso(at), note: `Sound was read in ${heard} of the ${many(readRows.length, "file")} read.` });
  for (const s of ["patterns", "profile", "recommendations"] as const) progress = step(progress, s, { state: "skipped", note: RUN_NOTES.notBuilt, endedAt: iso(at) });
  progress = step(progress, "review", { state: "skipped", note: RUN_NOTES.noReview, endedAt: iso(at) });
  const status: ProfileStatus = !readRows.length ? "failed" : last.data.every((r) => r.analysisStatus === "completed") ? "completed" : "partial";
  const ended = await run.end(progress, status, at, { error: readRows.length ? null : RUN_NOTES.noneRead });
  if (!ended.ok) return ended;
  return ended.data ? { ok: true, data: { ran: true, read, unread: unreadOf(last.data), left: 0, ended: true, status } } : HELD;
}

const unreadOf = (rows: DnaVideo[]) => rows.filter((r) => r.analysisStatus === "failed" || r.analysisStatus === "unavailable").length;
