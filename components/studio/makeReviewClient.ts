"use client";
// Making a video with SOCIA watching it (lib/studioClips/makeReviewLoop.ts): the frames drawn from the cut before its
// export, or read from the finished file, and the route that looks at them (builds/[id]/make-review). The order and the
// bounds are the loop's; this gives it the browser's steps. Used only where the server says the check is on
// (BuildPlayerData.makeReview).
import { prepareRender, renderBuild } from "./renderBuild";
import { sampleComposition } from "./sampleComposition";
import { sampleRender } from "@/lib/studioClips/sampleRender";
import { renderFaults } from "@/lib/studioClips/renderCheck";
import { coversPlan, FILE_FRAMES, fitFrames, LOOK_FRAMES, lookPlan, MAX_FRAMES_CHARS, type MakeIssue, type MakeVerdict } from "@/lib/studioClips/makeReview";
import { makeReviewed, type Looked } from "@/lib/studioClips/makeReviewLoop";
import type { BuildPlayerData, Edl } from "@/lib/studioClips/types";

const size = (f: { data: string }[]) => f.reduce((n, x) => n + x.data.length, 0);
/** The same frames in lighter JPEGs when together they are too big for one request, so none has to be left out. */
async function lighter<F extends { data: string }>(frames: F[]): Promise<F[]> {
  let out = frames;
  for (const quality of [0.6, 0.45]) {
    if (size(out) <= MAX_FRAMES_CHARS) break;
    out = await Promise.all(frames.map(async (f) => {
      const img = new Image();
      img.src = f.data.startsWith("data:") ? f.data : `data:image/jpeg;base64,${f.data}`;
      try { await img.decode(); } catch { return f; }
      const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight;
      const ctx = c.getContext("2d"); if (!ctx) return f;
      ctx.drawImage(img, 0, 0);
      const data = c.toDataURL("image/jpeg", quality).split(",")[1];
      return data && data.length < f.data.length ? { ...f, data } : f;
    }));
  }
  return out;
}

type Made = Awaited<ReturnType<typeof renderBuild>>;

export async function renderReviewed(data: BuildPlayerData, opts: {
  asked: string;
  signal?: AbortSignal;
  onProgress?: (f: number) => void;
  /** What is happening, in the person's terms; null when the export's own progress says it. */
  onStep?: (s: string | null) => void;
  /** Stores a corrected cut and gives it back as the server kept it. */
  save: (edl: Edl) => Promise<Edl | null>;
}): Promise<{ edl: Edl; out: Made; verdict: MakeVerdict }> {
  const words = Object.fromEntries(data.sources.map((s) => [s.clipId, s.words]));
  const withCut = (edl: Edl): BuildPlayerData => ({ ...data, build: { ...data.build, edl } });
  const stop = () => { if (opts.signal?.aborted) { const e = new Error("Stopped."); e.name = "AbortError"; throw e; } };
  return makeReviewed<Edl, Made>(data.build.edl!, {
    async look(edl, ask) {
      opts.onStep?.(ask.stage === "file" ? "Watching the finished video" : ask.before ? "Watching it again" : "Watching the whole video");
      const picks = lookPlan(edl, words, ask.stage === "file" && !ask.whole ? FILE_FRAMES : LOOK_FRAMES);
      let frames: { t: number; why: string; data: string }[] = [];
      try {
        if (ask.out) frames = await sampleRender(ask.out.blob, picks, opts.signal);
        else { const p = await prepareRender(withCut(edl)); frames = await sampleComposition(p.edl, p.withTracks, picks, opts.signal); }
      } catch { frames = []; }
      stop();
      const sent = fitFrames(await lighter(frames.map(({ t, why, data: d }) => ({ t, why, data: d }))));
      // Frames that don't cover the video: not looked at, rather than passed on part of it.
      if (!coversPlan(picks, sent)) { opts.onStep?.(null); return null; }
      const res = await fetch(`/api/studio/builds/${data.build.id}/make-review`, {
        method: "POST", headers: { "content-type": "application/json" }, signal: opts.signal,
        body: JSON.stringify({ edl, stage: ask.stage, whole: ask.whole, asked: opts.asked, frames: sent, ...(ask.out?.report?.sound ? { sound: ask.out.report.sound } : {}), ...(ask.before ? { before: ask.before } : {}) }),
      }).catch(() => null);
      stop();
      const j = res?.ok ? ((await res.json().catch(() => null)) as { issues?: MakeIssue[]; applied?: string[]; edl?: Edl } | null) : null;
      opts.onStep?.(null);
      return j && Array.isArray(j.issues) ? ({ issues: j.issues, applied: j.applied ?? [], edl: j.edl ?? null } satisfies Looked<Edl>) : null;
    },
    async save(edl, back) { opts.onStep?.(back ? "Keeping the better version" : "Fixing what it found"); const kept = await opts.save(edl); stop(); return kept; },
    async render(edl) {
      opts.onStep?.(null);
      // The renderer's own words for a stop are not a failed export: the person pressed Stop.
      return renderBuild(withCut(edl), { signal: opts.signal, onProgress: opts.onProgress }).catch((e) => { stop(); throw e; });
    },
    faults: (out) => (out.report ? renderFaults(out.report).map((f) => f.detail) : null),
  });
}
