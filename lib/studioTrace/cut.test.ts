import { renderToStaticMarkup } from "react-dom/server";
import { VideoStepsView } from "@/components/admin/VideoStepsView";
import { withoutWords } from "./youtube";
import { describe, expect, it } from "vitest";
import { cutChanges, cutSummary, type CutSummary } from "./cut";
import { costOf, costWords, dollars, outcomeOf, shownRuns, type StepLine } from "./view";
import type { Edl } from "../studioClips/types";

const edl = (over: Partial<Edl> = {}): Edl => ({
  version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 5, max: 30 }, captions: null, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [],
  segments: [{ id: "a", clipId: "c1", in: 2, out: 6, role: "opener", note: "" }, { id: "b", clipId: "c2", in: 0, out: 5, role: "ending", note: "" }],
  text: [{ id: "t", at: 4.5, end: 6, text: "We open at six", role: "mid" }], ...over,
});

describe("a cut summed up", () => {
  it("says where each shot, line and graphic plays in the finished video", () => {
    const s = cutSummary(edl({ scenes: [{ id: "s1", kind: "stat", key: "c2@1000", dur: 2, text: "6 am" }, { id: "s2", kind: "line", key: "c1@9000", dur: 2, text: "gone" }, { id: "s3", kind: "line", key: "", atSec: 3, dur: 1, text: "timed" }] }))!;
    expect(s.sec).toBe(9);
    expect(s.shots.map((x) => [x.clip, x.at, x.end])).toEqual([["c1", 0, 4], ["c2", 4, 9]]);
    expect(s.graphics.map((g) => [g.text, g.at])).toEqual([["6 am", 5], ["gone", null], ["timed", 3]]);
  });
  it("is null for what is not a cut", () => { expect(cutSummary(null)).toBeNull(); expect(cutSummary({} as Edl)).toBeNull(); });
});

describe("what changed between two cuts", () => {
  const a = cutSummary(edl())!;
  it("says nothing when nothing did", () => expect(cutChanges(a, cutSummary(edl())!)).toEqual([]));
  it("names a line that came late, a trimmed shot and one taken out", () => {
    const moved = cutSummary(edl({ text: [{ id: "t", at: 7.4, end: 8.9, text: "We open at six", role: "mid" }] }))!;
    expect(cutChanges(a, moved)).toEqual(['Moved the text "We open at six" from 4.5 s to 7.4 s.']);
    const cut = cutSummary(edl({ text: [], segments: [{ id: "a", clipId: "c1", in: 2, out: 5, role: "opener", note: "" }] }))!;
    expect(cutChanges(a, cut, (id) => (id === "c1" ? "Clip 1" : "Clip 2"))).toEqual([
      "Length went from 9.0 s to 3.0 s.", "Shots went from 2 to 1.", "Took out the shot at 4.0 s (Clip 2, 0.0 s to 5.0 s).",
      "The shot at 0.0 s (Clip 1) now uses 2.0 s to 5.0 s of the clip, was 2.0 s to 6.0 s.", 'Took out the text "We open at six" at 4.5 s.',
    ]);
  });
  it("keeps two shots of one clip apart", () => {
    const two = edl({ text: [], segments: [{ id: "a", clipId: "c1", in: 0, out: 2, role: "opener", note: "" }, { id: "b", clipId: "c1", in: 5, out: 8, role: "ending", note: "" }] });
    expect(cutChanges(cutSummary(two)!, cutSummary({ ...two, segments: [two.segments[1]] })!, () => "Clip 1")).toContain("Took out the shot at 0.0 s (Clip 1, 0.0 s to 2.0 s).");
  });
});

describe("the page's steps", () => {
  const cut = (sec: number): CutSummary => ({ sec, shots: [], lines: [], graphics: [], captions: false, theme: null, ending: null, music: null, voiceover: false });
  const row = (o: Partial<StepLine>): StepLine => ({ id: 1, run_id: "r", stage: "cut", seq: 1, kind: "code", name: "n", model: null, reasoning: null, cut: null, input_tokens: null, output_tokens: null, thinking_tokens: null, cost_micros: null, ms: null, error: null, created_at: "2026-12-15T10:00:00Z", ...o });
  it("compares each cut with the one before it, across requests, so the browser's work shows", () => {
    const runs = shownRuns([
      row({ id: 3, run_id: "r2", stage: "visuals", kind: "browser", cut: cut(12), created_at: "2026-12-15T10:02:00Z" }),
      row({ id: 2, seq: 2, kind: "ai", cost_micros: 500 }), row({ id: 1, cut: cut(20) }),
    ]);
    expect(runs.map((r) => [r.stage, r.calls, r.cost.micros, r.steps.map((s) => [s.id, s.start, s.changes])])).toEqual([
      ["cut", 1, 500, [[1, true, null], [2, false, null]]], ["visuals", 0, 0, [[3, false, ["Length went from 20.0 s to 12.0 s."]]]],
    ]);
  });
  it("tells a video still being made from one the server cut off", () => {
    const v = { buildId: null, startedAt: "2026-12-15T10:00:00Z", stopped: false };
    expect(outcomeOf(v, new Date("2026-12-15T10:02:00Z"))).toBe("running");
    expect(outcomeOf(v, new Date("2026-12-15T10:10:00Z"))).toBe("cut_off");
    expect(outcomeOf({ ...v, stopped: true }, new Date("2026-12-15T10:02:00Z"))).toBe("stopped");
    expect(outcomeOf({ ...v, buildId: "b" }, new Date("2026-12-15T10:02:00Z"))).toBe("made");
  });
  it("never shows an unknown cost as $0, and says when a total is only part", () => {
    const call = (cost_micros: number | null) => ({ kind: "ai", cost_micros });
    expect(costWords(costOf([call(null)]))).toBeNull();
    expect(costWords(costOf([call(98_000), call(null)]))).toBe("At least $0.10");
    expect(costWords(costOf([call(98_000), { kind: "code", cost_micros: null }]))).toBe("$0.10");
    expect(costWords(costOf([]))).toBe("$0");
  });
  it("leaves the cut's notes out: a model may have written results into them", () => {
    expect(JSON.stringify(cutSummary(edl({ notes: ["your last Short did 3.1x"] })))).not.toContain("3.1x");
  });
  it("with its words left out, never says nothing changed or quotes a text: only the shots and counts are told", () => {
    const a = withoutWords({ kind: "code", cut: cutSummary(edl({ text: [{ id: "t", at: 0, end: 1, role: "mid", text: "One" }] })) }).cut!;
    const b = withoutWords({ kind: "code", cut: cutSummary(edl({ text: [{ id: "t", at: 0, end: 1, role: "mid", text: "Two" }, { id: "u", at: 1, end: 2, role: "mid", text: "Three" }] })) }).cut!;
    expect(cutChanges(a, b)).toEqual(["Text lines went from 1 to 2."]);
    const step = (id: number, cut: typeof a) => ({ id, run_id: "r", stage: "cut", seq: id, kind: "code", name: "Step", model: null, reasoning: null, cut, input_tokens: null, output_tokens: null, thinking_tokens: null, cost_micros: null, ms: null, error: null, created_at: "2026-12-15T10:00:00Z" }) as const;
    const html = renderToStaticMarkup(VideoStepsView({ href: "/x", v: { hidden: false, unread: [], title: "T", email: "", prompt: null, projectId: null, buildId: null, clips: {}, more: [], open: null, rows: [step(1, a), step(2, a)] } }));
    expect(html).toContain("A change to the words, the look, the music");
    expect(html).not.toContain("No change to the cut.");
  });
  it("never shows a small cost as nothing", () => { expect(dollars(300)).toBe("$0.0003"); expect(dollars(0)).toBe("$0"); expect(dollars(231_000)).toBe("$0.23"); });
});
