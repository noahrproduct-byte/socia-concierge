import { describe, expect, it } from "vitest";
import { cleanImproveInput, cleanProposal, improveTask, mergeBeats } from "./planImprove";
import type { PlanBeat } from "./schema";

const beats: PlanBeat[] = [
  { label: "Hook", from: 0, to: 3, show: "The pie", takes: { clips: ["11111111-1111-1111-1111-111111111111"], chosen: "11111111-1111-1111-1111-111111111111", skipped: false } },
  { label: "Cut", from: 3, to: 9, show: "Cutting", say: "Watch" },
];
const input = cleanImproveInput({ title: "Pie", hook: "Which crust?", concept: "Two crusts side by side", beats, keepShots: true })!;

describe("Improve the idea", () => {
  it("asks for the same shots when filming has started, and refuses an answer with a different number", () => {
    expect(improveTask(input, "easier", "")).toContain("return exactly 2 shots in the same order");
    expect(cleanProposal({ title: "t", hook: "h", concept: "c", why: "w", beats: [{ label: "x", from: 0, to: 3, show: "a", say: "" }] }, input)).toBeNull();
  });
  it("keeps each shot's footage, label and timing when the words change", () => {
    const p = cleanProposal({ title: "Pie — again", hook: "Which crust wins?", concept: "c", why: "Shorter hook.", beats: [
      { label: "New", from: 0, to: 2, show: "The pie up close", say: "" }, { label: "New2", from: 2, to: 8, show: "One cut", say: "Look" },
    ] }, input)!;
    expect(p.title).toBe("Pie, again");
    expect(p.beats!.map((b) => [b.label, b.from, b.to])).toEqual([["Hook", 0, 3], ["Cut", 3, 9]]);
    const merged = mergeBeats(beats, p.beats)!;
    expect(merged[0].takes?.chosen).toBe("11111111-1111-1111-1111-111111111111");
    expect(merged[0].show).toBe("The pie up close");
  });
  it("uses the person's own words for Something else, and needs an idea to improve", () => {
    expect(improveTask(input, "custom", "make it funny")).toContain("Do what the person asked: make it funny");
    expect(cleanImproveInput({ hook: "", concept: "" })).toBeNull();
  });
});
