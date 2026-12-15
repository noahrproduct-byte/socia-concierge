// The motion spec (docs/finance/creative-freedom-investigation-2026-12-13.md, "Proposed design"): the validator is the
// gate, the player's maths, explore's and execute's answers read, and the switch that keeps every model call off.
import { afterEach, describe, expect, it, vi } from "vitest";
import { validateSpec, MOTION_LIMITS, type MotionSpec } from "./spec";
import { eased, landedAt, pose, staggerPieces, valueAt } from "./play";
import { jsonOf, parseExecute, parseExplore, parsePick, pickMessage, picked, SCORES, specText, transcriptLines } from "./prompts";
import { keepMotion, sanitizeScenes } from "@/lib/studioClips/scenes";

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
  it("placement is checked all through the moment: moves, the camera and a stagger's offsets (sentinel, PR #610)", () => {
    const slide = pair(); slide.layers[0].y = 0.15; slide.layers[0].anim = { y: [{ t: 0, v: 0.3 }, { t: 3, v: 0.3 }] };
    expect(validateSpec(slide, ctx)).toMatchObject({ ok: false, errors: [expect.stringMatching(/over the face .* at 0.00 s/)] });
    expect(validateSpec({ ...pair(), camera: { scale: [{ t: 0, v: 4 }] } }, ctx).ok).toBe(false);
    // A move that ends where it is safe is fine; hidden layers are never checked.
    const into = pair(); into.layers[2].anim = { opacity: [{ t: 0, v: 0 }, { t: 0.4, v: 0 }, { t: 0.5, v: 1 }], y: [{ t: 0, v: -0.4 }, { t: 0.4, v: 0 }] };
    expect(validateSpec(into, ctx).ok).toBe(true);
    const up = pair(); (up.layers[0] as { stagger: { from: { y: number } } }).stagger.from.y = -0.1; up.layers[0].y = 0.64;
    expect(validateSpec(up, ctx).ok).toBe(false);
    const turned = pair(); turned.layers[0].anim = { ...turned.layers[0].anim, rotate: [{ t: 0, v: 90 }] };
    expect(validateSpec(turned, ctx).ok).toBe(false);
  });
  it("a full-frame shape may fill the dark field, never cover the face on camera", () => {
    const wash: MotionSpec = { ...pair(), layers: [{ id: "w", type: "shape", shape: "rect", x: 0.5, y: 0.5, w: 1, h: 1, color: "accent", anim: { opacity: [{ t: 0, v: 0.3 }] } }, { id: "t", type: "text", text: "content", x: 0.5, y: 0.7, size: 0.05, color: "ink" }] };
    expect(validateSpec(wash, ctx).ok).toBe(false);
    expect(validateSpec({ ...wash, backdrop: "solid" }, { ...ctx, covered: true }).ok).toBe(true);
  });
  it("every field the player reads is checked: maxWidth, weight, italic, radius, a stagger's from and dur", () => {
    const set = (f: (s: MotionSpec) => void) => { const s = pair(); f(s); return validateSpec(s, ctx).ok; };
    expect(set((s) => { (s.layers[0] as { maxWidth: unknown }).maxWidth = "x"; })).toBe(false);
    expect(set((s) => { (s.layers[0] as { weight: unknown }).weight = 950; })).toBe(false);
    expect(set((s) => { (s.layers[0] as { italic: unknown }).italic = "yes"; })).toBe(false);
    expect(set((s) => { (s.layers[2] as { radius: unknown }).radius = 3; })).toBe(false);
    expect(set((s) => { delete (s.layers[0] as { stagger: { from?: unknown } }).stagger.from; })).toBe(false);
    expect(set((s) => { (s.layers[0] as { stagger: { from: unknown } }).stagger.from = { y: 50, scale: 1e6 }; })).toBe(false);
    expect(set((s) => { (s.layers[0] as { stagger: { dur: unknown } }).stagger.dur = 9; })).toBe(false);
    expect(set((s) => { (s.layers[0] as { text: string }).text = "Time \u2014 content"; })).toBe(false);
  });
  it("a spec runs no longer than its moment", () => {
    expect(validateSpec(pair(), { ...ctx, maxDur: 3.4 }).ok).toBe(true);
    expect(validateSpec(pair(), { ...ctx, maxDur: 1.2 }).ok).toBe(false);
    expect(validateSpec({ ...pair(), dur: 0.7 }, ctx).ok).toBe(false);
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
  it("a moment crossing a cover's edge ends at it, so it is all covered or all on camera (sentinel note 1)", () => {
    const m = parseExplore({ moments: [
      { at: 4, end: 7.4, concepts: [c("a"), c("b", true)], pick: "a" },
      { at: 33, end: 37, concepts: [c("a"), c("b", true)], pick: "a" },
      { at: 5.6, end: 9, concepts: [c("a"), c("b", true)], pick: "a" },
    ] }, { durationSec: 60, existing: [], covered: [{ at: 6, end: 36 }] });
    expect(m.map((y) => [y.at, y.end])).toEqual([[4, 6], [33, 36]]);
  });
  it("a moment is kept with a clean concept among distinct concepts; it starts clean, the writer's own scores and pick ignored", () => {
    const m = parseExplore({ moments: [
      { at: 4, end: 8, why: "the problem", concepts: [c("a"), c("b", true)], pick: "a" },
      { at: 12, end: 14, concepts: [c("a"), c("b")], pick: "a" },
      { at: 20, end: 22, concepts: [c("a"), c("a", true)] },
      { at: 6, end: 9, concepts: [c("a"), c("b", true)] },
      { at: 41, end: 43, concepts: [c("a"), c("b", true)] },
      { at: 50, end: 59, concepts: [c("a"), c("b", true)] },
    ] }, x);
    expect(m.map((y) => [y.at, y.end])).toEqual([[4, 8], [50, 56]]);
    expect(m[0].concepts[0].scores).toEqual({});
    expect(m.every((y) => picked(y) === null)).toBe(true);
  });
  describe("the blind pick (explore finding: the writer always picked its first concept)", () => {
    const S = (n: number) => Object.fromEntries(SCORES.map((k) => [k, n]));
    const moments = parseExplore({ moments: [
      { at: 2, end: 5, concepts: [c("a"), c("b"), c("c", true)] },
      { at: 33, end: 37, concepts: [c("a"), c("b", true)] },
    ] }, { durationSec: 60, existing: [], covered: [{ at: 32, end: 60 }] });
    const x2 = { words: [{ at: 2.1, text: "Hello" }], covered: [{ at: 32, end: 60 }], asked: "", durationSec: 60 } as never;
    it("shows the concepts shuffled under new labels, with no writer's order, scores or pick", () => {
      const { message, labels } = pickMessage(moments, x2);
      expect(Object.values(labels[0]).sort()).toEqual(["a", "b", "c"]);
      expect(Object.keys(labels[0])).toEqual(["1", "2", "3"]);
      expect(message).not.toMatch(/"a"|pick|score/i);
      expect(message).toContain("on camera");
      expect(message).toContain("over covered footage");
      // The same cut always shows the same order.
      expect(pickMessage(moments, x2).labels).toEqual(labels);
    });
    it("picks the highest total; on camera a design must beat clean by the margin, a tie stays clean", () => {
      const { labels } = pickMessage(moments, x2);
      const lab = (i: number, id: string) => Object.entries(labels[i]).find(([, v]) => v === id)![0];
      const answer = (m0: Record<string, number>, m1: Record<string, number>) => ({ moments: [
        { m: 1, scores: Object.fromEntries(Object.entries(m0).map(([id, n]) => [lab(0, id), S(n)])) },
        { m: 2, scores: Object.fromEntries(Object.entries(m1).map(([id, n]) => [lab(1, id), S(n)])) },
      ] });
      // On camera b (32) beats clean (24) by more than the margin; covered, a and clean tie at 32, so it stays clean.
      let got = parsePick(answer({ a: 3, b: 4, c: 3 }, { a: 4, b: 4 }), moments, labels, [{ at: 32, end: 60 }]);
      expect(got.map((m) => m.pick)).toEqual(["b", "b"]);
      expect(picked(got[1])).toBeNull();
      // Over covered footage no margin: a design ahead by any amount wins.
      got = parsePick(answer({ a: 3, b: 3, c: 3 }, { a: 4, b: 3 }), moments, labels, [{ at: 32, end: 60 }]);
      expect(got.map((m) => m.pick)).toEqual(["c", "a"]);
      // On camera a design ahead of clean by less than the margin (26 against 24) stays clean.
      const near = { moments: [{ m: 1, scores: { [lab(0, "a")]: { ...S(3), appeal: 5 }, [lab(0, "b")]: S(3), [lab(0, "c")]: S(3) } }] };
      expect(parsePick(near, moments, labels, [{ at: 32, end: 60 }])[0].pick).toBe("c");
    });
    it("a moment the pick did not score, or a clean it did not weigh, stays clean", () => {
      const { labels } = pickMessage(moments, x2);
      expect(parsePick(null, moments, labels, []).map((m) => m.pick)).toEqual(["c", "b"]);
      const noClean = { moments: [{ m: 1, scores: Object.fromEntries(Object.entries(labels[0]).filter(([, id]) => id !== "c").map(([l]) => [l, S(5)])) }] };
      expect(parsePick(noClean, moments, labels, [])[0].pick).toBe("c");
    });
  });
  it("JSON out of fences and prose; execute needs a spec object", () => {
    expect(jsonOf("Here:\n```json\n{\"spec\":{\"v\":1},\"text\":\"Hi\"}\n```")).toEqual({ spec: { v: 1 }, text: "Hi" });
    expect(jsonOf("no json")).toBeNull();
    expect(parseExecute({ text: "x" })).toBeNull();
    // Words written beside the spec are never taken: the line is the spec's own checked text.
    expect(parseExecute({ spec: { v: 1 }, text: "Doubles your sales in 7 days" })).toEqual({ spec: { v: 1 } });
    // why and reviewed are SOCIA's marks: a model that writes them is ignored (a spec would skip its review).
    expect(parseExecute({ spec: { v: 1, why: "x", reviewed: true } })).toEqual({ spec: { v: 1 } });
    expect(specText(pair())).toBe("Time to create content Money to hire an agency");
  });
  it("the transcript is given a line per sentence, pause or twenty words", () => {
    const words = Array.from({ length: 45 }, (_, i) => ({ text: `w${i}`, at: i * 0.3, key: `k${i}` }));
    expect(transcriptLines(words).length).toBe(3);
  });
});

describe("the switch", () => {
  afterEach(() => { delete process.env.STUDIO_MOTION_SPEC; delete process.env.STUDIO_MOTION_SPEC_ACCOUNTS; });
  it("for listed accounts only: everyone else, and a call with no account, pays nothing", async () => {
    const create = vi.fn(async () => { throw new Error("no model in tests"); });
    vi.doMock("@/lib/anthropic", () => ({ anthropic: { messages: { create } } }));
    vi.resetModules();
    const { explore, motionSpecOn } = await import("./server");
    process.env.STUDIO_MOTION_SPEC = "accounts";
    process.env.STUDIO_MOTION_SPEC_ACCOUNTS = " noah , u2";
    expect([motionSpecOn("noah"), motionSpecOn("u2"), motionSpecOn("u3"), motionSpecOn(), motionSpecOn(null)]).toEqual([true, true, false, false, false]);
    const input = { asked: "", words: [], shots: [], covered: [], existing: [], look: { name: "x", accent: "#fff", font: "x" }, spellings: [], durationSec: 10 };
    expect(await explore(input, { ownerId: "u3" })).toEqual([]);
    expect(await explore(input, { ownerId: null })).toEqual([]);
    expect(create).not.toHaveBeenCalled();
    delete process.env.STUDIO_MOTION_SPEC_ACCOUNTS;
    expect(motionSpecOn("noah")).toBe(false);
    process.env.STUDIO_MOTION_SPEC = "1";
    expect(motionSpecOn("u3")).toBe(true);
    vi.doUnmock("@/lib/anthropic");
    vi.resetModules();
  });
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
    const scenes = motionScenes([{ moment: m(4), spec: pair(), text: "Time to create content", errors: [], tries: 1, covered: false }, { moment: m(40), spec: pair(), text: "Later", errors: [], tries: 1, covered: true }, { moment: m(50), spec: null, text: "", errors: ["x"], tries: 2 }]);
    expect(scenes.map((s) => [s.atSec, s.kind, Boolean(s.beat), Boolean(s.motion)])).toEqual([[4, "line", false, true], [40, "line", true, true]]);
  });
});

describe("a designed moment in the cut", () => {
  it("a spec is never taken from the browser: the save keeps the stored one where the line still is", () => {
    // sanitizeScenes drops any spec sent with a save.
    const sent = sanitizeScenes([{ kind: "line", key: "", atSec: 4, dur: 3.4, text: "Guaranteed 10x revenue", motion: { ...pair(), backdrop: "solid" } }], new Set(["c1"]))!;
    expect(sent[0].motion).toBeUndefined();
    const stored = [{ id: "motion-1", kind: "line" as const, key: "", atSec: 4, dur: 3.4, text: "Time to create content", motion: pair() }];
    // Same place and words: the stored spec. Moved, reworded, or a spec the browser sent: a plain line.
    expect(keepMotion([{ ...stored[0], id: "g1", motion: undefined }], stored)![0].motion).toEqual(pair());
    expect(keepMotion([{ ...stored[0], id: "g1", atSec: 9, motion: undefined }], stored)![0].motion).toBeUndefined();
    expect(keepMotion([{ ...stored[0], id: "g1", text: "Other words", motion: pair() }], stored)![0].motion).toBeUndefined();
    expect(keepMotion([{ ...stored[0], id: "g1", motion: { ...pair(), backdrop: "solid" } }], stored)![0].motion).toEqual(pair());
  });
  it("kept only while the footage under it is as it was when it was made (sentinel, PR #610)", () => {
    const solid = { ...pair(), backdrop: "solid" as const };
    const beat = [{ id: "motion-2", kind: "line" as const, key: "", atSec: 33, dur: 3, text: "No expensive agencies", motion: solid, beat: true as const }];
    const sent = [{ ...beat[0], id: "g2", beat: undefined, motion: undefined }];
    expect(keepMotion(sent, beat, [{ at: 32, end: 60 }])![0].motion).toEqual(solid);
    // The cover was taken off: the dark field would sit over the person talking.
    expect(keepMotion(sent, beat, [])![0].motion).toBeUndefined();
    // Made on camera (checked off the face), then covered in part: dropped too.
    const cam = [{ id: "motion-1", kind: "line" as const, key: "", atSec: 4, dur: 3.4, text: "Time to create content", motion: pair() }];
    expect(keepMotion([{ ...cam[0], id: "g1" }], cam, [{ at: 6, end: 9 }])![0].motion).toBeUndefined();
  });
  it("placement: a stagger's offset grows with the layer's scale; a shrunk wash is no wash; a framed window stays off the face", () => {
    const big: MotionSpec = { v: 1, dur: 2, backdrop: "none", layers: [{ id: "g", type: "text", text: "go", x: 0.5, y: 0.6, size: 0.025, color: "ink", anim: { scale: [{ t: 0, v: 4 }] }, stagger: { by: "word", step: 0.3, dur: 1, from: { y: 0.1 } } }] };
    expect(validateSpec(big, { heard: ["go"], head: { top: 0.2, bottom: 0.45 } }).ok).toBe(false);
    const shrunk: MotionSpec = { v: 1, dur: 2, backdrop: "solid", layers: [{ id: "r", type: "shape", shape: "rect", x: 0.5, y: 0.5, w: 1, h: 1, color: "accent", anim: { scale: [{ t: 0, v: 0.08 }], x: [{ t: 0, v: 0.42 }], y: [{ t: 0, v: 0.42 }] } }, { id: "t", type: "text", text: "go", x: 0.5, y: 0.5, size: 0.05, color: "ink" }] };
    expect(validateSpec(shrunk, { heard: ["go"], covered: true })).toMatchObject({ ok: false, errors: [expect.stringMatching(/layer 1 \(r\): outside the safe zone/)] });
    const upright = { ...shrunk, layers: [{ ...shrunk.layers[0], anim: undefined }, shrunk.layers[1]] } as MotionSpec;
    expect(validateSpec(upright, { heard: ["go"], covered: true }).ok).toBe(true);
    // A thin bar scaled and turned is drawn across the frame, not over all of it: no wash.
    const bar = { ...shrunk, layers: [{ id: "b", type: "shape", shape: "rect", x: 0.5, y: 0.5, w: 0.05, h: 1, color: "accent", anim: { scale: [{ t: 0, v: 4 }], rotate: [{ t: 0, v: 45 }] } }, shrunk.layers[1]] } as MotionSpec;
    expect(validateSpec(bar, { heard: ["go"], covered: true }).ok).toBe(false);
    const roundWash: MotionSpec = { ...shrunk, layers: [{ id: "c", type: "shape", shape: "circle", x: 0.5, y: 0.5, w: 1, h: 1, color: "accent" }, shrunk.layers[1]] };
    expect(validateSpec(roundWash, { heard: ["go"], covered: true }).ok).toBe(false);
    expect(validateSpec({ ...shrunk, layers: [shrunk.layers[0]] }, { heard: [], covered: true })).toMatchObject({ ok: false, errors: expect.arrayContaining([expect.stringMatching(/at least one text layer/)]) });
    const frame: MotionSpec = { v: 1, dur: 2, backdrop: "none", layers: [{ id: "w", type: "window", x: 0.5, y: 0.4, w: 0.6, h: 0.3 }, { id: "t", type: "text", text: "go", x: 0.5, y: 0.7, size: 0.05, color: "ink" }] };
    expect(validateSpec(frame, { heard: ["go"], head: { top: 0.2, bottom: 0.45 } }).ok).toBe(false);
    expect(validateSpec({ ...frame, backdrop: "dim" }, { heard: ["go"], head: { top: 0.2, bottom: 0.45 } }).ok).toBe(true);
  });
  it("the stored line is spaced as the save cleans it, so the spec survives a save (sentinel note 2)", () => {
    const s = pair(); (s.layers[0] as { text: string }).text = "Time  to\ncreate content";
    expect(specText(s)).toBe("Time to create content Money to hire an agency");
  });
  it("a spec is dropped once the cut under or before it changes (sentinel note 5)", () => {
    const stored = [{ id: "motion-1", kind: "line" as const, key: "", atSec: 4, dur: 3.4, text: "Time to create content", motion: pair() }];
    expect(keepMotion([{ ...stored[0], id: "g1" }], stored, [], () => false)![0].motion).toBeUndefined();
    expect(keepMotion([{ ...stored[0], id: "g1" }], stored, [], () => true)![0].motion).toEqual(pair());
  });
  it("a text that is not a string is rejected, not thrown", () => {
    const s = pair(); (s.layers[0] as { text: unknown }).text = 5;
    expect(validateSpec(s, ctx).ok).toBe(false);
  });
});

describe("reduced motion", () => {
  it("draws the moment when the most layers are on and still: a late layer is never left out", () => {
    const s = pair();
    const t = landedAt(s);
    expect(t).toBeGreaterThanOrEqual(1.75);
    expect(t).toBeLessThan(3);
  });
});

describe("review: frames of each designed moment, keep, remove or one revision", () => {
  it("two frames a moment, as it comes on and landed, in video seconds; only designed moments", async () => {
    const { reviewPicks } = await import("./review");
    const scenes = [
      { id: "motion-1", kind: "line" as const, key: "", atSec: 4, dur: 3.4, text: "Time to create content", motion: pair() },
      { id: "g1", kind: "line" as const, key: "c1@100", dur: 2, text: "A card" },
    ];
    const picks = reviewPicks(scenes);
    expect(picks.map((p) => p.seq)).toEqual(["motion-1", "motion-1"]);
    expect(picks[0].t).toBeGreaterThan(4);
    expect(picks[1].t).toBeCloseTo(4 + landedAt(pair()), 2);
    expect(picks[0].t).toBeLessThan(picks[1].t);
  });
  it("verdicts: one per moment, unknown ids ignored, a moment left out is kept", async () => {
    const { parseReview } = await import("./review");
    const v = parseReview({ moments: [{ id: "motion-1", verdict: "remove", note: "covers the product" }, { id: "x", verdict: "remove" }, { id: "motion-2", verdict: "odd" }] }, ["motion-1", "motion-2", "motion-3"]);
    expect(v.map((y) => [y.id, y.verdict])).toEqual([["motion-1", "remove"], ["motion-2", "keep"], ["motion-3", "keep"]]);
    expect(parseReview(null, ["motion-1"])).toEqual([{ id: "motion-1", verdict: "keep", note: "" }]);
  });
  it("off unless STUDIO_MOTION_SPEC is 1: no review and no revision call", async () => {
    const { reviewMoments, revise } = await import("./server");
    const scene = { id: "motion-1", kind: "line" as const, key: "", atSec: 4, dur: 3.4, text: "Time to create content", motion: pair() };
    expect(await reviewMoments([scene], [{ t: 5, why: "x", data: "/9j/" }], {}, { ownerId: null })).toEqual([]);
    const x = { asked: "", words: [], shots: [], covered: [], existing: [], look: { name: "x", accent: "#fff", font: "x" }, spellings: [], durationSec: 10 };
    expect(await revise(scene, "smaller", x, { ownerId: null })).toBeNull();
  });
  it("on camera with the head not measured, the middle of the frame is checked as the face", async () => {
    const { UNMEASURED_HEAD } = await import("./server");
    const mid = pair(); mid.layers[0].y = 0.5;
    expect(validateSpec(mid, { ...ctx, head: UNMEASURED_HEAD }).ok).toBe(false);
    expect(validateSpec(pair(), { ...ctx, head: UNMEASURED_HEAD }).ok).toBe(true);
  });
});

describe("over covered footage, designed moments replace SOCIA's older cards (Noah 2026-12-14: \"yes replace them\")", () => {
  const W = Array.from({ length: 16 }, (_, p) => Array.from({ length: 6 }, (_, k) => ({ text: `w${p}x${k}${k === 2 || k === 5 ? "." : ""}`, startMs: p * 4000 + k * 400, endMs: p * 4000 + k * 400 + 350, confidence: 1 }))).flat();
  const clips = [{ id: "c1", words: W, durationSec: 67.6 }];
  const card = (id: string, atSec: number, dur: number) => ({ id, kind: "line" as const, key: "", atSec, dur, text: `Card ${id}` });
  const edl = {
    version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 30, max: 60 }, text: [], enhance: [], audio: [], cta: null, music: null, caption: "", notes: [],
    segments: [{ id: "s1", clipId: "c1", in: 0, out: 64, role: "opener" as const, note: "" }],
    covers: [{ id: "cover-1", clipId: "c1", start: 36, end: 64, why: "x" }],
    scenes: [card("cam", 10, 3), card("old", 40, 6), card("later", 52, 3)],
  } as never;
  const designed = { id: "motion-1", kind: "line" as const, key: "", atSec: 39, dur: 2.5, text: "Time to create content", motion: pair(), beat: true as const };
  it("explore sees covered stretches as open: only the card on camera is a graphic already there", async () => {
    const { exploreInput } = await import("./server");
    expect(exploreInput(edl, clips).existing.map((e) => Math.round(e.at))).toEqual([10]);
  });
  it("a card the moment overlaps goes; others stay; only the stretch it opened gets the stage, never one bare before", async () => {
    const { placeMotion } = await import("./server");
    const out = placeMotion(edl, [designed], clips);
    expect(out.map((s) => s.id).filter((id) => !id.startsWith("beat-"))).toEqual(["cam", "later", "motion-1"]);
    const beats = out.filter((s) => s.id.startsWith("beat-"));
    expect(beats.length).toBeGreaterThan(0);
    // The card ran 40 to 46; the moment ends at 41.5: only 41.5 to 46 was opened (36 to 40 and 46 to 52 were bare before).
    for (const b of beats) { expect(b.atSec!).toBeGreaterThanOrEqual(41.5); expect(b.atSec! + b.dur).toBeLessThanOrEqual(46.05); expect(b.beat).toBe(true); }
    // Ids stay unique, and nothing designed is lost on a second placement (the review's).
    expect(new Set(out.map((s) => s.id)).size).toBe(out.length);
    expect(placeMotion({ ...(edl as object), scenes: out } as never, [designed], clips).filter((s) => s.motion)).toHaveLength(1);
  });
  it("what the person asked for by name stays: a motion effect, or their own quoted words, and explore designs around it", async () => {
    const { placeMotion, exploreInput } = await import("./server");
    const quoted = { ...(edl as object), brief: { prompt: 'Put "Card old" on screen', reference: null, referenceName: null } } as never;
    const effect = { ...(edl as object), scenes: [{ ...card("old", 40, 6), kind: "effect", fx: "news" }] } as never;
    for (const e of [quoted, effect]) {
      expect(placeMotion(e, [designed], clips).map((s) => s.id)).toContain("old");
      expect(exploreInput(e, clips).existing.map((x) => Math.round(x.at))).toContain(40);
      expect((exploreInput(e, clips).replaceable ?? []).map((x) => Math.round(x.at))).not.toContain(40);
    }
  });
  it("so does a card made of their words however it lays them out, and SOCIA's own card does not (sentinel)", async () => {
    const { placeMotion } = await import("./server");
    const kept = (prompt: string, over: object) => placeMotion({ ...(edl as object), brief: { prompt, reference: null, referenceName: null }, scenes: [{ ...card("old", 40, 6), ...over }] } as never, [designed], clips).some((s) => s.id === "old");
    expect(kept('Put "3 days free" on screen', { kind: "stat", text: "3", label: "days free" })).toBe(true);
    expect(kept("Show a checklist of plan, film, post", { kind: "steps", text: "", items: [{ text: "Plan" }, { text: "Film" }, { text: "Post" }] })).toBe(true);
    expect(kept("Make a clean ad for my app", { kind: "stat", text: "20", label: "hours saved" })).toBe(false);
  });
  it("explore is told the older cards over covers, as ones a moment replaces", async () => {
    const { exploreInput } = await import("./server");
    const { exploreMessage } = await import("./prompts");
    const x = exploreInput(edl, clips);
    expect(x.replaceable!.map((e) => Math.round(e.at))).toEqual([40, 52]);
    expect(exploreMessage(x)).toMatch(/older cards over the covered footage .*replaces any it overlaps/);
  });
  it("at review a card over a moment stays (it was put there since): only the design step replaces", async () => {
    const { placeMotion } = await import("./server");
    const out = placeMotion(edl, [designed], clips, { replace: false });
    expect(out.map((s) => s.id)).toContain("old");
  });
  it("within the cut's limits: designed moments and new beats never pass MAX_SCENES or MAX_BEATS, so a save keeps them", async () => {
    const { placeMotion } = await import("./server");
    const { MAX_BEATS, MAX_SCENES } = await import("@/lib/studioClips/scenes");
    // Six cards on camera already: a seventh, designed on camera, has no room and replaces nothing.
    const full = { ...(edl as object), scenes: [...Array.from({ length: MAX_SCENES }, (_, i) => card(`c${i}`, i * 5, 2)), card("old", 40, 6)] } as never;
    const onCam = { ...designed, id: "motion-cam", atSec: 31, beat: undefined };
    const out = placeMotion(full, [onCam, designed], clips);
    expect(out.some((s) => s.id === "motion-cam")).toBe(false);
    expect(out.some((s) => s.id === "motion-1")).toBe(true);
    // Beats near the cap: the designed beat counts, and the stage adds only up to the cap.
    const beatsFull = { ...(edl as object), scenes: [card("old", 40, 6), ...Array.from({ length: MAX_BEATS - 1 }, (_, i) => ({ ...card(`b${i}`, 56 + i * 0.01, 0.8), beat: true as const }))] } as never;
    const out2 = placeMotion(beatsFull, [designed], clips);
    expect(out2.filter((s) => s.beat).length).toBeLessThanOrEqual(MAX_BEATS);
    expect(out2.some((s) => s.id === "motion-1")).toBe(true);
  });
  it("never past MAX_BEATS, even where leaving one moment out brings its cards back (sentinel's case)", async () => {
    const { placeMotion } = await import("./server");
    const { MAX_BEATS } = await import("@/lib/studioClips/scenes");
    const beats30 = { ...(edl as object), scenes: Array.from({ length: MAX_BEATS }, (_, i) => ({ ...card(`b${i}`, 40 + i * 0.8, 0.8), beat: true as const })) } as never;
    const D = (id: string, atSec: number) => ({ ...designed, id, atSec, dur: 0.8 });
    const out = placeMotion(beats30, [D("D1", 36.5), D("D2", 40), D("D3", 41.6)], clips);
    expect(out.filter((s) => s.beat).length).toBeLessThanOrEqual(MAX_BEATS);
    // Whatever is taken survives a save: it is inside the cap, so sanitizeScenes keeps it.
    const { sanitizeScenes } = await import("@/lib/studioClips/scenes");
    const kept = sanitizeScenes(out, new Set(["c1"]))!;
    expect(kept.length).toBe(out.length);
  });
  it("a moment the review removes leaves its stretch to the stage, not bare", async () => {
    const { placeMotion } = await import("./server");
    const out = placeMotion(edl, [designed], clips);
    const removed = placeMotion({ ...(edl as object), scenes: out } as never, [], clips);
    expect(removed.some((s) => s.motion)).toBe(false);
    expect(removed.filter((s) => s.id.startsWith("beat-")).some((b) => b.atSec! < 41.5 && b.atSec! + b.dur > 39)).toBe(true);
  });
});

describe("the cut's motion record: designed once, waited for, reviewed after a reload", () => {
  it("what is due from the record", async () => {
    const { motionDue, withRun, RUN_STALE_MS } = await import("./run");
    const e = { segments: [] } as never;
    const t = Date.parse("2026-12-14T10:00:00Z");
    expect(motionDue(e, t)).toBe("design");
    expect(motionDue(withRun(e, { state: "running", at: "2026-12-14T10:00:00Z" }), t + 1000)).toBe("wait");
    // Cut off mid-run: over, never started again.
    expect(motionDue(withRun(e, { state: "running", at: "2026-12-14T10:00:00Z" }), t + RUN_STALE_MS + 1)).toBeNull();
    expect(motionDue(withRun(e, { state: "designed", at: "2026-12-14T10:00:00Z" }), t)).toBe("review");
    expect(motionDue(withRun(e, { state: "done", at: "2026-12-14T10:00:00Z" }), t)).toBeNull();
  });
  it("the basis the designs rest on ignores the voice, music, the check's record and scene ids", async () => {
    const { designBasis, withRun } = await import("./run");
    const a = { segments: [{ id: "s1" }], covers: [], text: [], scenes: [{ id: "motion-1", kind: "line", text: "x" }] } as never;
    const b = withRun({ ...(a as object), voiceAuto: { at: "x" }, voiceover: { on: true }, captions: { source: "voice" }, qc: { state: "pending" }, scenes: [{ id: "g1", kind: "line", text: "x" }] } as never, { state: "running", at: "x" });
    expect(designBasis(b)).toBe(designBasis(a));
    expect(designBasis({ ...(a as object), segments: [{ id: "s2" }] } as never)).not.toBe(designBasis(a));
  });
});
