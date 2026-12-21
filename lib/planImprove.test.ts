import { describe, expect, it } from "vitest";
import { cleanImproveInput, cleanProposal, footagePlan, improveTask, mergeBeats } from "./planImprove";
import type { PlanBeat } from "./schema";
import { BEATS_MAX, cleanBeats } from "./planItems";

const CLIP = "11111111-1111-1111-1111-111111111111";
const beats: PlanBeat[] = [
  { label: "Hook", from: 0, to: 3, show: "The pie", takes: { clips: [CLIP], chosen: CLIP, skipped: false } },
  { label: "Cut", from: 3, to: 9, show: "Cutting", say: "Watch", takes: { clips: [CLIP], chosen: CLIP, skipped: false } },
  { label: "End", from: 9, to: 12, show: "The bite" },
];
const input = cleanImproveInput({ title: "Pie", hook: "Which crust?", concept: "Two crusts side by side", direction: "Phone on a stand", beats: beats.map((b) => ({ ...b, hasFootage: Boolean(b.takes) })) })!;

describe("Improve the idea", () => {
  it("lets the storyboard change, and asks to reuse filmed shots", () => {
    const t = improveTask(input, "engaging", "");
    expect(t).toContain('set "reuse"');
    expect(t).toContain("Shots 1, 2 are already filmed");
    expect(t).toContain("Filming instructions: Phone on a stand");
  });
  it("keeps footage on reused shots, starts new shots empty, and says what happens to footage", () => {
    const p = cleanProposal({ title: "Pie — again", hook: "Which crust wins?", concept: "c", why: "New order.", direction: "Two angles", editing: "Hard cuts on the beat", beats: [
      { label: "Bite first", from: 0, to: 2, show: "The bite", say: "", reuse: 3 },
      { label: "The pie", from: 2, to: 5, show: "Both pies", say: "", reuse: 1 },
      { label: "Close up", from: 5, to: 8, show: "Crust close up", say: "Look", reuse: 0 },
      { label: "Dup", from: 8, to: 9, show: "x", say: "", reuse: 1 },
    ] }, input)!;
    expect(p.title).toBe("Pie, again");
    expect(p.beats!.map((b) => b.reuse)).toEqual([3, 1, 0, 0]); // a shot is reused once
    // What is accepted is what the plan keeps: the saved plan's own shot rules keep every proposed shot and its footage.
    expect(cleanBeats(mergeBeats(beats, p.beats))?.length).toBe(p.beats!.length);
    expect(cleanBeats(mergeBeats(beats, p.beats))![1].takes?.chosen).toBe(CLIP);
    expect(footagePlan(input, p)).toEqual({ keeps: [2], added: [3, 4], unused: [2] });
    const merged = mergeBeats(beats, p.beats)!;
    expect(merged[1].takes?.chosen).toBe(CLIP);
    expect(merged[1].show).toBe("Both pies");
    expect(merged[2].takes).toBeUndefined();
    expect(p.direction).toBe("Two angles");
    // A shot the model says reuses one that doesn't exist starts empty.
    expect(mergeBeats(beats, [{ label: "x", from: 0, to: 2, show: "a", reuse: 9 }])![0].takes).toBeUndefined();
    expect(mergeBeats(beats, undefined)).toBe(beats);
  });
  it("never proposes shots the plan would drop on saving: at most BEATS_MAX, in order, within three minutes", () => {
    const many = Array.from({ length: 16 }, (_, k) => ({ label: `S${k}`, from: 6 + k * 12, to: 6 + k * 12 + 10, show: "x", say: "", reuse: 0 }));
    const p = cleanProposal({ title: "t", hook: "h", concept: "c", why: "", direction: "", editing: "", beats: [{ label: "Late", from: 5, to: 9, show: "y", say: "", reuse: 2 }, ...many] }, input)!;
    expect(p.beats!.length).toBeLessThanOrEqual(BEATS_MAX);
    expect(p.beats!.length).toBeGreaterThan(4);
    expect(p.beats!.every((b, k, a) => b.to <= 180 && (k === 0 || b.from >= a[k - 1].from))).toBe(true);
    expect(cleanBeats(mergeBeats(beats, p.beats))?.length).toBe(p.beats!.length);
  });

  it("uses the person's own words for Something else, and needs an idea to improve", () => {
    expect(improveTask(input, "custom", "make it funny")).toContain("Do what the person asked: make it funny");
    expect(cleanImproveInput({ hook: "", concept: "" })).toBeNull();
  });
});

describe("Improve keeps how to film only for the same shot (plan phase 3)", () => {
  const stored = [
    { label: "A", from: 0, to: 3, show: "The dough", how: "Phone at chest height; hold still." },
    { label: "B", from: 3, to: 6, show: "The oven", how: "Phone low, facing the oven door." },
  ];
  it("drops it from a reused shot that now shows something else, keeps it where the shot is the same", () => {
    const out = mergeBeats(stored, [
      { label: "A2", from: 0, to: 3, show: "The dough", say: "", reuse: 1 },
      { label: "B2", from: 3, to: 6, show: "The finished pizza", say: "", reuse: 2 },
    ]);
    expect(out?.[0].how).toBe("Phone at chest height; hold still.");
    expect(out?.[1]).not.toHaveProperty("how");
  });
});
