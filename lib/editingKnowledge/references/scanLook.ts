// The one caller of a competitor Reel's look (Phase 5, item 5d): the niche
// scan, after its references are saved. Server only. docs/editing-knowledge/
// README.md, "Competitive library", is the one explanation.
//
// Why the niche scan and nowhere else. A look needs stills from the Reel's own
// video file, taken by SOCIA's server, and a measurement of the video to choose
// them from. The scan studies the Reels, measures them and holds the account
// each came from. Frames a browser sent ("make a video like this") are never
// used: what is kept under a public Reel's key is read by every brand. The
// trend watch pays for a different reading (a few frames described in words,
// reel_watches), not a look, so there is nothing of it to reuse as one.
//
// The scan's state (intelligence_jobs.result) is written by the server, but a
// brand owner's own session can also write that row (supabase/intelligence.sql
// gives the owner update). So NOTHING in it decides what video is looked at,
// which key an answer is kept under, or how many looks are paid:
//   - which Reels: the brand's competitor references as the database holds
//     them now (written by this scan), read again at every step;
//   - which file: resolveReelFile (./look.ts), from Instagram's own answer for
//     the Reel's code, read at that moment; a link in the state is never read.
//     The state gives only the account to ask Instagram about and the scan's
//     measurement of the Reel, each checked to its shape: a wrong account gives
//     no file; a wrong measurement can only move which moments are taken from
//     the real file, and the look's estimate still caps its cost;
//   - how many: reserved before each paid look in counters only the server
//     writes (api_rate_counters through lib/oauth/runtime.ts rateHit): at most
//     SCAN_LOOKS.max for this job, perWorkspaceDay for the brand and perOwnerDay
//     for the account, whatever the state says. A counter that cannot be read
//     refuses;
//   - the state's own part (`look`) is read through a strict schema; anything
//     else ends the looks and the scan finishes.
//
// What else it is held to: the server's look setting (EDITING_DNA_LOOK=1, on
// no server), the editing knowledge switch for the brand's account read at each
// step, the shared store (a Reel on record is read, not paid for), and ./look.ts
// guardedLookDeps (today's automatic-job AI ceiling, the step's time, at most
// 10 cents a video; nothing charged to the customer). Best effort: nothing here
// throws into the scan, and every Reel's outcome is counted.

import { execFile } from "node:child_process";
import { z } from "zod";
import { reelKey } from "@/lib/discoverStyle";
import { STUDY_LOOK, studyLookOn } from "@/lib/editingDna/studyLook";
import type { Planned } from "@/lib/editingDna/framePlan";
import { igCompetitorRows } from "@/lib/igCompetitorData";
import { ffmpeg, readableVideo } from "@/lib/nicheScan/frames";
import { rateHit } from "@/lib/oauth/runtime";
import type { TakenFrame } from "@/lib/videoObservations/look";
import { takeStills, type Exec } from "@/lib/videoObservations/stills";
import { getReference, updateReference, type BrandCtx } from "../store";
import { competitorKey, competitorStills, lookAtCompetitorReel, readCompetitorLook, resolveReelFile, type CompetitorLookDeps, type MetaRead } from "./look";
import { lookOntoReference } from "./lookMap";

export const SCAN_LOOKS = {
  /** The most looks one scan job pays for (each at most 10 cents: at most 60 cents a job). */
  max: 6,
  /** The most a brand (workspace) pays for in a UTC day, whatever its jobs. */
  perWorkspaceDay: 12,
  /** The most an account pays for in a UTC day, across its brands. */
  perOwnerDay: 24,
  /** The longest Instagram is waited for, and all of one Reel's stills. */
  metaMs: 10_000,
  stillsMs: 12_000,
  /** Kept back from the step's time for the writes after a look. */
  marginMs: 5_000,
} as const;

const CODE = /^[A-Za-z0-9_-]{5,40}$/;
/** The scan's own part of its state, read strictly: the codes already done this job, and what came of them. */
export const scanLookState = z.object({
  done: z.array(z.string().regex(CODE)).max(500),
  reasons: z.record(z.string().regex(/^[a-z_]{1,40}$/), z.number().int().min(0).max(1_000_000)),
}).strict();
export type ScanLookState = z.infer<typeof scanLookState>;
export const newLookState = (): ScanLookState => ({ done: [], reasons: {} });

/** What a studied Reel in the state may tell a look, each checked to its shape: the account and the measurement. */
const studied = z.object({
  url: z.string().max(1000),
  platform: z.literal("instagram"),
  handle: z.string().regex(/^@?[A-Za-z0-9._]{1,30}$/),
  editing: z.object({
    durationSec: z.number().positive().max(3600),
    measuredSec: z.number().positive().max(3600),
    cuts: z.array(z.number().min(0).max(3600)).max(600),
  }),
});

/** A scan's measurement of a Reel as what the frame plan reads; null without the video's length. Pure. */
export function plannedOf(e: { durationSec?: number | null; measuredSec?: number | null; cuts?: number[] | null } | null | undefined): Planned | null {
  if (!e || typeof e.durationSec !== "number" || !Number.isFinite(e.durationSec) || e.durationSec <= 0) return null;
  const scan = typeof e.measuredSec === "number" && Number.isFinite(e.measuredSec) ? Math.min(e.measuredSec, e.durationSec) : 0;
  const cutTimes = (Array.isArray(e.cuts) ? e.cuts : []).filter((c) => typeof c === "number" && Number.isFinite(c) && c > 0 && c < scan);
  return { durationSec: e.durationSec, cutTimes, cutScanSec: scan };
}

/** By Reel code, the account and measurement the state gives for each studied Instagram Reel that holds to its shape. Pure. */
export function studiedFacts(watched: unknown): Map<string, { handle: string; planned: Planned }> {
  const out = new Map<string, { handle: string; planned: Planned }>();
  if (!watched || typeof watched !== "object") return out;
  for (const raw of Object.values(watched as Record<string, unknown>).slice(0, 500)) {
    const p = studied.safeParse(raw);
    if (!p.success) continue;
    const code = reelKey(p.data.url);
    const planned = plannedOf(p.data.editing);
    if (code && CODE.test(code) && planned && !out.has(code)) out.set(code, { handle: p.data.handle.replace(/^@/, "").toLowerCase(), planned });
  }
  return out;
}

export type ScanLookDeps = {
  /** The editing knowledge switch for the brand's account, read now (save.ts switchedOn). */
  access: () => Promise<boolean>;
  /** The look's store, model and clock (./look.ts); its guards are that file's own. `leftMs` is this step's time left. */
  look: CompetitorLookDeps;
  /** Instagram's answer for an account, read now (metaRead). */
  read: MetaRead;
  /** Stills from a resolved file at these moments (cdnStills). */
  stills: (video: string, times: number[]) => Promise<TakenFrame[]>;
  /** One more paid look for this job, brand and account, or false (reserveLook). */
  reserve: () => Promise<boolean>;
};

/**
 * One UTC day, exactly. The counters' window starts are aligned to multiples of the window (socia_rate_hit), and
 * the nightly cleanup (socia_ai_cleanup, 04:20 UTC) deletes counters whose window began more than a day ago. A
 * two-day window began yesterday on every other day, so the cleanup wiped the day's counts made before 04:20 and
 * the caps could be passed about twice. A one-day window began at today's UTC midnight and is never wiped during
 * its own day. The per-job count therefore also starts again at UTC midnight; the brand and account day caps hold.
 */
export const LOOK_WINDOW_SEC = 86_400;

/**
 * One more paid look, reserved in the server's own counters: this job (SCAN_LOOKS.max), the brand today
 * (perWorkspaceDay), the account today (perOwnerDay). Any counter that refuses or cannot be read refuses.
 */
export async function reserveLook(s: { jobId: string; wsId: string; ownerId: string }, now: Date = new Date()): Promise<boolean> {
  const day = now.toISOString().slice(0, 10);
  const checks: [string, number][] = [
    [`ek-look:job:${s.jobId}`, SCAN_LOOKS.max],
    [`ek-look:ws:${s.wsId}:${day}`, SCAN_LOOKS.perWorkspaceDay],
    [`ek-look:owner:${s.ownerId}:${day}`, SCAN_LOOKS.perOwnerDay],
  ];
  for (const [key, limit] of checks) if ((await rateHit(key, LOOK_WINDOW_SEC, limit).catch(() => "unavailable")) !== "ok") return false;
  return true;
}

/** JSON with every object's keys in order: the database gives a stored object's keys back in its own order. */
const stable = (v: unknown): string => JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : x));
const count = (st: ScanLookState, reason: string) => { st.reasons[reason] = (st.reasons[reason] ?? 0) + 1; };

/**
 * One step of the scan's looks. `job.look` and `job.watched` are the job's saved state, taken as untrusted (see the
 * header). Reels are the brand's competitor references in the database, not yet done this job, while the step has
 * time for one; each is read from the shared store when on record, or looked at under every guard and cap, and what
 * was seen is put onto the brand's reference. `finished`: nothing is left, so the scan may end. Never throws.
 */
export async function runScanLooks(ctx: BrandCtx, job: { look: unknown; watched: unknown }, deps: ScanLookDeps): Promise<{ look: ScanLookState; finished: boolean }> {
  const parsed = scanLookState.safeParse(job.look);
  if (!parsed.success) return { look: { done: [], reasons: { invalid_state: 1 } }, finished: true };
  const st = parsed.data;
  try {
    if (!studyLookOn()) { count(st, "setting_off"); return { look: st, finished: true }; }
    if (!(await deps.access().catch(() => false))) { count(st, "switch_off"); return { look: st, finished: true }; }
    if (!ctx.workspace?.id || !ctx.ownerId) { count(st, "no_brand"); return { look: st, finished: true }; }
    const { data, error } = await ctx.client.from("reference_videos").select("id, content_url")
      .eq("user_id", ctx.ownerId).eq("workspace_id", ctx.workspace.id).eq("source", "competitor");
    if (error) { count(st, "references_unreadable"); return { look: st, finished: true }; }
    const done = new Set(st.done);
    const todo = ((data ?? []) as { id: string; content_url: string }[])
      .map((r) => ({ id: r.id, code: reelKey(r.content_url) }))
      .filter((r): r is { id: string; code: string } => Boolean(r.code && competitorKey(r.code) && !done.has(r.code)));
    const facts = studiedFacts(job.watched);
    while (todo.length) {
      // A Reel is begun only with time for Instagram's answer, its stills and a look; the rest waits for the next step.
      if (deps.look.leftMs() < SCAN_LOOKS.metaMs + SCAN_LOOKS.stillsMs + STUDY_LOOK.minMs) return { look: st, finished: false };
      const r = todo.shift()!;
      if (st.done.length < 500) st.done.push(r.code);
      try {
        const fact = facts.get(r.code);
        // Only a Reel with something still open is paid for; one on record is read below for free.
        const open = fact ? (await competitorStills(deps.look, r.code, fact.planned)).length > 0 : false;
        if (open && fact) {
          if (!(await deps.reserve().catch(() => false))) count(st, "cap");
          else {
            const file = await resolveReelFile(deps.read, fact.handle, r.code);
            if (!file) count(st, "not_resolved");
            else count(st, `look_${(await lookAtCompetitorReel(deps.look, { file, measurements: fact.planned, stills: deps.stills })).status.split(":")[0]}`);
          }
        }
        const look = await readCompetitorLook(deps.look.svc, r.code);
        if (!look || (!look.typography && !look.composition)) { count(st, "nothing_on_record"); continue; }
        const cur = await getReference(ctx, r.id);
        if (!cur.ok) { count(st, "reference_gone"); continue; }
        const patch = lookOntoReference(cur.data, look);
        const same = patch && stable([patch.characteristics, patch.observations, patch.limitations, patch.availability, patch.analysisStatus]) === stable([cur.data.characteristics, cur.data.observations, cur.data.limitations, cur.data.availability, cur.data.analysisStatus]);
        if (!patch || same) { count(st, "unchanged"); continue; }
        const res = await updateReference(ctx, r.id, patch, { reason: "Competitor look: what a model saw in still frames of this public Reel" });
        count(st, res.ok ? "mapped" : "write_failed");
      } catch {
        count(st, "failed");
      }
    }
  } catch {
    count(st, "failed");
  }
  return { look: st, finished: true };
}

/** Instagram's answer for one account, read now (never a saved copy), within SCAN_LOOKS.metaMs. Null when it cannot be read. */
export const metaRead = (svc: BrandCtx["client"], ownerId: string): MetaRead => async (handle) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), SCAN_LOOKS.metaMs); });
  try {
    const res = await Promise.race([igCompetitorRows(svc, ownerId, [handle], true, { max: 1 }).catch(() => null), late]);
    const acct = res?.enabled ? res.competitors[0] : null;
    return acct?.found ? (acct.media ?? []) : null;
  } finally {
    clearTimeout(timer);
  }
};

const run: Exec = (bin, args, timeout, maxBuffer) =>
  new Promise((resolve) => {
    execFile(bin, args, { encoding: "buffer", timeout, maxBuffer }, (error, stdout, stderr) => {
      const e = error as (Error & { killed?: boolean; code?: unknown }) | null;
      const stopped = Boolean(e && (e.killed || e.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER"));
      resolve({ out: stdout as Buffer, err: String(stderr ?? ""), code: e ? (typeof e.code === "number" ? e.code : null) : 0, stopped });
    });
  });

/**
 * Stills from a Reel's video file on Instagram's own servers, with the shipped ffmpeg, held in memory only. Called
 * only by ./look.ts lookAtCompetitorReel with a file it resolved. None when the link is not one the scan may read or
 * there is no ffmpeg. Never throws.
 */
export async function cdnStills(video: string, times: number[]): Promise<TakenFrame[]> {
  const url = readableVideo(video);
  if (!url) return [];
  const bin = await ffmpeg().catch(() => null);
  if (!bin) return [];
  return takeStills(bin, url.toString(), times, run, { limits: { allMs: SCAN_LOOKS.stillsMs } }).catch(() => []);
}
