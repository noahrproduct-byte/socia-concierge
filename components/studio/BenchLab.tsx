"use client";

// The evaluation bench (development only; app/dev/bench-lab): a saved cut and its footage, given as local files, drawn
// and exported by the same code Make uses (makeReviewClient.ts, renderBuild.ts), so a comparison is of real videos.
// scripts/evals/video-bench.ts drives it in Chrome and saves what it makes. Nothing is sent anywhere from here.
import { useEffect, useState } from "react";
import { prepareRender, renderBuild } from "./renderBuild";
import { sampleComposition } from "./sampleComposition";
import { ingestClip, probeClip } from "@/lib/studioClips/ingest";
import { measureHeads } from "@/lib/studioClips/measureHeads";
import type { Drawn } from "@/lib/studioClips/evals/captionsHold";
import { placeCut } from "@/lib/studioClips/placeCut";
import { captionsDrawn, linePlace } from "@/lib/studioClips/lineClear";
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
  /** Where the captions are in the finished picture at these seconds: the rows that differ between the frame with captions and without. null where none is up. */
  drawn: (c: BenchCase, secs: number[]) => Promise<Drawn[]>;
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

async function pixels(jpeg: string): Promise<ImageData> {
  const img = new Image(); img.src = `data:image/jpeg;base64,${jpeg}`; await img.decode();
  const canvas = document.createElement("canvas"); canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
  const ctx = canvas.getContext("2d")!; ctx.drawImage(img, 0, 0);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

/** The band of rows in which two frames clearly differ (more than compression does), as shares of the height. */
async function rowsThatDiffer(a: string, b: string): Promise<{ top: number; bottom: number } | null> {
  const [x, y] = await Promise.all([pixels(a), pixels(b)]);
  let first = -1, last = -1;
  for (let r = 0; r < x.height; r++) {
    let n = 0;
    for (let k = 0; k < x.width; k++) { const i = (r * x.width + k) * 4; if (Math.abs(x.data[i] - y.data[i]) + Math.abs(x.data[i + 1] - y.data[i + 1]) + Math.abs(x.data[i + 2] - y.data[i + 2]) > 150) n++; }
    if (n >= 3) { if (first < 0) first = r; last = r; }
  }
  return first < 0 ? null : { top: first / x.height, bottom: (last + 1) / x.height };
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
        const placed = await placeCut(c.edl, sources.map((s, i) => ({ ...s, url: urls[i] })), undefined, opts.measured !== false);
        return { c: { edl: placed.edl, sources: sources.map((s) => (placed.heads?.[s.clipId] ? { ...s, heads: placed.heads[s.clipId] } : s)) }, notes: placed.notes, ms: Math.round(performance.now() - t0) };
      },
      async faces(c, secs) {
        const bare: Edl = { ...c.edl, captions: null, text: [], // A split screen moves the person down, so it stays.
          ...(c.edl.scenesSplit ? {} : { scenes: undefined }), endCard: undefined, lowerThird: undefined, logo: undefined, stopwatch: undefined } as Edl;
        const p = await prepareRender(dataOf({ ...c, edl: bare }, urls));
        const frames = await sampleComposition(p.edl, p.withTracks, secs.map((t) => ({ t, why: "face" })) as FramePick[]);
        const heads = await measureHeads(frames.map((f) => ({ t: f.t, url: `data:image/jpeg;base64,${f.data}` })), Infinity, Infinity);
        if (!heads) throw new Error("The finder didn't run, so no frame was looked at.");
        return heads.map((h) => ({ sec: h.t, head: h.head }));
      },
      async drawn(c, secs) {
        // The cut as it ships, with its title lines held where they are drawn: in some themes they move when captions go.
        const slotOf = linePlace(c.edl, captionsDrawn(c.edl, wordsOf(c)));
        const base = { ...c.edl, text: c.edl.text.map((t) => ({ ...t, slot: slotOf(t) })) } as Edl;
        const shoot = async (edl: Edl) => {
          const p = await prepareRender(dataOf({ ...c, edl }, urls));
          return sampleComposition(p.edl, p.withTracks, secs.map((t) => ({ t, why: "captions" })) as FramePick[]);
        };
        const on = await shoot(base), off = await shoot({ ...base, captions: null });
        const out: Drawn[] = [];
        for (const f of on) {
          const g = off.find((x) => x.t === f.t);
          if (g) out.push({ sec: f.t, band: await rowsThatDiffer(f.data, g.data) });
        }
        return out;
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
