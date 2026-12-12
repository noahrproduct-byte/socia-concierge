import { describe, expect, it } from "vitest";
import { clipFeedback, matchScore, placeClips, planWithTakes, type FootageClip } from "./guidedFootage";
import type { CreativePlan } from "./studioClips/creativePlan";
import type { PlanBeat } from "./schema";

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const shot = (show: string, from = 0, to = 3, say?: string) => ({ from, to, show, say });
const clip = (n: number, name: string, extra: Partial<FootageClip> = {}): FootageClip => ({ id: ID(n), name, durationSec: 5, width: 1080, height: 1920, ...extra });

describe("feedback on a clip for its shot", () => {
  it("says when a clip is too short, sideways, dark, or silent for a spoken line", () => {
    const lines = clipFeedback(clip(1, "a.mov", { durationSec: 1.2, width: 1920, height: 1080, facts: { method: "mediabunny", visual: { sampled: [], sceneCuts: null, medianLuma: 20, brightness: "dark", contrast: "ok", warmth: "neutral", clippedHighlights: false, crushedShadows: false }, audio: { hasAudio: false, rmsDb: null, peakDb: null, audibleRatio: null, silences: [], level: "silent" } } }), shot("Hands pressing dough", 0, 3, "Step one: dough"));
    const t = lines.map((l) => l.text).join(" ");
    expect(t).toMatch(/1\.2 s long; this shot needs about 3 s/);
    expect(t).toMatch(/sideways/);
    expect(t).toMatch(/dark/);
    expect(t).toMatch(/No sound recorded/);
  });
  it("says a good length plainly and never claims what a clip shows without its card", () => {
    const lines = clipFeedback(clip(1, "dough.mov"), shot("Hands pressing dough"));
    expect(lines).toEqual([{ tone: "good", text: "5 s long, enough for the 3 s this shot needs." }]);
  });
  it("uses the clip card when the clip was understood before", () => {
    const card = { subject: "Pizza dough", action: "hands press dough flat", setting: "kitchen", people: "one", moments: [], speech: { present: false, summary: "", hookLine: null }, quality: { visual: "ok", audio: "ok", notes: [] }, tags: ["dough"], openerCandidate: false, model: "m", createdAt: "" } as const;
    expect(clipFeedback(clip(1, "x.mov", { card: card as never }), shot("Hands pressing a dough ball flat")).some((l) => /fits this shot/.test(l.text))).toBe(true);
  });
});

describe("Upload all places clips on shots", () => {
  const shots = [shot("A fresh slice lifted with a cheese pull"), shot("Hands pressing a dough ball flat"), shot("Sauce ladled in a spiral"), shot("Pie baking in the oven")];
  it("matches by name, then fills the open shots in order, deterministically", () => {
    const clips = [clip(1, "oven.mov"), clip(2, "IMG_0001.MOV"), clip(3, "dough.mov")];
    const a = placeClips(shots, [true, true, true, true], clips);
    expect(a).toEqual([
      { shot: 0, clip: ID(2), by: "order" },
      { shot: 1, clip: ID(3), by: "name" },
      { shot: 3, clip: ID(1), by: "name" },
    ]);
    expect(placeClips(shots, [true, true, true, true], clips)).toEqual(a);
  });
  it("never places onto a shot that already has footage or was skipped", () => {
    const a = placeClips(shots, [false, false, true, false], [clip(1, "dough.mov"), clip(2, "z.mov")]);
    expect(a).toEqual([{ shot: 2, clip: ID(1), by: "order" }]);
  });
  it("scores by shared words", () => {
    expect(matchScore(shots[1], clip(1, "dough-press.mov"))).toBeGreaterThan(0);
    expect(matchScore(shots[1], clip(1, "IMG_1234.MOV"))).toBe(0);
  });
});

describe("the plan kept on the video", () => {
  const beats: PlanBeat[] = [
    { label: "Slice", from: 0, to: 3, show: "A slice lifted", takes: { clips: [ID(1)], chosen: ID(1) } },
    { label: "Dough", from: 3, to: 6, show: "Dough pressed", takes: { clips: [], chosen: null, skipped: true } },
  ] as PlanBeat[];
  const base = { v: 1, source: "workspace", brief: { title: "Dough to slice", objective: "o", audience: "a", platform: "Instagram", format: "Reel", seconds: 6, direction: "d" }, beats: [
    { label: "Shot 1", from: 0, to: 3, film: "A slice lifted", text: "Step 1" }, { label: "Shot 2", from: 3, to: 6, film: "Dough pressed" },
  ] } as CreativePlan;
  it("keeps the workspace plan and adds each shot's chosen take or skip, with no idea field", () => {
    const p = planWithTakes(base, beats, { ids: { planId: "p", postId: "q" } })!;
    expect(p.source).toBe("workspace");
    expect(p.beats.map((b) => [b.label, b.clipId, b.skipped ?? false, b.text ?? ""])).toEqual([["Slice", ID(1), false, "Step 1"], ["Dough", null, true, ""]]);
    expect(p.ids).toEqual({ planId: "p", postId: "q" });
    expect(JSON.stringify(p)).not.toMatch(/"idea"/);
  });
  it("falls back to the storyboard when the plan has the same number of shots at other times", () => {
    const moved = { ...base, beats: [{ ...base.beats[0], from: 0, to: 4 }, { ...base.beats[1], from: 4, to: 6 }] };
    const p = planWithTakes(moved, beats, {})!;
    expect(p.source).toBe("guided");
    expect(p.beats.map((b) => [b.from, b.to, b.clipId ?? null])).toEqual([[0, 3, ID(1)], [3, 6, null]]);
  });
  it("falls back to the storyboard when the shots don't line up", () => {
    const p = planWithTakes({ ...base, beats: base.beats.slice(0, 1) }, beats, { title: "T" })!;
    expect(p.brief.title).toBe("T");
    expect(p.beats.map((b) => b.clipId ?? null)).toEqual([ID(1), null]);
  });
});
