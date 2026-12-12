// Speech-to-text, provider-agnostic. Content Studio only ever sees these
// shapes; swapping AssemblyAI for another provider means one new file under
// lib/transcribe and one environment variable (TRANSCRIPTION_PROVIDER).

export type TranscriptWord = {
  text: string;
  startMs: number;
  endMs: number;
  /** 0..1 from the provider, or null when it reports none. */
  confidence: number | null;
  /** Who said it ("A", "B"...), only when speaker labels were asked for. */
  speaker?: string | null;
};

export type Transcript = {
  provider: string;
  /** BCP-47-ish code the provider detected, or null. */
  language: string | null;
  /** How sure the provider was of that language, 0..1, when it detected it (absent on transcripts made before 2026-12-12). */
  languageConfidence?: number | null;
  text: string;
  words: TranscriptWord[];
  durationMs: number | null;
  createdAt: string;
};

export type TranscriptionJob = { provider: string; id: string };

export type TranscriptionPoll =
  | { status: "queued" | "processing" }
  | { status: "done"; transcript: Transcript }
  | { status: "error"; error: string };

export interface TranscriptionProvider {
  readonly name: string;
  /** True when the credentials this provider needs are present. */
  configured(): boolean;
  /**
   * Start transcribing the audio at a fetchable (signed, short-lived) URL. `timeoutMs`: give up waiting after that long.
   * `ownerId` and `costSeconds` (the audio's length, when known) are for the cost guard (lib/transcribe/cost.ts) only.
   */
  submit(audioUrl: string, opts?: { language?: string | null; speakers?: boolean; timeoutMs?: number; ownerId?: string | null; costSeconds?: number | null; costNoWait?: boolean }): Promise<TranscriptionJob>;
  /** One status check; callers decide how often to poll. `timeoutMs`: give up waiting after that long. */
  poll(job: TranscriptionJob, opts?: { timeoutMs?: number }): Promise<TranscriptionPoll>;
  /**
   * Deletes the provider's copy of a finished transcript, once, best effort: `ok` false when it could not be done.
   * Never throws. Optional: a provider without it keeps its copy.
   */
  remove?(job: TranscriptionJob): Promise<{ ok: boolean }>;
}
