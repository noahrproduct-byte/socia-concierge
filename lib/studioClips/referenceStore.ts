// A reference video is broken down once per brand (docs/finance/analysis-reuse-map.md, overlap 7). The three places
// that read one (a cut from a brief, Learn my style, an animated video like this one) used to pay for the same
// breakdown each time the same brand used the same reference. Now a breakdown is kept (lib/analysisCache.ts) by:
//   - the version: the instructions, the answer's shape, and the model, effort and output limit the task registry
//     resolves to now;
//   - the owner and the brand (workspace) the request is acting for, from its signed-in context;
//   - a hash of everything the message to the model is made from except the frames' pixels (the account's details,
//     length, frame size, the cuts or that none were measured, the sound, the words said or that none were, the
//     frames' times and how many), so a kept breakdown answers only a request a fresh call would have been sent the
//     same message for;
//   - what the video is: the Reel's short code (from Discover or a pasted link) or the file's fingerprint.
// The prompt is exactly what it was (breakDownReference). Nothing is shared between customers or brands: the frames
// come from the browser, so a breakdown is only ever read back for the brand that sent them. A video with neither a
// code nor a fingerprint is broken down as before and nothing is kept.
// Server only.

import { createHash } from "node:crypto";
import { createServiceClient } from "@/lib/supabase/service";
import { modelFor, effortFor } from "@/lib/anthropic";
import { TASKS } from "@/lib/ai/tasks";
import { ANALYSIS_CACHE_MAX_AGE_MS, noteReused, ownerKey, readAnalysisCache, subjectOf, writeAnalysisCache } from "@/lib/analysisCache";
import { breakDownReference, referenceText, REFERENCE_SYSTEM, type AccountContext } from "./analysis";
import { BREAKDOWN_SCHEMA, cleanBreakdown, type ReferenceInput } from "./reference";

export const BREAKDOWN_PREFIX = "ref-breakdown";

const sha = (...parts: string[]) => { const h = createHash("sha256"); for (const p of parts) h.update(p).update("\u0000"); return h.digest("hex"); };

/** The version a breakdown is kept under: a change to the instructions, the shape or the registry's model, effort or limit breaks every reference down again. */
export function breakdownVersion(): string {
  // The task by name in a variable: this resolves the registry, it makes no call (lib/ai/tasks.wiring.test.ts).
  const task = "reference_breakdown" as const;
  const model = modelFor(task);
  const call = JSON.stringify({ model, effort: effortFor(model, TASKS[task].effort), maxTokens: TASKS[task].maxTokens });
  return `v1-${sha(REFERENCE_SYSTEM, JSON.stringify(BREAKDOWN_SCHEMA), call).slice(0, 10)}`;
}

/**
 * Everything the model would be sent for this reference except the frames' pixels: the message itself, and what it
 * is made from (so a part the message shortens, such as a long transcript, still tells two requests apart). Pure.
 */
export function inputsHash(ref: ReferenceInput, acct: AccountContext): string {
  const made = { durationSec: ref.durationSec, width: ref.width, height: ref.height, cuts: ref.cuts, words: ref.words, audio: ref.audio, music: ref.music ?? null, frames: ref.frames.map((f) => [f.t, f.why ?? []]), count: ref.frames.length };
  return sha(referenceText(ref, acct), JSON.stringify(made)).slice(0, 16);
}

/**
 * The key a reference's breakdown is kept under, or null when it has no valid code or fingerprint (or the owner is
 * not known). `acct.ownerId` and `workspaceId` come from the request's signed-in context, never from what it sent.
 */
export function breakdownKey(ref: ReferenceInput, acct: AccountContext, workspaceId: string | null | undefined): string | null {
  return ownerKey(BREAKDOWN_PREFIX, breakdownVersion(), acct.ownerId, [workspaceId || "default", inputsHash(ref, acct)], subjectOf(ref));
}

/** Test seams: the service client, and the paid call. */
export const referenceStore = { svc: () => createServiceClient(), breakDown: breakDownReference };

type Kept = { raw: unknown; model: string };

/**
 * The reference's breakdown: the kept one when this brand sent exactly the same request before under this version,
 * else a new one (paid, the same call as before), kept when it is one (cleanBreakdown reads it) so a failed or
 * unreadable answer is never kept. `reused` says which. Throws as breakDownReference does.
 */
export async function breakDownOnce(ref: ReferenceInput, acct: AccountContext, opts: { workspaceId: string | null }, now: Date = new Date()): Promise<{ raw: unknown; model: string; reused: boolean }> {
  const key = breakdownKey(ref, acct, opts.workspaceId);
  if (!key) return { ...(await referenceStore.breakDown(ref, acct)), reused: false };
  const svc = referenceStore.svc();
  const kept = (await readAnalysisCache<Kept>(svc, [key], ANALYSIS_CACHE_MAX_AGE_MS, now)).get(key);
  if (kept && kept.raw != null && typeof kept.model === "string" && cleanBreakdown(kept.raw, ref.durationSec)) {
    noteReused(acct.ownerId, "clip_edl", { task: "reference_breakdown" });
    return { raw: kept.raw, model: kept.model, reused: true };
  }
  const made = await referenceStore.breakDown(ref, acct);
  if (cleanBreakdown(made.raw, ref.durationSec)) {
    await writeAnalysisCache(svc, [{ key, data: { raw: made.raw, model: made.model } satisfies Kept }], now);
  }
  return { ...made, reused: false };
}
