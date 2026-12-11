// What the composition, editing techniques and colour of a brand's videos have in common
// (lib/editingDna/visualPatterns.ts, workstream B, item B1). Pure. Every observation here is made up: no model was
// called, and no real answer from one has been seen yet.

import { describe, expect, it } from "vitest";
import { PATTERN_RULE, confidenceOf, measuredVideos } from "./patterns";
import { TEXT_RULE } from "./textPatterns";
import {
  COLOR_PROPERTIES, COMPOSITION_PROPERTIES, MORE_THAN_ONE, TECHNIQUES_PROPERTIES, VISUAL_NOTES, VISUAL_RULE, frameValue, lookedVisualVideos, visualPatternsFrom, visualPatternsOf, visualValueWords,
  NOT_SEEN, SEEN, sightingValue,
  type LookedVisual, type VisualSeen, type VisualSeenByFile,
} from "./visualPatterns";
import { colorFrom, compositionFrom, techniquesFrom } from "@/lib/videoObservations/visual";

const FRAMES = Array.from({ length: 8 }, (_, i) => ({ atSec: 0.2 + i * 2 }));
/** A made-up composition answer, kept by the product's own rule: one entry per given frame. */
const comp = (...frames: Record<string, unknown>[]) => compositionFrom({ frames: frames.map((f, i) => ({ frame: i, framing: "close_up", subject: "food_or_drink", angle: "top_down", subjectPlace: "center", people: "none", confidence: "high", ...f })) }, FRAMES);
const tech = (...frames: Record<string, unknown>[]) => techniquesFrom({ frames: frames.map((f, i) => ({ frame: i, layout: "full_frame", graphics: [], background: "as_filmed", effect: "none", confidence: "high", ...f })) }, FRAMES);
const col = (over: Record<string, unknown> = {}) => colorFrom({ palette: ["#ffffff", "#000000"], temperature: "warm", saturation: "natural", contrast: "medium", brightness: "bright", grade: "none_apparent", consistent: "yes", confidence: "high", ...over }, FRAMES);
/** Frames all alike. */
const same = (n: number, f: Record<string, unknown> = {}) => Array.from({ length: n }, () => f);
const video = (n: number, seen: VisualSeen, publishedAt: string | null = `2026-11-${String(n + 1).padStart(2, "0")}T12:00:00.000Z`): LookedVisual => ({ id: `v${String(n).padStart(2, "0")}`, publishedAt, ...seen });
const framings = (list: string[]) => visualPatternsFrom(list.map((framing, i) => video(i, { composition: comp(...same(4, { framing })) })));
const colours = (list: string[]) => visualPatternsFrom(list.map((c, i) => video(i, { color: col({ palette: [c] }) })));
const find = (p: ReturnType<typeof visualPatternsFrom>, property: string, kind = "composition") => p.patterns.find((x) => x.property === property && x.kind === kind);
const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

describe("what one video says, from its frames", () => {
  const framing = COMPOSITION_PROPERTIES.find((p) => p.key === "framing")!.of;
  const frames = (...fs: Record<string, unknown>[]) => comp(...fs).frames;

  it("the value seen in the most frames; low confidence frames and \"cannot tell\" are not counted; fewer than three frames that tell it is no value", () => {
    expect(VISUAL_RULE.minFrames).toBe(3);
    expect(frameValue(frames(...same(3, { framing: "wide" }), { framing: "close_up" }), framing)).toBe("wide");
    // Three frames tell it: a value, even when one of them disagrees.
    expect(frameValue(frames({ framing: "wide" }, { framing: "wide" }, { framing: "close_up" }), framing)).toBe("wide");
    // Two frames tell it: no value, however they agree.
    expect(frameValue(frames({ framing: "wide" }, { framing: "wide" }), framing)).toBeNull();
    expect(frameValue(frames({ framing: "wide" }, { framing: "wide" }, { framing: "cannot_tell" }), framing)).toBeNull();
    expect(frameValue(frames({ framing: "wide" }, { framing: "wide" }, { framing: "wide", confidence: "low" }), framing)).toBeNull();
    expect(frameValue(frames({ framing: "wide" }, { framing: "wide" }, { framing: "wide", confidence: "medium" }), framing)).toBe("wide");
    // Low confidence frames do not count towards the most: three sure close ups beat four unsure wides.
    expect(frameValue(frames(...same(3, { framing: "close_up" }), ...same(4, { framing: "wide", confidence: "low" })), framing)).toBe("close_up");
  });

  it("two values level for the most frames are \"more than one value\", whichever comes first; nothing is picked between them", () => {
    for (const order of [["wide", "close_up"], ["close_up", "wide"]]) {
      expect(frameValue(frames(...order.flatMap((f) => same(2, { framing: f }))), framing)).toBe(MORE_THAN_ONE);
      expect(frameValue(frames(...order.flatMap((f) => same(2, { framing: f })), { framing: "medium" }), framing)).toBe(MORE_THAN_ONE);
    }
    // Level, but a third value has more: that value.
    expect(frameValue(frames({ framing: "wide" }, { framing: "close_up" }, ...same(2, { framing: "medium" })), framing)).toBe("medium");
    // Three videos each level between two values: no single value anywhere, so nobody agrees and nothing is usual.
    const p = visualPatternsFrom([0, 1, 2].map((n) => video(n, { composition: comp(...same(2, { framing: "wide" }), ...same(2, { framing: "close_up" })) })));
    expect(find(p, "framing")).toMatchObject({ usual: false, value: null, seen: 0, of: 3, counts: [{ value: MORE_THAN_ONE, videos: 3 }], agreeing: [], differing: ["v00", "v01", "v02"] });
    expect(find(p, "framing")?.says).toBe("Composition: the framing has no usual value across 3 videos: more than one value in 3.");
    // Two level and two with a value: "more than one" is in M and never in N, however many have it.
    const q = visualPatternsFrom([
      ...[0, 1, 2].map((n) => video(n, { composition: comp(...same(2, { framing: "wide" }), ...same(2, { framing: "close_up" })) })),
      video(3, { composition: comp(...same(3)) }), video(4, { composition: comp(...same(3)) }),
    ]);
    expect(find(q, "framing")).toMatchObject({ usual: false, value: null, seen: 2, of: 5, agreeing: ["v03", "v04"], counts: [{ value: MORE_THAN_ONE, videos: 3 }, { value: "close_up", videos: 2 }] });
  });

  it("a graphic is seen in a video when any frame that counts shows it, never by the most frames, and is never called absent", () => {
    // A logo in two frames of five: it is in the video. (By the most frames it would have been "absent in 3 of 3".)
    const logo = tech(...same(2, { graphics: ["logo_or_watermark"] }), ...same(3, { graphics: [] }));
    const p = visualPatternsFrom([video(0, { techniques: logo }), video(1, { techniques: logo }), video(2, { techniques: logo }), video(3, { techniques: tech(...same(5, { graphics: [] })) })]);
    expect(find(p, "graphics.logo_or_watermark", "techniques")).toMatchObject({ usual: true, value: SEEN, seen: 3, of: 4, agreeing: ["v00", "v01", "v02"], differing: ["v03"], counts: [{ value: SEEN, videos: 3 }, { value: NOT_SEEN, videos: 1 }], says: "Editing techniques: a logo or watermark was seen in 3 of 4 videos, and not in the frames looked at of the other 1." });
    // Every field is about the videos it was seen in: seen in none is 0 of 4 with no usual value, never "not seen in 4 of 4".
    expect(find(p, "graphics.progress_bar", "techniques")).toMatchObject({ usual: false, value: null, seen: 0, of: 4, agreeing: [], differing: ["v00", "v01", "v02", "v03"], counts: [{ value: NOT_SEEN, videos: 4 }], says: "Editing techniques: a progress bar was not seen in the frames looked at of any of the 4 videos." });
    // A sighting in a frame the model was unsure of does not count; one sure frame does.
    const unsure = tech({ graphics: ["illustration"], confidence: "low" }, ...same(4, { graphics: [] }));
    const once = tech({ graphics: ["illustration"] }, ...same(4, { graphics: [] }));
    const q = visualPatternsFrom([video(0, { techniques: unsure }), video(1, { techniques: unsure }), video(2, { techniques: once })]);
    expect(find(q, "graphics.illustration", "techniques")).toMatchObject({ usual: false, value: null, seen: 1, of: 3, agreeing: ["v02"], differing: ["v00", "v01"], counts: [{ value: NOT_SEEN, videos: 2 }, { value: SEEN, videos: 1 }], says: "Editing techniques: an illustration was seen in 1 of 3 videos, and not in the frames looked at of the other 2." });
    for (const x of [...p.patterns, ...q.patterns].filter((y) => y.property.startsWith("graphics."))) expect(x.value === null || x.value === SEEN).toBe(true);
    // No sentence this module can write says a graphic is absent or present.
    for (const x of [...p.patterns, ...q.patterns].filter((y) => y.property.startsWith("graphics."))) expect(x.says).not.toMatch(/absent|present|is none/);
    expect(sightingValue([], () => SEEN)).toBeNull();
  });

  it("a frame whose graphics could not be told says nothing of any graphic, and too few told frames with no sighting give no value", () => {
    const p = visualPatternsFrom([
      video(0, { techniques: tech(...same(3, { graphics: ["progress_bar"] })) }),
      video(1, { techniques: tech(...same(2, { graphics: ["progress_bar", "logo_or_watermark"] }), { graphics: [] }) }),
      video(2, { techniques: tech(...same(3, { graphics: ["progress_bar"] }), ...same(3, { graphics: "cannot_tell" })) }),
      // Graphics told in only two frames: no value for any graphic, though its layout is told in five.
      video(3, { techniques: tech(...same(2, { graphics: ["progress_bar"] }), ...same(3, { graphics: "cannot_tell" })) }),
    ]);
    // Video 3 told its graphics in two frames only, and both show the bar: a sighting needs no more than one frame.
    expect(find(p, "graphics.progress_bar", "techniques")).toMatchObject({ usual: true, value: SEEN, seen: 4, of: 4, says: "Editing techniques: a progress bar was seen in 4 of 4 videos." });
    // The logo: seen in video 1; not seen in videos 0 and 2 (three told frames each); video 3 told too few frames to say it was not seen.
    expect(find(p, "graphics.logo_or_watermark", "techniques")).toMatchObject({ value: null, seen: 1, of: 3, agreeing: ["v01"], counts: [{ value: NOT_SEEN, videos: 2 }, { value: SEEN, videos: 1 }] });
    expect(find(p, "layout", "techniques")).toMatchObject({ value: "full_frame", seen: 4, of: 4 });
    expect(TECHNIQUES_PROPERTIES.filter((x) => x.key.startsWith("graphics.")).length).toBe(6);
  });
});

describe("a pattern is counted across videos by the text's rule", () => {
  it("four of five: a usual value, the counts, the videos on each side, the recent ones and a confidence from the counts alone", () => {
    const p = framings(["wide", "wide", "close_up", "wide", "wide"]);
    expect(p.kinds).toEqual([{ kind: "composition", described: 5, counted: 5, of: 5, says: "Composition was described for 5 of 5 videos looked at." }]);
    expect(find(p, "framing")).toEqual({
      kind: "composition", property: "framing", what: "Composition: the framing", status: "observed", usual: true, value: "wide", seen: 4, of: 5, confidence: "medium",
      counts: [{ value: "wide", videos: 4 }, { value: "close_up", videos: 1 }], agreeing: ["v00", "v01", "v03", "v04"], differing: ["v02"],
      recent: { seen: 2, of: 2 }, says: "Composition: the framing is wide in 4 of 5 videos.",
    });
    expect(find(p, "subject")?.says).toBe("Composition: what the frame is mainly of is food or drink in 5 of 5 videos.");
    expect(find(p, "subjectPlace")?.says).toBe("Composition: where the subject sits is the centre in 5 of 5 videos.");
    expect(find(p, "angle")?.says).toBe("Composition: the camera's angle is top down in 5 of 5 videos.");
  });

  it("fewer than three videos with a value state no pattern; three in five is usual and one fewer is not; a tie is never usual", () => {
    expect(PATTERN_RULE.minVideos).toBe(3);
    const two = framings(["wide", "wide"]);
    expect([two.patterns, two.notes]).toEqual([[], [VISUAL_NOTES.kindTooFew("composition", 2), VISUAL_NOTES.kindTooFew("techniques", 0), VISUAL_NOTES.kindTooFew("color", 0), VISUAL_NOTES.basis]]);
    expect(VISUAL_NOTES.kindTooFew("composition", 2)).toBe("Composition was described for only 2 videos, so no pattern is stated for it.");
    expect(VISUAL_NOTES.kindTooFew("techniques", 0)).toBe("Editing techniques were described for none of the videos looked at, so no pattern is stated for them.");
    // Four videos described, the framing told in two of them.
    const p = framings(["wide", "cannot_tell", "wide", "cannot_tell"]);
    expect(find(p, "framing")).toBeUndefined();
    expect(p.notes).toContain(VISUAL_NOTES.tooFew("composition", "the framing", 2, 4));
    expect(find(p, "subject")?.of).toBe(4);
    expect(find(framings(["wide", "wide", "wide", "medium", "close_up"]), "framing")?.usual).toBe(true);
    expect(find(framings(["wide", "wide", "wide", "medium", "close_up", "extreme_wide"]), "framing")?.usual).toBe(false);
    for (const order of [["wide", "close_up"], ["close_up", "wide"]]) {
      const half = find(framings([order[0], order[1], order[0], order[1]]), "framing")!;
      // A tie between values is settled by the values' own order, whatever order the videos come in, and is not usual.
      expect([half.usual, half.value, half.seen, half.agreeing]).toEqual([false, null, 2, order[0] === "close_up" ? ["v00", "v02"] : ["v01", "v03"]]);
    }
  });

  it("confidence is the measured patterns' word from the same counts", () => {
    for (const [n, agree] of [[3, 3], [5, 3], [8, 6], [8, 5], [12, 8], [20, 11]]) {
      const f = find(framings(Array.from({ length: n }, (_, i) => (i < agree ? "wide" : ["close_up", "medium", "extreme_wide", "extreme_close_up"][i % 4]))), "framing")!;
      expect([n, agree, f.confidence]).toEqual([n, agree, confidenceOf(f.of, f.seen / f.of)]);
    }
  });
});

describe("a video is counted for a kind only when enough of it can be", () => {
  it("too few frames described, and too few the model was sure of, are each said with their exact count; the neighbouring cases are counted", () => {
    const p = visualPatternsFrom([
      ...[0, 1, 2].map((n) => video(n, { composition: comp(...same(3)) })),
      // Two frames described: too few frames.
      video(3, { composition: comp(...same(2)) }),
      // Three described, one marked low: too few sure frames.
      video(4, { composition: comp(...same(2), { confidence: "low" }) }),
      // Four described, one marked low: three sure, counted.
      video(5, { composition: comp(...same(3), { confidence: "low" }) }),
      // Two described, both low: too few frames, and said once, as that.
      video(6, { composition: comp(...same(2, { confidence: "low" })) }),
    ]);
    expect(p.kinds[0]).toMatchObject({ kind: "composition", described: 7, counted: 4 });
    expect(find(p, "framing")).toMatchObject({ seen: 4, of: 4, agreeing: ["v00", "v01", "v02", "v05"] });
    expect(p.notes).toContain(VISUAL_NOTES.fewFrames("composition", 2));
    expect(p.notes).toContain(VISUAL_NOTES.framesUnsure("composition", 1));
    expect(VISUAL_NOTES.fewFrames("composition", 2)).toBe("2 videos had fewer than 3 frames described for composition, so they were not counted for it.");
    expect(VISUAL_NOTES.framesUnsure("techniques", 1)).toBe("1 video had fewer than 3 frames whose editing techniques the model did not mark as unsure, so it was not counted for them.");
    // Neither note where neither happened.
    expect(framings(["wide", "wide", "wide"]).notes.some((n) => /fewer than 3 frames/.test(n))).toBe(false);
  });

  it("described for enough videos and counted in too few: said once, and no property is counted", () => {
    const p = visualPatternsFrom([0, 1, 2, 3].map((n) => video(n, { composition: comp(...same(4, { confidence: n ? "low" : "high" })) })));
    expect(p.patterns).toEqual([]);
    expect(p.notes).toEqual([VISUAL_NOTES.kindFewCounted("composition", 4, 1), VISUAL_NOTES.framesUnsure("composition", 3), VISUAL_NOTES.kindTooFew("techniques", 0), VISUAL_NOTES.kindTooFew("color", 0), VISUAL_NOTES.basis]);
    expect(VISUAL_NOTES.kindFewCounted("composition", 4, 1)).toBe("Composition was described for 4 videos, and only 1 of them can be counted, so no pattern is stated for it.");
  });
});

describe("colour: one answer for the video", () => {
  it("low confidence is left out as unsure, frames that change in colour are left out as that, each with its own exact count", () => {
    const p = visualPatternsFrom([
      ...[0, 1, 2].map((n) => video(n, { color: col() })),
      video(3, { color: col({ confidence: "low" }) }),
      video(4, { color: col({ consistent: "no" }) }),
      // Both: counted once, as unsure.
      video(5, { color: col({ confidence: "low", consistent: "no" }) }),
      // Whether the frames agree could not be told: counted.
      video(6, { color: col({ consistent: "cannot_tell", temperature: "cool" }) }),
      video(7, { color: col({ confidence: "medium" }) }),
    ]);
    expect(p.kinds.find((k) => k.kind === "color")).toMatchObject({ described: 8, counted: 5 });
    expect(p.notes).toContain(VISUAL_NOTES.colorUnsure(2));
    expect(p.notes).toContain(VISUAL_NOTES.colorChanges(1));
    expect(find(p, "temperature", "color")).toMatchObject({ value: "warm", seen: 4, of: 5, differing: ["v06"], says: "Colour: the colour temperature is warm in 4 of 5 videos." });
    expect(VISUAL_NOTES.colorUnsure(1)).toBe("The model marked as unsure what it saw of the colour of 1 video, so it was not counted for colour.");
    expect(VISUAL_NOTES.colorChanges(2)).toBe("By the model's reading the colour of 2 videos changes from part to part, so they were not counted for colour.");
    const clean = visualPatternsFrom([0, 1, 2].map((n) => video(n, { color: col() })));
    expect(clean.notes.some((n) => /^The model marked as unsure|part to part/.test(n))).toBe(false);
    expect(find(clean, "grade", "color")?.says).toBe("Colour: the colour grade is none apparent in 3 of 3 videos.");
  });

  it("the main colour is the first of the palette, counted by nearness to EACH OTHER, never chained; 32 is in and 33 is out", () => {
    expect(VISUAL_RULE.colorNear).toBe(TEXT_RULE.colorNear);
    const c = find(colours(["#a0a0a0", "#a0a0a0", "#c0c0c0", "#e0e0e0", "#e0e0e0"]), "palette.main", "color")!;
    expect([c.usual, c.value, c.seen, c.of, c.agreeing, c.differing]).toEqual([true, "#a0a0a0", 3, 5, ["v00", "v01", "v02"], ["v03", "v04"]]);
    expect(c.counts).toEqual([{ value: "#a0a0a0", videos: 2 }, { value: "#e0e0e0", videos: 2 }, { value: "#c0c0c0", videos: 1 }]);
    expect(c.says).toBe("Colour: the main colour is close to #A0A0A0 in 3 of 5 videos (#A0A0A0 in 2, #C0C0C0 in 1, all within 32 of each other on red, green and blue).");
    const edge = (last: string) => find(colours(["#808080", "#808080", last]), "palette.main", "color")!;
    expect([edge("#a08080").seen, edge("#a18080").seen, edge("#a18080").differing]).toEqual([3, 2, ["v02"]]);
    // Only the first colour: the second ones all agree and are not counted.
    const firsts = visualPatternsFrom(["#ff0000", "#00ff00", "#0000ff"].map((m, i) => video(i, { color: col({ palette: [m, "#ffffff"] }) })));
    expect(find(firsts, "palette.main", "color")).toMatchObject({ usual: false, seen: 1, of: 3 });
    expect(JSON.stringify(firsts.patterns)).not.toMatch(/#ffffff/i);
    // No palette: no main colour.
    const none = visualPatternsFrom([0, 1, 2].map((n) => video(n, { color: col({ palette: n ? [] : ["#ffffff"] }) })));
    expect(find(none, "palette.main", "color")).toBeUndefined();
    expect(none.notes).toContain(VISUAL_NOTES.tooFew("color", "the main colour", 1, 3));
  });

  it("whatever is counted together is within 32 of each other, and no larger such group exists", () => {
    const largest = (list: string[]) => {
      const pts = list.map(channels);
      let most = 0;
      for (const r of pts) for (const g of pts) for (const b of pts) most = Math.max(most, pts.filter((x) => x[0] >= r[0] && x[0] <= r[0] + 32 && x[1] >= g[1] && x[1] <= g[1] + 32 && x[2] >= b[2] && x[2] <= b[2] + 32).length);
      return most;
    };
    let seed = 5;
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    const hex = () => `#${[0, 1, 2].map(() => (96 + Math.floor(rnd() * 5) * 20).toString(16).padStart(2, "0")).join("")}`;
    for (let n = 0; n < 150; n++) {
      const list = Array.from({ length: 3 + Math.floor(rnd() * 9) }, hex);
      const c = find(colours(list), "palette.main", "color")!;
      const group = c.agreeing.map((id) => channels(list[Number(id.slice(1))]));
      for (const ch of [0, 1, 2]) expect(Math.max(...group.map((g) => g[ch])) - Math.min(...group.map((g) => g[ch]))).toBeLessThanOrEqual(32);
      expect(c.seen).toBe(largest(list));
    }
  });
});

describe("which videos are counted", () => {
  const fp = (c: string) => c.repeat(64);
  const row = (id: string, over: Record<string, unknown> = {}) => ({ id, origin: "connected" as const, fingerprint: fp(id.slice(-1)), excludedAt: null, createdAt: `2026-11-01T00:00:0${id.slice(-1)}.000Z`, analysisStatus: "completed" as const, measurements: { durationSec: 10 }, publishedAt: "2026-11-01T00:00:00.000Z", ...over });
  const C = comp(...same(3));
  const byFile = (keys: string[], kind: keyof VisualSeenByFile = "composition"): VisualSeenByFile => {
    const s: VisualSeenByFile = { composition: new Map(), techniques: new Map(), color: new Map() };
    (s[kind] as Map<string, unknown>).clear();
    for (const k of keys) (s[kind] as Map<string, unknown>).set(fp(k), kind === "color" ? col() : kind === "techniques" ? tech(...same(3)) : C);
    return s;
  };
  const everything = byFile(["1", "2", "3", "4", "5", "6", "7"]);

  it("the videos the measured patterns count, with the same dates, of which those with a look of any of the three kinds", () => {
    const rows = [
      row("a1"), row("a2"), row("a3"),
      row("a4", { origin: "reference" }),
      row("a5", { excludedAt: "2026-12-01T00:00:00.000Z" }),
      row("a6", { analysisStatus: "pending" }),
      row("a7"),
      row("a8", { fingerprint: fp("1") }),
      row("a9", { fingerprint: null }),
    ];
    const looked = byFile(["1", "2", "4", "5", "6"]);
    (looked.color as Map<string, unknown>).set(fp("3"), col());
    expect(lookedVisualVideos(rows as never, looked).map((v) => v.id)).toEqual(["a1", "a2", "a3"]);
    expect(lookedVisualVideos(rows as never, everything).map((v) => [v.id, v.publishedAt])).toEqual(measuredVideos(rows as never).filter((v) => v.id !== "a9").map((v) => [v.id, v.publishedAt]));
    expect(visualPatternsOf(rows as never, byFile([]))).toEqual({ looked: 0, kinds: [], patterns: [], notes: [VISUAL_NOTES.noneLooked] });
  });

  it("looked at and then all taken out of the profile is said as that, and only when that is what happened", () => {
    const out = { excludedAt: "2026-12-01T00:00:00.000Z" };
    const taken = { looked: 0, kinds: [], patterns: [], notes: [VISUAL_NOTES.allTakenOut] };
    expect(visualPatternsOf([row("c1", out), row("c2", out), row("c3", out)] as never, everything)).toEqual(taken);
    // Looked at for colour only, then taken out: taken out.
    expect(visualPatternsOf([row("c1", out)] as never, byFile(["1"], "color"))).toEqual(taken);
    // A reference that was looked at changes nothing.
    expect(visualPatternsOf([row("c4", { origin: "reference" })] as never, everything).notes).toEqual([VISUAL_NOTES.noneLooked]);
    // Rows never read, whose files were looked at for the same customer under another brand: nothing was taken out.
    for (const analysisStatus of ["pending", "failed", "unavailable"]) expect(visualPatternsOf([row("c5", { analysisStatus }), row("c6", { analysisStatus })] as never, everything).notes, analysisStatus).toEqual([VISUAL_NOTES.noneLooked]);
    expect(visualPatternsOf([row("c7", { analysisStatus: "pending", ...out })] as never, everything).notes).toEqual([VISUAL_NOTES.noneLooked]);
    // Read, taken out, and not looked at: nothing that was looked at was taken out.
    expect(visualPatternsOf([row("c1", out)] as never, byFile(["2"])).notes).toEqual([VISUAL_NOTES.noneLooked]);
    // Read and looked at under one post, taken out under another post of the same file: taken out.
    expect(visualPatternsOf([row("c8"), row("c9", { fingerprint: fp("8"), analysisStatus: "pending", ...out })] as never, byFile(["8"])).notes).toEqual([VISUAL_NOTES.allTakenOut]);
    // One counted video not looked at, beside one looked at and taken out: something was taken out.
    expect(visualPatternsOf([row("c1"), row("c2", out)] as never, byFile(["2"])).notes).toEqual([VISUAL_NOTES.allTakenOut]);
    // One counted and looked at, beside one taken out: counted, not "taken out".
    expect(visualPatternsOf([row("c1"), row("c2", out)] as never, byFile(["1", "2"])).looked).toBe(1);
  });
});

describe("what a pattern never is", () => {
  it("it never speaks of movement or claims to change a cut, says where the counts come from, and reads in plain words", () => {
    const p = visualPatternsFrom([0, 1, 2, 3].map((n) => video(n, { composition: comp(...same(3, { framing: n ? "wide" : "close_up" })), techniques: tech(...same(3, { layout: "picture_in_picture", background: "solid_color" })), color: col({ grade: "cool_teal" }) })));
    expect(JSON.stringify(p)).not.toMatch(/recommend|should|—|–/i);
    for (const x of p.patterns) {
      expect(x.status).toBe("observed");
      expect(Object.keys(x)).not.toContain("preference");
      expect(x.says).not.toMatch(/_|\bcolor\b|\bcenter\b|—|–/);
      expect(x.says[0]).toBe(x.says[0].toUpperCase());
    }
    expect(find(p, "background", "techniques")?.says).toBe("Editing techniques: what is behind the subject is a solid colour in 4 of 4 videos.");
    expect(find(p, "grade", "color")?.says).toBe("Colour: the colour grade is a cool teal look in 4 of 4 videos.");
    expect(p.notes.at(-1)).toBe(VISUAL_NOTES.basis);
    expect(VISUAL_NOTES.basis).toContain("Stills show nothing of cuts, transitions, speed or movement, and nothing here changes a cut.");
    expect(VISUAL_NOTES.basis).not.toMatch(/suggests? a preference/);
    for (const n of Object.values(VISUAL_NOTES).map((v) => (typeof v === "function" ? (v as (...a: unknown[]) => string)("composition", 2, 3, 4) : v))) expect(n).not.toMatch(/—|–|_/);
    expect([visualValueWords(MORE_THAN_ONE), visualValueWords("#ffd400"), visualValueWords("extreme_close_up")]).toEqual(["more than one value", "#FFD400", "extreme close up"]);
    expect([...COMPOSITION_PROPERTIES, ...TECHNIQUES_PROPERTIES, ...COLOR_PROPERTIES].map((x) => x.key)).not.toContain("transition");
  });

  it("the same videos in any order give the same patterns", () => {
    let seed = 7;
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)];
    const videos = Array.from({ length: 9 }, (_, i) => video(i, {
      composition: comp(...Array.from({ length: 3 + (i % 3) }, () => ({ framing: pick(["wide", "close_up", "medium"]), confidence: pick(["high", "low"]) }))),
      techniques: tech(...same(4, { graphics: pick([[], ["progress_bar"], "cannot_tell"]) })),
      color: col({ palette: [pick(["#ffffff", "#f0f0f0", "#202020"])], consistent: pick(["yes", "no"]) }),
    }));
    const want = visualPatternsFrom(videos);
    const flat = (t: typeof want) => t.patterns.map((x) => ({ ...x, agreeing: [...x.agreeing].sort(), differing: [...x.differing].sort() }));
    for (let n = 0; n < 25; n++) {
      const got = visualPatternsFrom(videos.map((v) => ({ v, k: rnd() })).sort((a, b) => a.k - b.k).map((x) => x.v));
      expect(flat(got)).toEqual(flat(want));
      expect(got.notes).toEqual(want.notes);
    }
  });

  it("nothing on a row that is not in the shape a look keeps is counted or makes it throw", () => {
    const good = comp(...same(3));
    const odd: unknown[] = [
      null, undefined, 5, "x", {}, { frames: "none" },
      { ...good, version: 2 },
      { ...good, frames: [...good.frames, good.frames[0]] },
      { ...good, frames: Array.from({ length: 61 }, (_, i) => ({ ...good.frames[0], frame: i })) },
      // A frame not in the shape passes over the whole row: a word that is not one of the list, an extra key, a frame
      // with no time, one bad frame among good ones; and a row with no frames.
      { ...good, frames: good.frames.map((f) => ({ ...f, framing: "TEST very close" })) },
      { ...good, frames: good.frames.map((f) => ({ ...f, extra: "TEST words" })) },
      { ...good, frames: good.frames.map((f) => ({ ...f, atSec: undefined })) },
      { ...good, frames: [...good.frames, { ...good.frames[0], frame: 5, framing: "TEST very close" }] },
      { ...good, frames: [] },
    ];
    expect(() => visualPatternsFrom(odd.map((c, i) => video(i, { composition: c, techniques: c, color: c })))).not.toThrow();
    const p = visualPatternsFrom(odd.map((c, i) => video(i, { composition: c })));
    // A video whose every entry is out of shape was not looked at: it does not count toward the videos looked at.
    expect([p.looked, p.patterns, p.kinds, p.notes]).toEqual([0, [], [], [VISUAL_NOTES.noneLooked]]);
    // Beside videos with a real look, the damaged ones are still not counted among those looked at.
    const withLook = [0, 1, 2].map((i) => video(100 + i, { color: col() }));
    expect(visualPatternsFrom([...withLook, ...odd.map((c, i) => video(i, { composition: c, techniques: c, color: c }))]).looked).toBe(3);
    for (const junk of [null, "x", 5, { id: 1 }]) expect(visualPatternsFrom([junk as never]).looked).toBe(0);
    expect(JSON.stringify(p)).not.toMatch(/TEST/);
    // Colour rows not as a look keeps them: extra words, a palette colour that is not one, nothing seen, another version.
    const oddColor = [{ ...col(), extra: "TEST" }, { ...col(), palette: ["white"] }, { ...col(), frames: 0 }, { ...col(), version: 2 }, { ...col(), temperature: "TEST hot" }];
    const q = visualPatternsFrom(oddColor.map((c, i) => video(i, { color: c })));
    expect([q.patterns, q.kinds]).toEqual([[], []]);
    expect(() => visualPatternsFrom([null, undefined, 5, "x"] as never)).not.toThrow();
    expect(() => visualPatternsFrom("x" as never)).not.toThrow();
    // A good row beside bad ones is still counted.
    const r = visualPatternsFrom([...[0, 1, 2].map((n) => video(n, { composition: good })), video(3, { composition: { ...good, version: 9 } })]);
    expect(find(r, "framing")).toMatchObject({ seen: 3, of: 3 });
  });

  it("the counting is quick at 2,000 videos", () => {
    let seed = 11;
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    const hex = () => `#${[0, 1, 2].map(() => Math.floor(rnd() * 256).toString(16).padStart(2, "0")).join("")}`;
    const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)];
    const made = Array.from({ length: 2_000 }, (_, i) => video(i, {
      composition: comp(...Array.from({ length: 8 }, () => ({ framing: pick(["wide", "close_up", "medium"]), subject: pick(["place", "food_or_drink"]) }))),
      techniques: tech(...Array.from({ length: 8 }, () => ({ graphics: pick([[], ["progress_bar"], ["illustration", "arrows_or_shapes"]]) }))),
      color: col({ palette: [hex()] }),
    }));
    const began = Date.now();
    const p = visualPatternsFrom(made);
    const took = Date.now() - began;
    // A loose bound for a busy machine; the counting grows in step with the videos.
    expect([took < 60_000, find(p, "framing")?.of, find(p, "palette.main", "color")?.of]).toEqual([true, find(p, "framing")?.of, 2_000]);
    expect(find(p, "framing")!.of).toBeGreaterThan(1_900);
  }, 120_000);
});
