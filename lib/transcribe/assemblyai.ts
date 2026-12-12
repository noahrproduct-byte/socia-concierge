// AssemblyAI (https://www.assemblyai.com/docs). Plain REST, no SDK: submit
// an audio URL, poll the transcript id. Word timestamps come back in
// milliseconds, which is what Content Studio stores.
import type { Transcript, TranscriptionPoll, TranscriptionProvider, TranscriptWord } from "./types";

const BASE = process.env.ASSEMBLYAI_BASE_URL || "https://api.assemblyai.com/v2";

type AaiWord = { text: string; start: number; end: number; confidence?: number; speaker?: string | null };
type AaiUtterance = { speaker?: string | null; start: number; end: number };
type AaiTranscript = {
  id: string;
  status: "queued" | "processing" | "completed" | "error";
  text?: string | null;
  words?: AaiWord[] | null;
  utterances?: AaiUtterance[] | null;
  language_code?: string | null;
  language_confidence?: number | null;
  audio_duration?: number | null;
  error?: string | null;
};

const key = () => (process.env.ASSEMBLYAI_API_KEY ?? "").trim();
/** How long a delete is waited for. */
export const REMOVE_MS = 15_000;

/** One request. `timeoutMs`: stop waiting after that long (a caller that gives none waits as long as the platform lets it, as before). */
async function call<T>(path: string, init: RequestInit, timeoutMs?: number): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    ...(typeof timeoutMs === "number" && timeoutMs > 0 ? { signal: AbortSignal.timeout(timeoutMs) } : {}),
    headers: { authorization: key(), "content-type": "application/json", ...(init.headers ?? {}) },
  });
  const text = await res.text();
  let json: unknown = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* non-JSON error body */ }
  if (!res.ok) {
    const msg = (json as { error?: string } | null)?.error ?? text.slice(0, 200) ?? `HTTP ${res.status}`;
    throw new Error(`AssemblyAI ${res.status}: ${msg}`);
  }
  return json as T;
}

/** The word's own label, or the utterance it falls inside. Nothing at all when speakers weren't asked for. */
function speakerOf(w: AaiWord, utterances: AaiUtterance[] | null | undefined): { speaker?: string } {
  const mid = (w.start + w.end) / 2;
  const speaker = w.speaker ?? utterances?.find((u) => mid >= u.start && mid <= u.end)?.speaker;
  return speaker ? { speaker } : {};
}

export const assemblyAI: TranscriptionProvider = {
  name: "assemblyai",
  configured: () => Boolean(key()),

  async submit(audioUrl, opts) {
    const body: Record<string, unknown> = { audio_url: audioUrl, punctuate: true, format_text: true };
    if (opts?.language) body.language_code = opts.language;
    else body.language_detection = true;
    // Optional model pin (e.g. "universal"); the account default otherwise.
    if (opts?.speakers) body.speaker_labels = true;
    if (process.env.ASSEMBLYAI_SPEECH_MODEL) body.speech_model = process.env.ASSEMBLYAI_SPEECH_MODEL;
    const r = await call<AaiTranscript>("/transcript", { method: "POST", body: JSON.stringify(body) }, opts?.timeoutMs);
    if (!r?.id) throw new Error("AssemblyAI returned no transcript id.");
    return { provider: "assemblyai", id: r.id };
  },

  async poll(job, opts): Promise<TranscriptionPoll> {
    const r = await call<AaiTranscript>(`/transcript/${encodeURIComponent(job.id)}`, { method: "GET" }, opts?.timeoutMs);
    if (r.status === "queued" || r.status === "processing") return { status: r.status };
    if (r.status === "error") return { status: "error", error: r.error || "Transcription failed." };
    const words: TranscriptWord[] = (r.words ?? []).map((w) => ({
      text: w.text,
      startMs: Math.max(0, Math.round(w.start)),
      endMs: Math.max(0, Math.round(w.end)),
      confidence: typeof w.confidence === "number" ? w.confidence : null,
      ...speakerOf(w, r.utterances),
    }));
    const transcript: Transcript = {
      provider: "assemblyai",
      language: r.language_code ?? null,
      ...(typeof r.language_confidence === "number" ? { languageConfidence: Math.round(r.language_confidence * 1000) / 1000 } : {}),
      text: (r.text ?? "").trim(),
      words,
      durationMs: typeof r.audio_duration === "number" ? Math.round(r.audio_duration * 1000) : null,
      createdAt: new Date().toISOString(),
    };
    return { status: "done", transcript };
  },

  // DELETE /v2/transcript/{transcript_id}: "Remove the data from the transcript and mark it as deleted". 200 with
  // the transcript object is done. 404 is taken as done too: a transcript this module made that the provider no
  // longer has is not there to delete. Sent once, no retry; nothing of the answer is read or logged.
  async remove(job) {
    try {
      const res = await fetch(`${BASE}/transcript/${encodeURIComponent(job.id)}`, { method: "DELETE", headers: { authorization: key() }, signal: AbortSignal.timeout(REMOVE_MS) });
      await res.body?.cancel().catch(() => undefined);
      return { ok: res.ok || res.status === 404 };
    } catch {
      return { ok: false };
    }
  },
};
