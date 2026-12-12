"use client";
// The finished video's sound at the level Reels play at (Noah, 2026-12-11, the Dough to box test): SOCIA's export
// measured about -28 dB, half as loud as a Reel beside it, because the render can only turn a clip's sound down, never
// up. After the render, this browser's ffmpeg.wasm (the copy SOCIA already ships) levels the whole mix to
// REELS_LUFS with a true-peak ceiling; the picture is copied untouched. Fail-safe: any problem returns the video as
// it was rendered.
import { loadFfmpeg } from "@/lib/videoCompress";

/** Integrated loudness Instagram, TikTok and YouTube Shorts play at. */
export const REELS_LUFS = -14;
/** The highest a peak may reach after levelling. */
export const TRUE_PEAK_DB = -1.5;

/** The filter that levels a mix. Pure. */
export const LEVEL_FILTER = `loudnorm=I=${REELS_LUFS}:TP=${TRUE_PEAK_DB}:LRA=11`;

let n = 0;

/** The video with its sound levelled, or the same blob when it can't be (no ffmpeg, no sound, a decode error). */
export async function levelLoudness(video: Blob, signal?: AbortSignal): Promise<Blob> {
  const ff = await loadFfmpeg().catch(() => null);
  if (!ff || signal?.aborted) return video;
  const k = ++n;
  const inName = `lvl${k}.mp4`, outName = `lvl${k}.out.mp4`;
  try {
    await ff.writeFile(inName, new Uint8Array(await video.arrayBuffer()));
    const code = await ff.exec(["-i", inName, "-map", "0:v:0", "-map", "0:a:0", "-c:v", "copy", "-af", LEVEL_FILTER, "-ar", "48000", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", outName]);
    if (code !== 0 || signal?.aborted) return video;
    const data = (await ff.readFile(outName)) as Uint8Array;
    // A result far smaller than the render lost its picture: keep the render.
    if (!data?.byteLength || data.byteLength < video.size * 0.5) return video;
    return new Blob([data.slice().buffer as ArrayBuffer], { type: "video/mp4" });
  } catch {
    return video;
  } finally {
    try { await ff.deleteFile(inName); } catch { /* not written */ }
    try { await ff.deleteFile(outName); } catch { /* not written */ }
  }
}
