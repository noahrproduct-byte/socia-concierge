import { describe, expect, it } from "vitest";
import {
  ANALYSIS_STEPS, METADATA_ONLY_UNKNOWN, accessOf, addCost, analysisProgress, costTotal, dnaObservation, dnaVideoInput, freshProgress, measurements,
  readyForReview, unseenIssues, type AnalysisProgress, type DnaVideoInput,
} from "./types";

const NOW = "2026-12-01T10:00:00.000Z";
const seen = { metadata: true, thumbnail: true, footage: true, audio: true, transcript: false };
const unseen = { metadata: true, thumbnail: true, footage: false, audio: false, transcript: false };
const video = (over: Partial<DnaVideoInput> = {}): DnaVideoInput => ({ origin: "connected", platform: "instagram", sourceRef: "TEST-1", availability: seen, ...over });
const issues = (v: DnaVideoInput) => { const r = dnaVideoInput.safeParse(v); return r.success ? [] : r.error.issues.map((i) => i.message); };

describe("a studied video", () => {
  it("accepts a video SOCIA saw, with a measurement, a description and an interpretation kept apart", () => {
    const r = dnaVideoInput.safeParse(video({
      measurements: { durationSec: 21.4, cutTimes: [1.2, 3.9, 7], cuts: 3, avgShotSec: 5.35, hasAudio: true },
      characteristics: { captions: { placement: { slot: "bottom" } } },
      observations: [
        { fromSec: 0, toSec: 1.2, kind: "shot", text: "TEST the opening shot runs 1.2 s", basis: "measured" },
        { fromSec: 4, toSec: 4.6, kind: "camera", text: "TEST the picture steps closer", basis: "described" },
        { fromSec: 4, toSec: 4.6, kind: "camera", text: "TEST the step may stress the price", basis: "interpreted" },
      ],
    }));
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.observations.map((o) => o.basis)).toEqual(["measured", "described", "interpreted"]);
  });

  it("refuses an observation with no basis or a made-up one", () => {
    expect(dnaObservation.safeParse({ fromSec: 0, toSec: 1, kind: "shot", text: "TEST" }).success).toBe(false);
    expect(dnaObservation.safeParse({ fromSec: 0, toSec: 1, kind: "shot", text: "TEST", basis: "certain" }).success).toBe(false);
    expect(dnaObservation.safeParse({ fromSec: 2, toSec: 1, kind: "shot", text: "TEST", basis: "measured" }).success).toBe(false);
  });

  it("a video SOCIA could not see holds no visual characteristic, no visual observation and no file measurement", () => {
    const meta = video({ platform: "youtube", availability: unseen });
    expect(issues({ ...meta, measurements: { durationSec: 34 } })).toEqual([]);
    expect(issues({ ...meta, characteristics: { typography: { color: "#ffffff" } } }).join(" ")).toMatch(/no visual characteristics \(typography\)/);
    expect(issues({ ...meta, observations: [{ fromSec: 0, toSec: 1, kind: "caption", text: "TEST", basis: "described" }] }).join(" ")).toMatch(/no visual observations \(caption\)/);
    expect(issues({ ...meta, measurements: { durationSec: 34, cuts: 4, fps: 30 } }).join(" ")).toMatch(/nothing is measured from the file \(fps, cuts\)/);
  });

  it("nothing is heard without the sound or a transcript, and a transcript alone is enough to hear speech", () => {
    const meta = video({ platform: "tiktok", availability: unseen });
    expect(issues({ ...meta, characteristics: { audio: { energy: "high" } } }).join(" ")).toMatch(/no audio characteristics/);
    expect(issues({ ...meta, observations: [{ fromSec: 0, toSec: 2, kind: "speech", text: "TEST", basis: "described" }] }).join(" ")).toMatch(/no speech, music or sound/);
    expect(issues({ ...meta, availability: { ...unseen, transcript: true }, observations: [{ fromSec: 0, toSec: 2, kind: "speech", text: "TEST line", basis: "measured" }] })).toEqual([]);
  });

  it("unseenIssues names every unseen claim and none for a seen video", () => {
    expect(unseenIssues({ availability: seen, characteristics: { color: { saturation: 0.2 } }, measurements: { cuts: 0, cutTimes: [] } })).toEqual([]);
    expect(unseenIssues({ availability: unseen, characteristics: { color: { saturation: 0.2 }, audio: { beatSync: true } }, measurements: { fps: 30 } })).toHaveLength(3);
  });

  it("whether speech or music is likely is judged from the sound itself: without the sound it is refused, even with a transcript", () => {
    const heard = { hasAudio: true, silenceShare: 0.2, speechLikely: false, speechGlideShare: 0.02, musicLikely: true, musicScore: 0.6 };
    expect(issues(video({ measurements: heard }))).toEqual([]);
    const words = { ...seen, audio: false, transcript: true };
    expect(issues(video({ availability: words, measurements: heard }))).toEqual(["Without the sound nothing is judged about speech or music from it."]);
    expect(unseenIssues({ availability: words, measurements: { hasAudio: true, silenceShare: 0.2 } })).toEqual([]);
  });

  it("a connected video names its platform; an upload need not", () => {
    expect(issues(video({ platform: null })).join(" ")).toMatch(/names its platform/);
    expect(issues(video({ origin: "own_upload", platform: null, sourceRef: "upload:abcdef0123456789" }))).toEqual([]);
    expect(issues(video({ origin: "selected_reference", platform: null, sourceRef: "upload:abcdef0123456789" }))).toEqual([]);
  });

  it("a format says who named it, and no format has no basis", () => {
    expect(issues(video({ format: "TEST behind the counter" })).join(" ")).toMatch(/says who named it/);
    expect(issues(video({ formatBasis: "observed" })).join(" ")).toMatch(/says who named it/);
    expect(issues(video({ format: "TEST behind the counter", formatBasis: "customer" }))).toEqual([]);
  });

  it("metrics need their date, and an absent metric stays absent", () => {
    expect(issues(video({ metrics: { views: 1200 } })).join(" ")).toMatch(/date they were collected/);
    const r = dnaVideoInput.safeParse(video({ metrics: { views: 1200 }, metricsAt: NOW }));
    expect(r.success && r.data.metrics).toEqual({ views: 1200 });
  });

  it("access follows the footage, nothing else", () => {
    expect(accessOf(seen)).toBe("audiovisual");
    expect(accessOf({ footage: false })).toBe("metadata_only");
  });

  it("says in words what metadata alone cannot establish", () => {
    expect(METADATA_ONLY_UNKNOWN).toContain("editing pace");
    expect(METADATA_ONLY_UNKNOWN).toContain("typography");
    expect(METADATA_ONLY_UNKNOWN).toHaveLength(8);
  });
});

describe("measurements", () => {
  it("cut times are in order and their number is the number of cuts", () => {
    expect(measurements.safeParse({ cutTimes: [3, 1] }).success).toBe(false);
    expect(measurements.safeParse({ cutTimes: [1, 3], cuts: 3 }).success).toBe(false);
    expect(measurements.safeParse({ cutTimes: [1, 3], cuts: 2 }).success).toBe(true);
  });
  it("refuses a measurement it does not know, so nothing unnamed is stored as measured", () => {
    expect(measurements.safeParse({ vibe: 7 }).success).toBe(false);
    // A loudness range is not kept (it means nothing over a video this short), so it is not a measurement.
    expect(measurements.safeParse({ loudnessLufs: -16, loudnessRangeLu: 4 }).success).toBe(false);
  });
  it("the picture's look is four numbers and the frames they are an average of, all or none, each inside what it can mean", () => {
    const look = { brightness: 0.5, contrast: 0.6, saturation: 0.25, warmth: -0.1, lookFrames: 20 };
    expect(measurements.safeParse(look).success).toBe(true);
    for (const k of Object.keys(look)) { const { [k]: _gone, ...rest } = look as Record<string, number>; void _gone; expect(measurements.safeParse(rest).success, `without ${k}`).toBe(false); }
    for (const bad of [{ brightness: 1.01 }, { brightness: -0.01 }, { contrast: 1.2 }, { saturation: -0.1 }, { warmth: 1.01 }, { warmth: -1.01 }, { lookFrames: 0 }, { lookFrames: 1.5 }]) expect(measurements.safeParse({ ...look, ...bad }).success, JSON.stringify(bad)).toBe(false);
    for (const edge of [{ brightness: 0 }, { brightness: 1 }, { warmth: -1 }, { warmth: 1 }, { lookFrames: 1 }]) expect(measurements.safeParse({ ...look, ...edge }).success, JSON.stringify(edge)).toBe(true);
  });
  it("a loudness stands alone or with its peak; a peak never stands without a loudness", () => {
    expect(measurements.safeParse({ loudnessLufs: -16.3 }).success).toBe(true);
    expect(measurements.safeParse({ loudnessLufs: -16.3, truePeakDb: -1.1 }).success).toBe(true);
    expect(measurements.safeParse({ truePeakDb: -1.1 }).success).toBe(false);
    for (const bad of [{ loudnessLufs: -70.1 }, { loudnessLufs: 5.1 }, { loudnessLufs: -16, truePeakDb: 10.1 }, { loudnessLufs: -16, truePeakDb: -70.1 }]) expect(measurements.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
  });
});

describe("measured cost", () => {
  it("adds kind by kind and keeps a kind nobody measured absent", () => {
    const sum = addCost({ vision: 0.012, seconds: 4 }, { vision: 0.02, transcription: 0.003, bytes: 1000 });
    expect(sum).toEqual({ vision: 0.032, transcription: 0.003, seconds: 4, bytes: 1000 });
    expect("retrieval" in sum).toBe(false);
  });
  it("totals the measured kinds only; reanalysis is inside the kinds it was spent on", () => {
    expect(costTotal({ vision: 0.032, transcription: 0.003, reanalysis: 0.02, seconds: 9 })).toBe(0.035);
    expect(costTotal({})).toBe(0);
  });
});

describe("progress the person watches", () => {
  const done = (endedAt = NOW) => ({ state: "done" as const, startedAt: NOW, endedAt });
  it("a new run has every step waiting and is not ready for review", () => {
    const p = freshProgress(NOW);
    expect(Object.keys(p.steps)).toEqual([...ANALYSIS_STEPS]);
    expect(analysisProgress.safeParse(p).success).toBe(true);
    expect(readyForReview(p)).toBe(false);
    expect(readyForReview(null)).toBe(false);
  });

  it("a step cannot run or finish before the steps ahead of it", () => {
    const p = freshProgress(NOW);
    const jump: AnalysisProgress = { ...p, steps: { ...p.steps, footage: done() } };
    expect(analysisProgress.safeParse(jump).success).toBe(false);
    const inOrder: AnalysisProgress = { ...p, steps: { ...p.steps, retrieving: done(), sampling: { state: "running", startedAt: NOW, done: 3, total: 12 } } };
    expect(analysisProgress.safeParse(inOrder).success).toBe(true);
  });

  it("a finished step says when it finished, and never finishes more than it has", () => {
    const p = freshProgress(NOW);
    expect(analysisProgress.safeParse({ ...p, steps: { ...p.steps, retrieving: { state: "done" } } }).success).toBe(false);
    expect(analysisProgress.safeParse({ ...p, steps: { ...p.steps, retrieving: { state: "running", done: 5, total: 4 } } }).success).toBe(false);
  });

  it("ready for review only when the last step is done and none is left open; a skipped step says why", () => {
    const all = Object.fromEntries(ANALYSIS_STEPS.map((s) => [s, done()])) as AnalysisProgress["steps"];
    expect(readyForReview({ startedAt: NOW, updatedAt: NOW, steps: all })).toBe(true);
    const skipped = { ...all, audio: { state: "skipped" as const, note: "No video had sound SOCIA could reach." } };
    expect(analysisProgress.safeParse({ startedAt: NOW, updatedAt: NOW, steps: skipped }).success).toBe(true);
    expect(readyForReview({ startedAt: NOW, updatedAt: NOW, steps: skipped })).toBe(true);
    expect(readyForReview({ startedAt: NOW, updatedAt: NOW, steps: { ...all, review: { state: "running", startedAt: NOW } } })).toBe(false);
    expect(readyForReview({ startedAt: NOW, updatedAt: NOW, steps: { ...all, patterns: { state: "failed", note: "TEST the read stopped" } } })).toBe(false);
    // A step skipped or failed with no reason is refused: the person is always told why.
    expect(analysisProgress.safeParse({ startedAt: NOW, updatedAt: NOW, steps: { ...all, audio: { state: "skipped" } } }).success).toBe(false);
    expect(analysisProgress.safeParse({ startedAt: NOW, updatedAt: NOW, steps: { ...all, review: { state: "failed" } } }).success).toBe(false);
  });
});

describe("what a run keeps on its progress", () => {
  const now = "2026-12-02T15:00:00.000Z";
  it("how many times it was picked up and what it has measured of its own cost, both optional and both checked", () => {
    const base = freshProgress(now);
    expect(analysisProgress.safeParse(base).success).toBe(true);
    expect(analysisProgress.safeParse({ ...base, slices: 3, cost: { seconds: 4.5, bytes: 9000 } }).success).toBe(true);
    for (const bad of [{ slices: -1 }, { slices: 1.5 }, { cost: { seconds: -1 } }, { cost: { dollars: 1 } }, { extra: true }]) expect(analysisProgress.safeParse({ ...base, ...bad }).success, JSON.stringify(bad)).toBe(false);
  });
});

