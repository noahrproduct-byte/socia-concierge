// Transcription through the cost guard (lib/costLedger/guard.ts). AssemblyAI bills the audio's length once it
// accepts a submission, so the submission is reserved first: at the audio's known length (costSeconds, or the
// length the code around it gave: lib/costLedger/guard.ts CostContext.mediaSeconds) or, when nobody knows it, at
// the longest audio SOCIA sends anywhere (LONGEST_AUDIO_SECONDS). Accepted, it is settled at that figure as an
// estimate. The recorder that runs for the same call (lib/aiUsage.ts recordTranscription, with the same seconds)
// names that row instead of writing a second one. A 4-hour bound is corrected from the transcript's real length
// when this process sees it finish, and otherwise by the sweep from the job's known length
// (lib/costLedger/sweep.ts). A refused submission (a 4xx) is released; a timeout or 5xx is uncertain.
// `costNoWait` (Build from Clips, which has a deadline): in shadow the reservation runs alongside the submission.
// Server only.

import { transcriptionMicros } from "@/lib/aiSpend";
import { costContext, guardMode, later, withCost } from "@/lib/costLedger/guard";
import { adjustCost } from "@/lib/costLedger/store";
import type { TranscriptionProvider } from "./types";

/** The upper bound used when the audio's length isn't known: four hours, above any source the Clipper takes. */
export const LONGEST_AUDIO_SECONDS = 4 * 3600;

/** Unknown-length submissions this process reserved, by transcript id, so a finished transcript can correct the bound. */
const open = new Map<string, { ready: Promise<string | null>; at: number }>();
const KEEP_MS = 3 * 3600_000;

type SubmitOpts = Parameters<TranscriptionProvider["submit"]>[1] & { costNoWait?: boolean };

export function withTranscriptionCost(p: TranscriptionProvider): TranscriptionProvider {
  return {
    name: p.name,
    configured: () => p.configured(),
    ...(p.remove ? { remove: (job: Parameters<NonNullable<TranscriptionProvider["remove"]>>[0]) => p.remove!(job) } : {}),
    async submit(audioUrl, opts?: SubmitOpts) {
      if (guardMode() === "off") return p.submit(audioUrl, opts);
      const hint = typeof opts?.costSeconds === "number" && opts.costSeconds > 0 ? opts.costSeconds : costContext()?.mediaSeconds ?? null;
      const known = typeof hint === "number" && hint > 0;
      const seconds = known ? Math.ceil(hint) : LONGEST_AUDIO_SECONDS;
      const micros = transcriptionMicros(seconds);
      let ready: Promise<string | null> = Promise.resolve(null);
      const job = await withCost(
        {
          provider: "assemblyai", feature: "transcribe", model: process.env.ASSEMBLYAI_SPEECH_MODEL || null, ownerId: opts?.ownerId ?? undefined,
          estimateMicros: micros, estimateBasis: known ? "audio_seconds" : "longest_audio", units: { audio_seconds: seconds },
          noWait: Boolean(opts?.costNoWait),
        },
        async (t) => { ready = t.ready; return p.submit(audioUrl, opts); },
        () => ({ micros, units: { audio_seconds: seconds, estimated: true, price_basis: known ? "list_price" : "upper_bound" } }),
        known ? { claim: { kind: "transcribe", amount: hint } } : {},
      );
      if (!known && job?.id) {
        const now = Date.now();
        if (open.size > 2000) for (const [k, v] of open) if (now - v.at > KEEP_MS) open.delete(k);
        open.set(job.id, { ready, at: now });
      }
      return job;
    },
    async poll(job, opts) {
      const r = await p.poll(job, opts);
      const mine = open.get(job.id);
      if (mine && r.status === "done") {
        open.delete(job.id);
        const heard = r.transcript.durationMs;
        if (typeof heard === "number" && heard > 0) {
          later(async () => {
            const id = await mine.ready;
            if (id) await adjustCost(id, transcriptionMicros(heard / 1000), `adjust:assemblyai:${job.id}`, { audio_seconds: Math.round(heard / 1000), price_basis: "list_price" });
          });
        }
      } else if (mine && r.status === "error") {
        open.delete(job.id);
      }
      return r;
    },
  };
}
