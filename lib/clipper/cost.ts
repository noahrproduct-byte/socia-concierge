// What the Clipper's Vizard jobs cost SOCIA, in the cost ledger (lib/costLedger).
//
// Vizard bills a video's minutes once it accepts it. clipperProvider() (lib/clipper/vizard.ts) returns the
// provider wrapped by withCostRecording, whose submitJob:
//   1. reserves through the cost guard (lib/costLedger/guard.ts) BEFORE Vizard is asked: the job's minutes at
//      SOCIA's placeholder price, paid with the customer's credits, keyed by the clip job with numbered attempts
//      (lib/costLedger/retries.ts vizard_submit), so the create route and the poller can't both submit one
//      attempt (Vizard documents no idempotency key; this is SOCIA's own duplicate prevention). In enforce mode
//      a duplicate leaves the job queued and a refusal fails it (credits back); in shadow nothing changes.
//   2. when Vizard answers with a project id, settles that reservation at the job's price; a refused submission
//      (busy, or a 4xx) is released, anything else is uncertain.
//   3. when nothing was reserved (the guard off, the ledger not installed or unreadable), records
//      `vizard:<projectId>` as before, so no accepted project is lost.
//
// The provider's submitJob is only given the source and the options, not the job (lib/clipper/server.ts calls
// it, and that file is held byte for byte by lib/studioClips/keyWordIdentity.test.ts, so it can't pass more).
// The job comes from a scope its callers open around createClipJob / pollClipJob:
//   - the poller (lib/aiStudio/runner.ts) knows the job;
//   - the create route doesn't have it yet (createClipJob makes it), so the wrapper finds the job just saved:
//     this owner's queued Vizard job for this source (findQueuedJob); without it the reservation has no key
//     and the minutes aren't known (no estimate), and the project is recorded with the job afterwards;
//   - a submit outside any scope is still recorded, with owner and cost unknown (stored as unknown, never 0).
// Ledger only: none of this counts toward ai_spend. Never throws on the ledger's account. Server only.
import { AsyncLocalStorage } from "node:async_hooks";
import { CLIP_MODEL_FACTOR, CLIP_SOURCE_USD_PER_MINUTE } from "@/lib/credits/config";
import { vizardEntry, vizardUnknownEntry } from "@/lib/costLedger/core";
import { recordCostLater } from "@/lib/costLedger/store";
import { classifyFailure, guardMode, isCostRefused, later, releaseTicket, reserveFor, settleTicket, uncertainTicket, type Ticket } from "@/lib/costLedger/guard";
import { RETRY_POLICY } from "@/lib/costLedger/retries";
import { createServiceClient } from "@/lib/supabase/service";
import { ClipperError, type ClipperProvider, type ClipperSource } from "./provider";
import type { ClipJobRow } from "./server";

export type ClipCostJob = Pick<ClipJobRow, "id" | "user_id" | "workspace_id" | "source_minutes" | "options" | "credits_reserved">;
type Owner = { ownerId?: string | null; workspaceId?: string | null };
type Accepted = { id: string; clipModel: string | null; settled: boolean };
type Scope = { job: ClipCostJob | null; accepted: Accepted[]; svc: unknown; owner: Owner };

const scopes = new AsyncLocalStorage<Scope>();
const PRICE = { usdPerMinute: CLIP_SOURCE_USD_PER_MINUTE, factor: CLIP_MODEL_FACTOR };

function accepted(providerJobId: string, clipModel: string | null, settled: boolean): void {
  const scope = scopes.getStore();
  if (!scope) {
    if (!settled) recordCostLater(vizardUnknownEntry(providerJobId, clipModel));
    return;
  }
  scope.accepted.push({ id: providerJobId, clipModel, settled });
  if (scope.job && !settled) recordCostLater(vizardEntry(scope.job, providerJobId, PRICE), scope.svc);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Svc = any;

/**
 * The job the create route has just saved for this submission: the owner's queued Vizard job whose source is
 * this one (a link's address; an upload's storage path, which the signed address contains). Null when not one.
 */
export async function findQueuedJob(owner: Owner, source: ClipperSource, svc: Svc | null = null): Promise<ClipCostJob | null> {
  if (!owner.ownerId) return null;
  try {
    const client = svc ?? createServiceClient();
    if (!client) return null;
    const { data } = await client.from("clip_jobs")
      .select("id, user_id, workspace_id, source_minutes, options, credits_reserved, source_url, source_path")
      .eq("user_id", owner.ownerId).eq("status", "queued").eq("provider", "vizard")
      .order("created_at", { ascending: false }).limit(5);
    const rows = (data ?? []) as (ClipCostJob & { source_url: string | null; source_path: string | null })[];
    const hit = rows.filter((r) => (r.source_url && r.source_url === source.url) || (r.source_path && source.url.includes(r.source_path)));
    return hit.length === 1 ? hit[0] : null;
  } catch {
    return null;
  }
}

/** The provider, with every submission reserved before Vizard is asked and every accepted one settled or recorded. */
export function withCostRecording(p: ClipperProvider): ClipperProvider {
  return {
    name: p.name,
    getJobStatus: (id) => p.getJobStatus(id),
    getClips: (id) => p.getClips(id),
    async submitJob(source, options) {
      const scope = scopes.getStore();
      const clipModel = options?.clipModel ?? null;
      const job = scope?.job ?? (scope && guardMode() !== "off" ? await findQueuedJob(scope.owner, source, scope.svc) : null);
      let ticket: Ticket | null = null;
      try {
        const e = job ? vizardEntry(job, "pending", PRICE) : null;
        ticket = await reserveFor({
          provider: "vizard", feature: "clipper", model: clipModel === "clip_v2" ? "clip_v2" : "clip_v1", source: "user",
          ownerId: job?.user_id ?? scope?.owner.ownerId ?? null, workspaceId: job?.workspace_id ?? scope?.owner.workspaceId ?? null,
          estimateMicros: e?.micros ?? null, estimateBasis: "socia_placeholder", creditsPaid: true, credits: job?.credits_reserved ?? null,
          key: job ? `vizard:clip_job:${job.id}` : null, attempts: job ? RETRY_POLICY.vizard_submit.attempts : undefined,
          units: e?.units, ref: job ? { kind: "clip_job", id: job.id } : null,
        });
      } catch (e) {
        if (isCostRefused(e)) {
          // Enforce only. A duplicate: another submission of this job is open or done, so this one waits (queued).
          if (e.reason === "duplicate" || e.reason === "key_conflict" || e.reason === "retries_exhausted") throw new ClipperError("This job is already being submitted.", "duplicate", true);
          throw new ClipperError("The clipper can't start this job right now.", "cost_refused", false);
        }
        ticket = null;
      }
      let out: { providerJobId: string };
      try {
        out = await p.submitJob(source, options);
      } catch (e) {
        const err = e as ClipperError;
        const rule = err?.retryable || classifyFailure(e) === "release" ? "release" : "uncertain";
        later(() => (rule === "release" ? releaseTicket(ticket) : uncertainTicket(ticket)));
        throw e;
      }
      try {
        const settled = Boolean(ticket?.id && job);
        if (settled) later(() => settleTicket(ticket, vizardEntry(job!, out.providerJobId, PRICE).micros, { clip_minutes: Math.max(1, Math.ceil(job!.source_minutes)), estimated: true, price_basis: "socia_placeholder" }));
        else if (ticket?.id) later(() => settleTicket(ticket, null, { price_basis: "unknown" }));
        accepted(out.providerJobId, clipModel, Boolean(ticket?.id));
      } catch (e) {
        console.error("[clipper] cost not recorded:", (e as Error)?.message ?? e);
      }
      return out;
    },
  };
}

/**
 * Run Clipper work that may submit to Vizard, for `job` (null when the job doesn't exist yet). Returns
 * what `fn` returned and the Vizard projects accepted meanwhile that still need recording with the job (those
 * the guard settled are left out). If `fn` throws after a project was accepted, that project is recorded before
 * the error goes on: for `owner` (the create route passes the signed-in owner), with its cost unknown because the
 * job's minutes never came back.
 */
export async function clipCostScope<T>(
  job: ClipCostJob | null, fn: () => Promise<T>, svc: unknown = null,
  owner: Owner = {},
): Promise<{ value: T; accepted: string[] }> {
  const scope: Scope = { job, accepted: [], svc, owner: job ? { ownerId: job.user_id, workspaceId: job.workspace_id } : owner };
  try {
    const value = await scopes.run(scope, fn);
    return { value, accepted: scope.accepted.filter((a) => !a.settled).map((a) => a.id) };
  } catch (e) {
    if (!job) for (const a of scope.accepted) if (!a.settled) recordCostLater(vizardUnknownEntry(a.id, a.clipModel, owner), svc);
    throw e;
  }
}

/** Record projects accepted for a job that didn't exist when they were submitted (the create route). */
export function recordAccepted(job: ClipCostJob, providerJobIds: string[], svc: unknown = null): void {
  for (const id of providerJobIds) recordCostLater(vizardEntry(job, id, PRICE), svc);
}
