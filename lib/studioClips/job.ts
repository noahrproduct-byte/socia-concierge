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
import type { Transcript, UnderstandProgress, UnderstandStage, YieldResult } from "./types";
import { heldForRows, pendingJob, withSttNote } from "./transcriptReuse";
import { noteReused } from "@/lib/analysisCache";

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

export async function runUnderstand(client: Supa, args: { projectId: string; acct: AccountContext; deadlineAt: number }): Promise<UnderstandResult> {
  const { projectId, acct, deadlineAt } = args;
  const startedAt = new Date().toISOString();
  let progress: UnderstandProgress = { stage: "understanding", done: 0, total: 0, startedAt, updatedAt: startedAt };
  const setProgress = async (patch: Partial<UnderstandProgress>) => {
    progress = { ...progress, ...patch, updatedAt: new Date().toISOString() };
    await updateProject(client, projectId, { status: "understanding", progress }).catch(() => null);
  };
  const fail = async (error: string): Promise<UnderstandResult> => {
    await updateProject(client, projectId, { status: "failed", progress: null, error }).catch(() => null);
    return { ok: false, error };
  };

  try {
    const rows = (await clipRows(client, projectId)).filter((r) => r.status === "uploaded" || r.status === "ready");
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
    const fresh = await clipRows(client, projectId);
    const todo = fresh.filter((r) => !r.card && (r.status === "uploaded" || r.status === "ready"));
    const urls = await frameUrls(client, todo);
    const inputs = toClipInputs(todo, urls);
    let failures = 0;
    const cache = inputs.length >= CARD_CACHE_FROM;
    await pool(inputs, CARD_CONCURRENCY, async (input) => {
      if (Date.now() > deadlineAt - 45_000) { failures++; return; }
      try {
        const card = await clipCard(input, acct, { cache });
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
    const ready = (await clipRows(client, projectId)).filter((r) => r.card);
    if (!ready.length) return fail(failures ? "SOCIA couldn't understand any of these clips. Try again, or re-export the files as H.264 MP4." : "No clip could be understood.");
    await setProgress({ stage: "grouping" });
    const batchUrls = await frameUrls(client, ready);
    const batch = await batchGroups(toClipInputs(ready, batchUrls), acct);

    await setProgress({ stage: "building" });
    const forYield: ClipForYield[] = ready.map((r) => ({ id: r.id, position: r.position, durationSec: r.duration_s ?? 0, card: r.card }));
    const validated = validateYield(batch.groups, forYield);
    const result: YieldResult = { ...validated, summary: batch.summary, model: batch.model };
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
 * Every clip's words, at most one paid transcription per file (lib/studioClips/transcriptReuse.ts): a clip whose
 * file the owner already has a transcript of takes that one; a clip whose sound was sent before and not collected
 * (facts.stt, on it or on another copy of the same file) has that job collected instead of being sent again; the
 * rest are sent, each noted on its clip as soon as it is sent, then all are polled together and stored as they land.
 */
export async function transcribeClips(client: Supa, provider: TranscriptionProvider, rows: ClipRow[], deadlineAt: number, onProgress: (pending: number, stage: UnderstandStage) => Promise<void>): Promise<void> {
  const ownerId = rows[0]?.user_id ?? null;
  const held = ownerId ? await heldForRows(client, ownerId, rows.map((r) => ({ id: r.id, fingerprint: r.fingerprint }))) : new Map<string, { transcript: Transcript | null; job: TranscriptionJob | null }>();
  const facts = new Map(rows.map((r) => [r.id, r.facts]));
  const jobs = new Map<string, TranscriptionJob>();
  /** Jobs sent before this run (by an earlier run, for this clip or another copy of its file): collected, not paid again. */
  const collecting = new Set<string>();
  const toSend: ClipRow[] = [];
  for (const r of rows) {
    const h = held.get(r.fingerprint);
    if (h?.transcript) {
      const { error } = await client.from("studio_clips").update({ transcript: h.transcript, facts: withSttNote(r.facts, null), updated_at: new Date().toISOString() }).eq("id", r.id);
      if (!error) { noteReused(r.user_id, "transcribe", { purpose: "studio_clip", seconds: Math.round(r.duration_s ?? 0) }); continue; }
    }
    const job = pendingJob(r.facts) ?? h?.job ?? null;
    if (job && job.provider === provider.name) { jobs.set(r.id, job); collecting.add(r.id); continue; }
    toSend.push(r);
  }
  const urls = await signUrls(client, toSend.map((r) => r.audio_path!).filter((p, i) => clipOwnsPath(toSend[i], p)));
  for (const r of toSend) {
    const url = urls[r.audio_path!];
    if (!url) continue;
    try {
      const job = await provider.submit(url);
      jobs.set(r.id, job);
      // Billed by audio length: counted toward the owner's monthly AI ceiling.
      recordTranscription(r.user_id, "studio_clip", r.duration_s ?? 0);
      // Noted at once, so a run that ends before the words are back (the deadline, or the server stopping) leaves
      // the job to be collected, not sent and paid for again. Best effort.
      const noted = withSttNote(r.facts, job);
      if (noted) {
        facts.set(r.id, noted);
        await client.from("studio_clips").update({ facts: noted }).eq("id", r.id).then(() => undefined, () => undefined);
      }
    }
    catch (e) { console.error(`[studio] transcription submit failed for ${r.id}:`, (e as Error)?.message ?? e); }
  }
  /** A job that can't be collected any more: its note goes, so the next run sends the sound again. */
  const forget = async (clipId: string) => {
    const f = facts.get(clipId) ?? null;
    if (!(f as { stt?: unknown } | null)?.stt) return;
    const cleared = withSttNote(f, null);
    facts.set(clipId, cleared);
    await client.from("studio_clips").update({ facts: cleared }).eq("id", clipId).then(() => undefined, () => undefined);
  };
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
          if (row && collecting.has(clipId)) noteReused(row.user_id, "transcribe", { purpose: "studio_clip", collected: true, seconds: Math.round(row.duration_s ?? 0) });
          await client.from("studio_clips").update({ transcript: r.transcript, facts: withSttNote(facts.get(clipId) ?? null, null), updated_at: new Date().toISOString() }).eq("id", clipId);
          jobs.delete(clipId);
        } else if (r.status === "error") {
          console.error(`[studio] transcription failed for ${clipId}:`, r.error);
          jobs.delete(clipId);
          await forget(clipId);
        }
      } catch (e) {
        const msg = (e as Error)?.message ?? String(e);
        console.error(`[studio] transcription poll failed for ${clipId}:`, msg);
        jobs.delete(clipId);
        // The provider no longer knows the job: its note goes and the sound is sent again next time. Anything else
        // (no answer in time) keeps the note, to be collected next time.
        if (/\b(400|404|410)\b/.test(msg)) await forget(clipId);
      }
    }
    await onProgress(jobs.size, "transcribing");
  }
  if (jobs.size) console.error(`[studio] ${jobs.size} transcription(s) did not finish before the deadline; continuing without them (each is noted, to be collected next time)`);
}

async function pool<T>(items: T[], size: number, run: (item: T) => Promise<void>): Promise<void> {
  let i = 0;
  const workers = Array.from({ length: Math.min(size, items.length) }, async () => {
    while (i < items.length) { const item = items[i++]; await run(item); }
  });
  await Promise.all(workers);
}
