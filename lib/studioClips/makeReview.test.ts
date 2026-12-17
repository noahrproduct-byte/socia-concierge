// What SOCIA looks at in a video it made, what an answer means, and the corrections it may make to its own cut.
import { describe, expect, it } from "vitest";
import { blocking, coversPlan, FILE_FRAMES, fitFrames, frameLabels, inOrder, lookPlan, LOOK_FRAMES, ownFix, parseLook, spokenLines } from "./makeReview";
import { applyOps, type EditOp } from "./instruct";
import { cutEvents } from "./audioOps";
import type { Edl } from "./types";

const said = "We help you post every day with no expensive agencies and no complicated editing so you save hours".split(" ");
const words = said.map((text, i) => ({ text, startMs: i * 600, endMs: i * 600 + 500, timestampMs: null, confidence: 1 }));
const clips = [{ id: "c1", position: 0, durationSec: 60, words, moments: [], shows: null }];
const cut = (over: Partial<Edl> = {}) => ({ version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 5, max: 60 }, segments: [{ id: "s1", clipId: "c1", in: 0, out: 12, role: "opener", note: "" }, { id: "s2", clipId: "c1", in: 12, out: 24, role: "body", note: "" }], text: [], captions: null, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [], ...over }) as unknown as Edl;
const W = { c1: words };

describe("the frames looked at", () => {
  it("cover the whole video with no stretch over two seconds, the first and the last frame included", () => {
    const p = lookPlan(cut(), W);
    expect(p[0].t).toBeLessThan(0.3);
    expect(p.at(-1)!.t).toBeGreaterThan(23.5);
    for (let i = 1; i < p.length; i++) expect(p[i].t - p[i - 1].t).toBeLessThanOrEqual(2.05);
  });
  it("include the middle of every text line and every graphic", () => {
    const p = lookPlan(cut({ text: [{ id: "t1", at: 5, end: 6, text: "No agencies", role: "mid" }] as never, scenes: [{ id: "g1", kind: "line", key: "", atSec: 9, dur: 2, text: "25%" }] as never }), W);
    expect(p.some((f) => f.why === "text line 1" && f.t === 5.5)).toBe(true);
    expect(p.some((f) => f.why === "graphic 1" && f.t > 9 && f.t < 11)).toBe(true);
  });
  it("never pass the limit, and a very long video still gets its ends", () => {
    const long = cut({ segments: [{ id: "s", clipId: "c1", in: 0, out: 400, role: "opener", note: "" }] as never });
    const p = lookPlan(long, W);
    expect(p).toHaveLength(LOOK_FRAMES);
    expect(p.at(-1)!.t).toBeGreaterThan(399);
    expect(lookPlan(cut({ segments: [] }), W)).toEqual([]);
  });
  it("reach the whole length of a video whose opening is full of graphics, with few frames or many", () => {
    const scenes = Array.from({ length: 6 }, (_, i) => ({ id: `g${i}`, kind: "line", key: "", atSec: i * 3 + 0.5, dur: 2.5, text: `Point ${i}` }));
    const edl = cut({ segments: [{ id: "s", clipId: "c1", in: 0, out: 60, role: "opener", note: "" }] as never, scenes: scenes as never, text: [{ id: "t1", at: 45, end: 47, text: "Late", role: "mid" }] as never });
    for (const [max, gap] of [[FILE_FRAMES, 12], [24, 6], [LOOK_FRAMES, 2.5]]) {
      const p = lookPlan(edl, W, max);
      expect(p.length).toBeLessThanOrEqual(max);
      for (let i = 1; i < p.length; i++) expect(p[i].t - p[i - 1].t).toBeLessThanOrEqual(gap);
    }
    expect(lookPlan(edl, W, FILE_FRAMES).some((f) => f.why === "text line 1")).toBe(true);
  });
  it("carry what is on screen beside what is said then, so one can be held against the other", () => {
    const edl = cut({ scenes: [{ id: "g1", kind: "line", key: "", atSec: 4.6, dur: 2, text: "25% off" }] as never });
    const label = frameLabels(edl, clips, cutEvents(edl, clips).spoken!)({ t: 5.6, why: "graphic 1" });
    expect(label).toContain("25% off");
    expect(label).toContain("expensive agencies");
    expect(frameLabels(edl, clips, [])({ t: 20, why: "in between" })).toContain("no one is talking");
  });
  it("are thinned evenly when together they are too big for one request", () => {
    const f = Array.from({ length: 40 }, (_, i) => ({ t: i, data: "x".repeat(100) }));
    const kept = fitFrames(f, 2000);
    expect(kept.length).toBeLessThanOrEqual(20);
    expect(kept[0].t).toBe(0);
    expect(kept.at(-1)!.t).toBe(39);
    // A frame or two too many for one request is thinned and still speaks for the whole video.
    expect(coversPlan(f, fitFrames(f, 3700))).toBe(true);
    expect(fitFrames(f, 1e6)).toHaveLength(40);
  });
  it("group the speech with its times", () => {
    const l = spokenLines(cutEvents(cut(), clips).spoken!);
    expect(l[0]).toMatch(/^0\.0-\d+\.\d+s: We help you/);
  });
});

describe("whether the frames speak for the whole video", () => {
  const plan = Array.from({ length: 20 }, (_, i) => ({ t: i * 2 }));
  const without = (...n: number[]) => plan.filter((_, i) => !n.includes(i));
  it("takes all of them, or one lost here and there", () => {
    expect(coversPlan(plan, plan)).toBe(true);
    expect(coversPlan(plan, without(4, 9))).toBe(true);
  });
  it("refuses a hole, a missing start or end, and too many lost", () => {
    for (const got of [[], without(0), without(19), without(6, 7), without(2, 5, 8, 11)]) expect(coversPlan(plan, got)).toBe(false);
    expect(coversPlan([], [])).toBe(false);
  });
});

describe("the answer", () => {
  const ok = { summary: "It works.", issues: [], ops: [] };
  it("that can't be read is null, never a pass", () => {
    for (const bad of [null, {}, "ready", { summary: "x" }, { ...ok, summary: "" }, { ...ok, issues: "none" }, { ...ok, issues: [{ severity: "critical" }] }]) expect(parseLook(bad, 20)).toBeNull();
    expect(parseLook(ok, 20)).toEqual({ summary: "It works.", issues: [], ops: [] });
  });
  it("with a severity nobody defined still stops the video; taste never does", () => {
    const l = parseLook({ ...ok, issues: [{ severity: "huge", at: 3, what: "A figure sits over other words." }, { severity: "minor", what: "Could open faster." }] }, 20)!;
    expect(blocking(l.issues)).toHaveLength(1);
    expect(l.issues[1].at).toBeNull();
  });
  it("gives only corrections SOCIA may make alone", () => {
    const yes: EditOp[] = [{ op: "trim_cut", index: 1, endSec: 4 }, { op: "text_edit", index: 1, atSec: 2 }, { op: "graphic_remove", index: 2 }, { op: "text_remove", index: 1 }, { op: "caption_style", size: "l", position: "top" }, { op: "volume", index: 1, level: 1.4 }];
    const no: EditOp[] = [{ op: "text_edit", index: 1, text: "New words" }, { op: "text_add", text: "Sold out" }, { op: "text_remove", index: "all" }, { op: "graphic_remove", index: "all" }, { op: "captions", on: false }, { op: "theme", id: "bold" }, { op: "regenerate", directive: "asked" }, { op: "music", on: false }, { op: "swap_clip", index: 1, clip: 2 }, { op: "graphics", ask: "a chart" },
      { op: "volume", index: "all", level: 1 }, { op: "volume", index: "silent", level: 1 }, { op: "volume", index: 1, level: 0 }, { op: "music", volume: 0 }, { op: "music", on: true }, { op: "speed", index: 1, rate: 2 }, { op: "speed", index: "all", rate: 1.1 }, { op: "zoom", index: "all", kind: "in" }, { op: "transition", index: "all", kind: "cut" }, { op: "graphic_edit", index: "all", look: "card" },
      { op: "caption_style", font: "anton" }, { op: "caption_style", size: "l", uppercase: true }, { op: "caption_style", highlight: "#ffffff" }, { op: "sfx_edit", index: "all", volume: 1 }, { op: "sfx_edit", index: 1, volume: 0 }];
    expect(yes.every(ownFix)).toBe(true);
    expect(no.some(ownFix)).toBe(false);
    expect(parseLook({ ...ok, ops: [...yes, ...no] }, 20)!.ops).toHaveLength(yes.length - 1); // line 1 is removed, so re-timing it is dropped
  });
});

describe("the order of the corrections", () => {
  it("keeps every number meaning the line the reviewer saw", () => {
    const edl = cut({ text: ["One", "Two", "Three", "Four"].map((text, i) => ({ id: `t${i}`, at: i * 3 + 0.5, end: i * 3 + 2, text, role: "mid" })) as never });
    const ops = inOrder([{ op: "text_remove", index: 1 }, { op: "text_remove", index: 3 }, { op: "text_edit", index: 4, slot: "top" }]);
    const out = applyOps(edl, ops, clips).edl;
    expect(out.text.map((t) => t.text)).toEqual(["Two", "Four"]);
    expect(out.text.find((t) => t.text === "Four")!.slot).toBe("top");
    expect(out.text.find((t) => t.text === "Two")!.slot).toBeUndefined();
  });
  it("moves a cut only when none is removed, and removes each once", () => {
    expect(inOrder([{ op: "move_cut", index: 2, to: 1 }, { op: "remove_cut", index: 1 }, { op: "remove_cut", index: 1 }]).map((o) => o.op)).toEqual(["remove_cut"]);
    expect(inOrder([{ op: "move_cut", index: 2, to: 1 }, { op: "move_cut", index: 1, to: 2 }])).toHaveLength(1);
  });
});
