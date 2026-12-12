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
//      (busy, or a 4xx) is released, anything else is uncertain. Without the job (below) the reservation is a
//      placeholder: released by its key after Vizard answers, and the project recorded with its job instead; a
//      submit that failed after sending (Vizard may have accepted it) is kept as an uncertain row of its own.
//   3. when nothing was reserved (the guard off, the ledger not installed or unreadable), records
//      `vizard:<projectId>` as before, so no accepted project is lost.
//
// The provider's submitJob is only given the source and the options, not the job (lib/clipper/server.ts calls
// it, and that file is held byte for byte by lib/studioClips/keyWordIdentity.test.ts, so it can't pass more).
// The job comes from a scope its callers open around createClipJob / pollClipJob:
//   - the poller (lib/aiStudio/runner.ts) knows the job;
//   - the create route doesn't have it yet (createClipJob makes it), so the wrapper finds the job just saved:
//     this owner's queued Vizard job for this source (findQueuedJob, within the guard's budget); without it the
//     reservation is a placeholder with its own key, at the price bound from the route's minutes (cost context),
//     and the project is recorded with the job afterwards (recordAccepted);
//   - a submit outside any scope is still recorded, with owner and cost unknown (stored as unknown, never 0).
// Ledger only: none of this counts toward ai_spend. Never throws on the ledger's account. Server only.
import { AsyncLocalStorage } from "node:async_hooks";
import { CLIP_MODEL_FACTOR, CLIP_SOURCE_USD_PER_MINUTE } from "@/lib/credits/config";
import { vizardEntry, vizardUnknownEntry } from "@/lib/costLedger/core";
import { recordCostLater, releaseByKey, reserveCooling } from "@/lib/costLedger/store";
import { RESERVE_BUDGET_MS, classifyFailure, costContext, guardMode, isCostRefused, later, releaseTicket, reserveFor, reserveKey, settleTicket, uncertainTicket, type Ticket } from "@/lib/costLedger/guard";
import { randomUUID } from "node:crypto";
import { RETRY_POLICY } from "@/lib/costLedger/retries";
import { createServiceClient } from "@/lib/supabase/service";
import { ClipperError, type ClipperProvider, type ClipperSource } from "./provider";
import type { ClipJobRow } from "./server";

export type ClipCostJob = Pick<ClipJobRow, "id" | "user_id" | "workspace_id" | "source_minutes" | "options" | "credits_reserved">;
type Owner = { ownerId?: string | null; workspaceId?: string | null };
type Accepted = { id: string; clipModel: string | null; settled: boolean };
type Scope = { job: ClipCostJob | null; accepted: Accepted[]; svc: unknown; owner: Owner };

const scopes = new AsyncLocalStorage<Scope>();
const PRICE: { usdPerMinute: number; factor: Record<string, number> } = { usdPerMinute: CLIP_SOURCE_USD_PER_MINUTE, factor: CLIP_MODEL_FACTOR };
/** Whether reservations are being skipped (the cool-down after a timeout); false when that can't be read. */
const cooling = (): boolean => { try { return reserveCooling(); } catch { return false; } };

/** The most of the guard's pre-call budget the job lookup may take. */
export const LOOKUP_MS = 500;

/** `p`, or `fallback` after `ms` (or when it fails). */
function within<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([p.catch(() => fallback), new Promise<T>((r) => { timer = setTimeout(() => r(fallback), ms); })]).finally(() => { if (timer) clearTimeout(timer); });
}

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
      const model = clipModel === "clip_v2" ? "clip_v2" : "clip_v1";
      // The job the create route just saved, looked up inside the guard's one pre-call budget (at most
      // LOOKUP_MS of it); not looked up at all with the guard off.
      const began = Date.now();
      // (Not during the cool-down after a reservation timed out: the database is slow and nothing will be reserved.)
      const job = scope?.job ?? (scope && guardMode() !== "off" && !cooling() ? await within(findQueuedJob(scope.owner, source, scope.svc), LOOKUP_MS, null) : null);
      // Without the job, the price bound comes from what the route knows: the source's minutes (cost context).
      const knownSeconds = costContext()?.mediaSeconds;
      const bound = !job && typeof knownSeconds === "number" && knownSeconds > 0
        ? Math.round(Math.max(1, Math.ceil(knownSeconds / 60)) * PRICE.usdPerMinute * (PRICE.factor[model] ?? 1) * 1_000_000)
        : null;
      // A placeholder (no job yet) has its own key from the start, so it can be released by key after Vizard
      // answers even when its reservation call timed out here and committed later; the sweep releases any left.
      const placeholderKey = job ? null : `vizard:placeholder:${randomUUID()}`;
      let ticket: Ticket | null = null;
      const e = job ? vizardEntry(job, "pending", PRICE) : null;
      // What an uncertain row for this request reserves, when there is no job (see the submit's failure below).
      const uncertainSpec = {
        provider: "vizard" as const, feature: "clipper", model, source: "user" as const,
        ownerId: scope?.owner.ownerId ?? null, workspaceId: scope?.owner.workspaceId ?? null,
        estimateMicros: bound, estimateBasis: "route_minutes", creditsPaid: true,
      };
      try {
        ticket = await reserveFor({
          provider: "vizard", feature: "clipper", model, source: "user",
          ownerId: job?.user_id ?? scope?.owner.ownerId ?? null, workspaceId: job?.workspace_id ?? scope?.owner.workspaceId ?? null,
          estimateMicros: e?.micros ?? bound, estimateBasis: e ? "socia_placeholder" : "route_minutes", creditsPaid: true, credits: job?.credits_reserved ?? null,
          key: job ? `vizard:clip_job:${job.id}` : placeholderKey, attempts: job ? RETRY_POLICY.vizard_submit.attempts : undefined,
          note: job ? null : "placeholder",
          units: e?.units, ref: job ? { kind: "clip_job", id: job.id } : null,
          budgetMs: RESERVE_BUDGET_MS - (Date.now() - began),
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
        if (placeholderKey) {
          later(async () => {
            await releaseByKey(reserveKey(placeholderKey), { price_basis: "placeholder" });
            // Failed after sending: Vizard may have accepted it, and no record will follow. Kept as an uncertain row
            // under a key of its own for this request, as a timed-out submit with a known job is.
            if (rule === "uncertain" && guardMode() !== "off") {
              const t = await reserveFor({ ...uncertainSpec, key: `vizard:request:${randomUUID()}`, note: null }).catch(() => null);
              if (t) await uncertainTicket(t, { price_basis: "submit_failed_after_sending" });
            }
          });
        } else later(() => (rule === "release" ? releaseTicket(ticket) : uncertainTicket(ticket)));
        throw e;
      }
      try {
        // Only a reservation made knowing the job holds the exact cost. One made without it is a placeholder:
        // released, and the project is recorded with its job as before (recordAccepted, or the unknown row).
        const settled = Boolean(ticket?.id && job);
        if (settled) later(() => settleTicket(ticket, vizardEntry(job!, out.providerJobId, PRICE).micros, { clip_minutes: Math.max(1, Math.ceil(job!.source_minutes)), estimated: true, price_basis: "socia_placeholder" }));
        else if (placeholderKey) later(() => releaseByKey(reserveKey(placeholderKey), { price_basis: "recorded_separately" }));
        else later(() => releaseTicket(ticket, { price_basis: "recorded_separately" }));
        accepted(out.providerJobId, clipModel, settled);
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
