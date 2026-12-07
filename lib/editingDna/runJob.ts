// The two ways a run moves in the product, as one place both routes share:
// a person starting their brand's run (app/api/editing-dna/run) and the
// scheduled job picking waiting runs up (app/api/jobs/editing-dna). Server
// only. Everything that reaches outside (the account switch, the brand's
// Instagram media, the file reader) is passed in, so this is tested on a real
// database with stand-ins and the routes only supply the real ones.
//
// The account switch is asked every time, for every brand: at a start, and
// again at every pick-up, before any of that brand's videos, media or files
// is read. (Which runs are waiting is read first, from the profiles' own
// rows: that is how the job knows which brands to ask about.) A brand whose
// account is no longer switched on has its run stopped, saying so, and no
// file is fetched.

import type { BrandCtx, StoreResult } from "@/lib/editingKnowledge/store";
import type { IgMediaItem } from "@/lib/instagramSync";
import { LISTEN_AGAIN, listenToReadVideos, type HeardAgain, type ListenAgainDeps } from "./listenAgain";
import { LOOK_AGAIN, lookAtReadVideos, type LookAgainDeps, type LookedAgain } from "./lookAgain";
import { READ_MAX_MS } from "./readFile";
import { RUN, instagramFiles, instagramGone, runSlice, startRun, stopRun, type RunDeps, type SliceResult, type StartResult } from "./run";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = any;
export type Brand = { ownerId: string; wsId: string };

export type JobDeps = {
  /** The service-role client: the two tables refuse every browser session. */
  svc: Supa;
  /** Whether Personal Editing DNA is switched on for this brand's account. Anything that cannot be read is off. */
  enabled: (brand: Brand) => Promise<boolean>;
  /**
   * The brand's Instagram media as SOCIA holds it, and when it was read from Instagram. Null means one thing only:
   * Instagram is not connected for this brand. Media that could not be loaded is a throw, never a null and never an
   * empty list, so that "SOCIA could not read its own records" is never written down as "the platform gave no file".
   */
  instagram: (brand: Brand) => Promise<{ media: IgMediaItem[]; collectedAt: string | null } | null>;
  /** Reads one file (./readFile.ts readVideoFile). */
  read: RunDeps["read"];
  /**
   * The look at each video's frames (./studyLook.ts), made for one call of the job: `leftMs` is what is left of the
   * call before its margin. Not passed, or giving nothing: no look, and the job is what it was.
   */
  look?: (a: { leftMs: () => number }) => RunDeps["look"] | undefined;
  /**
   * What the pass that looks at videos already read needs (./lookAgain.ts), made for one call of the job: the
   * guards and the model of the study's look, and the stills-only fetch. Not passed, or giving nothing: no such pass.
   */
  lookAgain?: (a: { leftMs: () => number }) => Pick<LookAgainDeps, "look" | "stills"> | undefined;
  /**
   * What the pass that hears videos already read needs (./listenAgain.ts), made for one call of the job: the
   * settings, guards, recogniser, bucket and model, and the sound-only fetch. Not passed, or giving nothing: no such pass.
   */
  listenAgain?: (a: { leftMs: () => number }) => Pick<ListenAgainDeps, "heard" | "sound"> | undefined;
  now?: () => Date;
};

const LIMIT_MS = 300_000;
const MARGIN_MS = 30_000;
export const JOB = {
  /** The most runs one call of the job picks up. */
  runs: 3,
  /** The job route's own limit (its maxDuration, in ms): the server stops a call there. */
  limitMs: LIMIT_MS,
  /** Kept free at the end of a call for its last writes and for what a read does between its timed steps. */
  marginMs: MARGIN_MS,
  /**
   * No file is begun, and no run picked up, after this much of a call. One read's timed steps can take READ_MAX_MS,
   * so a file begun at the last allowed moment still ends, with the margin, inside the route's limit.
   */
  startWithinMs: LIMIT_MS - MARGIN_MS - READ_MAX_MS,
} as const;

export const MEDIA_NOT_LOADED = "SOCIA could not load this brand's videos just now, so nothing was started. Try again in a few minutes.";
export const OFF_NOTE = "Personal Editing DNA is not available for this brand right now, so the run was stopped. What was read is kept.";

const ctxOf = (svc: Supa, b: Brand, viewerId?: string): BrandCtx => ({ client: svc, ownerId: b.ownerId, workspace: { id: b.wsId }, ...(viewerId ? { viewerId } : {}) });

/**
 * The runs that are waiting for someone: queued, or running and not heard from
 * for the lease (a pick-up that died). Oldest first, and in one fixed order
 * among runs begun at the same moment. A database that cannot be read, or that
 * does not have the table yet, has none.
 */
export async function waitingRuns(svc: Supa, now: Date, limit = 50): Promise<Brand[]> {
  try {
    const { data, error } = await svc.from("editing_dna_profiles").select("workspace_id, user_id, analysis_status, progress, analysis_started_at")
      .in("analysis_status", ["queued", "running"]).order("analysis_started_at", { ascending: true }).order("workspace_id", { ascending: true }).limit(200);
    if (error) return [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return ((data ?? []) as any[]).filter((r) => {
      if (r.analysis_status === "queued") return true;
      const heard = Date.parse(r.progress?.updatedAt ?? "");
      return !Number.isFinite(heard) || now.getTime() - heard >= RUN.leaseMs;
    }).slice(0, Math.max(0, limit)).map((r) => ({ ownerId: String(r.user_id), wsId: String(r.workspace_id) }));
  } catch {
    return [];
  }
}

export type PickedUp = {
  brand: Brand;
  /**
   * stopped_off: the account is not switched on, and its run was stopped. held: not switched on, and someone else
   * holds the run or it has ended, so nothing was stopped here. slice: a pick-up ran. no_media: the brand's media
   * could not be loaded, so the pick-up was counted and no video was touched. no_time: its switch was asked and its
   * media loaded, and by then the call had no time left to begin a file, so the run was left waiting, untouched.
   * error: something else went wrong.
   */
  outcome: "stopped_off" | "held" | "slice" | "no_media" | "no_time" | "error";
  slice?: SliceResult;
  error?: string;
};

/**
 * Picks waiting runs up, one after the other, within the time allowed. One
 * brand's trouble (an account that cannot be checked, media that cannot be
 * loaded, an error) is that brand's alone: it is reported and the next brand
 * is picked up.
 *
 * Time: nothing is begun after JOB.startWithinMs of the call. The time the
 * switch and the media take is counted too: what a pick-up may still use is
 * worked out after them, just before it starts.
 */
export async function pickUpRuns(deps: JobDeps, opts: { runs?: number; startWithinMs?: number } = {}): Promise<PickedUp[]> {
  const clock = deps.now ?? (() => new Date());
  const began = clock().getTime();
  const within = Math.min(JOB.startWithinMs, opts.startWithinMs ?? JOB.startWithinMs);
  const left = () => within - (clock().getTime() - began);
  // A look is begun only with time left in the whole call (not in the part of it in which files may be begun).
  const look = deps.look?.({ leftMs: () => JOB.limitMs - JOB.marginMs - (clock().getTime() - began) });
  const out: PickedUp[] = [];
  for (const brand of await waitingRuns(deps.svc, clock(), opts.runs ?? JOB.runs)) {
    if (left() <= 0) break;
    const ctx = ctxOf(deps.svc, brand);
    try {
      // Asked again at every pick-up: switching an account off stops its run before another file is fetched.
      if (!(await deps.enabled(brand).catch(() => false))) {
        const stopped = await stopRun(ctx, OFF_NOTE, clock());
        out.push(!stopped.ok ? { brand, outcome: "error", error: stopped.error } : { brand, outcome: stopped.data.stopped ? "stopped_off" : "held" });
        continue;
      }
      // Media that cannot be loaded says nothing about any file: the pick-up is counted (so a run that never gets its
      // media is stopped in the end, as one that went on too long) and no video is marked.
      let files: RunDeps["fileFor"] = null;
      let trouble: string | null = null;
      try { const ig = await deps.instagram(brand); files = ig ? instagramFiles(ig.media) : instagramGone; } catch (e) { trouble = (e as Error)?.message ?? String(e); }
      // What the switch and the media took is counted: what is left is worked out only now.
      const budgetMs = left();
      if (budgetMs <= 0) { out.push({ brand, outcome: "no_time" }); break; }
      const slice = await runSlice(ctx, { read: deps.read, fileFor: files, now: clock, budgetMs, ...(look ? { look } : {}) });
      out.push(!slice.ok ? { brand, outcome: "error", error: slice.error }
        : trouble != null && slice.data.ran ? { brand, outcome: "no_media", slice: slice.data, error: trouble }
        : { brand, outcome: "slice", slice: slice.data, ...(trouble != null ? { error: trouble } : {}) });
    } catch (e) {
      out.push({ brand, outcome: "error", error: (e as Error)?.message ?? String(e) });
    }
  }
  return out;
}

export type LooksPicked = { brand: Brand; outcome: "looked" | "nothing" | "off" | "no_media" | "error"; looked?: LookedAgain[]; needed?: number; stopped?: string; error?: string };

/** The brands whose study has ended, most recently ended first: where a look at videos already read can find work. */
export async function studiedBrands(svc: Supa, limit: number = LOOK_AGAIN.brands, from = 0): Promise<Brand[]> {
  try {
    const n = Math.max(0, Math.floor(limit));
    if (!n) return [];
    const { data, error } = await svc.from("editing_dna_profiles").select("workspace_id, user_id, analysis_status, analysis_finished_at")
      .in("analysis_status", ["completed", "partial"]).order("analysis_finished_at", { ascending: false }).order("workspace_id", { ascending: true }).range(Math.max(0, from), Math.max(0, from) + n - 1);
    if (error) { console.error("[editing-dna] the brands whose study has ended could not be read:", error.message); return []; }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return ((data ?? []) as any[]).map((r) => ({ ownerId: String(r.user_id), wsId: String(r.workspace_id) }));
  } catch (e) {
    console.error("[editing-dna] the brands whose study has ended could not be read:", (e as Error)?.message ?? String(e));
    return [];
  }
}

/**
 * After the runs: looks at videos that were read and still need a look (./lookAgain.ts), brand by brand, a few
 * videos each, for as long as the call has time. Nothing here starts or restarts a study. A brand whose account is
 * switched off, or whose media cannot be loaded, is passed over. A brand's media is loaded only when one of its
 * videos needs a look, and media that cannot be loaded is never taken for a file that is gone: nothing is written
 * about the brand's videos. Brands are gone through a page at a time, so the ones that need nothing do not keep
 * the ones after them waiting for ever. `began`: when this call of the job began, so the time the runs took is
 * counted.
 */
export async function pickUpLooks(deps: JobDeps, opts: { began?: number; brands?: number } = {}): Promise<LooksPicked[]> {
  const clock = deps.now ?? (() => new Date());
  const began = opts.began ?? clock().getTime();
  const leftMs = () => JOB.limitMs - JOB.marginMs - (clock().getTime() - began);
  const again = deps.lookAgain?.({ leftMs });
  if (!again || !again.look.on()) return [];
  return throughStudiedBrands<LooksPicked>(deps, { size: opts.brands, needsMs: LOOK_AGAIN.needsMs, leftMs }, async (brand) => {
    try {
      if (!(await deps.enabled(brand).catch(() => false))) return { out: { brand, outcome: "off" } };
      const r = await lookAtReadVideos(ctxOf(deps.svc, brand), { ...again, fileFor: filesOnce(deps, brand) });
      if (!r.ok) return { out: { brand, outcome: "error", error: r.error } };
      if (r.data.stopped === "no_media") return { out: { brand, outcome: "no_media", needed: r.data.needed, error: r.data.looked.at(-1)?.note ?? "" } };
      // The day's ceiling, the setting, or a fault of this server stops every brand alike.
      const stop = r.data.stopped === "job_budget" || r.data.stopped === "off" || r.data.stopped === "server";
      return { out: { brand, outcome: r.data.looked.length ? "looked" : "nothing", looked: r.data.looked, needed: r.data.needed, ...(r.data.stopped ? { stopped: r.data.stopped } : {}) }, stop };
    } catch (e) {
      return { out: { brand, outcome: "error", error: (e as Error)?.message ?? String(e) } };
    }
  });
}

/** A brand's files, by video: its media is loaded once, and only when a video of the brand needs its file. */
function filesOnce(deps: JobDeps, brand: Brand): LookAgainDeps["fileFor"] {
  let media: Promise<LookAgainDeps["fileFor"]> | null = null;
  return async (v) => {
    media ??= deps.instagram(brand).then((ig) => (ig ? instagramFiles(ig.media) : instagramGone));
    return (await media)(v);
  };
}

/**
 * The brands whose study has ended, a page at a time (LOOK_AGAIN.brands to a page, at most LOOK_AGAIN.pages pages),
 * each handed to `visit` while the call has `needsMs` left. A visit that says `stop` ends the pass for every brand.
 */
async function throughStudiedBrands<T>(deps: JobDeps, a: { size?: number; needsMs: number; leftMs: () => number }, visit: (brand: Brand) => Promise<{ out: T; stop?: boolean }>): Promise<T[]> {
  const out: T[] = [];
  const size = Math.max(1, Math.floor(a.size ?? LOOK_AGAIN.brands));
  pages: for (let page = 0; page < LOOK_AGAIN.pages; page++) {
    const brands = await studiedBrands(deps.svc, size, page * size);
    for (const brand of brands) {
      if (a.leftMs() < a.needsMs) break pages;
      const r = await visit(brand);
      out.push(r.out);
      if (r.stop) break pages;
    }
    if (brands.length < size) break;
  }
  return out;
}

export type ListensPicked = { brand: Brand; outcome: "heard" | "nothing" | "off" | "no_media" | "error"; heard?: HeardAgain[]; needed?: number; stopped?: string; error?: string };

/**
 * After the looks: hears videos that were read and still need a transcript or a reading of one (./listenAgain.ts),
 * brand by brand, a few videos each, for as long as the call has time, through the same pages of brands as the
 * looks. Nothing happens unless EDITING_DNA_TRANSCRIPT or EDITING_DNA_STORY is set on the server (./runDeps.ts gives
 * no such pass otherwise). A brand whose account is switched off is passed over; media that cannot be loaded writes
 * nothing about its videos. The day's ceiling, the settings, too little time, or a fault of this server stops every
 * brand alike.
 */
export async function pickUpListens(deps: JobDeps, opts: { began?: number; brands?: number } = {}): Promise<ListensPicked[]> {
  const clock = deps.now ?? (() => new Date());
  const began = opts.began ?? clock().getTime();
  const leftMs = () => JOB.limitMs - JOB.marginMs - (clock().getTime() - began);
  const again = deps.listenAgain?.({ leftMs });
  if (!again || (again.heard.transcriptMode() === "off" && !again.heard.storyOn())) return [];
  // The least any step needs: a brand is not opened with less than that left.
  const needsMs = Math.min(LISTEN_AGAIN.reuseMs, LISTEN_AGAIN.storyMs);
  return throughStudiedBrands<ListensPicked>(deps, { size: opts.brands, needsMs, leftMs }, async (brand) => {
    try {
      if (!(await deps.enabled(brand).catch(() => false))) return { out: { brand, outcome: "off" } };
      const r = await listenToReadVideos(ctxOf(deps.svc, brand), { ...again, fileFor: filesOnce(deps, brand) });
      if (!r.ok) return { out: { brand, outcome: "error", error: r.error } };
      if (r.data.stopped === "no_media") return { out: { brand, outcome: "no_media", needed: r.data.needed, error: r.data.heard.at(-1)?.note ?? "" } };
      const stop = r.data.stopped === "job_budget" || r.data.stopped === "off" || r.data.stopped === "server" || r.data.stopped === "no_time";
      return { out: { brand, outcome: r.data.heard.length ? "heard" : "nothing", heard: r.data.heard, needed: r.data.needed, ...(r.data.stopped ? { stopped: r.data.stopped } : {}) }, stop };
    } catch (e) {
      return { out: { brand, outcome: "error", error: (e as Error)?.message ?? String(e) } };
    }
  });
}

export type BrandStart = { ok: true; data: StartResult } | { ok: false; code: "off" | "no_media" | "error"; error: string };

/**
 * Starts the brand's run for a person who asked. Refused, with nothing read
 * or written, when the account is not switched on, and with nothing started
 * when the brand's media could not be loaded: a start that took "could not be
 * loaded" for "has no videos" would end at once with a reason that is not
 * true. `viewerId` is who asked.
 */
export async function startBrandRun(deps: JobDeps, brand: Brand, viewerId: string): Promise<BrandStart> {
  if (!(await deps.enabled(brand).catch(() => false))) return { ok: false, code: "off", error: "Personal Editing DNA is not available for this account." };
  let ig: Awaited<ReturnType<JobDeps["instagram"]>>;
  try { ig = await deps.instagram(brand); } catch (e) { return { ok: false, code: "no_media", error: (e as Error)?.message ?? String(e) }; }
  const started: StoreResult<StartResult> = await startRun(ctxOf(deps.svc, brand, viewerId), { instagram: ig }, { now: (deps.now ?? (() => new Date()))() });
  return started.ok ? { ok: true, data: started.data } : { ok: false, code: "error", error: started.error };
}
