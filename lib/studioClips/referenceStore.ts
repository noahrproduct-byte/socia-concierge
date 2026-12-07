// A reference video is broken down once (docs/finance/analysis-reuse-map.md, overlap 7). The three places that
// read one (a cut from a brief, Learn my style, an animated video like this one) used to pay for the same breakdown
// each time, and again on every use of the same Reel. Now a breakdown is kept by what the video is, with the version
// of the instructions it was made under (lib/analysisCache.ts), and read before paying:
//   - a public Instagram Reel (from Discover, or a pasted link), by its short code: one breakdown for every brand
//     and customer, since it describes only what the Reel shows;
//   - a file the customer dropped, by owner and content fingerprint: theirs only.
// A kept breakdown is made without the account's details in the prompt, so it holds nothing about a brand; what a
// brand does with it (the brief, the style, the animated script) is still made per brand from it. A video with
// neither identity is broken down as before, with the account's details, and nothing is kept.
// Server only.

import { createHash } from "node:crypto";
import { createServiceClient } from "@/lib/supabase/service";
import { noteReused, privateKey, pruneAnalysisCache, publicKey, readAnalysisCache, writeAnalysisCache } from "@/lib/analysisCache";
import { breakDownReference, REFERENCE_SYSTEM, type AccountContext } from "./analysis";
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

/** The key a reference's breakdown is kept under: by short code for a public Reel, else by owner and fingerprint; null when it has neither. */
export function breakdownKey(ref: ReferenceInput, ownerId: string | null | undefined): string | null {
  return publicKey(BREAKDOWN_PREFIX, BREAKDOWN_VERSION, ref.code) ?? privateKey(BREAKDOWN_PREFIX, BREAKDOWN_VERSION, ownerId, ref.fingerprint);
}

/** Test seams: the service client, and the paid call. */
export const referenceStore = { svc: () => createServiceClient(), breakDown: breakDownReference };

/** The account with nothing about it but who pays: what a kept breakdown is made with. */
const payerOnly = (acct: AccountContext): AccountContext => ({ niche: null, location: null, goals: null, brand: null, ownerId: acct.ownerId });

/**
 * The reference's breakdown: the kept one when this video was broken down before under this version, else a new
 * one (paid), kept when it is one (cleanBreakdown reads it) so a failed or unreadable answer is never kept.
 * `reused` says which. Throws as breakDownReference does.
 */
export async function breakDownOnce(ref: ReferenceInput, acct: AccountContext, now: Date = new Date()): Promise<{ raw: unknown; model: string; reused: boolean }> {
  const ownerId = acct.ownerId ?? null;
  const key = breakdownKey(ref, ownerId);
  if (!key) return { ...(await referenceStore.breakDown(ref, acct)), reused: false };
  const svc = referenceStore.svc();
  const kept = (await readAnalysisCache<Kept>(svc, [key], BREAKDOWN_MAX_AGE_MS, now)).get(key);
  if (kept && kept.raw != null && sameVideo(kept.sig, sigOf(ref)) && cleanBreakdown(kept.raw, ref.durationSec)) {
    noteReused(ownerId, "clip_edl", { task: "reference_breakdown", shared: key.includes(":ig:") });
    return { raw: kept.raw, model: kept.model, reused: true };
  }
  const made = await referenceStore.breakDown(ref, payerOnly(acct));
  if (cleanBreakdown(made.raw, ref.durationSec)) {
    await writeAnalysisCache(svc, [{ key, data: { raw: made.raw, model: made.model, sig: sigOf(ref) } satisfies Kept }], now);
    void pruneAnalysisCache(svc, BREAKDOWN_PREFIX, BREAKDOWN_MAX_AGE_MS, now);
  }
  return { ...made, reused: false };
}
