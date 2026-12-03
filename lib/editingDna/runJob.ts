// The two ways a run moves in the product, as one place both routes share:
// a person starting their brand's run (app/api/editing-dna/run) and the
// scheduled job picking waiting runs up (app/api/jobs/editing-dna). Server
// only. Everything that reaches outside (the account switch, the brand's
// Instagram media, the file reader) is passed in, so this is tested on a real
// database with stand-ins and the routes only supply the real ones.
//
// The account switch is asked every time, for every brand, before anything is
// read: at a start, and again at every pick-up. A brand whose account is no
// longer switched on has its run stopped, saying so, and no file is fetched.

import type { BrandCtx, StoreResult } from "@/lib/editingKnowledge/store";
import type { IgMediaItem } from "@/lib/instagramSync";
import { RUN, instagramFiles, runSlice, startRun, stopRun, type RunDeps, type SliceResult, type StartResult } from "./run";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = any;
export type Brand = { ownerId: string; wsId: string };

export type JobDeps = {
  /** The service-role client: the two tables refuse every browser session. */
  svc: Supa;
  /** Whether Personal Editing DNA is switched on for this brand's account. Anything that cannot be read is off. */
  enabled: (brand: Brand) => Promise<boolean>;
  /** The brand's Instagram media as SOCIA holds it, and when it was read from Instagram; null when Instagram is not connected. */
  instagram: (brand: Brand) => Promise<{ media: IgMediaItem[]; collectedAt: string | null } | null>;
  /** Reads one file (./readFile.ts readVideoFile). */
  read: RunDeps["read"];
  now?: () => Date;
};

export const JOB = {
  /** The most runs one call of the job picks up. */
  runs: 3,
  /** How long one call of the job may work in all. */
  budgetMs: 240_000,
  /** A pick-up is not begun with less than this left: one file can take a while. */
  minLeftMs: 60_000,
} as const;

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

export type PickedUp = { brand: Brand; outcome: "stopped_off" | "slice" | "error"; slice?: SliceResult; error?: string };

/**
 * Picks waiting runs up, one after the other, within the time allowed. One
 * brand's trouble (an account that cannot be checked, media that cannot be
 * loaded, an error) is that brand's alone: it is recorded and the next brand
 * is picked up.
 */
export async function pickUpRuns(deps: JobDeps, opts: { runs?: number; budgetMs?: number } = {}): Promise<PickedUp[]> {
  const clock = deps.now ?? (() => new Date());
  const began = clock().getTime();
  const budget = Math.min(JOB.budgetMs, opts.budgetMs ?? JOB.budgetMs);
  const out: PickedUp[] = [];
  for (const brand of await waitingRuns(deps.svc, clock(), opts.runs ?? JOB.runs)) {
    const left = budget - (clock().getTime() - began);
    if (left < JOB.minLeftMs) break;
    const ctx = ctxOf(deps.svc, brand);
    try {
      // Asked again at every pick-up: switching an account off stops its run before another file is fetched.
      if (!(await deps.enabled(brand).catch(() => false))) {
        const stopped = await stopRun(ctx, OFF_NOTE, clock());
        out.push(stopped.ok ? { brand, outcome: "stopped_off" } : { brand, outcome: "error", error: stopped.error });
        continue;
      }
      const ig = await deps.instagram(brand).catch(() => null);
      const slice = await runSlice(ctx, { read: deps.read, fileFor: instagramFiles(ig?.media ?? []), now: clock, budgetMs: Math.max(0, left - JOB.minLeftMs / 2) });
      out.push(slice.ok ? { brand, outcome: "slice", slice: slice.data } : { brand, outcome: "error", error: slice.error });
    } catch (e) {
      out.push({ brand, outcome: "error", error: (e as Error)?.message ?? String(e) });
    }
  }
  return out;
}

export type BrandStart = { ok: true; data: StartResult } | { ok: false; code: "off" | "error"; error: string };

/**
 * Starts the brand's run for a person who asked. Refused, with nothing read
 * or written, when the account is not switched on. `viewerId` is who asked.
 */
export async function startBrandRun(deps: JobDeps, brand: Brand, viewerId: string): Promise<BrandStart> {
  if (!(await deps.enabled(brand).catch(() => false))) return { ok: false, code: "off", error: "Personal Editing DNA is not available for this account." };
  const ig = await deps.instagram(brand).catch(() => null);
  const started: StoreResult<StartResult> = await startRun(ctxOf(deps.svc, brand, viewerId), { instagram: ig }, { now: (deps.now ?? (() => new Date()))() });
  return started.ok ? { ok: true, data: started.data } : { ok: false, code: "error", error: started.error };
}
