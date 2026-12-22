"use client";
// Frames of the composition itself, for SOCIA's automatic check of a video it made (lib/studioClips/autoQc.ts): each
// frame drawn on its own with the renderer the export uses (@remotion/web-renderer renderStillOnWeb), at the times
// renderedReviewPlan.ts framePlan picks, FRAME_WIDTH wide, as JPEG. No video is encoded and nothing is exported: a
// dozen single frames instead of the whole video. Any failure means fewer frames, never an error.
import { loadWebRenderer } from "@/components/studio/webRenderer";
import { ClipComposition } from "./remotion/ClipComposition";
import { timeline } from "@/lib/studioClips/timeline";
import { OUTPUT, type Edl } from "@/lib/studioClips/types";
import { remotionLicenseKey } from "@/lib/studioClips/renderLicense";
import { FRAME_WIDTH, type FramePick } from "@/lib/studioClips/renderedReviewPlan";
import type { TakenFrame } from "@/lib/studioClips/sampleRender";

async function base64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export async function sampleComposition(edl: Edl, props: Record<string, unknown>, picks: FramePick[], signal?: AbortSignal): Promise<TakenFrame[]> {
  if (!picks.length || typeof window === "undefined") return [];
  const { renderStillOnWeb } = await loadWebRenderer();
  const tl = timeline(edl);
  const composition = { id: "socia-clip-check", component: ClipComposition, durationInFrames: tl.durationFrames, fps: OUTPUT.fps, width: edl.width, height: edl.height, defaultProps: props, calculateMetadata: null };
  const out: TakenFrame[] = [];
  for (const p of picks) {
    if (signal?.aborted) return [];
    try {
      const still = await renderStillOnWeb({ composition, inputProps: props, frame: Math.min(tl.durationFrames - 1, Math.max(0, Math.round(p.t * OUTPUT.fps))), scale: FRAME_WIDTH / edl.width, licenseKey: remotionLicenseKey(), signal: signal ?? null } as never);
      out.push({ ...p, data: await base64(await still.blob({ format: "jpeg", quality: 0.72 })) });
    } catch (e) {
      // A frame that couldn't be drawn is left out; the review says only what it was given.
      if (process.env.NODE_ENV !== "production") console.warn("[studio] a frame for the check couldn't be drawn:", e instanceof Error ? e.message : e);
    }
  }
  return out;
}
