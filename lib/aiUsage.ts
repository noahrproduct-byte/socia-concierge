import { after } from "next/server";
import { trackEvent } from "./events";
import { addSpend, claudeMicros, hasListPrice, musicMicros, transcriptionMicros, voiceMicros } from "./aiSpend";
import { addJobSpend, currentJob } from "./jobBudget";
import { callMeta } from "./ai/callMeta";
import type { TaskId } from "./ai/tasks";
import { cacheWriteSplit, usageEntry, type CostUnits } from "./costLedger/core";
import { attributeCost, recordCost } from "./costLedger/store";
import { later, takeClaim } from "./costLedger/guard";
import { reservationFor } from "./costLedger/claude";
import { nameCall } from "./studioTrace/record";

// What each AI call actually cost, from the response's own usage numbers, so
// plan allowances can be set from real data instead of estimates. One
// product_events row per call (name "ai_usage"), under the workspace owner
// whose plan pays for it. Never fails the request it describes.

export type AiFeature =
  | "ask" | "rate" | "caption" | "studio_analyze" | "studio_improve"
  | "niche_analyze" | "niche_opportunity" | "niche_formats" | "growth_strategy" | "content_guide" | "account_audit" | "niche_describe"
  | "competitor_research" | "content_plan" | "comment_reply"
  | "clip_card" | "clip_batch" | "clip_edl" | "transcribe" | "music_playlist" | "video_ideas" | "place_scan"
  | "clipper_captions" | "clipper_pick" | "clipper_frame" | "studio_ideas" | "studio_brief" | "brief_enhance" | "animated_script" | "animated_fit" | "animated_pick" | "animated_plan" | "video_style" | "animated_review"
  | "voiceover_script" | "niche_scan" | "discover_styles" | "studio_instruct" | "studio_visuals" | "brand_knowledge" | "discover_adapt" | "trend_fit" | "trend_niche" | "trend_terms" | "trend_watch" | "video_workspace_research" | "video_workspace_plan" | "plan_improve" | "plan_versions" | "autopilot_discover" | "studio_rendered_review" | "studio_make_review" | "motion_explore" | "motion_pick" | "motion_execute" | "motion_review" | "manager_note";

type Usage = {
  input_tokens?: number; output_tokens?: number;
  cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null;
  server_tool_use?: { web_search_requests?: number } | null;
};

/** What a call site adds to its row: the registry task (lib/ai/tasks.ts) and, for a streamed call, how long it took. */
export type UsageMeta = { task?: TaskId; ms?: number };

/**
 * The props stored for one response. Pure; null when the response carries no usage. Besides the tokens: the task,
 * the stop reason, `retried: true` when the shared client asked again after a max_tokens stop (the usage is then
 * both calls' sum) and the call's duration (measured by the shared client, or given by the call site).
 */
export function usageProps(feature: AiFeature, res: unknown, meta?: UsageMeta): Record<string, unknown> | null {
  const r = res as { model?: string; usage?: Usage; stop_reason?: string | null } | null;
  const u = r?.usage;
  if (!u) return null;
  const call = callMeta(res);
  const ms = meta?.ms ?? call?.ms;
  return {
    ...(meta?.task ? { task: meta.task } : {}),
    ...(r?.stop_reason ? { stop_reason: r.stop_reason } : {}),
    ...(call?.retried ? { retried: true } : {}),
    ...(typeof ms === "number" && Number.isFinite(ms) ? { duration_ms: Math.round(ms) } : {}),
    feature,
    model: r?.model ?? null,
    input_tokens: u.input_tokens ?? null,
    output_tokens: u.output_tokens ?? null,
    cache_read_input_tokens: u.cache_read_input_tokens ?? null,
    cache_creation_input_tokens: u.cache_creation_input_tokens ?? null,
    web_search_requests: u.server_tool_use?.web_search_requests ?? null,
  };
}

/**
 * `claim`: the cost guard's reservation for this call (lib/costLedger/guard.ts), when there is one. When it was
 * made, that row is given its owner, feature and this cost (the figure ai_spend gets) and no second row is
 * written; when it wasn't (the ledger's guard functions not installed, or the reservation failed), the row is
 * written as before, under the reservation's key so a reservation that commits late adds nothing. With no
 * claim at all, the row is written exactly as before the guard.
 */
function write(ownerId: string | null | undefined, props: Record<string, unknown>, micros = 0, ledgerUnits: CostUnits = {}, claim: { key: string | null; ready: Promise<string | null> } | null = null): void {
  // Inside an automatic job the cost also counts toward the jobs' daily ceiling (lib/jobBudget.ts).
  const job = currentJob();
  if (job) void addJobSpend(micros);
  // Every call also goes into the cost ledger (lib/costLedger), system work without an owner included.
  // Measurement only: the ledger stops nothing and never fails the request.
  // Building the row is inside the try too, so nothing about the ledger can stop the writes below.
  let entry: ReturnType<typeof usageEntry> | null = null;
  try {
    entry = usageEntry(ownerId, props, micros, job, hasListPrice, ledgerUnits);
    const e = entry;
    if (claim) {
      const units: CostUnits = {
        ...(typeof props.task === "string" ? { task: props.task } : {}),
        ...(typeof props.duration_ms === "number" ? { duration_ms: props.duration_ms } : {}),
        ...(props.retried === true ? { retried: true } : {}),
        ...(typeof props.purpose === "string" ? { purpose: props.purpose } : {}),
        ...(e.units?.price_basis ? { price_basis: e.units.price_basis } : {}),
        ...(e.units?.estimated ? { estimated: true } : {}),
      };
      later(async () => {
        const id = await claim.ready;
        if (id) await attributeCost(id, ownerId, e.feature, units, null, null, micros);
        else await recordCost(e, null, { reservationKey: claim.key });
      });
    } else {
      after(() => recordCost(e));
    }
  } catch {
    // Outside a request scope (jobs, tests): fire and forget, when the row could be built.
    if (entry && !claim) void recordCost(entry);
  }
  if (!ownerId) return;
  // The cost also goes into the owner's month (lib/aiSpend.ts), which every
  // later AI action checks against the plan's ceiling. The month is one running
  // total, so the dated row keeps the same figure: a trial leaves out what came
  // before it (lib/aiSpend.ts spentBeforeTrial).
  const event = { ...props, micros: Math.round(micros) };
  try {
    after(() => Promise.all([trackEvent(null, ownerId, "ai_usage", event), addSpend(ownerId, micros)]));
  } catch {
    // Outside a request scope (jobs, tests): fire and forget.
    void trackEvent(null, ownerId, "ai_usage", event);
    void addSpend(ownerId, micros);
  }
}

/** Record one Claude response's token usage for the owner who pays for it. */
export function recordAiUsage(ownerId: string | null | undefined, feature: AiFeature, res: unknown, meta?: UsageMeta): void {
  nameCall(res, meta?.task ?? feature);
  const props = usageProps(feature, res, meta);
  const r = res as { model?: string; usage?: Parameters<typeof claudeMicros>[1] } | null;
  // The ledger also keeps the cache write's 5-minute / 1-hour split (product_events props stay as they are).
  if (props) write(ownerId, props, claudeMicros(r?.model, r?.usage), cacheWriteSplit(r?.usage), reservationFor(res));
}

/** Record seconds of audio sent for transcription (billed by audio length). */
export function recordTranscription(ownerId: string | null | undefined, purpose: string, seconds: number): void {
  if (!(seconds > 0)) return;
  write(ownerId, { feature: "transcribe", purpose, provider: "assemblyai", audio_seconds: Math.round(seconds) }, transcriptionMicros(seconds), {}, takeClaim("transcribe", ownerId, seconds));
}

/** Record seconds of music generated (ElevenLabs, billed by length). */
export function recordMusic(ownerId: string | null | undefined, seconds: number): void {
  if (!(seconds > 0)) return;
  write(ownerId, { feature: "music_track", provider: "elevenlabs", audio_seconds: Math.round(seconds) }, musicMicros(seconds), {}, takeClaim("music", ownerId, seconds));
}

/** Record characters voiced for a voiceover (ElevenLabs text to speech, billed per character). */
export function recordVoice(ownerId: string | null | undefined, chars: number): void {
  if (!(chars > 0)) return;
  write(ownerId, { feature: "voiceover", provider: "elevenlabs", characters: Math.round(chars) }, voiceMicros(chars), {}, takeClaim("voice", ownerId, chars));
}
