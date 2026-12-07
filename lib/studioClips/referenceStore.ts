// A reference video is broken down once per brand (docs/finance/analysis-reuse-map.md, overlap 7). The three places
// that read one (a cut from a brief, Learn my style, an animated video like this one) used to pay for the same
// breakdown each time the same brand used the same reference. Now a breakdown is kept (lib/analysisCache.ts) by:
//   - the version of the instructions and the answer's shape;
//   - the owner and the brand (workspace) the request is acting for, from its signed-in context;
//   - a hash of the account details the prompt carries, so a changed brand profile pays again;
//   - what the video is: the Reel's short code (from Discover or a pasted link) or the file's fingerprint.
// The prompt is exactly what it was (breakDownReference, with the account's details). Nothing is shared between
// customers or brands: the frames come from the browser, so a breakdown is only ever read back for the brand that
// sent them. A video with neither a code nor a fingerprint is broken down as before and nothing is kept.
// Server only.

import { createHash } from "node:crypto";
import { createServiceClient } from "@/lib/supabase/service";
import { noteReused, ownerKey, pruneAnalysisCache, readAnalysisCache, subjectOf, writeAnalysisCache } from "@/lib/analysisCache";
import { accountText, breakDownReference, REFERENCE_SYSTEM, type AccountContext } from "./analysis";
import { BREAKDOWN_SCHEMA, cleanBreakdown, type ReferenceInput } from "./reference";

export const BREAKDOWN_PREFIX = "ref-breakdown";
/** Moves with the instructions and the answer's shape: a change breaks every reference down again. */
export const BREAKDOWN_VERSION = `v1-${createHash("sha256").update(REFERENCE_SYSTEM).update(JSON.stringify(BREAKDOWN_SCHEMA)).digest("hex").slice(0, 10)}`;
/** As long as the editor keeps what it read of a Reel in the browser (lib/studioClips/referenceSource.ts, 30 days). */
export const BREAKDOWN_MAX_AGE_MS = 30 * 86_400_000;

/** What is kept: the model's answer as it came, and what it was made from, to tell a different video under the same name. */
type Kept = { raw: unknown; model: string; sig: Sig };
type Sig = { durationSec: number; width: number | null; height: number | null };
const sigOf = (ref: ReferenceInput): Sig => ({ durationSec: ref.durationSec, width: ref.width, height: ref.height });
/** The same video: the same length (to half a second, as browsers measure it a little differently) and frame size. Pure. */
export function sameVideo(a: Sig | null | undefined, b: Sig): boolean {
  if (!a || typeof a.durationSec !== "number") return false;
  return Math.abs(a.durationSec - b.durationSec) <= 0.5 && (a.width ?? null) === (b.width ?? null) && (a.height ?? null) === (b.height ?? null);
}

/** The account details the prompt carries, as a short hash: a changed brand profile is a new key. Pure. */
export const accountHash = (acct: AccountContext): string => createHash("sha256").update(accountText(acct)).digest("hex").slice(0, 12);

/**
 * The key a reference's breakdown is kept under, or null when it has no valid code or fingerprint (or the owner is
 * not known). `ownerId` and `workspaceId` come from the request's signed-in context, never from what it sent.
 */
export function breakdownKey(ref: ReferenceInput, acct: AccountContext, workspaceId: string | null | undefined): string | null {
  return ownerKey(BREAKDOWN_PREFIX, BREAKDOWN_VERSION, acct.ownerId, [workspaceId || "default", accountHash(acct)], subjectOf(ref));
}

/** Test seams: the service client, and the paid call. */
export const referenceStore = { svc: () => createServiceClient(), breakDown: breakDownReference };

/**
 * The reference's breakdown: the kept one when this brand had the same video broken down before under this version
 * and these account details, else a new one (paid, the same call as before), kept when it is one (cleanBreakdown
 * reads it) so a failed or unreadable answer is never kept. `reused` says which. Throws as breakDownReference does.
 */
export async function breakDownOnce(ref: ReferenceInput, acct: AccountContext, opts: { workspaceId: string | null }, now: Date = new Date()): Promise<{ raw: unknown; model: string; reused: boolean }> {
  const key = breakdownKey(ref, acct, opts.workspaceId);
  if (!key) return { ...(await referenceStore.breakDown(ref, acct)), reused: false };
  const svc = referenceStore.svc();
  const kept = (await readAnalysisCache<Kept>(svc, [key], BREAKDOWN_MAX_AGE_MS, now)).get(key);
  if (kept && kept.raw != null && sameVideo(kept.sig, sigOf(ref)) && cleanBreakdown(kept.raw, ref.durationSec)) {
    noteReused(acct.ownerId, "clip_edl", { task: "reference_breakdown" });
    return { raw: kept.raw, model: kept.model, reused: true };
  }
  const made = await referenceStore.breakDown(ref, acct);
  if (cleanBreakdown(made.raw, ref.durationSec)) {
    await writeAnalysisCache(svc, [{ key, data: { raw: made.raw, model: made.model, sig: sigOf(ref) } satisfies Kept }], now);
    void pruneAnalysisCache(svc, BREAKDOWN_PREFIX, BREAKDOWN_MAX_AGE_MS, now);
  }
  return { ...made, reused: false };
}
