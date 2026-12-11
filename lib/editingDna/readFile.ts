// Reads one video's file and measures it (brief section 7), with the tools the
// existing Reels read already uses: the ffmpeg shipped with the route
// (lib/nicheScan/frames.ts), the scene filter's cut log (lib/videoStyle.ts
// cutTimes) and the level of the sound (lib/audio/features.ts). No model is
// asked anything, so reading a file costs compute and transfer only, which is
// what the cost record holds: seconds of work and bytes fetched. Server only.
//
// What it measures: the content fingerprint, the length, the frame's size and
// rate, where the picture cuts, the share of the sound that is silence, how
// the picture measures (brightness, contrast, saturation, warmth) and how
// loud the sound is (./look.ts).
// Beside those, and kept apart from them as what they are: whether someone
// likely speaks and whether music likely plays, the judgements of two existing
// detectors on the same sound the share of silence is measured from
// (lib/voiceRead.ts readVoice, lib/audio/features.ts musicLikely); and where
// the text over the picture likely changes inside a shot, a detector's
// judgement from small frames of the picture (./textChanges.ts, run in what is
// left of the scan's time: TEXT_PASS). They are likelihoods, not
// measurements: every reading that has speech and music says so; the changes of
// text are named as likely in the store and only used to choose frames, so a
// reading speaks of them only where they were not looked for.
// Neither has a known accuracy here. The speech detector's own record (set on
// 57 clips: 30 of 31 voices found, none of 26 others taken for one, a little
// worse expected on new ones, one quiet voice missed) is of other sound than
// a whole video: its record does not say how long its clips were, and its only
// other use hears the first 45 seconds of a Reel (lib/videoStyleLoad.ts).
// Here both detectors hear the whole sound, up to READ_LIMITS.listenMaxSec,
// and how the speech detector's threshold holds over longer sound is not
// known: so a reading's note, which a customer can be shown, gives no figure
// of how often it is right. The music detector has no stated accuracy at all.
// The length, the frame's size and its rate are what the file states about
// itself, and are given whenever the file opens. Everything else is given
// only when the tool finished without an error and what it read covers the
// video: a file whose picture cannot be decoded to the end is refused; cuts
// are given only when where the picture ends could be read from the file,
// and shot lengths are measured to there; a picture that stops short of the
// stated length by more than an ordinary file's does (./measure.ts covers)
// makes the reading partial and says for how many seconds; a sound track
// that does not cover the video gives no share of silence and no loudness;
// the picture's look is given only when the video states its length, its
// picture runs to that length and the frames measured cover it to its end,
// each by the same allowance, and not at all for an HDR file, whose values
// mean something else.
//
// Only MP4 and MOV files that are not written in fragments are read. Such a
// file states how long each of its parts is and where its media lies, apart
// from the media itself, so a file cut off part way is told from a whole one
// before any tool is asked (./probe.ts mp4Layout). A stream format (MPEG-TS
// and the like) or a fragmented MP4 cut off between two pieces simply looks
// shorter to every tool, so neither is read. The files Instagram gives for
// Reels are expected to be whole, unfragmented MP4; that has not been checked
// against a real file here, and a file that is not will be refused, with the
// reason, not misread.
//
// One picture: the first video stream that is not a cover image. Its size
// and rate are stated, it is the one scanned for cuts, and its packets say
// where the picture ends. The first sound stream is the one listened to.
//
// Limits, all said in the reading itself when they bite: a file larger than
// READ_LIMITS.maxBytes is not read; the scan, the look, the listen and the
// loudness each stop at their time limit (the speech detector runs inside the
// listen's own time: VOICE_PASS; the passes for dissolves and for text inside
// the scan's: BLEND_PASS, TEXT_PASS); sound longer than
// READ_LIMITS.listenMaxSec is not measured in part.

import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { analyzeAudio } from "@/lib/audio/features";
import { VOICE_READ_RATE, readVoiceUntil } from "@/lib/voiceRead";
import { ffmpeg, readableVideo } from "@/lib/nicheScan/frames";
import { cutTimes } from "@/lib/videoStyle";
import { BLEND, findBlends } from "./blends";
import { TEXT, TEXT_LEAST_FRAMES, findTextChanges, textFrameSize } from "./textChanges";
import { fingerprintBytes } from "./fingerprint";
import { LOOK_FPS, lookFrom, loudnessFrom } from "./look";
import { covers, measurementsFrom, wholeReading, type RawMeasure } from "./measure";
import { mp4Layout, packetsEnd, probeFrom } from "./probe";
import type { ReadingInput } from "./store";
import type { Cost, Measurements } from "./types";
import type { TakenFrame } from "@/lib/videoObservations/look";
import { STILL_LIMITS, takeStills } from "@/lib/videoObservations/stills";
import { wavSeconds } from "@/lib/transcribe/limits";

export const READ_LIMITS = { maxBytes: 40_000_000, fetchMs: 20_000, scanMs: 60_000, extentMs: 20_000, lookMs: 30_000, listenMs: 30_000, loudMs: 15_000, listenMaxSec: 300, rate: VOICE_READ_RATE } as const;

/**
 * The longest the timed steps of one read can take in all: the fetch, opening the file, the scan of the picture,
 * the list of its packets, the look, the listen and the loudness. What runs between them (writing the file, the fingerprint, the arithmetic
 * on the sound) is not timed and is short.
 */
const timedMs = (l: Record<"fetchMs" | "extentMs" | "scanMs" | "lookMs" | "listenMs" | "loudMs", number>) => l.fetchMs + l.extentMs + l.scanMs + l.extentMs + l.lookMs + l.listenMs + l.loudMs;
export const READ_MAX_MS = timedMs(READ_LIMITS);

/** The pass that looks for dissolves (./blends.ts): not begun with less than this left of the scan's time, and never at fewer frames a second than this. */
export const BLEND_PASS = { minMs: 3_000, minFps: 8 } as const;

/**
 * The pass that looks for text that changes inside a shot (./textChanges.ts): run only after the pass for dissolves
 * gave its answer (so a dissolve it missed is never the only thing between a change of text and a change of shot it
 * was not told of), in what is then left of the scan's own time, and not begun with less than `minMs` left. Its
 * search is stopped when the scan's time is used up, and then nothing about text is kept.
 */
export const TEXT_PASS = { minMs: 3_000 } as const;

/**
 * The speech detector (lib/voiceRead.ts) runs on the sound after it is decoded, in what is left of the listen's own
 * time (READ_LIMITS.listenMs). It is not begun with less than `minMs` left, and it is stopped at its first check
 * after the listen's time is used up: then nothing about speech is kept. So the listen can run past its time by the
 * gap between two checks (a fraction of a second: lib/voiceRead.ts STOP_EVERY), which the job's own margin covers. The sound is
 * decoded at the rate the detector was made for (READ_LIMITS.rate is VOICE_READ_RATE).
 */
export const VOICE_PASS = {
  minMs: 1_000,
  /**
   * Sound shorter than this is not given to the speech detector: under about half a second it answers "no voice"
   * without examining anything (lib/voiceRead.ts returns early), and that would be kept as a judgement it never made.
   */
  minSoundSec: 1,
} as const;

/**
 * Stills, where a caller asks for some (ReadDeps.stills): taken last, in whatever is left of the read's own time
 * (READ_MAX_MS, or less for a caller with tighter limits), so a read with stills can take no longer than a read
 * without. A read that used its time gets none.
 */
export const READ_STILLS = {
  /** The longest the caller's choice of moments is waited for. */
  askMs: 3_000,
} as const;
export const STILLS_NOTES = {
  noTime: "The read used all of its time, so no still was taken.",
  notChosen: "The moments to take stills at could not be chosen in time, so none was taken.",
} as const;

export const READ_NOTES = {
  noSound: "The file has no sound track.",
  soundNotRead: "The sound could not be read, so nothing about it was measured.",
  soundTooLong: (sec: number) => `Only the first ${sec} seconds of sound can be measured at once and this video is longer, so no share of silence and no loudness were measured, and speech and music were not judged.`,
  soundShort: (heard: number, length: number) => `The sound that could be read is ${heard} seconds and the video is ${length}, so no share of silence and no loudness were measured, and speech and music were not judged.`,
  soundPast: (heard: number, length: number) => `The sound runs past the length the video states (${heard} seconds were read and the video states ${length}), so no share of silence and no loudness were measured, and speech and music were not judged.`,
  noLengthForSound: "The video's length is not known, so no share of silence and no loudness were measured, and speech and music were not judged.",
  scanStopped: "The scan of the picture was stopped before it finished (it took too long, or printed more than is kept), so no cut or shot length was measured.",
  extentUnknown: "Where the picture in the file ends could not be read, so no cut or shot length was measured.",
  voiceNoTime: "Reading the sound left too little time for the speech detector, so whether someone speaks was not judged.",
  voiceTooShort: "The sound is too short for the speech detector, so whether someone speaks was not judged.",
  voiceStopped: "The speech detector did not finish in the time the listen has, so whether someone speaks was not judged.",
  lookNotTried: "The scan of the picture was stopped before it finished, so its brightness and colour were not measured either.",
  lookNoLength: "The video's length is not known, so nothing says a measurement of its picture covers it, and its brightness and colour were not measured.",
  lookPartPicture: (picture: number, length: number) => `The picture runs for ${picture} of the video's ${length} seconds, so its brightness and colour were not measured as the video's.`,
  lookPastLength: (picture: number, length: number) => `The picture runs for ${picture} seconds and the video states a length of ${length}, so its brightness and colour were not measured as the video's.`,
  lookStopped: "Measuring the picture's brightness and colour was stopped before it finished (it took too long, or printed more than is kept), so neither was measured.",
  lookNotRead: "The pass that measures the picture's brightness and colour ended in an error, so neither was measured.",
  lookNoFrames: "The pass that measures the picture's brightness and colour gave no frame it could read, so neither was measured.",
  lookShort: "The frames measured for brightness and colour stop too far short of the end of the picture, so neither was measured.",
  lookHdr: "This file's picture is HDR, whose brightness and colour SOCIA does not measure.",
  blendsTooLong: (sec: number) => `Dissolves are looked for only in videos of up to ${sec} seconds and this one is longer, so only cuts were found.`,
  blendsNoTime: "The scan of the picture left too little time to look for dissolves, so only cuts were found.",
  blendsNotRead: "The pass that looks for dissolves did not finish or did not reach the end of the picture, so only cuts were found.",
  textNotTried: "Changes to on-screen text within a shot were not looked for in this video.",
  textNoSize: "The file does not state its picture size, so changes to on-screen text within a shot were not looked for.",
  textNoTime: "Reading this video left too little time to look for changes to on-screen text within a shot.",
  textNotRead: "Changes to on-screen text within a shot could not be looked for in this video's picture.",
  textStopped: "Looking for changes to on-screen text within a shot took too long, so none were kept.",
  textTooShort: "This video is too short to look for changes to on-screen text within a shot.",
  loudNotRead: "How loud the sound is could not be measured.",
  noLoudness: "No loudness was measured: the sound is shorter than the 0.4 seconds a loudness measurement works on, or nothing in it is loud enough.",
} as const;

/** The version of this reader. Raised when it measures more or measures differently, so rows read by an older one can be found. */
export const READER_VERSION = 5;

export type FileReading = {
  /** As ./measure.ts wholeReading says of the measurements: completed, or partial when the cuts or the silence are missing or cover only part of the video. */
  status: "completed" | "partial";
  fingerprint: string;
  measurements: Measurements;
  limitations: string[];
  /** What SOCIA really had of the file. */
  had: { footage: boolean; audio: boolean };
  /** Measured, never estimated: wall-clock seconds of work and bytes fetched. */
  cost: Cost;
  /**
   * Only when the caller asked for stills: how many moments it chose, the stills that could be taken (in memory
   * only: readingInput leaves them out, and nothing stores them), and why none was tried where none was.
   */
  stills?: { asked: number; taken: TakenFrame[]; note?: string };
};

/** A file that was not read, why, and what the try cost (seconds of work, bytes fetched before it stopped). */
export type ReadFailure = { ok: false; reason: "not_allowed" | "no_ffmpeg" | "fetch_failed" | "too_large" | "not_a_video" | "unsupported" | "undecodable" | "read_failed"; detail: string; cost: Cost };
export type ReadResult = { ok: true; data: FileReading } | ReadFailure;

/** What one run of the tool gave: its output, its log, its exit code (0 for a clean finish; null when it was stopped or could not be run at all), and whether it was stopped (time or size). */
export type Ran = { out: Buffer; err: string; code: number | null; stopped: boolean };

export type ReadDeps = {
  /** Which addresses may be fetched; null refuses. Default: Instagram's and Facebook's media hosts (lib/nicheScan/frames.ts readableVideo). A caller that passes its own takes that decision on itself. */
  allowed?: (url: string) => URL | null;
  fetchImpl?: typeof fetch;
  /** The ffmpeg binary; default the one shipped with the route. */
  bin?: string | null;
  now?: () => number;
  /** Runs the tool; default the real one. For tests of what happens when it fails or is stopped part way. */
  exec?: (bin: string, args: string[], timeout: number, maxBuffer: number) => Promise<Ran>;
  /** Tighter limits than READ_LIMITS, for a caller with less time or room. */
  limits?: Partial<Record<Exclude<keyof typeof READ_LIMITS, "rate">, number>>;
  /**
   * The moments to take a still at, in seconds from the start, chosen from what was just measured (Phase 3, part
   * 14: lib/editingDna/framePlan.ts chooses them, lib/videoObservations/stills.ts takes them). The file is on this
   * server only for the length of a read, so this pass is the one moment a still can be taken. Not passed, or an
   * empty list: no still is taken and the read is what it was. The fingerprint is given so a caller can first see
   * whether the video was already looked at, and ask for nothing.
   */
  stills?: (a: { measurements: Measurements; fingerprint: string }) => number[] | Promise<number[]>;
};

/** What `p` gives, or null when it throws or takes longer than `ms`. */
const within = <T>(p: () => T | Promise<T>, ms: number): Promise<T | null> =>
  new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms);
    const end = (v: T | null) => { clearTimeout(timer); resolve(v); };
    try { Promise.resolve(p()).then(end, () => end(null)); } catch { end(null); }
  });

const run = (bin: string, args: string[], timeout: number, maxBuffer: number) =>
  new Promise<Ran>((resolve) => {
    execFile(bin, args, { encoding: "buffer", timeout, maxBuffer }, (error, stdout, stderr) => {
      const e = error as (Error & { killed?: boolean; code?: unknown }) | null;
      const stopped = Boolean(e && (e.killed || e.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER"));
      resolve({ out: stdout as Buffer, err: String(stderr ?? ""), code: e ? (typeof e.code === "number" ? e.code : null) : 0, stopped });
    });
  });

/** The body and how many bytes arrived; `bytes` is null as soon as it passes `max`: an oversized file is never held whole. */
async function bodyUpTo(res: Response, max: number): Promise<{ bytes: Uint8Array | null; fetched: number }> {
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > max) { await res.body?.cancel().catch(() => undefined); return { bytes: null, fetched: 0 }; }
  const reader = res.body?.getReader();
  if (!reader) { const all = new Uint8Array(await res.arrayBuffer()); return { bytes: all.byteLength > max ? null : all, fetched: all.byteLength }; }
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) { await reader.cancel().catch(() => undefined); return { bytes: null, fetched: total }; }
    chunks.push(value);
  }
  const all = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) { all.set(c, off); off += c.byteLength; }
  return { bytes: all, fetched: total };
}

/**
 * Fetches a video file and measures it. The file is kept only for the length
 * of this call, in a private temporary folder that is removed before it
 * returns, whatever happens. Never throws.
 */
export async function readVideoFile(url: string, deps: ReadDeps = {}): Promise<ReadResult> {
  const now = deps.now ?? Date.now;
  const exec = deps.exec ?? run;
  // A caller can only tighten: a limit that is larger than the reader's own, or not a positive number, is ignored.
  const L: Record<keyof typeof READ_LIMITS, number> = { ...READ_LIMITS };
  for (const [k, v] of Object.entries(deps.limits ?? {}) as [Exclude<keyof typeof READ_LIMITS, "rate">, number][]) if (k in READ_LIMITS && k !== ("rate" as string) && typeof v === "number" && v > 0 && v < READ_LIMITS[k]) L[k] = v;
  const started = now();
  let fetched = 0;
  const cost = (): Cost => ({ seconds: Math.max(0, Math.round((now() - started) / 10) / 100), ...(fetched > 0 ? { bytes: fetched } : {}) });
  const fail = (reason: ReadFailure["reason"], detail: string): ReadFailure => ({ ok: false, reason, detail, cost: cost() });

  const target = (deps.allowed ?? readableVideo)(url);
  if (!target) return fail("not_allowed", "SOCIA may not fetch a file from this address.");
  const bin = deps.bin === undefined ? await ffmpeg() : deps.bin;
  if (!bin) return fail("no_ffmpeg", "The tool that reads video files is not available here.");

  let bytes: Uint8Array | null;
  try {
    // A redirect is refused, so the file comes from the address that was checked and no other.
    const res = await (deps.fetchImpl ?? fetch)(target, { signal: AbortSignal.timeout(L.fetchMs), redirect: "error" });
    if (!res.ok) { await res.body?.cancel().catch(() => undefined); return fail("fetch_failed", `The file could not be fetched (status ${res.status}).`); }
    const body = await bodyUpTo(res, L.maxBytes);
    fetched = body.fetched;
    bytes = body.bytes;
  } catch {
    return fail("fetch_failed", "The file could not be fetched.");
  }
  if (!bytes) return fail("too_large", `The file is larger than ${Math.round(L.maxBytes / 1_000_000)} MB, which is the most SOCIA reads.`);
  if (!bytes.byteLength) return fail("fetch_failed", "The file came back empty.");

  let dir: string | null = null;
  let file = "";
  try {
    dir = await mkdtemp(join(tmpdir(), "dna-read-"));
    file = join(dir, "video");
    await writeFile(file, bytes);
  } catch {
    if (dir) await rm(dir, { recursive: true, force: true }).catch(() => undefined);
    return fail("read_failed", "The file could not be kept for reading.");
  }
  try {
    const limitations: string[] = [];

    // What the file says about itself. (Given no output to write, the tool prints this and ends; its exit status says nothing here.)
    const opened = await exec(bin, ["-hide_banner", "-nostdin", "-i", file], L.extentMs, 5_000_000);
    if (opened.stopped) return fail("read_failed", "The file could not be opened in time.");
    if (opened.code === null) return fail("read_failed", "The tool that reads video files could not be run.");
    const probe = probeFrom(opened.err);
    if (!probe.hasVideo || probe.videoIndex == null) return fail("not_a_video", "The file holds no picture SOCIA can read.");
    if (!probe.formats.some((f) => f === "mp4" || f === "mov")) return fail("unsupported", "Only MP4 and MOV files are read. Other kinds do not let a whole file be told from one cut off part way.");
    // Before any measuring: is all of the file here? Its own boxes say (./probe.ts mp4Layout). A file written in
    // fragments only ever says how long the fragments that are present are, and a file whose media "runs to the
    // end" says nothing about where the end should be, so neither is read at all. A file whose boxes do not account
    // for every byte, that has no description of the whole video, or whose description points at media that is not
    // in the file, is not all there.
    const layout = mp4Layout(bytes);
    if (!layout.boxes) return fail("unsupported", "Only MP4 and MOV files are read. Other kinds do not let a whole file be told from one cut off part way.");
    if (layout.fragmented) return fail("unsupported", "This file is written in fragments, which does not let a whole file be told from one cut off part way, so it is not read.");
    if (layout.openEnded) return fail("unsupported", "This file does not say how long its media is, which does not let a whole file be told from one cut off part way, so it is not read.");
    if (!layout.whole || !layout.described || !layout.media) return fail("undecodable", "The file's own layout does not account for all of it: it is cut off, or holds something that is not part of the video. It was not measured.");
    const picture = `0:${probe.videoIndex}`;

    // The cuts: the scene filter logs each one. -xerror makes any error in decoding end the pass with a failure
    // instead of being skipped over.
    // Timed with a clock that only goes forward, so a correction of the wall clock during the scan cannot make the
    // scan look shorter than it was (a caller's own clock, where one is handed in, is used as it is).
    const elapsed = deps.now ?? (() => performance.now());
    const scanBegan = elapsed();
    const scan = await exec(bin, ["-hide_banner", "-nostdin", "-xerror", "-i", file, "-map", picture, "-an", "-vf", "select='gt(scene,0.3)',showinfo", "-f", "null", "-"], L.scanMs, 30_000_000);
    // What the scan took, by this read's clock. A clock that stepped back, or is not a number, says nothing: then
    // the scan is taken to have used all its time, so the pass after it is never given more than the scan had.
    const took = elapsed() - scanBegan;
    // In whole milliseconds, rounded up: what is left for the pass after it is then a whole number, as a time limit must be.
    const scanTook = Number.isFinite(took) && took >= 0 ? Math.ceil(took) : L.scanMs;
    // The picture could not be decoded to the end: nothing is said about a picture SOCIA did not see whole.
    if (!scan.stopped && scan.code !== 0) return fail("undecodable", "The file's picture could not be decoded to the end, so it was not measured.");

    const raw: RawMeasure = { durationSec: probe.durationSec, width: probe.width, height: probe.height, fps: probe.fps, cutTimes: null, hasAudio: probe.hasAudio };
    // Neither leaves room for the passes for dissolves and for text: the second says so too.
    if (scan.stopped) limitations.push(READ_NOTES.scanStopped, READ_NOTES.textNotTried);
    else {
      // Where the picture really ends, from the same stream's packets, without decoding. The cuts are kept only when
      // that could be read, and shot lengths are measured to there, not to the file's stated length.
      const packets = await exec(bin, ["-hide_banner", "-nostdin", "-loglevel", "error", "-i", file, "-map", picture, "-c", "copy", "-f", "framecrc", "-"], L.extentMs, 30_000_000);
      const list = packets.out.toString("latin1");
      const pictureSec = packets.code === 0 ? packetsEnd(list) : null;
      // The pass finished cleanly and found no picture data at all: there is no picture in this file to have read.
      if (packets.code === 0 && !/^0,\s*-?\d+,/m.test(list)) return fail("undecodable", "The file holds no picture data, so it was not measured.");
      if (pictureSec == null) limitations.push(READ_NOTES.extentUnknown, READ_NOTES.textNotTried);
      else {
        raw.cutTimes = cutTimes(scan.err);
        raw.pictureSec = pictureSec;
        // Dissolves: the scene filter finds a change of shot only where the picture changes all at once, so an edit
        // that mixes its shots into one another reads as one long shot. The whole picture again, as small grey
        // frames, looked through for stretches that are a mix of the picture before and the picture after
        // (./blends.ts). It runs in what is left of the scan's own time, so a read takes no longer than it could
        // before; a video too long for it, or a scan that left too little time, keeps its cuts and says so.
        const end = pictureSec;
        if (!(end <= BLEND.maxSec)) limitations.push(READ_NOTES.blendsTooLong(BLEND.maxSec));
        else if (L.scanMs - scanTook < BLEND_PASS.minMs) limitations.push(READ_NOTES.blendsNoTime);
        else {
          const rate = Math.min(BLEND.maxFps, Math.max(BLEND_PASS.minFps, Math.round(probe.fps ?? BLEND.maxFps)));
          const size = BLEND.width * BLEND.height;
          const grey = await exec(bin, ["-hide_banner", "-nostdin", "-loglevel", "error", "-xerror", "-i", file, "-map", picture, "-an", "-vf", `fps=${rate},scale=${BLEND.width}:${BLEND.height},format=gray`, "-f", "rawvideo", "pipe:1"], L.scanMs - scanTook, Math.ceil((BLEND.maxSec + 2) * rate) * size + 1_000_000);
          const frames = Math.floor(grey.out.length / size);
          // The frames must reach the end of the picture, as everything else here must: part of a video's blends are not the video's.
          if (grey.stopped || grey.code !== 0 || !frames || !covers(frames / rate, end)) limitations.push(READ_NOTES.blendsNotRead);
          else raw.blends = findBlends(new Uint8Array(grey.out.buffer, grey.out.byteOffset, frames * size), { width: BLEND.width, height: BLEND.height, fps: rate, cuts: raw.cutTimes });
        }
        // Text that changes inside a shot: a caption replaced, or text that appears or goes, while the shot goes on,
        // which no change of shot marks for the frame plan to look at. The picture once more, as small grey frames in
        // its own shape, a few a second (./textChanges.ts). Only after the dissolves were looked for, and in what is
        // left of the scan's own time, as they are: a read takes no longer than it could before.
        if (!raw.blends) limitations.push(READ_NOTES.textNotTried);
        else {
          const box = textFrameSize(probe.width, probe.height);
          // What the scan and the pass for dissolves have used, by the same clock; one that stepped back, or is not a number, has used it all.
          const used = () => { const t = elapsed() - scanBegan; return Number.isFinite(t) && t >= 0 ? Math.ceil(t) : L.scanMs; };
          if (!box) limitations.push(READ_NOTES.textNoSize);
          else if (L.scanMs - used() < TEXT_PASS.minMs) limitations.push(READ_NOTES.textNoTime);
          else {
            const size = box.width * box.height;
            const pic = await exec(bin, ["-hide_banner", "-nostdin", "-loglevel", "error", "-xerror", "-i", file, "-map", picture, "-an", "-vf", `fps=${TEXT.fps},scale=${box.width}:${box.height},format=gray`, "-f", "rawvideo", "pipe:1"], L.scanMs - used(), Math.ceil((TEXT.maxSec + 2) * TEXT.fps) * size + 1_000_000);
            const frames = Math.floor(pic.out.length / size);
            if (pic.stopped || pic.code !== 0 || !frames || !covers(frames / TEXT.fps, end)) limitations.push(READ_NOTES.textNotRead);
            // Too few frames for a stretch on each side of a moment: nothing could have been found, which is not "none found".
            else if (frames < TEXT_LEAST_FRAMES) limitations.push(READ_NOTES.textTooShort);
            else {
              const found = findTextChanges(new Uint8Array(pic.out.buffer, pic.out.byteOffset, frames * size), { ...box, fps: TEXT.fps, cuts: raw.cutTimes, blends: raw.blends, stop: () => used() >= L.scanMs });
              if (found) raw.textChanges = found;
              else limitations.push(READ_NOTES.textStopped);
            }
          }
        }
      }
    }

    // How the picture measures: a few frames a second of the whole video, made small, 8 bits deep and brought into
    // the broadcast range and one colour matrix, so every file is measured against the same scale (./look.ts).
    // An average over part of a video is not the video's, so the look is tried only when the scan finished (a
    // picture too slow to scan is too slow for this) and given only when three things hold: the video states its
    // length; its picture runs to that length (a picture that stops well short of it is part of the video, and
    // its cuts are marked partial for the same reason); and the frames measured reach the end.
    const length = probe.durationSec;
    if (probe.hdr) limitations.push(READ_NOTES.lookHdr);
    else if (scan.stopped) limitations.push(READ_NOTES.lookNotTried);
    else if (length == null) limitations.push(READ_NOTES.lookNoLength);
    else if (raw.pictureSec != null && !covers(raw.pictureSec, length)) limitations.push(READ_NOTES.lookPartPicture(Math.round(raw.pictureSec * 100) / 100, Math.round(length * 100) / 100));
    // The other way round: a picture that runs well past the stated length. Which of the two the video is cannot be
    // told from here, and an average over 30 seconds of picture is not the look of a video that states 10 (the
    // pace refuses the same file for the same reason: ./pace.ts pictureRunsPast).
    else if (raw.pictureSec != null && !covers(length, raw.pictureSec)) limitations.push(READ_NOTES.lookPastLength(Math.round(raw.pictureSec * 100) / 100, Math.round(length * 100) / 100));
    else {
      // `eof_action=pass` gives a picture shorter than the gap between two frames its one frame.
      const look = await exec(bin, ["-hide_banner", "-nostdin", "-loglevel", "error", "-xerror", "-i", file, "-map", picture, "-an", "-vf", `fps=${LOOK_FPS}:eof_action=pass,scale=160:-2:out_range=tv:out_color_matrix=bt709,format=yuv420p,signalstats,metadata=mode=print:file=-`, "-f", "null", "-"], L.lookMs, 20_000_000);
      const stats = look.code === 0 ? lookFrom(look.out.toString("latin1")) : null;
      // Where the picture ends: read from its packets when that could be, else the length the video states.
      const end = raw.pictureSec ?? length;
      if (look.stopped) limitations.push(READ_NOTES.lookStopped);
      else if (look.code !== 0) limitations.push(READ_NOTES.lookNotRead);
      else if (!stats) limitations.push(READ_NOTES.lookNoFrames);
      // The last frame taken stands for the stretch up to the next one that would have been (1 / LOOK_FPS seconds);
      // from there the frames must cover the picture as everything else here must (./measure.ts covers).
      else if (!covers(stats.lastSec + 1 / LOOK_FPS, end)) limitations.push(READ_NOTES.lookShort);
      else raw.look = stats;
    }

    let heard = false;
    if (probe.hasAudio) {
      // The listen's time runs from here, by the same clock as the scan's: the decode below and the speech detector after it share it.
      const listenBegan = elapsed();
      const pcm = await exec(bin, ["-hide_banner", "-nostdin", "-loglevel", "error", "-xerror", "-t", String(L.listenMaxSec), "-i", file, "-map", "0:a:0", "-ac", "1", "-ar", String(L.rate), "-f", "f32le", "pipe:1"], L.listenMs, L.listenMaxSec * L.rate * 4 + 1_000_000);
      const n = Math.floor(pcm.out.length / 4);
      const seconds = Math.round((n / L.rate) * 100) / 100;
      // Anything but a clean finish: an error, or stopped for time or size (which leaves no exit code).
      if (pcm.code !== 0) limitations.push(READ_NOTES.soundNotRead);
      else {
        heard = true;
        // The share is of sound that covers the video, or it is not given: a share over part of the video is not the video's.
        if (probe.durationSec == null) limitations.push(READ_NOTES.noLengthForSound);
        else if (probe.durationSec > L.listenMaxSec) limitations.push(READ_NOTES.soundTooLong(L.listenMaxSec));
        else if (!covers(seconds, probe.durationSec)) limitations.push(READ_NOTES.soundShort(seconds, Math.round(probe.durationSec * 100) / 100));
        // Sound that runs well past the stated length is not that video's sound either (the listen stops at the most it may hear, so "at least").
        else if (!covers(probe.durationSec, seconds)) limitations.push(READ_NOTES.soundPast(seconds, Math.round(probe.durationSec * 100) / 100));
        else {
          // Copied so the samples start on a 4-byte boundary.
          const samples = new Float32Array(pcm.out.buffer.slice(pcm.out.byteOffset, pcm.out.byteOffset + n * 4));
          const heardAs = analyzeAudio(samples, L.rate);
          const audible = heardAs.audibleRatio;
          if (Number.isFinite(audible)) raw.silenceShare = Math.min(1, Math.max(0, 1 - audible));
          // Whether music is likely: the detector's own judgement of the same sound, worked out in the same call.
          raw.music = { likely: heardAs.musicLikely, score: heardAs.musicScore };
          // Whether someone likely speaks: in what is left of the listen's time, stopped when that is used up. A
          // clock that stepped back, or is not a number, is taken to have used it all, as for the dissolves.
          const used = () => { const t = elapsed() - listenBegan; return Number.isFinite(t) && t >= 0 ? t : L.listenMs; };
          if (samples.length < VOICE_PASS.minSoundSec * VOICE_READ_RATE) limitations.push(READ_NOTES.voiceTooShort);
          else if (L.listenMs - used() < VOICE_PASS.minMs) limitations.push(READ_NOTES.voiceNoTime);
          else {
            const voice = readVoiceUntil(samples, VOICE_READ_RATE, () => used() >= L.listenMs);
            if (voice) raw.speech = { likely: voice.speech, glideShare: voice.speechShare };
            else limitations.push(READ_NOTES.voiceStopped);
          }
          // How loud it is, on the file's own sound as it is (not the single channel listened to above), under the
          // same condition: sound that covers the video.
          const loud = await exec(bin, ["-hide_banner", "-nostdin", "-nostats", "-xerror", "-i", file, "-map", "0:a:0", "-vn", "-af", "ebur128=peak=true:framelog=quiet", "-f", "null", "-"], L.loudMs, 5_000_000);
          if (loud.code !== 0) limitations.push(READ_NOTES.loudNotRead);
          else {
            // No summary, or one that cannot be read, is a pass that told nothing; the tool's floor is its way of
            // saying it measured no loudness.
            const loudness = loudnessFrom(loud.err);
            if (loudness === null) limitations.push(READ_NOTES.loudNotRead);
            else if (loudness === "none") limitations.push(READ_NOTES.noLoudness);
            else raw.loudness = loudness;
          }
        }
      }
    } else if (probe.hasAudio === false) limitations.push(READ_NOTES.noSound);

    const measured = measurementsFrom(raw);
    limitations.push(...measured.limitations);
    const fingerprint = fingerprintBytes(bytes);

    // Stills, last, and only for a caller that asks: from the picture that was measured, in what is left of the
    // read's own time. Nothing about them goes into the measurements or the limitations: a still is not a measurement.
    let stills: FileReading["stills"];
    const choose = deps.stills;
    if (choose) {
      const left = () => timedMs(L) - (now() - started);
      const times = left() > 0 ? await within(() => choose({ measurements: measured.measurements, fingerprint }), Math.min(READ_STILLS.askMs, left())) : null;
      if (!Array.isArray(times)) stills = { asked: 0, taken: [], note: left() > 0 ? STILLS_NOTES.notChosen : STILLS_NOTES.noTime };
      else {
        const asked = times.filter((t) => typeof t === "number" && Number.isFinite(t) && t >= 0);
        if (!asked.length) stills = { asked: 0, taken: [] };
        else if (left() <= 0) stills = { asked: asked.length, taken: [], note: STILLS_NOTES.noTime };
        else stills = { asked: asked.length, taken: await takeStills(bin, file, asked, exec, { now, picture, limits: { allMs: left() } }) };
      }
    }
    return {
      ok: true,
      data: {
        status: wholeReading(measured.measurements) ? "completed" : "partial",
        fingerprint,
        measurements: measured.measurements,
        limitations: Array.from(new Set(limitations)),
        had: { footage: true, audio: heard },
        cost: cost(),
        ...(stills ? { stills } : {}),
      },
    };
  } catch {
    return fail("read_failed", "The file could not be read.");
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/** The longest the timed steps of taking stills from a file again can take: the fetch, opening the file, the stills. */
export const STILLS_AGAIN_MAX_MS = READ_LIMITS.fetchMs + READ_LIMITS.extentMs + STILL_LIMITS.allMs;

export type StillsAgain =
  | { ok: true; taken: TakenFrame[]; asked: number; cost: Cost }
  /**
   * `changed`: the file at the address is not the file that was read (another fingerprint), so no still was taken.
   * `no_time`: the fetch and the opening used up the time this has, so no still was tried: that says something
   * about this server or the network at that moment, and nothing about the file.
   */
  | { ok: false; reason: ReadFailure["reason"] | "changed" | "no_time"; detail: string; cost: Cost };

/**
 * Stills from a file that was already read, without measuring it again (Phase 3, workstream A: a look at a video
 * that has completed technical analysis). The file is fetched under the same rules as a read (the same addresses,
 * no redirect, the same size limit), and nothing is taken from it unless it is the very file that was read: its
 * fingerprint must be the one on record. Then the stills are taken from the picture a read measures (the first
 * the file lists). The file is on this server only for the length of this call. Never throws.
 */
export async function stillsOfFile(url: string, a: { fingerprint: string; times: number[] }, deps: Pick<ReadDeps, "allowed" | "fetchImpl" | "bin" | "now" | "exec"> = {}): Promise<StillsAgain> {
  const now = deps.now ?? Date.now;
  const exec = deps.exec ?? run;
  const started = now();
  let fetched = 0;
  const cost = (): Cost => ({ seconds: Math.max(0, Math.round((now() - started) / 10) / 100), ...(fetched > 0 ? { bytes: fetched } : {}) });
  const fail = (reason: Extract<StillsAgain, { ok: false }>["reason"], detail: string): StillsAgain => ({ ok: false, reason, detail, cost: cost() });
  const times = a.times.filter((t) => typeof t === "number" && Number.isFinite(t) && t >= 0);
  if (!times.length) return { ok: true, taken: [], asked: 0, cost: cost() };

  const had = await fileAgain(url, a.fingerprint, deps, "no still was taken from it");
  fetched = had.fetched;
  if (!had.ok) return fail(had.reason, had.detail);
  const { bin, bytes } = had;

  let dir: string | null = null;
  try {
    dir = await mkdtemp(join(tmpdir(), "dna-read-"));
    const file = join(dir, "video");
    await writeFile(file, bytes);
    const opened = await exec(bin, ["-hide_banner", "-nostdin", "-i", file], READ_LIMITS.extentMs, 5_000_000);
    if (opened.stopped || opened.code === null) return fail("read_failed", "The file could not be opened in time.");
    const probe = probeFrom(opened.err);
    if (!probe.hasVideo || probe.videoIndex == null) return fail("not_a_video", "The file holds no picture SOCIA can read.");
    const left = STILLS_AGAIN_MAX_MS - (now() - started);
    if (left <= 0) return fail("no_time", "Fetching and opening the file used up the time there was, so no still was tried.");
    const taken = await takeStills(bin, file, times, exec, { now, picture: `0:${probe.videoIndex}`, limits: { allMs: left } });
    return { ok: true, taken, asked: times.length, cost: cost() };
  } catch {
    return fail("read_failed", "The file could not be read.");
  } finally {
    if (dir) await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/**
 * The file at `url` again, under the same rules as a read (the same addresses, no redirect, the same size limit),
 * and only if it is the very file that was read: its fingerprint must be the one on record. `what` ends the sentence
 * said when it is not ("..., so <what>."). `fetched`: the bytes that arrived, whatever came of it.
 */
async function fileAgain(url: string, fingerprint: string, deps: Pick<ReadDeps, "allowed" | "fetchImpl" | "bin">, what: string): Promise<{ ok: true; bin: string; bytes: Uint8Array; fetched: number } | { ok: false; reason: ReadFailure["reason"] | "changed"; detail: string; fetched: number }> {
  const target = (deps.allowed ?? readableVideo)(url);
  if (!target) return { ok: false, reason: "not_allowed", detail: "SOCIA may not fetch a file from this address.", fetched: 0 };
  const bin = deps.bin === undefined ? await ffmpeg() : deps.bin;
  if (!bin) return { ok: false, reason: "no_ffmpeg", detail: "The tool that reads video files is not available here.", fetched: 0 };
  let bytes: Uint8Array | null;
  let fetched = 0;
  try {
    const res = await (deps.fetchImpl ?? fetch)(target, { signal: AbortSignal.timeout(READ_LIMITS.fetchMs), redirect: "error" });
    if (!res.ok) { await res.body?.cancel().catch(() => undefined); return { ok: false, reason: "fetch_failed", detail: `The file could not be fetched (status ${res.status}).`, fetched: 0 }; }
    const body = await bodyUpTo(res, READ_LIMITS.maxBytes);
    fetched = body.fetched;
    bytes = body.bytes;
  } catch {
    return { ok: false, reason: "fetch_failed", detail: "The file could not be fetched.", fetched };
  }
  if (!bytes) return { ok: false, reason: "too_large", detail: `The file is larger than ${Math.round(READ_LIMITS.maxBytes / 1_000_000)} MB, which is the most SOCIA reads.`, fetched };
  if (!bytes.byteLength) return { ok: false, reason: "fetch_failed", detail: "The file came back empty.", fetched };
  // What is taken is evidence for the video that was read, so it is taken only from that very file.
  if (fingerprintBytes(bytes) !== fingerprint) return { ok: false, reason: "changed", detail: `The file at this address is not the file that was read, so ${what}.`, fetched };
  return { ok: true, bin, bytes, fetched };
}

/**
 * The sound a recogniser is sent (lib/videoObservations/listen.ts): one channel, at the rate the reader listens at,
 * 16 bits a sample, as a WAV file. The same format the editor's browser uploads for a transcript
 * (lib/transcribe/limits.ts isExpectedWav), so its length is its size (wavSeconds).
 */
export const SOUND_AGAIN = { rate: 16_000, maxSec: READ_LIMITS.listenMaxSec } as const;
/** The longest the timed steps of taking the sound from a file again can take: the fetch, opening the file, decoding the sound. */
export const SOUND_AGAIN_MAX_MS = READ_LIMITS.fetchMs + READ_LIMITS.extentMs + READ_LIMITS.listenMs;

export type SoundAgain =
  /** `wav`: the whole file, header and all, held in memory only. `seconds`: its length, from its size. `videoSec`: the length the video states. */
  | { ok: true; wav: Uint8Array; seconds: number; videoSec: number; cost: Cost }
  /**
   * `changed`: not the file that was read. `no_sound`: it has no sound track. `too_long`: over the most the reader
   * hears at once, or its length is not stated. `not_covered`: the sound that could be decoded does not cover the
   * video, or runs past it. `no_time`: fetching and opening the file left no time to decode the sound (this server
   * or the network at that moment, not the file).
   */
  | { ok: false; reason: ReadFailure["reason"] | "changed" | "no_time" | "no_sound" | "too_long" | "not_covered"; detail: string; cost: Cost };

/** A 44-byte header for `dataBytes` of one channel of 16-bit samples at SOUND_AGAIN.rate. Pure. */
export function wavHeader(dataBytes: number): Uint8Array {
  const h = new Uint8Array(44);
  const dv = new DataView(h.buffer);
  const text = (at: number, s: string) => { for (let i = 0; i < 4; i++) h[at + i] = s.charCodeAt(i); };
  text(0, "RIFF"); dv.setUint32(4, 36 + dataBytes, true); text(8, "WAVE");
  text(12, "fmt "); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
  dv.setUint32(24, SOUND_AGAIN.rate, true); dv.setUint32(28, SOUND_AGAIN.rate * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
  text(36, "data"); dv.setUint32(40, dataBytes, true);
  return h;
}

/**
 * The sound of a file that was already read, for a transcript, without measuring anything again. The file is fetched
 * under the same rules as a read, and nothing is taken from it unless it is the very file that was read (its
 * fingerprint). Its first sound track is decoded to one channel at 16 kHz and given back as a WAV in memory. Refused,
 * with nothing given back: a file with no sound track, a video over SOUND_AGAIN.maxSec (or `maxSec`, which can only
 * be lower) or whose length is not stated, and sound that does not cover the video or runs past it by the reader's
 * own rule (./measure.ts covers). The file is on this server only for the length of this call. Never throws.
 */
export async function soundOfFile(url: string, a: { fingerprint: string; maxSec?: number }, deps: Pick<ReadDeps, "allowed" | "fetchImpl" | "bin" | "now" | "exec"> = {}): Promise<SoundAgain> {
  const now = deps.now ?? Date.now;
  const exec = deps.exec ?? run;
  const started = now();
  let fetched = 0;
  const cost = (): Cost => ({ seconds: Math.max(0, Math.round((now() - started) / 10) / 100), ...(fetched > 0 ? { bytes: fetched } : {}) });
  const fail = (reason: Extract<SoundAgain, { ok: false }>["reason"], detail: string): SoundAgain => ({ ok: false, reason, detail, cost: cost() });
  const maxSec = typeof a.maxSec === "number" && a.maxSec > 0 && a.maxSec < SOUND_AGAIN.maxSec ? a.maxSec : SOUND_AGAIN.maxSec;

  const had = await fileAgain(url, a.fingerprint, deps, "no sound was taken from it");
  fetched = had.fetched;
  if (!had.ok) return fail(had.reason, had.detail);
  const { bin, bytes } = had;

  let dir: string | null = null;
  try {
    dir = await mkdtemp(join(tmpdir(), "dna-read-"));
    const file = join(dir, "video");
    await writeFile(file, bytes);
    const opened = await exec(bin, ["-hide_banner", "-nostdin", "-i", file], READ_LIMITS.extentMs, 5_000_000);
    if (opened.stopped || opened.code === null) return fail("read_failed", "The file could not be opened in time.");
    const probe = probeFrom(opened.err);
    if (!probe.hasAudio) return fail("no_sound", READ_NOTES.noSound);
    const length = probe.durationSec;
    if (length == null) return fail("too_long", "The video's length is not stated, so nothing says its sound covers it, and no sound was taken.");
    if (length > maxSec) return fail("too_long", `The video is longer than ${maxSec} seconds, the most SOCIA hears at once, so no sound was taken.`);
    const left = SOUND_AGAIN_MAX_MS - (now() - started);
    if (left <= 0) return fail("no_time", "Fetching and opening the file used up the time there was, so the sound was not decoded.");
    // Decoded a little past the stated length, so sound that runs past it is seen to.
    const pcm = await exec(bin, ["-hide_banner", "-nostdin", "-loglevel", "error", "-xerror", "-t", String(maxSec + 1), "-i", file, "-map", "0:a:0", "-ac", "1", "-ar", String(SOUND_AGAIN.rate), "-f", "s16le", "pipe:1"], Math.min(READ_LIMITS.listenMs, left), (maxSec + 1) * SOUND_AGAIN.rate * 2 + 1_000_000);
    if (pcm.stopped) return fail("no_time", "Decoding the sound was stopped before it finished, so no sound was taken.");
    if (pcm.code !== 0) return fail("read_failed", READ_NOTES.soundNotRead);
    const dataBytes = Math.floor(pcm.out.length / 2) * 2;
    const seconds = Math.round((dataBytes / 2 / SOUND_AGAIN.rate) * 1000) / 1000;
    const r2 = (n: number) => Math.round(n * 100) / 100;
    if (!covers(seconds, length)) return fail("not_covered", `The sound that could be decoded is ${r2(seconds)} seconds and the video is ${r2(length)}, so no sound was taken.`);
    if (!covers(length, seconds)) return fail("not_covered", `The sound runs past the length the video states (${r2(seconds)} seconds were decoded and the video states ${r2(length)}), so no sound was taken.`);
    const wav = new Uint8Array(44 + dataBytes);
    wav.set(wavHeader(dataBytes), 0);
    wav.set(pcm.out.subarray(0, dataBytes), 44);
    return { ok: true, wav, seconds: wavSeconds(wav.byteLength), videoSec: length, cost: cost() };
  } catch {
    return fail("read_failed", "The file could not be read.");
  } finally {
    if (dir) await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/** A reading as the store keeps it (./store.ts saveReading). `at` is when the file was read. Pure. */
export function readingInput(r: FileReading, at: string): ReadingInput {
  return { status: r.status, fingerprint: r.fingerprint, had: r.had, measurements: r.measurements, limitations: r.limitations, cost: r.cost, analysisVersion: READER_VERSION, at };
}
