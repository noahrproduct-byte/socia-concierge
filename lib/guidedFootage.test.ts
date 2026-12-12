import { describe, expect, it } from "vitest";
import { clipFeedback, matchScore, placeClips, type FootageClip } from "./guidedFootage";
import { creativePlanGuide, sanitizeCreativePlan } from "./studioClips/creativePlan";
import { PROMPT_MAX } from "./studioClips/reference";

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

describe("the creative plan kept on the video", () => {
  const raw = {
    source: { kind: "guided", planId: "p", postId: "q" },
    brief: { idea: "Show our pizza", ideaIsTheirs: true, title: "Dough to slice", platform: "Instagram", seconds: 9 },
    storyline: "Close-ups, numbered", hook: { say: "How we make it" }, script: "s", references: [{ name: "r", url: "javascript:x" }],
    editing: "Hard cuts", shots: [{ from: 0, to: 3, film: "Slice", clipId: ID(1), skipped: false }, { from: 3, to: 6, film: "Dough", clipId: null, skipped: true }, { from: 6, to: 5, film: "bad" }],
  };
  it("is sanitised: bad shots and unsafe links dropped, numbering kept", () => {
    const p = sanitizeCreativePlan(raw)!;
    expect(p.shots.map((s) => [s.n, s.clipId, s.skipped])).toEqual([[1, ID(1), false], [2, null, true]]);
    expect(p.references[0].url).toBeNull();
    expect(sanitizeCreativePlan({ ...raw, shots: [] })).toBeNull();
  });
  it("gives the editor each shot's clip first and stays within the limit", () => {
    const p = sanitizeCreativePlan(raw)!;
    const g = creativePlanGuide(p, () => "slice.mov");
    expect(g).toMatch(/0:00 to 0:03: Footage: slice\.mov\. Slice/);
    expect(g).toMatch(/Skipped: no footage, leave it out\./);
    const big = sanitizeCreativePlan({ ...raw, shots: Array.from({ length: 14 }, (_, k) => ({ from: k * 2, to: k * 2 + 2, film: "x".repeat(240), say: "y".repeat(240), edit: "z".repeat(200), clipId: ID(k + 1) })) })!;
    const gb = creativePlanGuide(big, (id) => `clip-${id.slice(-2)}.mov`);
    expect(gb.length).toBeLessThanOrEqual(PROMPT_MAX);
    expect(gb).toMatch(/clip-14\.mov/);
  });
});
