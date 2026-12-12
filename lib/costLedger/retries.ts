// How many times each kind of paid provider call may be made for one operation, what a retry costs, and how
// duplicates are prevented: the one place that says it (cost-efficiency slice A2). The guard
// (lib/costLedger/guard.ts) reads `attempts`: an operation's reservation key gets a numbered attempt
// ('reserve:<kind>:<id>#<n>'), a new attempt is only allowed after the earlier one was released (the provider
// can't have billed it), and never more than `attempts` of them. A repeat of an attempt that is still open,
// settled or uncertain is a duplicate. Pure.

export type RetryKind =
  | "claude" | "claude_once" | "claude_stream"
  | "assemblyai_submit" | "elevenlabs_music" | "elevenlabs_voice"
  | "higgsfield_submit" | "vizard_submit" | "microlink";

export type RetryRule = {
  /** Reserved operations (attempts) allowed per key. */
  attempts: number;
  /** What a retry costs and who makes it. */
  retry: string;
  /** Duplicate prevention: at the provider, and on SOCIA's side. */
  duplicates: string;
};

export const RETRY_POLICY: Record<RetryKind, RetryRule> = {
  claude: {
    attempts: 1,
    retry: "lib/anthropic.ts asks once more after a max_tokens stop, with min(32,000, 2.5x) the room and the same prompt: reserved together with the first call (lib/costLedger/claude.ts claudeEstimate allowRetry). The SDK's own retries (2, on connection errors, 408, 409, 429 and 5xx) run inside the same reservation; a 429 or 529 is not billed.",
    duplicates: "None needed: each call is its own operation, nothing retries it from outside.",
  },
  claude_once: {
    attempts: 1,
    retry: "None: createOnce never asks again (lib/videoObservations/askModel.ts also sets maxRetries 0).",
    duplicates: "The look's own guard (video-observations.sql).",
  },
  claude_stream: {
    attempts: 1,
    retry: "Each HTTP request of a stream a caller makes itself is reserved on its own, so an SDK retry is a second reservation; a refused (429/529) one is released.",
    duplicates: "None needed.",
  },
  assemblyai_submit: {
    attempts: 1,
    retry: "None by SOCIA: a failed submit is the caller's failure.",
    duplicates: "AssemblyAI takes no idempotency key; each submit is its own reservation (no natural key), so two submits are two reservations, both visible.",
  },
  elevenlabs_music: {
    attempts: 1,
    retry: "lib/music/elevenMusic.ts asks once more with the fallback model after a 422 naming the model: a 422 is not billed, so the one reservation covers it.",
    duplicates: "ElevenLabs takes no idempotency key; the track route's hourly limit and credits stand in front.",
  },
  elevenlabs_voice: {
    attempts: 1,
    retry: "None.",
    duplicates: "ElevenLabs takes no idempotency key; each line is its own reservation.",
  },
  higgsfield_submit: {
    attempts: 60,
    retry: "A job left queued after a busy answer (retryable) is submitted again by the poller every minute, as before the guard: each attempt reserved, a busy answer released. Past 60 attempts the job simply stays queued (it is never failed for it) until the job's own age limit ends it.",
    duplicates: "Higgsfield gets Idempotency-Key = the job id (lib/generation/higgsfield.ts). SOCIA: reservation key generation_job:<job id>, so the create route and the poller can't both reserve one attempt.",
  },
  vizard_submit: {
    attempts: 60,
    retry: "A job left queued after a busy answer is submitted again by the poller, as before the guard: each attempt reserved, a busy answer released. Past 60 the job stays queued.",
    duplicates: "Vizard documents no idempotency key. SOCIA: reservation key vizard:clip_job:<job id>, so the create route and the poller can't both submit one attempt.",
  },
  microlink: {
    attempts: 1,
    retry: "None (one request, 14 s limit).",
    duplicates: "None needed.",
  },
};

/**
 * The stored key of attempt `n` (1-based). Attempt 0 means "the next one": the SQL (socia_cost_guard_reserve
 * p_attempts) finds which number that is in one read. Pure.
 */
export const attemptKey = (key: string, n: number): string => `${key}#${n}`.slice(0, 200);
