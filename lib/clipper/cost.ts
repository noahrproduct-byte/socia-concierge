// What the Clipper's Vizard jobs cost SOCIA, in the cost ledger (lib/costLedger).
//
// Vizard bills a video's minutes once it accepts it, so the record is made at
// the paid call itself: clipperProvider() (lib/clipper/vizard.ts) returns the
// provider wrapped by withCostRecording, whose submitJob records
// `vizard:<projectId>` the moment Vizard answers with a project id. Two
// accepted submissions of one job (the create route and the poller racing)
// are two projects and two rows; a job cancelled while its submit was in
// flight is still recorded, because nothing after the submit decides it.
//
// The provider's submitJob is only given the source and the options, not the
// job (lib/clipper/server.ts calls it, and that file is held byte for byte by
// lib/studioClips/keyWordIdentity.test.ts, so it can't pass more). The job
// comes from a scope its callers open around createClipJob / pollClipJob:
//   - the poller (lib/aiStudio/runner.ts) knows the job, so the wrapper
//     records at once with its owner and minutes;
//   - the create route doesn't have the job yet (createClipJob makes it), so
//     the wrapper notes each accepted project id and the route records them
//     with the job createClipJob returns;
//   - a submit outside any scope is still recorded, with owner and cost
//     unknown (stored as unknown, never 0), so no accepted project is lost.
// Ledger only: none of this counts toward ai_spend. Never throws. Server only.
import { AsyncLocalStorage } from "node:async_hooks";
import { CLIP_MODEL_FACTOR, CLIP_SOURCE_USD_PER_MINUTE } from "@/lib/credits/config";
import { vizardEntry, vizardUnknownEntry } from "@/lib/costLedger/core";
import { recordCostLater } from "@/lib/costLedger/store";
import type { ClipperProvider } from "./provider";
import type { ClipJobRow } from "./server";

export type ClipCostJob = Pick<ClipJobRow, "id" | "user_id" | "workspace_id" | "source_minutes" | "options" | "credits_reserved">;
type Scope = { job: ClipCostJob | null; accepted: { id: string; clipModel: string | null }[]; svc: unknown };

const scopes = new AsyncLocalStorage<Scope>();
const PRICE = { usdPerMinute: CLIP_SOURCE_USD_PER_MINUTE, factor: CLIP_MODEL_FACTOR };

function accepted(providerJobId: string, clipModel: string | null): void {
  const scope = scopes.getStore();
  if (!scope) {
    recordCostLater(vizardUnknownEntry(providerJobId, clipModel));
    return;
  }
  scope.accepted.push({ id: providerJobId, clipModel });
  if (scope.job) recordCostLater(vizardEntry(scope.job, providerJobId, PRICE), scope.svc);
}

/** The provider, with every accepted submission recorded in the cost ledger. */
export function withCostRecording(p: ClipperProvider): ClipperProvider {
  return {
    name: p.name,
    getJobStatus: (id) => p.getJobStatus(id),
    getClips: (id) => p.getClips(id),
    async submitJob(source, options) {
      const out = await p.submitJob(source, options);
      try {
        accepted(out.providerJobId, options?.clipModel ?? null);
      } catch (e) {
        console.error("[clipper] cost not recorded:", (e as Error)?.message ?? e);
      }
      return out;
    },
  };
}

/**
 * Run Clipper work that may submit to Vizard, for `job` (null when the job doesn't exist yet). Returns
 * what `fn` returned and the Vizard projects accepted meanwhile. If `fn` throws after a project was
 * accepted, that project is recorded before the error goes on: for `owner` (the create route passes
 * the signed-in owner), with its cost unknown because the job's minutes never came back.
 */
export async function clipCostScope<T>(
  job: ClipCostJob | null, fn: () => Promise<T>, svc: unknown = null,
  owner: { ownerId?: string | null; workspaceId?: string | null } = {},
): Promise<{ value: T; accepted: string[] }> {
  const scope: Scope = { job, accepted: [], svc };
  try {
    const value = await scopes.run(scope, fn);
    return { value, accepted: scope.accepted.map((a) => a.id) };
  } catch (e) {
    if (!job) for (const a of scope.accepted) recordCostLater(vizardUnknownEntry(a.id, a.clipModel, owner), svc);
    throw e;
  }
}

/** Record projects accepted for a job that didn't exist when they were submitted (the create route). */
export function recordAccepted(job: ClipCostJob, providerJobIds: string[], svc: unknown = null): void {
  for (const id of providerJobIds) recordCostLater(vizardEntry(job, id, PRICE), svc);
}
