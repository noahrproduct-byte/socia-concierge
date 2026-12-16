"use client";

// The evaluation bench (development only; app/dev/bench-lab): a saved cut and its footage, given as local files, drawn
// and exported by the same code Make uses (makeReviewClient.ts, renderBuild.ts), so a comparison is of real videos.
// scripts/evals/video-bench.ts drives it in Chrome and saves what it makes. Nothing is sent anywhere from here.
import { useEffect, useState } from "react";
import { prepareRender, renderBuild } from "./renderBuild";
import { sampleComposition } from "./sampleComposition";
import { sampleRender } from "@/lib/studioClips/sampleRender";
import { lookPlan, LOOK_FRAMES } from "@/lib/studioClips/makeReview";
import type { BuildPlayerData, BuildSource, Edl } from "@/lib/studioClips/types";

export type BenchCase = { edl: Edl; sources: Omit<BuildSource, "url" | "thumb">[] };
type Frames = { t: number; why: string; data: string }[];
export type Bench = {
  look: (c: BenchCase, max?: number) => Promise<{ frames: Frames; ms: number; chars: number }>;
  render: (c: BenchCase) => Promise<{ ms: number; bytes: number; report: unknown; frames: Frames }>;
};

/** The footage chosen in the file box, in the order of the case's sources. */
const dataOf = (c: BenchCase, urls: string[]): BuildPlayerData => ({
  build: { id: "bench", projectId: "bench", edl: c.edl } as BuildPlayerData["build"],
  sources: c.sources.map((s, i) => ({ ...s, url: urls[i], thumb: null })), canEdit: true, manual: false, music: {}, voice: {},
});

export default function BenchLab() {
  const [urls, setUrls] = useState<string[]>([]);
  const [made, setMade] = useState<string | null>(null);
  useEffect(() => {
    if (!urls.length) return;
    const wordsOf = (c: BenchCase) => Object.fromEntries(c.sources.map((s) => [s.clipId, s.words]));
    const bench: Bench = {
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
  }, [urls]);
  return (
    <main style={{ padding: 24 }}>
      <h1>Video bench</h1>
      <label>Footage <input id="bench-footage" type="file" accept="video/*" multiple onChange={(e) => setUrls(Array.from(e.target.files ?? []).map((f) => URL.createObjectURL(f)))} /></label>
      <p>{urls.length ? `${urls.length} clip${urls.length === 1 ? "" : "s"} ready.` : "Choose the case's footage."}</p>
      {made && <a id="bench-made" href={made} download="video.mp4">Save the video</a>}
    </main>
  );
}
