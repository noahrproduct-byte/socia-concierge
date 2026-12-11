// Hearing videos that were already read: their transcripts, then a reading of
// how each is told (docs/editing-knowledge/PERSONAL-DNA.md, "Heard in a
// brand's videos"). Server only; everything that touches the outside world is
// handed in. It mirrors the look at videos already read (./lookAgain.ts).
//
// OFF unless a server setting turns a step on, read at the moment of use:
//   EDITING_DNA_TRANSCRIPT=reuse  copies a transcript the editor already has of
//                                 the same file, of the same customer, and
//                                 collects and deletes a job already sent; no cost
//   EDITING_DNA_TRANSCRIPT=1      that, and pays the recogniser for the rest
//   EDITING_DNA_STORY=1           one model call a video, on its transcript
// Any other value is off. No server has any of them set today.
//
// For each of the brand's videos that count (the ones the measured patterns
// count: each file once, read, not taken out), it runs what is still needed
// (./capabilities.ts heardNeeded): the transcript first, then the reading of
// it, a few videos a call, inside the job's time; and, whatever a row's state,
// a job sent and not collected and a copy at the recogniser not yet deleted.
// The guards, in order: the setting, the time left, the day's ceiling for
// automatic jobs (a total that cannot be read counts as reached), the most one
// video may cost. A transcript's estimate is added to the day's total before
// its send (by transcribeVideo), a reading's real cost after its call (its
// estimate where the call was sent and not answered). Nothing is counted against a customer. Only the
// job runs this (./runJob.ts pickUpListens): every two minutes, and also when a
// customer starts their brand's run (app/api/editing-dna/run kicks the job),
// when it runs for every brand under the same guards, not only theirs.

import type { createServiceClient } from "@/lib/supabase/service";
import type { BrandCtx, StoreResult } from "@/lib/editingKnowledge/store";
import { STUDIO_BUCKET } from "@/lib/studioClips/types";
import { fileKey } from "@/lib/videoObservations/keys";
import { TRANSCRIBE, collectDue, copyToRemove, soundLeft, transcribeVideo, type ListenDeps, type Listened, type SoundFor, type TranscriptMode } from "@/lib/videoObservations/listen";
import { restsOnSpeech } from "@/lib/videoObservations/speech";
import { readNotes, readObservationStates, readObservations } from "@/lib/videoObservations/store";
import { STORY, tellStory, type TellDeps, type Told } from "@/lib/videoObservations/tell";
import { TRANSCRIPT_VERSION, readTranscript, type Transcript } from "@/lib/videoObservations/transcript";
import { heardNeeded } from "./capabilities";
import { measuredVideos } from "./patterns";
import { SOUND_AGAIN_MAX_MS, type SoundAgain } from "./readFile";
import type { NoFile } from "./run";
import { listVideos } from "./store";
import type { DnaVideo } from "./types";

type Svc = NonNullable<ReturnType<typeof createServiceClient>>;

/** The transcript setting, read at the moment of use: "reuse" and "1" exactly; anything else is off. Pure. */
export function transcriptMode(raw: string | undefined = process.env.EDITING_DNA_TRANSCRIPT): TranscriptMode {
  const v = raw?.trim();
  return v === "1" ? "pay" : v === "reuse" ? "reuse" : "off";
}
/** The reading setting, read at the moment of use. On only when it is exactly 1. Pure. */
export function storyOn(raw: string | undefined = process.env.EDITING_DNA_STORY): boolean {
  return raw?.trim() === "1";
}
/** A server's ceiling that can only LOWER the built-in one: a number above 0 and below it is used; anything else leaves it. Pure. */
const lowered = (raw: string | undefined, built: number): number => {
  const n = raw?.trim() ? Number(raw) : Number.NaN;
  return Number.isFinite(n) && n > 0 && n < built ? n : built;
};
/** The most one transcript may cost by its estimate, as this server has it (EDITING_DNA_TRANSCRIPT_MAX_USD; can only lower $0.02). */
export const transcriptMaxUsd = (raw: string | undefined = process.env.EDITING_DNA_TRANSCRIPT_MAX_USD): number => lowered(raw, TRANSCRIBE.maxUsdPerVideo);
/** The most one reading may cost by its estimate, as this server has it (EDITING_DNA_STORY_MAX_USD; can only lower $0.02). */
export const storyMaxUsd = (raw: string | undefined = process.env.EDITING_DNA_STORY_MAX_USD): number => lowered(raw, STORY.maxUsdPerVideo);

export const LISTEN_AGAIN = {
  /** The most videos of one brand heard in one call of the job. */
  videosPerBrand: 3,
  /** A transcript that may be paid for is not begun with less than this left: the sound, and a wait for the recogniser. */
  payMs: SOUND_AGAIN_MAX_MS + TRANSCRIBE.minWaitMs + TRANSCRIBE.afterMs,
  /** A transcript that can only be copied, or a copy at the recogniser that is only to be deleted, is not begun with less than this left. */
  reuseMs: 5_000,
  /** A job already sent is not collected with less than this left: a wait for the recogniser. */
  collectMs: TRANSCRIBE.minWaitMs + TRANSCRIBE.afterMs,
  /** A reading is not begun with less than this left. */
  storyMs: STORY.minAskMs + STORY.afterMs,
} as const;

export const LISTEN_AGAIN_NOTES = {
  noFile: "This post is not among the ones SOCIA can fetch for the brand now (it holds an account's newest posts only), so its sound could not be had.",
  sound: (detail: string) => `The video's sound could not be had: ${detail}`,
  notConnected: "The brand's Instagram is not connected, so where its videos' files are cannot be told now. Nothing was written about them.",
  noMedia: (detail: string) => `Where the brand's videos' files are could not be told now: ${detail} Nothing was written about them.`,
  server: (detail: string) => `This server could not take the sound now: ${detail} Nothing was written about the video.`,
} as const;

/** The guards, the recogniser, the bucket and the model, for one call of the job. */
export type HeardDeps = {
  svc: Svc;
  transcriptMode: () => TranscriptMode;
  storyOn: () => boolean;
  /** Whether today's ceiling on automatic jobs' AI spending is reached, or cannot be read (lib/jobBudget.ts jobBudgetSpent). */
  spent: () => Promise<boolean>;
  /** Adds to today's job total (lib/jobBudget.ts addJobSpend), in millionths of a dollar. */
  addSpend: (micros: number) => Promise<void>;
  leftMs: () => number;
  now: () => Date;
  transcriptMaxUsd?: () => number;
  storyMaxUsd?: () => number;
} & Pick<ListenDeps, "held" | "bucket" | "provider" | "sleep"> & Pick<TellDeps, "askWithin" | "model">;

export type ListenAgainDeps = {
  heard: HeardDeps;
  /** Where a video's file can be fetched from now (./run.ts instagramFiles); as for ./lookAgain.ts. */
  fileFor: (video: DnaVideo) => string | null | NoFile | Promise<string | null | NoFile>;
  /** The sound of a file that was already read (./readFile.ts soundOfFile). */
  sound: (url: string, a: { fingerprint: string }) => Promise<SoundAgain>;
};

export type HeardAgain = { video: string; kind: "transcript" | "storytelling"; status: string; note?: string; costUsd?: number };
export type ListenAgainResult = {
  heard: HeardAgain[];
  /** How many of the brand's videos still needed something heard when the call began. */
  needed: number;
  stopped?: "off" | "no_time" | "job_budget" | "enough" | "no_media" | "server";
};

/**
 * Hears the brand's videos that were read and still need a transcript or a reading, a few at a time. `only`: the
 * videos asked for by id. Never throws for a video: what goes wrong with one is that video's outcome.
 */
export async function listenToReadVideos(ctx: BrandCtx, deps: ListenAgainDeps, opts: { max?: number; only?: readonly string[] } = {}): Promise<StoreResult<ListenAgainResult>> {
  const h = deps.heard;
  const anyOn = () => h.transcriptMode() !== "off" || h.storyOn();
  if (!anyOn()) return { ok: true, data: { heard: [], needed: 0, stopped: "off" } };
  const all = await listVideos(ctx);
  if (!all.ok) return all;
  const byId = new Map(all.data.map((v) => [v.id, v]));
  // The videos the measured patterns count, each with the measurements of the reading that counts for its file.
  const counted = measuredVideos(all.data).flatMap((m) => {
    const v = byId.get(m.id);
    const key = v ? fileKey(ctx.ownerId, v.fingerprint) : null;
    return v && key && v.fingerprint && (!opts.only || opts.only.includes(v.id)) ? [{ video: { ...v, measurements: m.measurements } as DnaVideo, key, fingerprint: v.fingerprint }] : [];
  });
  if (!counted.length) return { ok: true, data: { heard: [], needed: 0 } };
  const svc = h.svc as Svc;
  const keys = counted.map((c) => c.key);
  const states = await readObservationStates(svc, keys);
  if (!states.ok) return { ok: false, code: "db", error: `SOCIA couldn't read what was heard in the brand's videos: ${states.error}` };
  const held = await readObservations(svc, keys, "transcript", TRANSCRIPT_VERSION);
  if (!held.ok) return { ok: false, code: "db", error: `SOCIA couldn't read the brand's transcripts: ${held.error}` };
  // Every transcript row's note, whatever its state: a job sent and not collected, or a copy at the recogniser not yet
  // deleted, is followed up whatever the row's count of tries.
  const notes = await readNotes(svc, keys, "transcript", TRANSCRIPT_VERSION);
  if (!notes.ok) return { ok: false, code: "db", error: `SOCIA couldn't read the brand's transcripts: ${notes.error}` };
  const now = h.now();
  const open = counted.flatMap((c) => {
    const transcript = readTranscript(held.data.get(c.key)?.observations);
    const told = transcript ? { words: transcript.words.length, speechLikely: c.video.measurements?.speechLikely } : undefined;
    const kinds = heardNeeded(c.video, states.data.filter((r) => r.videoKey === c.key), now, told)
      .filter((k) => (k === "transcript" ? h.transcriptMode() !== "off" : h.storyOn()));
    const row = notes.data.get(c.key);
    const on = h.transcriptMode() !== "off";
    // A job sent and not collected, due now; or a copy at the recogniser not yet deleted (a kept transcript, a refused
    // answer, a job given up on): followed up whatever the row's state.
    const collecting = on && collectDue(row, row?.frames, now);
    const removeCopy = on && Boolean(row) && copyToRemove(row?.frames);
    // A last try that stopped before it ended: its sound file may still be in the bucket, with no later send to remove it.
    const left = on && soundLeft(row, row?.frames, now);
    return kinds.length || collecting || removeCopy || left ? [{ ...c, kinds, transcript, collecting, removeCopy: removeCopy || left }] : [];
  });

  const heard: HeardAgain[] = [];
  let stopped: ListenAgainResult["stopped"];
  let videos = 0;
  const max = Math.max(0, opts.max ?? LISTEN_AGAIN.videosPerBrand);
  const add = async (micros: number) => { if (micros > 0) await h.addSpend(micros).catch(() => undefined); };
  const usd = (micros: number) => (micros > 0 ? { costUsd: micros / 1_000_000 } : {});
  for (const c of open) {
    if (videos >= max) { stopped = "enough"; break; }
    if (!anyOn()) { stopped = "off"; break; }
    let transcript: Transcript | null = c.transcript;
    let fresh = false;
    let began = false;

    const mode = h.transcriptMode();
    if ((c.kinds.includes("transcript") || c.collecting || c.removeCopy) && mode !== "off") {
      const needs = c.collecting ? LISTEN_AGAIN.collectMs : c.kinds.includes("transcript") && mode === "pay" ? LISTEN_AGAIN.payMs : LISTEN_AGAIN.reuseMs;
      if (h.leftMs() < needs) { stopped = "no_time"; break; }
      if (await h.spent().catch(() => true)) { stopped = "job_budget"; break; }
      let r: Listened;
      try {
        r = await transcribeVideo(listenDeps(h, deps, c.video, c.fingerprint), { key: c.key, ownerId: ctx.ownerId, fingerprint: c.fingerprint, videoSec: c.video.measurements?.durationSec ?? Number.NaN, maxUsd: h.transcriptMaxUsd?.() });
      } catch (e) {
        r = { status: "error", note: (e as Error)?.message ?? String(e), costMicros: 0, spendMicros: 0 };
      }
      // What the transcript cost the day's total was added by transcribeVideo itself (its estimate before the send).
      heard.push({ video: c.video.id, kind: "transcript", status: r.status === "not_now" ? `not_now:${r.why ?? "taken"}` : r.status, ...(r.note ? { note: r.note } : {}), ...usd(r.costMicros) });
      if (r.status === "no_media") { stopped = "no_media"; break; }
      if (r.status === "server") { stopped = "server"; break; }
      if (r.transcript) { transcript = r.transcript; fresh = r.status !== "already"; }
      // A video no editor clip had a transcript for, under "reuse", wrote nothing and cost one read: it does not take
      // one of the call's places, or the same few videos would be asked about at every call and the rest never.
      // A delete asked again ("already", "not_now", "abandoned") is one short request, and takes no place either.
      if (!["nothing_held", "already", "not_now", "abandoned"].includes(r.status)) began = true;
    }

    // The reading, once the words are on record and may be taken as said (a recogniser writes down lyrics too).
    const said = transcript && restsOnSpeech({ words: transcript.words.length, speechLikely: c.video.measurements?.speechLikely });
    if (transcript && said && h.storyOn() && (c.kinds.includes("storytelling") || fresh)) {
      if (h.leftMs() < LISTEN_AGAIN.storyMs) { stopped = "no_time"; break; }
      if (await h.spent().catch(() => true)) { stopped = "job_budget"; break; }
      began = true;
      let s: Told;
      try {
        s = await tellStory({ svc, on: h.storyOn, askWithin: h.askWithin, model: h.model, leftMs: h.leftMs, now: h.now }, { key: c.key, transcript, speechLikely: c.video.measurements?.speechLikely, maxUsd: h.storyMaxUsd?.() });
      } catch (e) {
        s = { status: "error", note: (e as Error)?.message ?? String(e), costMicros: 0, spendMicros: 0 };
      }
      await add(s.spendMicros);
      heard.push({ video: c.video.id, kind: "storytelling", status: s.status === "not_now" ? `not_now:${s.why ?? "taken"}` : s.status, ...(s.note ? { note: s.note } : {}), ...usd(s.costMicros) });
    }
    if (began) videos++;
  }
  return { ok: true, data: { heard, needed: open.length, ...(stopped ? { stopped } : {}) } };
}

/** What one video's transcript is made with: the pass's guards, and its sound fetched from the very file that was read, only when asked for. */
function listenDeps(h: HeardDeps, deps: ListenAgainDeps, video: DnaVideo, fingerprint: string): ListenDeps {
  const sound = async (): Promise<SoundFor> => {
    let f: string | null | NoFile;
    try { f = await deps.fileFor(video); } catch (e) { return { ok: false, why: "no_media", note: LISTEN_AGAIN_NOTES.noMedia((e as Error)?.message ?? String(e)) }; }
    if (f && typeof f === "object" && f.none === "notConnected") return { ok: false, why: "no_media", note: LISTEN_AGAIN_NOTES.notConnected };
    if (typeof f !== "string") return { ok: false, why: "unavailable", note: LISTEN_AGAIN_NOTES.noFile };
    let s: SoundAgain;
    try { s = await deps.sound(f, { fingerprint }); } catch { s = { ok: false, reason: "read_failed", detail: "The file could not be read.", cost: {} }; }
    // This server's fault, not the file's: nothing is written, and no other video is tried in this call.
    if (!s.ok && (s.reason === "no_ffmpeg" || s.reason === "no_time")) return { ok: false, why: "server", note: LISTEN_AGAIN_NOTES.server(s.detail) };
    if (!s.ok) return { ok: false, why: "unavailable", note: LISTEN_AGAIN_NOTES.sound(s.detail) };
    return { ok: true, wav: s.wav, seconds: s.seconds };
  };
  return { svc: h.svc, now: h.now, mode: h.transcriptMode, held: h.held, sound, bucket: h.bucket, provider: h.provider, addSpend: h.addSpend, sleep: h.sleep, leftMs: h.leftMs };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = any;

/**
 * The transcript an editor clip of this file has, of this customer only (studio_clips.transcript, found by the
 * customer and the file's fingerprint, the newest first); null when none, or when it cannot be read.
 */
export async function heldTranscript(svc: Supa, ownerId: string, fingerprint: string): Promise<unknown | null> {
  try {
    const { data, error } = await svc.from("studio_clips").select("transcript").eq("user_id", ownerId).eq("fingerprint", fingerprint).not("transcript", "is", null).order("created_at", { ascending: false }).limit(1);
    if (error) return null;
    return ((data ?? []) as { transcript?: unknown }[])[0]?.transcript ?? null;
  } catch {
    return null;
  }
}

/** The private bucket the editor's sound goes to (studio-sources), as a transcript's sound uses it. */
export function soundBucket(svc: Supa): ListenDeps["bucket"] {
  const st = () => svc.storage.from(STUDIO_BUCKET);
  return {
    put: async (path, wav) => { const { error } = await st().upload(path, wav, { contentType: "audio/wav", upsert: true }); if (error) throw new Error("not put"); },
    sign: async (path, seconds) => { const { data, error } = await st().createSignedUrl(path, seconds); return error ? null : (data?.signedUrl ?? null); },
    remove: async (path) => { const { error } = await st().remove([path]); if (error) console.error("[editing-dna heard] a sound could not be removed from the bucket"); },
  };
}
