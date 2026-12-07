// What the Clipper's Vizard jobs cost SOCIA, in the cost ledger (lib/costLedger).
// Vizard bills the source's minutes once it accepts a video, so a job is
// recorded the moment it comes back from a submit with Vizard's project id.
// Kept beside lib/clipper/server.ts rather than inside it, because that file is
// held byte for byte (lib/studioClips/keyWordIdentity.test.ts); every caller
// that can submit a job (the create route and the poller) calls this with the
// job before and after. Ledger only: it does not count toward ai_spend.
// Never throws. Server only.
import { CLIP_MODEL_FACTOR, CLIP_SOURCE_USD_PER_MINUTE } from "@/lib/credits/config";
import { vizardEntry } from "@/lib/costLedger/core";
import { recordCost } from "@/lib/costLedger/store";
import type { ClipJobRow } from "./server";

/** True when this call is what handed the job to Vizard: it has a Vizard project id now and had none before. Pure. */
export const justSubmitted = (before: Pick<ClipJobRow, "provider_job_id"> | null, after: Pick<ClipJobRow, "provider" | "provider_job_id">): boolean =>
  after.provider === "vizard" && Boolean(after.provider_job_id) && !before?.provider_job_id;

/** Record a job Vizard just accepted (once per Vizard project, however often this is called). */
export async function recordClipSubmission(before: ClipJobRow | null, after: ClipJobRow, svc: unknown = null): Promise<void> {
  try {
    if (!justSubmitted(before, after)) return;
    await recordCost(vizardEntry(after, after.provider_job_id!, { usdPerMinute: CLIP_SOURCE_USD_PER_MINUTE, factor: CLIP_MODEL_FACTOR }), svc);
  } catch (e) {
    console.error("[clipper] cost not recorded:", (e as Error)?.message ?? e);
  }
}
