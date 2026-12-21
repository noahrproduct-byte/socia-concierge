"use client";

// Render one build to an MP4 in this browser (WebCodecs, @remotion/web-renderer),
// exactly as the editor's Export does: the same composition, the same EDL.
// Used by Make and schedule to make a whole project's videos in a row.
import { loadWebRenderer } from "@/components/studio/webRenderer";
import { artNeedingConfirmation, hasFlags, settleMarks, withoutFlags } from "@/lib/studioClips/sceneArt";
import { drawsFlags } from "@/lib/studioClips/flagDraw";
import { ClipComposition } from "./remotion/ClipComposition";
import { timeline } from "@/lib/studioClips/timeline";
import { cleanSounds } from "@/lib/studioClips/cleanSound";
import { OUTPUT, type BuildPlayerData, type BuildSource } from "@/lib/studioClips/types";
import { renderFaults, type RenderReport } from "@/lib/studioClips/renderCheck";
import { inspectRender } from "@/lib/studioClips/inspectRender";
import { exportBitrate } from "@/lib/studioClips/exportQuality";
import { levelLoudness } from "@/lib/studioClips/loudness";
import { remotionLicenseKey } from "@/lib/studioClips/renderLicense";
import { exportProps } from "@/lib/studioClips/renderProps";
import { isGraphicsLost } from "@/lib/studioClips/renderErrors";
import { beatFromStart } from "@/lib/studioClips/beats";
import { beatOfTrack } from "@/lib/studioClips/beatClient";
import { CAPTION_MOTIONS } from "@/lib/studioClips/captionMotion";
import { musicLinkBlock } from "@/lib/studioClips/musicExport";

/** Why this browser can't render, or null when it can. */
export async function renderBlocker(width: number, height: number): Promise<string | null> {
  const { canRenderMediaOnWeb } = await loadWebRenderer();
  const check = await canRenderMediaOnWeb({ width, height, container: "mp4" });
  if (check.canRender) return null;
  const why = check.issues.filter((i) => i.severity === "error").map((i) => i.message).join(" ");
  return `This browser can't render video: ${why || "WebCodecs is unavailable."} Open SOCIA in Chrome or Edge on a computer to make the videos.`;
}

/** What an export of this cut is given: the cut as it can be drawn here, its length and its props. */
export async function prepareRender(data: BuildPlayerData) {
  const cut = data.build.edl;
  if (!cut) throw new Error("This video has no cut yet.");
  // Another company's mark the person hasn't said yes to is left out of this video (the editor asks; lib/studioClips/sceneArt.ts).
  const marksLeftOut = artNeedingConfirmation(cut.scenes);
  // Flags are drawn by this machine's font; where it can't draw them (Windows) they are left out, never two letters.
  const flagsLeftOut = hasFlags(cut.scenes) && !drawsFlags();
  const scenes = flagsLeftOut ? withoutFlags(cut.scenes ?? []) : cut.scenes;
  const edl = marksLeftOut.length || flagsLeftOut ? { ...cut, scenes: settleMarks(scenes ?? [], false) } : cut;
  // A stored soundtrack with no link from this load: refused before rendering, never a video without its music.
  const musicBlock = musicLinkBlock(edl, data.music, data.musicUnserved);
  if (musicBlock) throw new Error(musicBlock);
  const tl = timeline(edl);
  const sources = Object.fromEntries(data.sources.map((s) => [s.clipId, s])) as Record<string, BuildSource>;
  const missing = edl.segments.filter((s) => !sources[s.clipId]).length;
  if (missing) throw new Error("Some of its clips have expired from storage, so it can't be made.");
  // Background noise reduced first, as in the editor (clips that can't be cleaned keep their own sound).
  const cleanAudio = edl.cleanSound ? await cleanSounds(Array.from(new Set(edl.segments.map((s) => s.clipId))).map((id) => ({ clipId: id, url: sources[id].url }))) : {};
  const musicUrl = edl.soundtrack ? data.music?.[edl.soundtrack.trackId] ?? null : null;
  // The beat of the cut's music, measured as the editor measures it, for the caption style that lands on it: without
  // it this render timed those captions differently from the editor's preview and its own Export.
  const usesBeat = Boolean(edl.captions) && [edl.style?.captions.preset, ...Object.values(edl.captionOverrides ?? {}).map((o) => o.preset)].some((id) => CAPTION_MOTIONS.some((m) => m.id === id && m.beats));
  const measured = usesBeat && musicUrl ? await beatOfTrack(musicUrl).catch(() => null) : null;
  const beat = measured ? beatFromStart(measured, edl.soundtrack?.startSec ?? 0) : null;
  const props = exportProps({ edl, sources, musicUrl, voiceUrls: data.voice ?? {}, cleanAudio, watermarkUrl: edl.theme?.id === "socia-brand" ? "/brand/socia-mark.png" : null, beat });
  // The playlist tracks on the cut's audio layers play in the export as in the editor (lib/studioClips/audioMix.ts).
  const withTracks = { ...props, trackUrls: data.music ?? {} };
  return { edl, tl, sources, props, withTracks, marksLeftOut, flagsLeftOut };
}

/**
 * Render, then watch the file (lib/studioClips/renderCheck.ts): a render fault
 * gets one more try. `report` is what SOCIA saw in the video returned; the
 * caller decides what to do with a fault that is still there.
 */
export async function renderBuild(data: BuildPlayerData, opts: { signal?: AbortSignal; onProgress?: (f: number) => void } = {}): Promise<{ blob: Blob; durationSec: number; width: number; height: number; report: RenderReport | null; marksLeftOut: string[]; flagsLeftOut: boolean }> {
  const { edl, tl, sources, props, withTracks, marksLeftOut, flagsLeftOut } = await prepareRender(data);
  const { renderMediaOnWeb } = await loadWebRenderer();
  const once = async () => {
    const { getBlob } = await renderMediaOnWeb({
      composition: { id: "socia-clip-build", component: ClipComposition, durationInFrames: tl.durationFrames, fps: OUTPUT.fps, width: edl.width, height: edl.height, defaultProps: withTracks, calculateMetadata: null },
      inputProps: withTracks,
      container: "mp4",
      videoBitrate: exportBitrate("high", edl.width, edl.height, tl.durationSec),
      pageResponsiveness: "medium",
      signal: opts.signal,
      licenseKey: remotionLicenseKey(),
      onProgress: ({ progress }) => opts.onProgress?.(progress),
    });
    // The sound levelled to Reels loudness (lib/studioClips/loudness.ts).
    return levelLoudness(await getBlob(), opts.signal);
  };
  const speaks = edl.segments.some((s) => sources[s.clipId]?.words?.length);
  const voiced = Boolean(edl.voiceover?.on && edl.voiceover.lines.some((l) => l.path && props.voiceUrls[l.path]));
  const expect = { sound: Boolean(props.musicUrl) || speaks || voiced, music: Boolean(props.musicUrl) };
  // The browser can drop its graphics context mid-render (other tabs playing video, a busy graphics card): the
  // render is tried once more after a breath before the person is told (lib/studioClips/renderErrors.ts).
  const withRetry = async () => {
    try { return await once(); } catch (e) {
      if (!isGraphicsLost(e) || opts.signal?.aborted) throw e;
      await new Promise((r) => setTimeout(r, 1200));
      return once();
    }
  };
  let blob = await withRetry();
  let report = await inspectRender(blob, edl, expect, opts.signal);
  if (renderFaults(report).length) {
    blob = await once();
    report = await inspectRender(blob, edl, expect, opts.signal);
  }
  return { blob, durationSec: tl.durationSec, width: edl.width, height: edl.height, report, marksLeftOut, flagsLeftOut };
}

/** The words spoken inside the cut, in order: what the caption writer hears. */
export function spokenText(data: BuildPlayerData): string | null {
  const edl = data.build.edl;
  if (!edl) return null;
  const words = new Map(data.sources.map((s) => [s.clipId, s.words ?? []]));
  const parts = edl.segments.flatMap((s) => (words.get(s.clipId) ?? []).filter((w) => w.startMs / 1000 >= s.in && w.endMs / 1000 <= s.out).map((w) => w.text));
  const text = parts.join(" ").replace(/\s+/g, " ").trim();
  return text ? text.slice(0, 4000) : null;
}

/** What a render left out, said plainly (components/studio/renderBuild.ts). */
export function leftOutNotes(out: { marksLeftOut: string[]; flagsLeftOut: boolean }): string[] {
  const n = out.marksLeftOut.length;
  return [
    ...(n ? [`Left out until you say yes: ${out.marksLeftOut.join(", ")} (${n === 1 ? "another company's logo" : "other companies' logos"}). Open the editor to use ${n === 1 ? "it" : "them"} or take ${n === 1 ? "it" : "them"} out.`] : []),
    ...(out.flagsLeftOut ? ["Country flags were left out: this browser can't draw them. Making it on a Mac keeps them."] : []),
  ];
}
