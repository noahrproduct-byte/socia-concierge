import { describe, expect, it } from "vitest";
import { runView } from "./runView";
import { ANALYSIS_STEPS, ANALYSIS_STEP_LABEL, freshProgress, type AnalysisProgress, type DnaProfile } from "./types";

const NOW = "2026-12-02T15:00:00.000Z";
const profile = (over: Partial<DnaProfile> = {}): DnaProfile => ({
  workspaceId: "TEST-ws", userId: "TEST-owner", analysisStatus: "idle", progress: null, analysisStartedAt: null, analysisFinishedAt: null, analysisError: null,
  sampling: {}, cost: {}, confirmedAt: null, confirmedBy: null, legacyReadAt: null, version: 1, createdAt: NOW, updatedAt: NOW, ...over,
});
const withSteps = (steps: Partial<AnalysisProgress["steps"]>): AnalysisProgress => { const p = freshProgress(NOW); return { ...p, steps: { ...p.steps, ...steps } }; };

describe("what a person is shown of their brand's run", () => {
  it("a brand that has never been studied has no run, and nothing is made up for it", () => {
    for (const p of [null, profile()]) expect(runView(p)).toEqual({ status: "none", underWay: false, startedAt: null, finishedAt: null, problem: null, steps: [], sample: null, ready: false });
  });

  it("the eight steps in order, each with what was stored for it and nothing else", () => {
    const progress = withSteps({
      retrieving: { state: "done", done: 30, total: 30, note: "30 videos found: instagram 30.", startedAt: NOW, endedAt: NOW },
      sampling: { state: "done", done: 15, total: 30, note: "15 of 30 videos listed to study.", startedAt: NOW, endedAt: NOW },
      footage: { state: "running", done: 4, total: 15, startedAt: NOW },
    });
    const v = runView(profile({ analysisStatus: "running", progress, analysisStartedAt: NOW, sampling: { considered: 30, chosenTotal: 15 }, cost: { seconds: 6, runs: 1 } }));
    expect(v.steps.map((s) => s.step)).toEqual([...ANALYSIS_STEPS]);
    expect(v.steps.map((s) => s.label)).toEqual(ANALYSIS_STEPS.map((s) => ANALYSIS_STEP_LABEL[s]));
    expect(v.steps[2]).toEqual({ step: "footage", label: "Analyzing footage", state: "running", done: 4, total: 15, note: null });
    expect(v.steps[3]).toEqual({ step: "audio", label: "Analyzing audio and speech", state: "waiting", done: null, total: null, note: null });
    expect([v.status, v.underWay, v.startedAt, v.finishedAt, v.problem, v.sample, v.ready]).toEqual(["running", true, NOW, null, null, { considered: 30, chosen: 15 }, false]);
    // What the run cost is SOCIA's own business: it is nowhere in what is shown.
    expect(JSON.stringify(v)).not.toMatch(/cost|seconds|bytes|runs/);
  });

  it("is under way only while queued or running, and says why it stopped when it did", () => {
    for (const s of ["queued", "running"] as const) expect(runView(profile({ analysisStatus: s, progress: freshProgress(NOW) })).underWay).toBe(true);
    for (const s of ["completed", "partial", "failed"] as const) expect(runView(profile({ analysisStatus: s, progress: freshProgress(NOW) })).underWay).toBe(false);
    const failed = runView(profile({ analysisStatus: "failed", progress: freshProgress(NOW), analysisFinishedAt: NOW, analysisError: "TEST no file could be read" }));
    expect([failed.problem, failed.finishedAt]).toEqual(["TEST no file could be read", NOW]);
  });

  it("is ready for review only when the stored progress says every step ended and the last one was done", () => {
    const skipped = Object.fromEntries(ANALYSIS_STEPS.map((s) => [s, { state: "skipped", note: "TEST not built", endedAt: NOW }])) as AnalysisProgress["steps"];
    expect(runView(profile({ analysisStatus: "completed", progress: { ...freshProgress(NOW), steps: skipped } })).ready).toBe(false);
    const done = Object.fromEntries(ANALYSIS_STEPS.map((s) => [s, { state: "done", startedAt: NOW, endedAt: NOW }])) as AnalysisProgress["steps"];
    expect(runView(profile({ analysisStatus: "completed", progress: { ...freshProgress(NOW), steps: done } })).ready).toBe(true);
    // No sample on record: none is shown, not a zero.
    expect(runView(profile({ analysisStatus: "queued", progress: freshProgress(NOW) })).sample).toBeNull();
  });
});
