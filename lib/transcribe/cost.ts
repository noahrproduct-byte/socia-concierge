// Transcription through the cost guard (lib/costLedger/guard.ts). AssemblyAI bills the audio's length once it
// accepts a submission, so the submission is reserved first: at the audio's known length (costSeconds) or, when
// the caller doesn't know it, at the longest audio SOCIA sends anywhere (LONGEST_AUDIO_SECONDS). Accepted, it is
// settled at that figure as an estimate; when this process later sees the transcript finish, the real length
// read from it corrects the row with an adjustment row (never an edit). A refused submission (a 4xx) is
// released; a timeout or 5xx is uncertain. Server only.

import { transcriptionMicros } from "@/lib/aiSpend";
import { costContext, guardMode, later, withCost } from "@/lib/costLedger/guard";
import { adjustCost } from "@/lib/costLedger/store";
import type { TranscriptionProvider } from "./types";

/** The upper bound used when the audio's length isn't known: four hours, above any source the Clipper takes. */
export const LONGEST_AUDIO_SECONDS = 4 * 3600;

/** Submissions this process reserved, by transcript id, so a finished transcript can correct the estimate. */
const open = new Map<string, { ledgerId: string; seconds: number; at: number }>();
const KEEP_MS = 3 * 3600_000;

export function withTranscriptionCost(p: TranscriptionProvider): TranscriptionProvider {
  return {
    name: p.name,
    configured: () => p.configured(),
    ...(p.remove ? { remove: (job: Parameters<NonNullable<TranscriptionProvider["remove"]>>[0]) => p.remove!(job) } : {}),
    async submit(audioUrl, opts) {
      if (guardMode() === "off") return p.submit(audioUrl, opts);
      // The caller's figure, else one the code around it gave (the Clipper's poller knows the job's minutes).
      const hint = typeof opts?.costSeconds === "number" && opts.costSeconds > 0 ? opts.costSeconds : costContext()?.mediaSeconds ?? null;
      const known = typeof hint === "number" && hint > 0;
      const seconds = known ? Math.ceil(hint) : LONGEST_AUDIO_SECONDS;
      const micros = transcriptionMicros(seconds);
      let ledgerId: string | null = null;
      const job = await withCost(
        {
          provider: "assemblyai", feature: "transcribe", model: process.env.ASSEMBLYAI_SPEECH_MODEL || null, ownerId: opts?.ownerId ?? undefined,
          estimateMicros: micros, estimateBasis: known ? "audio_seconds" : "longest_audio", units: { audio_seconds: seconds },
        },
        async (t) => { ledgerId = t.id; return p.submit(audioUrl, opts); },
        () => ({ micros, units: { audio_seconds: seconds, estimated: true, price_basis: known ? "list_price" : "upper_bound" } }),
      );
      if (ledgerId && job?.id) {
        const now = Date.now();
        if (open.size > 2000) for (const [k, v] of open) if (now - v.at > KEEP_MS) open.delete(k);
        open.set(job.id, { ledgerId, seconds, at: now });
      }
      return job;
    },
    async poll(job, opts) {
      const r = await p.poll(job, opts);
      const mine = open.get(job.id);
      if (mine && r.status === "done") {
        open.delete(job.id);
        const heard = r.transcript.durationMs;
        if (typeof heard === "number" && heard > 0 && Math.ceil(heard / 1000) !== mine.seconds) {
          later(() => adjustCost(mine.ledgerId, transcriptionMicros(heard / 1000), `adjust:assemblyai:${job.id}`, { audio_seconds: Math.round(heard / 1000), price_basis: "list_price" }));
        }
      } else if (mine && r.status === "error") {
        open.delete(job.id);
      }
      return r;
    },
  };
}
