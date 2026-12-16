"use client";

// The evaluation bench (development only; app/dev/bench-lab): a saved cut and its footage, given as local files, drawn
// and exported by the same code Make uses (makeReviewClient.ts, renderBuild.ts), so a comparison is of real videos.
// scripts/evals/video-bench.ts drives it in Chrome and saves what it makes. Nothing is sent anywhere from here.
import { useEffect, useState } from "react";
import { prepareRender, renderBuild } from "./renderBuild";
import { sampleComposition } from "./sampleComposition";
import { ingestClip, probeClip } from "@/lib/studioClips/ingest";
import { measureHeads } from "@/lib/studioClips/measureHeads";
import { placeCut } from "@/lib/studioClips/placeCut";
import type { Look } from "@/lib/studioClips/placement";
import type { FramePick } from "@/lib/studioClips/renderedReviewPlan";
import { sampleRender } from "@/lib/studioClips/sampleRender";
import { lookPlan, LOOK_FRAMES } from "@/lib/studioClips/makeReview";
import type { BuildPlayerData, BuildSource, Edl } from "@/lib/studioClips/types";

export type BenchCase = { edl: Edl; sources: Omit<BuildSource, "url" | "thumb">[] };
type Frames = { t: number; why: string; data: string }[];
export type Bench = {
  /** Where the head is in each clip's stills, then the cut with everything kept off it: the steps the product runs (ClipsStudio measurePeople, QuickEdit placeCut). `measured: false` places it as for a customer without the measurements. */
  place: (c: BenchCase, opts?: { measured?: boolean }) => Promise<{ c: BenchCase; notes: string[]; ms: number }>;
  /** The person found again in the finished picture itself (drawn without captions, lines or graphics), at these seconds: checks the placing against what the viewer sees, zooms, cuts and joins included. */
  faces: (c: BenchCase, secs: number[]) => Promise<Look[]>;
  look: (c: BenchCase, max?: number) => Promise<{ frames: Frames; ms: number; chars: number }>;
  render: (c: BenchCase) => Promise<{ ms: number; bytes: number; report: unknown; frames: Frames }>;
};

/** The footage chosen in the file box, in the order of the case's sources. */
const dataOf = (c: BenchCase, urls: string[]): BuildPlayerData => ({
  build: { id: "bench", projectId: "bench", edl: c.edl } as BuildPlayerData["build"],
  sources: c.sources.map((s, i) => ({ ...s, url: urls[i], thumb: null })), canEdit: true, manual: false, music: {}, voice: {},
});

/** The stills the upload keeps of this footage (lib/studioClips/ingest.ts), made the same way. */
async function stillsOf(file: File, durationSec: number): Promise<{ t: number; url: string }[]> {
  const probe = await probeClip(file);
  const made = await ingestClip(file, { ...probe, durationSec: probe.durationSec || durationSec }, () => {});
  return made.frames.map((f) => ({ t: f.t, url: URL.createObjectURL(f.blob) }));
}

export default function BenchLab() {
  const [files, setFiles] = useState<File[]>([]);
  const [urls, setUrls] = useState<string[]>([]);
  const [made, setMade] = useState<string | null>(null);
  useEffect(() => {
    if (!urls.length) return;
    const wordsOf = (c: BenchCase) => Object.fromEntries(c.sources.map((s) => [s.clipId, s.words]));
    const bench: Bench = {
      async place(c, opts = {}) {
        const t0 = performance.now();
        const sources = await Promise.all(c.sources.map(async (s, i) => {
          if (opts.measured === false) return { ...s, heads: undefined };
          const heads = s.heads ?? await measureHeads(await stillsOf(files[i], s.durationSec)) ?? undefined;
          return { ...s, ...(heads ? { heads } : {}) };
        }));
        const placed = await placeCut(c.edl, sources.map((s, i) => ({ ...s, url: urls[i] })));
        return { c: { edl: placed.edl, sources }, notes: placed.notes, ms: Math.round(performance.now() - t0) };
      },
      async faces(c, secs) {
        const bare: Edl = { ...c.edl, captions: null, text: [], scenes: undefined, endCard: undefined, lowerThird: undefined, logo: undefined, stopwatch: undefined } as Edl;
        const p = await prepareRender(dataOf({ ...c, edl: bare }, urls));
        const frames = await sampleComposition(p.edl, p.withTracks, secs.map((t) => ({ t, why: "face" })) as FramePick[]);
        const heads = await measureHeads(frames.map((f) => ({ t: f.t, url: `data:image/jpeg;base64,${f.data}` })), Infinity, Infinity);
        return (heads ?? []).map((h) => ({ sec: h.t, head: h.head }));
      },
      async look(c, max = LOOK_FRAMES) {
        const t0 = performance.now();
        const p = await prepareRender(dataOf(c, urls));
        const frames = (await sampleComposition(p.edl, p.withTracks, lookPlan(c.edl, wordsOf(c), max))).map(({ t, why, data }) => ({ t, why, data }));
        return { frames, ms: Math.round(performance.now() - t0), chars: frames.reduce((n, f) => n + f.data.length, 0) };
      },
      async render(c) {
        const t0 = performance.now();
        const out = await renderBuild(dataOf(c, urls));
        const ms = Math.round(performance.now() - t0);
        const frames = (await sampleRender(out.blob, lookPlan(c.edl, wordsOf(c)))).map(({ t, why, data }) => ({ t, why, data }));
        setMade(URL.createObjectURL(out.blob));
        return { ms, bytes: out.blob.size, report: out.report, frames };
      },
    };
    (window as unknown as { bench?: Bench }).bench = bench;
  }, [urls, files]);
  return (
    <main style={{ padding: 24 }}>
      <h1>Video bench</h1>
      <label>Footage <input id="bench-footage" type="file" accept="video/*" multiple onChange={(e) => { const picked = Array.from(e.target.files ?? []); setFiles(picked); setUrls(picked.map((f) => URL.createObjectURL(f))); }} /></label>
      <p>{urls.length ? `${urls.length} clip${urls.length === 1 ? "" : "s"} ready.` : "Choose the case's footage."}</p>
      {made && <a id="bench-made" href={made} download="video.mp4">Save the video</a>}
    </main>
  );
}
