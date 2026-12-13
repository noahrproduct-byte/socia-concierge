import { describe, expect, it } from "vitest";
import { clipFeedback, matchScore, needsWatching, placeClips, placeIntoBeats, placedNoteOf, planWithTakes, reopenGuesses, type FootageClip } from "./guidedFootage";
import { analysisCharged } from "./studioClips/analysisCharge";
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

describe("Upload all never overwrites what the person chose", () => {
  const beat = (label: string, show: string, takes?: PlanBeat["takes"], say?: string): PlanBeat => ({ label, from: 0, to: 3, show, ...(say ? { say } : {}), ...(takes ? { takes } : {}) } as PlanBeat);
  const start = (): PlanBeat[] => [
    beat("Slice", "A slice lifted with a cheese pull", { clips: [ID(1), ID(2)], chosen: ID(2), skipped: false }),
    beat("Dough", "Hands pressing dough", { clips: [], chosen: null, skipped: true }),
    beat("Sauce", "Sauce ladled on"),
    beat("Oven", "The pie in the oven"),
  ];
  const copy = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
  it("leaves chosen and skipped shots exactly as they were, even when a new clip names them", () => {
    const input = start();
    const { beats } = placeIntoBeats(input, [clip(10, "slice.mov"), clip(11, "dough.mov"), clip(12, "oven.mov")]);
    expect(input).toEqual(start());
    expect(beats[0]).toEqual(start()[0]);
    expect(beats[1]).toEqual(start()[1]);
    expect(beats[3].takes?.chosen).toBe(ID(12));
    expect(beats[2].takes?.chosen).toBe(ID(10));
  });
  it("running it again keeps every earlier placement and the person's corrections", () => {
    const first = placeIntoBeats(start(), [clip(12, "oven.mov")]).beats;
    // The person corrects shot 4 by hand: chooses another take.
    const corrected = first.map((x, k) => (k === 3 ? { ...x, takes: { clips: [ID(12), ID(20)], chosen: ID(20), skipped: false } } : x));
    const kept = copy(corrected);
    const again = placeIntoBeats(corrected, [clip(30, "oven-2.mov"), clip(31, "sauce.mov")]);
    expect(corrected).toEqual(kept);
    expect(again.beats[3]).toEqual(kept[3]);
    expect(again.beats[0]).toEqual(kept[0]);
    expect(again.beats[1]).toEqual(kept[1]);
    expect(again.beats[2].takes?.chosen).toBe(ID(31));
    expect(again.placed).toEqual([{ shot: 2, clip: ID(31), by: "name" }]);
  });
  it("does nothing when no shot is waiting, and says so", () => {
    const full = start().map((x) => ({ ...x, takes: x.takes ?? { clips: [ID(5)], chosen: ID(5), skipped: false } }));
    const kept = copy(full);
    const r = placeIntoBeats(full, [clip(40, "sauce.mov")]);
    expect(r.beats).toEqual(kept);
    expect(placedNoteOf(r.placed, 1)).toMatch(/No shot is waiting for footage/);
  });
  const said = (text: string, confidence = 0.95) => ({ words: text.split(" ").map((w, i) => ({ text: w, startMs: i * 400, endMs: i * 400 + 350, confidence })) });
  it("matches by the words heard in a clip before names, and fills the rest in the order chosen", () => {
    const shots = [beat("Hook", "You at the counter", undefined, "This is how we stretch our dough"), beat("A", "Toppings"), beat("B", "Boxing it")];
    const heard = clip(50, "IMG_9.MOV", { transcript: said("so this is how we stretch the dough") });
    const r = placeIntoBeats(shots, [clip(51, "IMG_7.MOV"), heard, clip(52, "IMG_8.MOV")]);
    expect(r.placed).toEqual([{ shot: 0, clip: ID(50), by: "content" }, { shot: 1, clip: ID(51), by: "order" }, { shot: 2, clip: ID(52), by: "order" }]);
    expect(placedNoteOf(r.placed, 3)).toBe("Placed 3 clips: 1 by what SOCIA knows it shows or says, 2 in the order you chose them. Check each shot and change any.");
  });
  it("still uses a clip's name when what it says doesn't match, and never trusts words heard in silence", () => {
    const shots = [beat("Dough", "Hands pressing dough", undefined, "Step one"), beat("Oven", "Into the oven")];
    const talky = clip(60, "oven.mov", { transcript: said("hello there friends") });
    const noisy = clip(61, "IMG_1.MOV", { transcript: said("hands pressing dough"), facts: { method: "mediabunny", visual: null, audio: { hasAudio: true, rmsDb: null, peakDb: null, audibleRatio: null, silences: [], level: "silent" } } as never });
    const r = placeIntoBeats(shots, [talky, noisy]);
    expect(r.placed).toEqual([{ shot: 0, clip: ID(61), by: "order" }, { shot: 1, clip: ID(60), by: "name" }]);
    expect(placedNoteOf(r.placed, 2)).toContain("1 in the order you chose it");
  });
});

describe("Match by what's in them", () => {
  const card = { subject: "Pizza dough", action: "hands press dough flat", setting: "kitchen", people: "one", moments: [], speech: { present: false, summary: "", hookLine: null }, quality: { visual: "ok", audio: "ok", notes: [] }, tags: ["dough"], openerCandidate: false, model: "m", createdAt: "" } as never;
  it("is priced when a clip hasn't been watched, and free once every clip has been (a re-run never pays twice)", () => {
    expect(needsWatching([{ card: null, status: "uploaded" }, { card, status: "ready" }])).toBe(true);
    expect(needsWatching([{ card, status: "ready" }, { card, status: "ready" }])).toBe(false);
    // After the watching every card is there: the screen asks for no second run, so nothing is counted again.
    expect(analysisCharged([{ card, status: "ready" }])).toBe(false);
    // Failed, expired or still-uploading clips aren't watched, so they never make a run (or a price) appear.
    expect(analysisCharged([{ card, status: "ready" }, { card: null, status: "failed" }, { card: null, status: "registered" }, { card: null, status: "expired" }])).toBe(false);
  });
  const beat = (label: string, show: string, takes?: PlanBeat["takes"]): PlanBeat => ({ label, from: 0, to: 3, show, ...(takes ? { takes } : {}) } as PlanBeat);
  it("reopens only Upload all's own guesses the person hasn't changed; their picks and skips stay", () => {
    const beats = [
      beat("Dough", "Hands pressing dough", { clips: [ID(1)], chosen: ID(1), skipped: false }),       // guess, untouched
      beat("Oven", "Into the oven", { clips: [ID(2), ID(9)], chosen: ID(9), skipped: false }),        // guess, person added a take
      beat("Sauce", "Sauce ladled", { clips: [ID(3)], chosen: ID(3), skipped: false }),               // the person's own pick
      beat("Box", "Boxing it", { clips: [], chosen: null, skipped: true }),                           // skipped
    ];
    const kept = JSON.parse(JSON.stringify(beats));
    const r = reopenGuesses(beats, [{ shot: 0, clip: ID(1) }, { shot: 1, clip: ID(2) }]);
    expect(r.freed).toEqual([ID(1)]);
    expect(r.beats[0].takes).toBeUndefined();
    expect(r.beats.slice(1)).toEqual(kept.slice(1));
    expect(beats).toEqual(kept);
  });
  it("then places the watched clips by content, never on a chosen or skipped shot", () => {
    const beats = [beat("Oven", "Into the oven"), beat("Dough", "Hands pressing dough"), beat("Sauce", "Sauce ladled", { clips: [ID(3)], chosen: ID(3), skipped: false })];
    const open = reopenGuesses(beats, []);
    const r = placeIntoBeats(open.beats, [clip(1, "IMG_1.MOV", { card })]);
    expect(r.placed).toEqual([{ shot: 1, clip: ID(1), by: "content" }]);
    expect(r.beats[2]).toEqual(beats[2]);
  });
});
