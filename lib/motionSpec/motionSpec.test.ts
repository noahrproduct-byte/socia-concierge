// The motion spec (docs/finance/creative-freedom-investigation-2026-12-13.md, "Proposed design"): the validator is the
// gate, the player's maths, explore's and execute's answers read, and the switch that keeps every model call off.
import { afterEach, describe, expect, it, vi } from "vitest";
import { validateSpec, MOTION_LIMITS, type MotionSpec } from "./spec";
import { eased, pose, staggerPieces, valueAt } from "./play";
import { jsonOf, parseExecute, parseExplore, picked, transcriptLines } from "./prompts";
import { sanitizeScenes } from "@/lib/studioClips/scenes";

vi.mock("@/lib/anthropic", () => ({ anthropic: { messages: { create: vi.fn(() => { throw new Error("no model call in a test"); }) } }, effortFor: () => ({}), modelFor: () => "claude-opus-5-5" }));

// The founder's problem pair (2026-12-13), as a designer might set it: two rows coming on with their words, a rule.
const SAID = "you don't have the time to create content, nor the money to hire a social media agency".split(" ");
const pair = (): MotionSpec => ({
  v: 1, dur: 3.4, backdrop: "dim",
  layers: [
    { id: "row1", type: "text", text: "Time to create content", x: 0.5, y: 0.7, size: 0.07, color: "ink", stagger: { by: "word", step: 0.12, from: { y: 0.02, opacity: 0 } }, anim: { opacity: [{ t: 3, v: 1 }, { t: 3.4, v: 0, ease: "in" }] } },
    { id: "row2", type: "text", text: "Money to hire an agency", x: 0.5, y: 0.76, size: 0.06, color: "accent", anim: { opacity: [{ t: 0, v: 0 }, { t: 1.6, v: 0 }, { t: 1.9, v: 1 }] } },
    { id: "rule", type: "shape", shape: "line", x: 0.5, y: 0.66, w: 0.4, h: 0.004, color: "accent", anim: { scale: [{ t: 0, v: 0 }, { t: 0.5, v: 1, ease: "spring" }] } },
  ],
  camera: { scale: [{ t: 0, v: 1 }, { t: 3.4, v: 1.04, ease: "linear" }] },
  sound: [{ t: 0, sfx: "swish" }],
});
const ctx = { heard: SAID, spellings: ["SOCIA"], head: { top: 0.2, bottom: 0.55 } };

describe("the validator: anything invalid is rejected whole", () => {
  it("a spec within every rule passes", () => {
    const v = validateSpec(pair(), ctx);
    expect(v.ok ? [] : v.errors).toEqual([]);
  });
  it("words on screen were said there (or are the brand's spelling); figures as said", () => {
    const s = pair();
    (s.layers[0] as { text: string }).text = "Save 50% today";
    const v = validateSpec(s, ctx);
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.errors.join(" ")).toMatch(/"save" was not said here.*"50%" was not said here/);
    (s.layers[0] as { text: string }).text = "SOCIA";
    expect(validateSpec(s, ctx).ok).toBe(true);
  });
  it("never over the face on camera; the dark field over covered footage has no face to clear", () => {
    const s = pair();
    s.layers[0].y = 0.4;
    const v = validateSpec(s, ctx);
    expect(!v.ok && v.errors.some((e) => /over the face/.test(e))).toBe(true);
    expect(validateSpec({ ...s, backdrop: "solid" }, { ...ctx, covered: true }).ok).toBe(true);
    expect(validateSpec({ ...s, backdrop: "solid" }, ctx).ok).toBe(false);
  });
  it("inside the safe zone, colours from the look, icons and sounds from SOCIA's own sets", () => {
    const off = pair(); off.layers[0].x = 0.02;
    expect(validateSpec(off, ctx).ok).toBe(false);
    const red = pair(); (red.layers[1] as { color: string }).color = "#ff0000";
    expect(validateSpec(red, ctx).ok).toBe(false);
    const icon = pair(); icon.layers.push({ id: "i", type: "icon", icon: "rocket" as never, x: 0.5, y: 0.15, size: 0.1, color: "ink" });
    expect(validateSpec(icon, ctx).ok).toBe(false);
    icon.layers[3] = { id: "i", type: "icon", icon: "growth", x: 0.5, y: 0.15, size: 0.1, color: "ink" };
    expect(validateSpec(icon, ctx).ok).toBe(true);
    expect(validateSpec({ ...pair(), sound: [{ t: 0, sfx: "airhorn" as never }] }, ctx).ok).toBe(false);
  });
  it("limits: layers, length, keys in order, values in range, no window onto covered footage", () => {
    const many = pair(); many.layers = Array.from({ length: MOTION_LIMITS.layers + 1 }, (_, i) => ({ id: `s${i}`, type: "shape" as const, shape: "rect" as const, x: 0.5, y: 0.75, w: 0.1, h: 0.01, color: "muted" as const }));
    expect(validateSpec(many, ctx).ok).toBe(false);
    expect(validateSpec({ ...pair(), dur: 7 }, ctx).ok).toBe(false);
    const order = pair(); order.layers[2].anim = { scale: [{ t: 1, v: 1 }, { t: 0.5, v: 0 }] };
    expect(validateSpec(order, ctx).ok).toBe(false);
    const fade = pair(); fade.layers[2].anim = { opacity: [{ t: 0, v: 2 }] };
    expect(validateSpec(fade, ctx).ok).toBe(false);
    const win: MotionSpec = { ...pair(), backdrop: "solid", layers: [...pair().layers, { id: "w", type: "window", x: 0.5, y: 0.3, w: 0.6, h: 0.3 }] };
    expect(validateSpec(win, { ...ctx, covered: true }).ok).toBe(false);
    expect(validateSpec({ v: 2 }, ctx).ok).toBe(false);
  });
  it("a spec kept on a scene is checked for its shape, not its words (a person may change a line's words)", () => {
    const s = pair(); (s.layers[0] as { text: string }).text = "My own words";
    expect(validateSpec(s, { heard: [], anyWords: true, covered: true }).ok).toBe(true);
  });
});

describe("playing a spec", () => {
  it("keys: held before the first and after the last, eased between", () => {
    const k = [{ t: 1, v: 0 }, { t: 2, v: 10, ease: "linear" as const }];
    expect(valueAt(k, 0, 5)).toBe(0);
    expect(valueAt(k, 1.5, 5)).toBe(5);
    expect(valueAt(k, 3, 5)).toBe(10);
    expect(valueAt(undefined, 1, 5)).toBe(5);
  });
  it("every ease starts at 0 and lands on 1; back and spring overshoot on the way", () => {
    for (const e of ["linear", "in", "out", "inOut", "back", "spring"] as const) { expect(eased(0, e)).toBeCloseTo(0, 5); expect(eased(1, e)).toBeCloseTo(1, 5); }
    expect(Math.max(...Array.from({ length: 20 }, (_, i) => eased(i / 20, "back")))).toBeGreaterThan(1);
  });
  it("a pose at rest without keys; words come on one after another", () => {
    expect(pose(undefined, 1)).toEqual({ x: 0, y: 0, scale: 1, rotate: 0, opacity: 1, blur: 0 });
    const words = staggerPieces(pair().layers[0] as never, 0.15).filter((w) => w.text.trim());
    expect(words[0].opacity).toBeGreaterThan(words[1].opacity);
    expect(words[3].opacity).toBe(0);
    expect(staggerPieces(pair().layers[0] as never, 5).every((w) => w.opacity === 1 && w.y === 0)).toBe(true);
  });
});

describe("explore's and execute's answers", () => {
  const x = { durationSec: 60, existing: [{ at: 40, end: 44, what: "line" }] };
  const c = (id: string, clean = false) => ({ id, idea: clean ? "Leave the footage clean" : `Idea ${id}`, clean, scores: { relevance: 4, appeal: 9 } });
  it("a moment is kept with a clean concept among its concepts and a pick that is one of them", () => {
    const m = parseExplore({ moments: [
      { at: 4, end: 8, why: "the problem", concepts: [c("a"), c("b", true)], pick: "a" },
      { at: 12, end: 14, concepts: [c("a"), c("b")], pick: "a" },
      { at: 20, end: 22, concepts: [c("a"), c("b", true)], pick: "z" },
      { at: 6, end: 9, concepts: [c("a"), c("b", true)], pick: "a" },
      { at: 41, end: 43, concepts: [c("a"), c("b", true)], pick: "a" },
      { at: 50, end: 59, concepts: [c("a"), c("b", true)], pick: "b" },
    ] }, x);
    expect(m.map((y) => [y.at, y.end])).toEqual([[4, 8], [50, 56]]);
    // Scores outside 1 to 5 are dropped; a clean pick designs nothing.
    expect(m[0].concepts[0].scores).toEqual({ relevance: 4 });
    expect(picked(m[0])?.idea).toBe("Idea a");
    expect(picked(m[1])).toBeNull();
  });
  it("JSON out of fences and prose; execute needs a spec object", () => {
    expect(jsonOf("Here:\n```json\n{\"spec\":{\"v\":1},\"text\":\"Hi\"}\n```")).toEqual({ spec: { v: 1 }, text: "Hi" });
    expect(jsonOf("no json")).toBeNull();
    expect(parseExecute({ text: "x" })).toBeNull();
    expect(parseExecute({ spec: { v: 1 }, text: " Hi " })).toEqual({ spec: { v: 1 }, text: "Hi" });
  });
  it("the transcript is given a line per sentence, pause or twenty words", () => {
    const words = Array.from({ length: 45 }, (_, i) => ({ text: `w${i}`, at: i * 0.3, key: `k${i}` }));
    expect(transcriptLines(words).length).toBe(3);
  });
});

describe("the switch", () => {
  afterEach(() => { delete process.env.STUDIO_MOTION_SPEC; });
  it("off unless STUDIO_MOTION_SPEC is exactly 1: no model is called", async () => {
    const { explore, execute, motionSpecOn } = await import("./server");
    expect(motionSpecOn()).toBe(false);
    const input = { asked: "", words: [], shots: [], covered: [], existing: [], look: { name: "x", accent: "#fff", font: "x" }, spellings: [], durationSec: 10 };
    expect(await explore(input, { ownerId: null })).toEqual([]);
    const m = { at: 1, end: 3, why: "", concepts: [{ id: "a", idea: "x", clean: false, scores: {} }, { id: "b", idea: "clean", clean: true, scores: {} }], pick: "a" };
    expect((await execute(m, input, { ownerId: null })).spec).toBeNull();
    process.env.STUDIO_MOTION_SPEC = "true";
    expect(motionSpecOn()).toBe(false);
  });
  it("scenes from executed moments: a line carrying its spec, a beat over covered footage", async () => {
    const { motionScenes } = await import("./server");
    const m = (at: number) => ({ at, end: at + 3, why: "", concepts: [], pick: "a" });
    const scenes = motionScenes([{ moment: m(4), spec: pair(), text: "Time to create content", errors: [], tries: 1 }, { moment: m(40), spec: pair(), text: "Later", errors: [], tries: 1 }, { moment: m(50), spec: null, text: "", errors: ["x"], tries: 2 }], { covered: [{ at: 32, end: 60 }] });
    expect(scenes.map((s) => [s.atSec, s.kind, Boolean(s.beat), Boolean(s.motion)])).toEqual([[4, "line", false, true], [40, "line", true, true]]);
  });
});

describe("a designed moment in the cut", () => {
  it("keeps its spec through the scene check while valid, and drops only the spec when not", () => {
    const ok = sanitizeScenes([{ kind: "line", key: "", atSec: 4, dur: 3.4, text: "Time to create content", motion: pair() }], new Set(["c1"]))!;
    expect(ok[0].motion?.layers.length).toBe(3);
    const bad = sanitizeScenes([{ kind: "line", key: "", atSec: 4, dur: 3.4, text: "Time to create content", motion: { ...pair(), dur: 30 } }], new Set(["c1"]))!;
    expect(bad[0].motion).toBeUndefined();
    expect(bad[0].text).toBe("Time to create content");
  });
});
