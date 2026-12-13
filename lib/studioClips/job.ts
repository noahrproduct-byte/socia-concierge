// "Understand this footage": the job behind Build from Clips. Transcribes
// what has speech, builds a card per clip (cached by fingerprint across
// projects), reasons over the batch, validates the Content Yield, and writes
// honest progress the page polls. Runs inside the request's after() budget.
import type { SupabaseClient } from "@supabase/supabase-js";
import { getTranscriptionProvider, type TranscriptionJob, type TranscriptionProvider } from "@/lib/transcribe";
import { recordTranscription } from "@/lib/aiUsage";
import { aiFailureKind, AI_UNAVAILABLE_COPY } from "@/lib/aiStatus";
import { clipOwnsPath, signUrls } from "./storage";
import { clipCard, batchGroups, AnalysisError, type AccountContext } from "./analysis";
import { validateYield, type ClipForYield } from "./yield";
import { clipRows, frameUrls, toClipInputs, updateProject, type ClipRow } from "./server";
import type { UnderstandProgress, UnderstandStage, YieldResult } from "./types";
import { withoutHeldTranscripts } from "./transcriptReuse";
import { UNDERSTAND_HEARTBEAT_MS } from "./understandStale";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = SupabaseClient<any, any, any>;

const CARD_CONCURRENCY = 4;
/**
 * The card instructions are cached (lib/ai/cache.ts) only when this many cards or more are made in one run. The
 * first CARD_CONCURRENCY start together and each writes the cache (1.25x the instructions' input price); every
 * later card reads it (0.1x). With 4 starting together that is cheaper than no cache from the 6th card on.
 */
export const CARD_CACHE_FROM = CARD_CONCURRENCY + 2;
const STT_POLL_MS = 2500;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type UnderstandResult = { ok: true; yield: YieldResult } | { ok: false; error: string };

/**
 * `format`: the decision step is on for this account (lib/editingKnowledge/cut.ts decisionStepFor, read by the route),
 * so each new card also says which content format its clip is (analysis.ts clipCard). Absent: the cards are asked as before.
 */
export async function runUnderstand(client: Supa, args: { projectId: string; ownerId: string; acct: AccountContext; deadlineAt: number; format?: boolean }): Promise<UnderstandResult> {
  const { projectId, ownerId, acct, deadlineAt } = args;
  const startedAt = new Date().toISOString();
  let progress: UnderstandProgress = { stage: "understanding", done: 0, total: 0, startedAt, updatedAt: startedAt };
  const setProgress = async (patch: Partial<UnderstandProgress>) => {
    progress = { ...progress, ...patch, updatedAt: new Date().toISOString() };
    await updateProject(client, projectId, { status: "understanding", progress }).catch(() => null);
  };
  // While the run is alive it says so at least every UNDERSTAND_HEARTBEAT_MS, also through one long model call, so
  // only a run whose function died looks stopped (understandStale.ts). Stopped before the last write, so a late
  // heartbeat can never put the status back to "understanding".
  let beatWrite: Promise<unknown> = Promise.resolve();
  const beat = setInterval(() => { beatWrite = beatWrite.then(() => setProgress({})); }, UNDERSTAND_HEARTBEAT_MS);
  const stopBeat = async () => { clearInterval(beat); await beatWrite; };
  const fail = async (error: string): Promise<UnderstandResult> => {
    await stopBeat();
    await updateProject(client, projectId, { status: "failed", progress: null, error }).catch(() => null);
    return { ok: false, error };
  };

  try {
    const rows = (await clipRows(client, projectId, ownerId)).filter((r) => r.status === "uploaded" || r.status === "ready");
    if (!rows.length) return fail("No uploaded clips to understand.");
    await setProgress({ total: rows.length, done: rows.filter((r) => r.card).length });

    // 1) Transcription for clips with audio and no transcript yet.
    const provider = getTranscriptionProvider();
    const needStt = rows.filter((r) => !r.transcript && r.audio_path && r.facts?.audio?.hasAudio !== false && r.facts?.audio?.level !== "silent");
    if (!provider) {
      if (needStt.length) await setProgress({ noTranscription: true });
    } else if (needStt.length) {
      await transcribeClips(client, provider, needStt, Math.min(deadlineAt - 110_000, Date.now() + 150_000), (n, stage) => setProgress({ transcribing: n, stage }));
    }

    // 2) One card per clip that lacks one (reused clips already have theirs).
    await setProgress({ stage: "understanding", transcribing: 0 });
    const fresh = await clipRows(client, projectId, ownerId);
    const todo = fresh.filter((r) => !r.card && (r.status === "uploaded" || r.status === "ready"));
    const urls = await frameUrls(client, todo);
    const inputs = toClipInputs(todo, urls);
    let failures = 0;
    const cache = inputs.length >= CARD_CACHE_FROM;
    await pool(inputs, CARD_CONCURRENCY, async (input) => {
      if (Date.now() > deadlineAt - 45_000) { failures++; return; }
      try {
        const card = await clipCard(input, acct, args.format ? { cache, format: true } : { cache });
        await client.from("studio_clips").update({ card, status: "ready", error: null, updated_at: new Date().toISOString() }).eq("id", input.id);
      } catch (e) {
        failures++;
        const msg = e instanceof AnalysisError ? e.message : (e as Error)?.message ?? "analysis failed";
        console.error(`[studio] card failed for clip ${input.id}:`, msg);
        await client.from("studio_clips").update({ error: msg.slice(0, 300), updated_at: new Date().toISOString() }).eq("id", input.id).then(() => null, () => null);
      }
      progress.done++;
      await setProgress({});
    });

    // 3) The batch, then arithmetic over the proposals.
    const ready = (await clipRows(client, projectId, ownerId)).filter((r) => r.card);
    if (!ready.length) return fail(failures ? "SOCIA couldn't understand any of these clips. Try again, or re-export the files as H.264 MP4." : "No clip could be understood.");
    await setProgress({ stage: "grouping" });
    const batchUrls = await frameUrls(client, ready);
    const batch = await batchGroups(toClipInputs(ready, batchUrls), acct);

    await setProgress({ stage: "building" });
    const forYield: ClipForYield[] = ready.map((r) => ({ id: r.id, position: r.position, durationSec: r.duration_s ?? 0, card: r.card }));
    const validated = validateYield(batch.groups, forYield);
    const result: YieldResult = { ...validated, summary: batch.summary, model: batch.model };
    await stopBeat();
    await updateProject(client, projectId, {
      status: "ready", progress: null, error: null, yield: result,
      batch: { summary: batch.summary, unusable: batch.unusable, model: batch.model, cardFailures: failures, transcriptionAvailable: Boolean(provider) },
    });
    return { ok: true, yield: result };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[studio] understand failed:", msg);
    // The same words the rest of SOCIA uses for an AI outage (lib/aiStatus.ts);
    // the page adds that nothing was counted against the plan.
    const kind = aiFailureKind(e);
    return fail(kind === "failed" ? "Understanding failed. Try again in a moment." : AI_UNAVAILABLE_COPY[kind]);
  } finally {
    clearInterval(beat);
  }
}

/**
 * Seconds of audio the transcription service reported beyond the clip length
 * already counted at submit (the length the browser measured). Pure.
 */
export function transcriptionOverrun(countedSec: number | null | undefined, heardMs: number | null | undefined): number {
  if (typeof heardMs !== "number" || !(heardMs > 0)) return 0;
  return Math.max(0, heardMs / 1000 - Math.max(0, countedSec ?? 0));
}

/**
 * Submit every clip's audio, poll together, store transcripts as they land. A clip whose file the owner already has
 * a transcript of (another copy of it, lib/studioClips/transcriptReuse.ts) takes that one and is not sent.
 */
export async function transcribeClips(client: Supa, provider: TranscriptionProvider, all: ClipRow[], deadlineAt: number, onProgress: (pending: number, stage: UnderstandStage) => Promise<void>): Promise<void> {
  const rows = await withoutHeldTranscripts(client, all);
  const urls = await signUrls(client, rows.map((r) => r.audio_path!).filter((p, i) => clipOwnsPath(rows[i], p)));
  const jobs = new Map<string, TranscriptionJob>();
  for (const r of rows) {
    const url = urls[r.audio_path!];
    if (!url) continue;
    try {
      jobs.set(r.id, await provider.submit(url, { ownerId: r.user_id, costSeconds: r.duration_s, costNoWait: true }));
      // Billed by audio length: counted toward the owner's monthly AI ceiling.
      recordTranscription(r.user_id, "studio_clip", r.duration_s ?? 0);
    }
    catch (e) { console.error(`[studio] transcription submit failed for ${r.id}:`, (e as Error)?.message ?? e); }
  }
  await onProgress(jobs.size, "transcribing");
  while (jobs.size && Date.now() < deadlineAt) {
    await sleep(STT_POLL_MS);
    for (const [clipId, job] of Array.from(jobs)) {
      try {
        const r = await provider.poll(job);
        if (r.status === "done") {
          // The service bills the audio it heard: anything past the clip's own length is counted too.
          const row = rows.find((x) => x.id === clipId);
          if (row) recordTranscription(row.user_id, "studio_clip", transcriptionOverrun(row.duration_s, r.transcript.durationMs));
          await client.from("studio_clips").update({ transcript: r.transcript, updated_at: new Date().toISOString() }).eq("id", clipId);
          jobs.delete(clipId);
        } else if (r.status === "error") {
          console.error(`[studio] transcription failed for ${clipId}:`, r.error);
          jobs.delete(clipId);
        }
      } catch (e) {
        console.error(`[studio] transcription poll failed for ${clipId}:`, (e as Error)?.message ?? e);
        jobs.delete(clipId);
      }
    }
    await onProgress(jobs.size, "transcribing");
  }
  if (jobs.size) console.error(`[studio] ${jobs.size} transcription(s) did not finish before the deadline; continuing without them`);
}

async function pool<T>(items: T[], size: number, run: (item: T) => Promise<void>): Promise<void> {
  let i = 0;
  const workers = Array.from({ length: Math.min(size, items.length) }, async () => {
    while (i < items.length) { const item = items[i++]; await run(item); }
  });
  await Promise.all(workers);
}
