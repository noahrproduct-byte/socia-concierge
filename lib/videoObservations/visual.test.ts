// What is kept of a model's answer about how a video's frames are composed, what was laid over them, and their
// colours (lib/videoObservations/visual.ts). Pure. Every answer here is made up: no model is called.
//
// Noah, 2026-12-05: "Do not claim to recognize exact fonts, animations or timing when the available evidence does
// not support that conclusion." "Track analysis capabilities independently."

import { describe, expect, it } from "vitest";
import {
  ANGLES, BACKGROUNDS, COLOR_VERSION, COMPOSITION_VERSION, CONTRASTS, EFFECTS, FRAMINGS, GRADES, GRAPHICS, LAYOUTS, LIGHTS, PEOPLE, PLACES, STRENGTHS, SUBJECTS, TECHNIQUES_VERSION, TEMPERATURES,
  VISUAL_ASK, VISUAL_NOTES, colorAnswer, colorFrom, compositionFrom, framedFrame, techniquesFrom, treatedFrame, nothingKept, unreadable,
} from "./visual";

const FRAMES = [{ atSec: 0.2 }, { atSec: 2 }, { atSec: 4.5 }, { atSec: 9.8 }];
const framed = (frame: number, over: Record<string, unknown> = {}) => ({ frame, framing: "close_up", subject: "food_or_drink", angle: "top_down", subjectPlace: "center", people: "none", confidence: "high", ...over });
const treated = (frame: number, over: Record<string, unknown> = {}) => ({ frame, layout: "full_frame", graphics: [], background: "as_filmed", effect: "none", confidence: "high", ...over });
const colour = (over: Record<string, unknown> = {}) => ({ palette: ["#C8A064", "#3a2a1a"], temperature: "warm", saturation: "natural", contrast: "medium", brightness: "medium", grade: "none_apparent", consistent: "yes", confidence: "medium", ...over });
const all = (n = FRAMES.length) => Array.from({ length: n }, (_, i) => i);

describe("how the frames are composed", () => {
  it("each frame that was sent is kept once, in order, with the moment it was taken at", () => {
    const c = compositionFrom({ frames: [framed(2, { framing: "wide" }), framed(0), framed(3, { subject: "person_to_camera", people: "one" }), framed(1)] }, FRAMES);
    expect(c).toMatchObject({ version: COMPOSITION_VERSION, notes: [] });
    expect(c.frames.map((f) => [f.frame, f.atSec, f.framing, f.subject, f.people])).toEqual([[0, 0.2, "close_up", "food_or_drink", "none"], [1, 2, "close_up", "food_or_drink", "none"], [2, 4.5, "wide", "food_or_drink", "none"], [3, 9.8, "close_up", "person_to_camera", "one"]]);
  });

  it("a frame that was not sent is not evidence, a frame described twice counts once, and frames nobody described are said", () => {
    const c = compositionFrom({ frames: [framed(0), framed(0, { framing: "wide" }), framed(7), framed(2), framed(99)] }, FRAMES);
    expect(c.frames.map((f) => [f.frame, f.framing])).toEqual([[0, "close_up"], [2, "close_up"]]);
    expect(c.notes).toEqual([VISUAL_NOTES.frameNotSent(2), VISUAL_NOTES.frameTwice(1), VISUAL_NOTES.notAll(2, 4)]);
  });

  it("\"cannot tell\" is an answer and stays one", () => {
    const blank = { framing: "cannot_tell", subject: "cannot_tell", angle: "cannot_tell", subjectPlace: "cannot_tell", people: "cannot_tell" };
    expect(compositionFrom({ frames: [framed(0, { ...blank, confidence: "low" })] }, [FRAMES[0]]).frames[0]).toMatchObject(blank);
  });

  it("an answer not in the shape asked for keeps nothing and says so; it never throws", () => {
    const bad: unknown[] = [null, undefined, "a close shot of a pizza", 5, [], {}, { frames: "all" }, { frames: [framed(0, { framing: "tight" })] }, { frames: [framed(0, { note: "TEST the owner smiles" })] }, { frames: [framed(-1)] },
      { frames: [framed(0, { subject: "TEST Joe's Pizza" })] }, { frames: [{ ...framed(0), confidence: "sure" }] }, { frames: [framed(0)], verdict: "nice framing" }, { frames: Array.from({ length: 61 }, (_, i) => framed(i)) }];
    for (const a of bad) {
      const c = compositionFrom(a, FRAMES);
      expect([JSON.stringify(a)?.slice(0, 50), c.frames, c.notes, unreadable(c)]).toEqual([JSON.stringify(a)?.slice(0, 50), [], [VISUAL_NOTES.unreadable], true]);
    }
    expect(compositionFrom({ frames: [framed(0)] }, [])).toMatchObject({ frames: [], notes: [VISUAL_NOTES.noFrames] });
    // An answer in the right shape that describes none of the frames sent saw nothing: a failed try, not a finished look.
    expect(compositionFrom({ frames: [] }, FRAMES)).toMatchObject({ frames: [], notes: [VISUAL_NOTES.none] });
    const past = compositionFrom({ frames: [framed(50), framed(51)] }, FRAMES);
    expect([past.frames, past.notes, unreadable(past), nothingKept(past)]).toEqual([[], [VISUAL_NOTES.none, VISUAL_NOTES.frameNotSent(2)], true, VISUAL_NOTES.none]);
    expect(nothingKept(techniquesFrom({ frames: [] }, FRAMES))).toBe(VISUAL_NOTES.none);
    // One frame described is something seen.
    expect(nothingKept(compositionFrom({ frames: [framed(0)] }, FRAMES))).toBeNull();
  });
});

describe("what was laid over or done to the picture", () => {
  it("each frame once, with its graphics in the list's own order, each once", () => {
    const t = techniquesFrom({ frames: [treated(1, { layout: "split_screen", graphics: ["logo_or_watermark", "stickers_or_emoji", "logo_or_watermark"], background: "blurred", effect: "grain" }), treated(0), treated(2, { graphics: "cannot_tell" }), treated(3)] }, FRAMES);
    expect(t).toMatchObject({ version: TECHNIQUES_VERSION, notes: [] });
    expect(t.frames.map((f) => [f.frame, f.layout, f.graphics, f.background, f.effect])).toEqual([[0, "full_frame", [], "as_filmed", "none"], [1, "split_screen", ["stickers_or_emoji", "logo_or_watermark"], "blurred", "grain"], [2, "full_frame", "cannot_tell", "as_filmed", "none"], [3, "full_frame", [], "as_filmed", "none"]]);
  });

  it("nothing about cuts, transitions, speed or movement has a place in the shape, and the model is told stills do not show them", () => {
    expect(Object.keys(treatedFrame.shape).sort()).toEqual(["background", "confidence", "effect", "frame", "graphics", "layout"]);
    for (const extra of [{ transition: "whip_pan" }, { speed: "ramp" }, { movement: "zoom_in" }, { cut: "jump" }]) expect(techniquesFrom({ frames: [treated(0, extra)] }, FRAMES).notes).toEqual([VISUAL_NOTES.unreadable]);
    expect(VISUAL_ASK.techniques.rules).toContain("Say nothing about cuts, transitions, speed or movement: stills do not show them.");
    expect(`${VISUAL_ASK.techniques.shape} ${[...LAYOUTS, ...GRAPHICS, ...BACKGROUNDS, ...EFFECTS].join(" ")}`).not.toMatch(/transition|zoom|speed|ramp|jump|dissolve/i);
  });

  it("a frame not sent, a frame twice and an odd answer are handled as for composition", () => {
    const t = techniquesFrom({ frames: [treated(0), treated(0, { layout: "collage" }), treated(8)] }, FRAMES);
    expect([t.frames.map((f) => [f.frame, f.layout]), t.notes]).toEqual([[[0, "full_frame"]], [VISUAL_NOTES.frameNotSent(1), VISUAL_NOTES.frameTwice(1), VISUAL_NOTES.notAll(1, 4)]]);
    for (const a of [null, { frames: [treated(0, { layout: "TEST a meme" })] }, { frames: [treated(0, { graphics: ["TEST Joe's logo"] })] }, { frames: [treated(0, { graphics: "none" })] }]) expect(techniquesFrom(a, FRAMES).notes).toEqual([VISUAL_NOTES.unreadable]);
  });
});

describe("the video's colours", () => {
  it("the main colours, each once and in lower case, with what the frames show of warmth, strength, contrast and light", () => {
    const c = colorFrom(colour({ palette: ["#C8A064", "#c8a064", "#3A2A1A", "#FFFFFF"] }), FRAMES);
    expect(c).toEqual({ version: COLOR_VERSION, palette: ["#c8a064", "#3a2a1a", "#ffffff"], temperature: "warm", saturation: "natural", contrast: "medium", brightness: "medium", grade: "none_apparent", consistent: "yes", confidence: "medium", frames: 4, notes: [] });
  });

  it("\"cannot tell\" stays; a colour that is not a colour, or anything in words, keeps nothing", () => {
    const blank = { temperature: "cannot_tell", saturation: "cannot_tell", contrast: "cannot_tell", brightness: "cannot_tell", grade: "cannot_tell", consistent: "cannot_tell" };
    expect(colorFrom(colour({ ...blank, palette: [] }), FRAMES)).toMatchObject({ ...blank, palette: [], notes: [] });
    for (const a of [null, "warm and cosy", colour({ palette: ["orange"] }), colour({ palette: ["#fff"] }), colour({ grade: "TEST Kodak Portra" }), colour({ mood: "cosy" }), colour({ palette: ["#000000", "#111111", "#222222", "#333333", "#444444", "#555555"] })]) {
      const c = colorFrom(a, FRAMES);
      expect([c.palette, c.notes, c.grade, unreadable(c)]).toEqual([[], [VISUAL_NOTES.unreadable], "cannot_tell", true]);
    }
    expect(colorFrom(colour(), []).notes).toEqual([VISUAL_NOTES.noFrames]);
  });
});

describe("nothing kept is free text", () => {
  it("every string kept, over many made-up answers, is one of a fixed list or a colour", () => {
    const fixed = new Set<string>(["cannot_tell", "low", "medium", "high", "yes", "no", ...FRAMINGS, ...SUBJECTS, ...ANGLES, ...PLACES, ...PEOPLE, ...LAYOUTS, ...GRAPHICS, ...BACKGROUNDS, ...EFFECTS, ...TEMPERATURES, ...STRENGTHS, ...CONTRASTS, ...LIGHTS, ...GRADES]);
    const strings = (v: unknown): string[] => (typeof v === "string" ? [v] : Array.isArray(v) ? v.flatMap(strings) : v && typeof v === "object" ? Object.values(v).flatMap(strings) : []);
    let seed = 3;
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)];
    const words = ["TEST Joe's Pizza", "Order now", "a smiling woman", "#notacolour"];
    let n = 0;
    for (let i = 0; i < 300; i++) {
      const wild = rnd() < 0.3;
      const kept = [
        compositionFrom({ frames: all().map((f) => framed(f, { framing: wild ? pick(words) : pick([...FRAMINGS, "cannot_tell"]), subject: pick([...SUBJECTS, "cannot_tell"]) })) }, FRAMES),
        techniquesFrom({ frames: all().map((f) => treated(f, { graphics: wild ? [pick(words)] : [pick(GRAPHICS)], layout: pick(LAYOUTS) })) }, FRAMES),
        colorFrom(colour({ palette: wild ? [pick(words)] : ["#AABBCC"], grade: pick(GRADES) }), FRAMES),
      ];
      for (const k of kept) for (const s of strings({ ...k, notes: [] })) { n++; expect(fixed.has(s) || /^#[0-9a-f]{6}$/.test(s), s).toBe(true); }
      if (wild) for (const k of kept) expect(unreadable(k)).toBe(true);
    }
    expect(n).toBeGreaterThan(2000);
  });
});

describe("what a model is asked", () => {
  it("every key the words show is a key the shape takes, every value it may give is named, and nothing asks for a judgement", () => {
    const keys = (s: string) => Array.from(new Set(Array.from(s.matchAll(/"([a-zA-Z]+)":/g)).map((m) => m[1]))).sort();
    expect(keys(VISUAL_ASK.composition.shape)).toEqual(["composition", "frames", ...Object.keys(framedFrame.shape)].sort());
    expect(keys(VISUAL_ASK.techniques.shape)).toEqual(["techniques", "frames", ...Object.keys(treatedFrame.shape)].sort());
    expect(keys(VISUAL_ASK.color.shape)).toEqual(["color", ...Object.keys(colorAnswer.shape)].sort());
    for (const v of [...FRAMINGS, ...SUBJECTS, ...ANGLES, ...PLACES, ...PEOPLE]) expect(VISUAL_ASK.composition.shape, v).toContain(`"${v}"`);
    for (const v of [...LAYOUTS, ...GRAPHICS, ...BACKGROUNDS, ...EFFECTS]) expect(VISUAL_ASK.techniques.shape, v).toContain(`"${v}"`);
    for (const v of [...TEMPERATURES, ...STRENGTHS, ...CONTRASTS, ...LIGHTS, ...GRADES]) expect(VISUAL_ASK.color.shape, v).toContain(`"${v}"`);
    for (const part of Object.values(VISUAL_ASK)) expect(`${part.shape} ${part.rules}`).not.toMatch(/recommend|should|best|viral|good|bad|—|–/i);
  });
});
