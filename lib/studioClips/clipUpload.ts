// Adding one clip to a studio project from this browser: identify and measure it, reserve its slot (plan limits are
// checked by the server), then read frames and sound here, convert it when it must be, and upload. The one way clips
// are added: the Content Studio (components/studio/ClipsStudio.tsx) and Guided Creation (components/plan/GuidedShots.tsx)
// both call it, each showing the progress its own way. Client only. No AI call: analysis happens later, once, when
// the footage is understood.
import { isPlanError, type PlanError } from "@/lib/planErrors";
import { uploadMedia } from "@/lib/supabase/uploadMedia";
import { fingerprintFile, ingestClip, probeClip } from "./ingest";
import { SHRINK_ABOVE, UPLOAD_LIMIT_TEXT, needsTranscode, shrinkForUpload } from "./shrink";
import { STUDIO_BUCKET, type StudioClip } from "./types";

export type ClipPaths = { folder: string; source: string; frames: string; audio: string };
export type ClipProbe = Awaited<ReturnType<typeof probeClip>>;
/** A clip with its slot reserved, ready to measure and upload. */
export type RegisteredClip = { file: File; probe: ClipProbe; clip: StudioClip; paths: ClipPaths; reused: boolean };
/** What a step reports while it runs. `thumb` is the first frame, for a preview the caller makes. */
export type ClipProgress = { phase?: "reading" | "registering" | "analyzing" | "uploading"; progress?: number; stageNote?: string | null; durationSec?: number | null; thumb?: Blob };

/** Video files this accepts, by extension when the browser gives no type. */
export const VIDEO_FILE = /\.(mp4|mov|m4v|webm|mkv|avi)$/i;
export const isVideoFile = (f: File) => f.type.startsWith("video/") || VIDEO_FILE.test(f.name);

/** A failure in plain words for the person. Pure. */
export function clipErrCopy(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  if (m === "unsupported") return "Couldn't read this file in the browser. Export it as an H.264 MP4 and add it again.";
  if (m === "too_long") return "Longer than 10 minutes. Trim it first.";
  if (m === "too_short") return "Shorter than a second.";
  return m.replace(/^Upload failed: /, "");
}

/**
 * Step 1: identify and measure the file, and reserve its slot. A duplicate of a clip already in the project, or a
 * refusal by the plan's limits, comes back as such; anything else that fails throws.
 */
export async function registerClipFile(file: File, projectId: string, on: (p: ClipProgress) => void, signal?: AbortSignal):
  Promise<{ ok: true; reg: RegisteredClip } | { ok: false; duplicate: true } | { ok: false; planError: PlanError }> {
  on({ phase: "reading", progress: 0.1 });
  const [fingerprint, probe] = await Promise.all([fingerprintFile(file), probeClip(file)]);
  // Over the limit, or an iPhone HEVC clip: it is converted to H.264 on this device before it uploads.
  const convert = file.size > SHRINK_ABOVE || needsTranscode(probe.codec);
  on({ phase: "registering", progress: 0.3, durationSec: probe.durationSec });
  const res = await fetch("/api/studio/clips", {
    method: "POST", headers: { "content-type": "application/json" }, signal,
    body: JSON.stringify({ projectId, fingerprint, name: file.name, mime: convert ? "video/mp4" : file.type || null, bytes: file.size, durationSec: probe.durationSec, width: probe.width, height: probe.height, recordedAt: file.lastModified ? new Date(file.lastModified).toISOString() : null, ext: convert ? "mp4" : file.name.split(".").pop() }),
  });
  const j = await res.json().catch(() => null);
  if (res.status === 409 && j?.duplicate) return { ok: false, duplicate: true };
  if (!res.ok && !j) throw new Error("SOCIA couldn't be reached. Check your connection and add the clip again.");
  if (!res.ok) {
    if (isPlanError(j)) return { ok: false, planError: j };
    throw new Error(j?.error ?? "Couldn't add this clip.");
  }
  return { ok: true, reg: { file, probe, clip: j.clip as StudioClip, paths: j.paths as ClipPaths, reused: Boolean(j.reused) } };
}

/** Step 2: frames, sound and facts read on this device, the file converted when it must be, then the uploads. */
export async function uploadClipFile(supabase: Parameters<typeof uploadMedia>[0], { file, probe, clip, paths }: RegisteredClip, on: (p: ClipProgress) => void): Promise<StudioClip> {
  on({ phase: "analyzing", progress: 0, stageNote: "Measuring picture and sound" });
  const ingest = await ingestClip(file, probe, (stage, done, total) => on({ progress: total ? done / total : 0, stageNote: stage === "frames" ? "Finding scene changes" : "Reading the sound" }));
  if (ingest.frames[0]) on({ thumb: ingest.frames[0].blob });

  // A clip over the upload limit is made smaller on this device first (lib/studioClips/shrink.ts).
  // An HEVC clip is converted to H.264 whatever its size, so it plays in every browser on the account.
  let send = file;
  const hevc = needsTranscode(probe.codec);
  if (file.size > SHRINK_ABOVE || hevc) {
    on({ phase: "analyzing", progress: 0, stageNote: hevc && file.size <= SHRINK_ABOVE ? "Converting from HEVC so it plays everywhere" : "Making it small enough to upload" });
    const small = await shrinkForUpload(file, probe, (p) => on({ progress: p }), hevc);
    if (!small) throw new Error(file.size > SHRINK_ABOVE ? `This clip is ${Math.round(file.size / 1048576)} MB, over the ${UPLOAD_LIMIT_TEXT} upload limit, and this browser couldn't make it smaller. Export it at 1080p (or a shorter part of it) and add it again.` : "This HEVC clip couldn't be converted in this browser. Export it as an H.264 MP4 (on an iPhone: Settings, Camera, Formats, Most compatible) and add it again.");
    send = small;
  }
  on({ phase: "uploading", progress: 0, stageNote: "Uploading" });
  await uploadMedia(supabase, STUDIO_BUCKET, paths.source, send, (sent, total) => on({ progress: total ? sent / total : 0 }));
  const framePaths: { t: number; path: string }[] = [];
  for (let i = 0; i < ingest.frames.length; i++) {
    const path = `${paths.frames}${i}.jpg`;
    await uploadMedia(supabase, STUDIO_BUCKET, path, new File([ingest.frames[i].blob], `${i}.jpg`, { type: "image/jpeg" }));
    framePaths.push({ t: ingest.frames[i].t, path });
  }
  let audioPath: string | null = null;
  if (ingest.wav) {
    await uploadMedia(supabase, STUDIO_BUCKET, paths.audio, new File([ingest.wav], "audio.wav", { type: "audio/wav" }));
    audioPath = paths.audio;
  }
  const done = await fetch(`/api/studio/clips/${clip.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ sourcePath: paths.source, frames: framePaths, audioPath, facts: ingest.facts, bytes: send !== file ? send.size : null, mime: send !== file ? send.type : null }) }).catch(() => null);
  const dj = done ? await done.json().catch(() => null) : null;
  if (!done) throw new Error("The clip uploaded, but SOCIA couldn't be reached to finish it. Check your connection and add it again.");
  if (!done.ok) throw new Error(dj?.error ?? "Couldn't finish adding this clip.");
  return dj as StudioClip;
}
