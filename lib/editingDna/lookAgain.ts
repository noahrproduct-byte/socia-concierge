// A look at videos that were already read (Phase 3, workstream A). Server
// only; everything that touches the outside world is handed in.
//
// Noah, 2026-12-05: "Build a way to visually analyze videos that have already
// completed technical analysis. Do not require the entire study to restart.
// ... Reuse existing measurements, fingerprints, cached observations and
// authorized media where available. Only execute missing, outdated or
// explicitly requested analysis. Prevent duplicate paid calls and respect
// configurable cost limits."
//
// A study reads each file once and never again, and stills exist only while a
// file is held. So a video read before the look was switched on, or whose look
// was held back or failed, has nothing a look could be made from. This pass
// makes it possible without touching the study:
//   - it takes the brand's own videos that count (the ones the measured
//     patterns count: each file once, read, not taken out);
//   - for each, it works out which kinds of look are still needed
//     (./capabilities.ts looksNeeded: missing, outdated, or failed and due);
//   - it fetches the file again from where the brand's media says it is,
//     takes NOTHING from it unless it is the very file that was read (its
//     fingerprint), and takes only the stills the frame plan chooses from the
//     measurements already on record (./readFile.ts stillsOfFile): nothing is
//     measured again;
//   - it looks, once, for every kind still needed, under every guard of the
//     study's look (./studyLook.ts: the setting, the day's ceiling, the time
//     left, the most one video may cost).
// A video whose file cannot be had has that written as a failed try, at no
// cost, on each kind that was about to be asked, so it is not fetched again at
// every call: it waits like any failed try and is given up on after as many
// tries. That is for: a post the brand's media no longer lists (SOCIA holds an
// account's newest posts only, so an older video drops out of reach), a file
// that could not be fetched, one that is no longer the file that was read, and
// one that gave no still. Three things are NOT the file's and write nothing:
// media that could not be loaded, an account that is not connected, and a
// fault of this server (no tool to read video, or no time left after a slow
// fetch); the last stops the pass for every brand.

import type { createServiceClient } from "@/lib/supabase/service";
import type { BrandCtx, StoreResult } from "@/lib/editingKnowledge/store";
import { fileKey, type ObservationKind } from "@/lib/videoObservations/keys";
import { LOOK_VERSION } from "@/lib/videoObservations/look";
import { claimObservation, failObservation, readObservationStates } from "@/lib/videoObservations/store";
import { looksNeeded } from "./capabilities";
import { measuredVideos } from "./patterns";
import { STILLS_AGAIN_MAX_MS, type StillsAgain } from "./readFile";
import type { NoFile } from "./run";
import { listVideos } from "./store";
import { planFrames } from "./framePlan";
import { STUDY_LOOK, lookWithStills, openKinds, type StudyLookDeps } from "./studyLook";
import type { DnaVideo } from "./types";

type Svc = NonNullable<ReturnType<typeof createServiceClient>>;

export const LOOK_AGAIN = {
  /** The most videos of one brand looked at in one call of the job. */
  videosPerBrand: 3,
  /** How many brands are asked for at a time, and the most such pages one call of the job goes through. */
  brands: 50,
  pages: 10,
  /** A video is not begun with less than this left of the job's call: the stills, and a look after them. */
  needsMs: STILLS_AGAIN_MAX_MS + STUDY_LOOK.minMs,
} as const;

export const LOOK_AGAIN_NOTES = {
  noFile: "This post is not among the ones SOCIA can fetch for the brand now (it holds an account's newest posts only), so its file could not be had for a look.",
  stills: (detail: string) => `The video's file could not be had for a look: ${detail}`,
  noStill: "No still could be taken from the video's file, so it could not be looked at.",
  notConnected: "The brand's Instagram is not connected, so where its videos' files are cannot be told now. Nothing was written about them.",
  noMedia: (detail: string) => `Where the brand's videos' files are could not be told now: ${detail} Nothing was written about them.`,
  server: (detail: string) => `This server could not take stills now: ${detail} Nothing was written about the video.`,
} as const;

export type LookAgainDeps = {
  /** The guards and the model of the study's look. Its `svc` is the store of what was seen. */
  look: StudyLookDeps;
  /**
   * Where a video's file can be fetched from now (./run.ts instagramFiles); not a string when there is none.
   * Throwing, or "notConnected", means where the files are cannot be told NOW (the media could not be loaded, the
   * account is not connected): that says nothing about any file, so nothing is written about the video and the
   * brand is left for another call.
   */
  fileFor: (video: DnaVideo) => string | null | NoFile | Promise<string | null | NoFile>;
  /** Stills from a file that was already read (./readFile.ts stillsOfFile). */
  stills: (url: string, a: { fingerprint: string; times: number[] }) => Promise<StillsAgain>;
};

export type LookedAgain = { video: string; status: string; note?: string; costUsd?: number };
export type LookAgainResult = {
  /** The videos a look was begun for in this call, with what came of each. */
  looked: LookedAgain[];
  /** How many of the brand's videos still needed a look when the call began. */
  needed: number;
  /** Why the call stopped before the videos ran out, where it did. */
  stopped?: "off" | "no_time" | "job_budget" | "enough" | "no_media" | "server";
};

/**
 * Looks at the brand's videos that were read and still need a look, a few at a time. `only`: the videos a person
 * asked for by id; the others are left. Never throws for a video: what goes wrong with one is that video's outcome.
 */
export async function lookAtReadVideos(ctx: BrandCtx, deps: LookAgainDeps, opts: { max?: number; only?: readonly string[] } = {}): Promise<StoreResult<LookAgainResult>> {
  const look = deps.look;
  if (!look.on()) return { ok: true, data: { looked: [], needed: 0, stopped: "off" } };
  const all = await listVideos(ctx);
  if (!all.ok) return all;
  const byId = new Map(all.data.map((v) => [v.id, v]));
  // The videos the measured patterns count, each with the measurements of the reading that counts for its file.
  const counted = measuredVideos(all.data).flatMap((m) => {
    const v = byId.get(m.id);
    const key = v ? fileKey(ctx.ownerId, v.fingerprint) : null;
    return v && key && (!opts.only || opts.only.includes(v.id)) ? [{ video: v, key, measurements: m.measurements }] : [];
  });
  if (!counted.length) return { ok: true, data: { looked: [], needed: 0 } };
  const states = await readObservationStates(look.svc as Svc, counted.map((c) => c.key));
  if (!states.ok) return { ok: false, code: "db", error: `SOCIA couldn't read what was seen in the brand's videos: ${states.error}` };
  const now = look.now();
  const open = counted.flatMap((c) => {
    const kinds = looksNeeded(c.video, states.data.filter((r) => r.videoKey === c.key), now);
    return kinds.length ? [{ ...c, kinds }] : [];
  });
  const looked: LookedAgain[] = [];
  let stopped: LookAgainResult["stopped"];
  const max = Math.max(0, opts.max ?? LOOK_AGAIN.videosPerBrand);
  for (const c of open) {
    if (looked.length >= max) { stopped = "enough"; break; }
    if (!look.on()) { stopped = "off"; break; }
    if (look.leftMs() < LOOK_AGAIN.needsMs) { stopped = "no_time"; break; }
    if (await look.spent().catch(() => true)) { stopped = "job_budget"; break; }
    // The moments are chosen from the measurements on record, and the kinds are the ones a look would ask about
    // now (those that fit under the most one video may cost). None: nothing is open that a look may ask about now.
    const times = planFrames(c.measurements).frames.map((f) => f.atSec);
    const asking = times.length ? await openKinds(look, c.key, times.length).catch(() => []) : [];
    if (!asking.length) continue;
    /** The file could not be had: written on each kind that was about to be asked, so the next call does not fetch it again. */
    const unavailable = async (status: string, note: string) => { await markFailed(look, c.key, asking, note); looked.push({ video: c.video.id, status, note }); };
    let url: string | null = null;
    let untold: string | null = null;
    try {
      const f = await deps.fileFor(c.video);
      if (typeof f === "string") url = f;
      else if (f && f.none === "notConnected") untold = LOOK_AGAIN_NOTES.notConnected;
    } catch (e) { untold = LOOK_AGAIN_NOTES.noMedia((e as Error)?.message ?? String(e)); }
    if (untold) { looked.push({ video: c.video.id, status: "no_media", note: untold }); stopped = "no_media"; break; }
    if (!url) { await unavailable("no_file", LOOK_AGAIN_NOTES.noFile); continue; }
    let stills: StillsAgain;
    try { stills = await deps.stills(url, { fingerprint: c.video.fingerprint!, times }); } catch (e) { stills = { ok: false, reason: "read_failed", detail: (e as Error)?.message ?? String(e), cost: {} }; }
    // This server's fault, not the file's: nothing is written, and no other video is tried in this call.
    if (!stills.ok && (stills.reason === "no_ffmpeg" || stills.reason === "no_time")) { looked.push({ video: c.video.id, status: `stills:${stills.reason}`, note: LOOK_AGAIN_NOTES.server(stills.detail) }); stopped = "server"; break; }
    if (!stills.ok) { await unavailable(`stills:${stills.reason}`, LOOK_AGAIN_NOTES.stills(stills.detail)); continue; }
    if (!stills.taken.length) { await unavailable("no_stills", LOOK_AGAIN_NOTES.noStill); continue; }
    let seen: Awaited<ReturnType<typeof lookWithStills>>;
    try { seen = await lookWithStills(look, { key: c.key, measurements: c.measurements, taken: stills.taken }); } catch (e) { seen = { status: "error", note: (e as Error)?.message ?? String(e) }; }
    looked.push({ video: c.video.id, ...seen });
  }
  return { ok: true, data: { looked, needed: open.length, ...(stopped ? { stopped } : {}) } };
}

/** A failed try, at no cost, on each kind that could be claimed: the look could not be made at all this time. */
async function markFailed(look: Pick<StudyLookDeps, "svc" | "now">, key: string, kinds: readonly ObservationKind[], error: string): Promise<void> {
  for (const k of kinds) {
    try {
      const claim = await claimObservation(look.svc as Svc, key, k, LOOK_VERSION[k], look.now());
      if (claim.claimed) await failObservation(look.svc as Svc, key, k, LOOK_VERSION[k], claim, { error, costMicros: 0 });
    } catch { /* the next call tries again */ }
  }
}
