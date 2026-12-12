// Frames from the video the browser just exported, for the review of the exported video (renderedReviewPlan.ts
// framePlan picks the times). Read from the file itself with the same decoder the render check uses
// (inspectRender.ts), FRAME_WIDTH wide, as JPEG. Browser only; any failure means no frames, never an error.

import { FRAME_WIDTH, type FramePick } from "./renderedReviewPlan";

export type TakenFrame = FramePick & { data: string };

async function jpeg(c: HTMLCanvasElement | OffscreenCanvas): Promise<string | null> {
  const blob = "convertToBlob" in c ? await c.convertToBlob({ type: "image/jpeg", quality: 0.72 }) : await new Promise<Blob | null>((ok) => (c as HTMLCanvasElement).toBlob(ok, "image/jpeg", 0.72));
  if (!blob) return null;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export async function sampleRender(blob: Blob, picks: FramePick[], signal?: AbortSignal): Promise<TakenFrame[]> {
  if (!picks.length || typeof window === "undefined") return [];
  const mb = await import("mediabunny");
  const input = new mb.Input({ formats: mb.ALL_FORMATS, source: new mb.BlobSource(blob) });
  try {
    const video = await input.getPrimaryVideoTrack();
    if (!video || !(await video.canDecode().catch(() => false))) return [];
    const sink = new mb.CanvasSink(video, { width: FRAME_WIDTH });
    const out: TakenFrame[] = [];
    let k = 0;
    for await (const r of sink.canvasesAtTimestamps(picks.map((p) => p.t))) {
      if (signal?.aborted) return [];
      const pick = picks[k++];
      if (!r || !pick) continue;
      const data = await jpeg(r.canvas as HTMLCanvasElement | OffscreenCanvas).catch(() => null);
      if (data) out.push({ ...pick, data });
    }
    return out;
  } catch {
    return [];
  } finally {
    input.dispose();
  }
}
