// What the text on screen in a brand's videos has in common (lib/editingDna/textPatterns.ts, part 14e). Pure. Every
// observation here is made up ("TEST"): no model was called, and no real answer from one has been seen yet.

import { describe, expect, it } from "vitest";
import { PATTERN_RULE, measuredVideos } from "./patterns";
import { MORE_THAN_ONE, ROLE_WORDS, TEXT_NOTES, TEXT_PROPERTIES, TEXT_RULE, lookedVideos, textPatternsFrom, textPatternsOf, valueWords, type LookedVideo } from "./textPatterns";
import { TEXT_ROLES, typographyFrom, type Typography } from "@/lib/videoObservations/typography";

const FRAMES = [{ atSec: 0.2 }, { atSec: 2 }, { atSec: 4 }, { atSec: 6 }, { atSec: 8 }];
const el = (over: Record<string, unknown> = {}) => ({
  role: "caption", frames: [1, 2], font: { category: "sans", width: "normal", name: null }, weight: "bold", size: "large", letterCase: "upper", color: "#ffffff",
  align: "center", position: "lower_middle", lineSpacing: "tight", shadow: "none", outline: "thick", outlineColor: "#000000", background: "none", backgroundColor: "#ff0000",
  highlight: "color", highlightColor: "#ffd400", grouping: "two_or_three_words", animation: "cannot_tell", confidence: "high", ...over,
});
/** What is kept of a made-up answer, by the product's own rule. */
const seen = (...elements: Record<string, unknown>[]): Typography => typographyFrom({ hasText: elements.length > 0, elements }, FRAMES);
const video = (n: number, t: Typography, publishedAt: string | null = `2026-11-${String(n + 1).padStart(2, "0")}T12:00:00.000Z`): LookedVideo => ({ id: `v${String(n).padStart(2, "0")}`, publishedAt, typography: t });
const captions = (weights: string[], over: (i: number) => Record<string, unknown> = () => ({})) => weights.map((weight, i) => video(i, seen(el({ weight, ...over(i) }))));
const colours = (list: string[], key = "color", more: Record<string, unknown> = {}) => textPatternsFrom(list.map((c, i) => video(i, seen(el({ [key]: c, ...more })))));
const find = (p: ReturnType<typeof textPatternsFrom>, property: string, role = "caption") => p.patterns.find((x) => x.property === property && x.role === role);
const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

describe("a pattern is counted across videos, never taken from one", () => {
  it("captions bold in four of five videos: a usual value, the count, the videos on each side, and a confidence from the counts alone", () => {
    const p = textPatternsFrom(captions(["bold", "bold", "regular", "bold", "bold"]));
    expect([p.looked, p.withText]).toEqual([5, 5]);
    expect(p.roles).toEqual([{ role: "caption", seen: 5, of: 5, videos: ["v00", "v01", "v02", "v03", "v04"], says: "Captions were seen in 5 of 5 videos looked at." }]);
    expect(find(p, "weight")).toEqual({
      role: "caption", property: "weight", what: "Captions: the weight", status: "observed", usual: true, value: "bold", seen: 4, of: 5, confidence: "medium",
      counts: [{ value: "bold", videos: 4 }, { value: "regular", videos: 1 }], agreeing: ["v00", "v01", "v03", "v04"], differing: ["v02"],
      // The newest third of five dated videos is two: v04 and v03.
      recent: { seen: 2, of: 2 }, says: "Captions: the weight is bold in 4 of 5 videos.",
    });
    // Every property of the same captions that could be told has its own count, said in plain words.
    expect(find(p, "position")?.says).toBe("Captions: the position is lower middle in 5 of 5 videos.");
    expect(find(p, "grouping")?.says).toBe("Captions: the amount of text on screen at once is two or three words in 5 of 5 videos.");
    expect(find(p, "align")?.says).toBe("Captions: the alignment is centre in 5 of 5 videos.");
    expect(find(p, "highlight")?.says).toBe("Captions: what makes key words stand out is a colour in 5 of 5 videos.");
    expect(find(p, "shadow")?.says).toBe("Captions: the shadow is absent in 5 of 5 videos.");
    expect(find(p, "letterCase")?.says).toBe("Captions: the letter case is upper case in 5 of 5 videos.");
    expect(find(p, "font.category")?.says).toBe("Captions: the kind of typeface is sans serif in 5 of 5 videos.");
  });

  it("fewer videos than the rule asks for state no pattern, for a kind of text and for one property of it", () => {
    expect(PATTERN_RULE.minVideos).toBe(3);
    const two = textPatternsFrom(captions(["bold", "bold"]));
    expect([two.patterns, two.roles.map((r) => [r.role, r.seen, r.of])]).toEqual([[], [["caption", 2, 2]]]);
    expect(two.notes).toEqual([TEXT_NOTES.roleTooFew("caption", 2), TEXT_NOTES.basis]);
    // Captions in four videos, their weight told in two.
    const p = textPatternsFrom(captions(["bold", "cannot_tell", "bold", "cannot_tell"]));
    expect(find(p, "weight")).toBeUndefined();
    expect(p.notes).toContain(TEXT_NOTES.tooFew("caption", "the weight", 2, 4));
    expect(TEXT_NOTES.tooFew("caption", "the weight", 2, 4)).toBe("Captions: the weight has a value in only 2 of the 4 videos counted, so no pattern is stated for it.");
    expect(find(p, "size")?.of).toBe(4);
  });

  it("when the videos do not agree there is no usual value, and the counts are given as they are", () => {
    const p = textPatternsFrom(captions(["bold", "bold", "regular", "regular", "light", "heavy"]));
    // A tie for the most common value is settled by the values' own order, and is never a usual value.
    expect(find(p, "weight")).toMatchObject({ usual: false, value: null, seen: 2, of: 6, confidence: "low", agreeing: ["v00", "v01"], differing: ["v02", "v03", "v04", "v05"] });
    expect(find(p, "weight")?.says).toBe("Captions: the weight has no usual value across 6 videos: 2 with bold, 2 with regular, 1 with heavy, 1 with light.");
    for (const order of [["bold", "regular"], ["regular", "bold"]]) {
      const half = textPatternsFrom(captions([order[0], order[1], order[0], order[1]]));
      expect([find(half, "weight")?.usual, find(half, "weight")?.value, find(half, "weight")?.seen, find(half, "weight")?.agreeing.length]).toEqual([false, null, 2, 2]);
    }
    // Exactly three in five is enough; one fewer is not.
    expect(find(textPatternsFrom(captions(["bold", "bold", "bold", "light", "thin"])), "weight")?.usual).toBe(true);
    expect(find(textPatternsFrom(captions(["bold", "bold", "bold", "light", "thin", "heavy"])), "weight")?.usual).toBe(false);
  });

  it("confidence is a word from how many videos had a value and how many agree, by the same rule as the measured patterns", () => {
    const conf = (n: number, agree: number) => find(textPatternsFrom(captions(Array.from({ length: n }, (_, i) => (i < agree ? "bold" : `${["thin", "light", "regular", "medium", "heavy"][i % 5]}`)))), "weight")?.confidence;
    expect([conf(3, 3), conf(4, 4)]).toEqual(["low", "low"]);
    expect([conf(5, 5), conf(5, 3), conf(7, 7)]).toEqual(["medium", "medium", "medium"]);
    expect([conf(8, 8), conf(8, 6), conf(12, 9)]).toEqual(["high", "high", "high"]);
    expect([conf(8, 5), conf(12, 8)]).toEqual(["medium", "medium"]);
    expect([conf(8, 4), conf(20, 11)]).toEqual(["low", "low"]);
    // It is the videos in which the property could be told that are counted, not the videos the kind of text was seen in.
    const few = textPatternsFrom(captions(["bold", "bold", "bold", "bold", "cannot_tell", "cannot_tell", "cannot_tell", "cannot_tell", "cannot_tell"]));
    expect([few.roles[0].seen, find(few, "weight")?.of, find(few, "weight")?.confidence, find(few, "size")?.confidence]).toEqual([9, 4, "low", "high"]);
  });

  it("the newest videos are the ones published last", () => {
    const p = textPatternsFrom(captions(["regular", "bold", "bold", "bold", "bold", "bold"]));
    expect(find(p, "weight")).toMatchObject({ seen: 5, of: 6, differing: ["v00"], recent: { seen: 2, of: 2 } });
    const q = textPatternsFrom(captions(["bold", "bold", "bold", "bold", "bold", "regular"]));
    expect(find(q, "weight")).toMatchObject({ seen: 5, of: 6, differing: ["v05"], recent: { seen: 1, of: 2 } });
    const undated = textPatternsFrom(["bold", "bold", "bold"].map((weight, i) => video(i, seen(el({ weight })), i === 0 ? "2026-11-01T00:00:00.000Z" : null)));
    expect(find(undated, "weight")?.recent).toBeNull();
  });
});

describe("a video is counted by one treatment of a kind of text: the one seen in the most frames", () => {
  it("every property comes from that treatment, so a video is never given a combination no treatment in it has", () => {
    // The first review's case: the treatment seen in four frames is thin and its colour could not be told; another,
    // seen in one frame, is bold and red. The video is thin, and has no colour: it is not "thin and red".
    const mixed = (n: number, order: "leading first" | "leading last") => {
      const leading = el({ frames: [0, 1, 2, 3], weight: "thin", color: "cannot_tell" });
      const other = el({ frames: [4], weight: "bold", color: "#ff0000" });
      return video(n, seen(...(order === "leading first" ? [leading, other] : [other, leading])));
    };
    for (const order of ["leading first", "leading last"] as const) {
      const p = textPatternsFrom([mixed(0, order), mixed(1, order), mixed(2, order)]);
      expect([order, find(p, "weight")?.value, find(p, "weight")?.of]).toEqual([order, "thin", 3]);
      expect([order, find(p, "color")]).toEqual([order, undefined]);
      expect(p.notes).toContain(TEXT_NOTES.tooFew("caption", "the colour", 0, 3));
      expect(JSON.stringify(p.patterns)).not.toMatch(/bold|#ff0000/i);
    }
    const p = textPatternsFrom([
      ...captions(["bold", "bold", "bold"]),
      video(3, seen(el({ weight: "bold", frames: [0, 1, 2] }), el({ weight: "light", frames: [3] }))),
      video(4, seen(el({ weight: "light", frames: [3] }), el({ weight: "bold", frames: [0, 1, 2] }))),
      video(5, seen(el({ weight: "bold", frames: [3] }), el({ weight: "light", frames: [0, 1, 2] }))),
    ]);
    expect(find(p, "weight")).toMatchObject({ value: "bold", seen: 5, of: 6, differing: ["v05"], counts: [{ value: "bold", videos: 5 }, { value: "light", videos: 1 }] });
  });

  it("a treatment the model marked as unsure counts for nothing, and a surer one seen in fewer frames does not stand in for it", () => {
    const p = textPatternsFrom([
      ...captions(["bold", "bold", "bold"]),
      video(3, seen(el({ weight: "cannot_tell" }))),
      video(4, seen(el({ weight: "thin", confidence: "low" }))),
      // Unsure in four frames, sure in one: the video is counted by the four-frame treatment, which counts for nothing.
      video(5, seen(el({ weight: "heavy", confidence: "low", frames: [0, 1, 2, 3] }), el({ weight: "light", frames: [4] }))),
    ]);
    expect(find(p, "weight")).toMatchObject({ seen: 3, of: 3, agreeing: ["v00", "v01", "v02"], differing: [] });
    expect(find(p, "size")).toMatchObject({ seen: 4, of: 4 });
    // The kind of text is still counted as seen in all six.
    expect(p.roles[0]).toMatchObject({ seen: 6, of: 6 });
    expect(p.notes).toContain(TEXT_NOTES.unsure(2));
    expect(JSON.stringify(p.patterns)).not.toMatch(/"thin"|"heavy"|"light"/);
  });

  it("when a kind of text was seen in enough videos and too few readings of it count, that is said once, and not as \"could not be told\"", () => {
    const p = textPatternsFrom([0, 1, 2, 3].map((n) => video(n, seen(el({ confidence: "low" })))));
    expect([p.roles[0].seen, p.patterns]).toEqual([4, []]);
    expect(p.notes).toEqual([TEXT_NOTES.roleUnsure("caption", 4, 0), TEXT_NOTES.unsure(4), TEXT_NOTES.basis]);
    expect(TEXT_NOTES.roleUnsure("caption", 4, 0)).toBe("Captions were seen in 4 videos, and the reading of them counts in none (the model marked the rest as unsure), so no pattern is stated for them.");
    expect(p.notes.join(" ")).not.toMatch(/could be told|has a value/);
  });

  it("treatments level for the most frames: the same is that value, different is \"more than one treatment\", and one that cannot tell leaves no value", () => {
    const level = (n: number, a: Record<string, unknown>, b: Record<string, unknown>) => video(n, seen(el({ frames: [0, 1], ...a }), el({ frames: [2, 3], ...b })));
    const p = textPatternsFrom([
      ...captions(["bold", "bold", "bold"]),
      level(3, { weight: "bold" }, { weight: "light" }),
      level(4, { weight: "bold" }, { weight: "bold", size: "small" }),
      level(5, { weight: "bold" }, { weight: "cannot_tell" }),
      // Level treatments in two colours, however close, are more than one: nothing is picked between them.
      level(6, { color: "#ffffff" }, { color: "#f0f0f0" }),
      level(7, { color: "#ffffff" }, { color: "#000000" }),
      level(8, { color: "#FFFFFF" }, { color: "#ffffff" }),
    ]);
    expect(find(p, "weight")).toMatchObject({ value: "bold", seen: 7, of: 8, differing: ["v03"], counts: [{ value: "bold", videos: 7 }, { value: MORE_THAN_ONE, videos: 1 }] });
    expect(find(p, "size")).toMatchObject({ value: "large", seen: 8, of: 9, differing: ["v04"] });
    expect(find(p, "color")?.counts).toEqual([{ value: "#ffffff", videos: 7 }, { value: MORE_THAN_ONE, videos: 2 }]);
    expect(valueWords(MORE_THAN_ONE)).toBe("more than one treatment");
    // The second review's case: three videos with level treatments in two close colours, and two videos in a
    // third. The level videos were counted as the first of their colours in order, which made "3 of 5" where the
    // other colour would have made "5 of 5". They are more than one treatment now, and no colour of theirs is counted.
    const picked = textPatternsFrom([level(0, { color: "#000000" }, { color: "#202020" }), level(1, { color: "#000000" }, { color: "#202020" }), level(2, { color: "#000000" }, { color: "#202020" }), video(3, seen(el({ color: "#3f3f3f" }))), video(4, seen(el({ color: "#3f3f3f" })))]);
    expect(find(picked, "color")).toMatchObject({ usual: false, value: null, seen: 2, of: 5, counts: [{ value: MORE_THAN_ONE, videos: 3 }, { value: "#3f3f3f", videos: 2 }] });
  });

  it("level treatments of which one is marked unsure: the video is not counted for that kind of text", () => {
    const p = textPatternsFrom([
      ...captions(["bold", "bold", "bold"]),
      video(3, seen(el({ weight: "thin", frames: [0, 1] }), el({ weight: "thin", frames: [2, 3], confidence: "low" }))),
    ]);
    expect([p.roles[0].seen, find(p, "weight")?.of, find(p, "size")?.of]).toEqual([4, 3, 3]);
    expect(p.notes).toContain(TEXT_NOTES.unsure(1));
  });

  it("\"more than one treatment\" is counted among the videos and never among those that agree, however many have it", () => {
    const two = (n: number) => video(n, seen(el({ weight: "bold", frames: [0] }), el({ weight: "thin", frames: [1] })));
    // The first review's case: three videos with level treatments and two bold.
    const p = textPatternsFrom([two(0), two(1), two(2), ...captions(["bold", "bold"]).map((v, i) => ({ ...v, id: `v0${i + 3}` }))]);
    expect(find(p, "weight")).toMatchObject({ usual: false, value: null, seen: 2, of: 5, agreeing: ["v03", "v04"], differing: ["v00", "v01", "v02"], counts: [{ value: MORE_THAN_ONE, videos: 3 }, { value: "bold", videos: 2 }] });
    expect(find(p, "weight")?.says).toBe("Captions: the weight has no usual value across 5 videos: 3 with more than one treatment, 2 with bold.");
    // Every video with more than one: nobody agrees with anybody.
    const all = textPatternsFrom([two(0), two(1), two(2)]);
    expect(find(all, "weight")).toMatchObject({ usual: false, value: null, seen: 0, of: 3, agreeing: [], differing: ["v00", "v01", "v02"] });
    expect(find(all, "weight")?.says).toBe("Captions: the weight has no usual value across 3 videos: 3 with more than one treatment.");
  });
});

describe("colours are counted together only when they are all close to each other", () => {
  it("a chain of near colours is not one colour: the largest group all within 32 of each other is counted, and the counts stay colour by colour", () => {
    expect(TEXT_RULE.colorNear).toBe(32);
    // The first review's case. #c0c0c0 is near both ends, and the ends are 64 apart: it was stated as the colour of all five.
    const c = find(colours(["#a0a0a0", "#a0a0a0", "#c0c0c0", "#e0e0e0", "#e0e0e0"]), "color")!;
    expect([c.usual, c.value, c.seen, c.of, c.agreeing, c.differing]).toEqual([true, "#a0a0a0", 3, 5, ["v00", "v01", "v02"], ["v03", "v04"]]);
    expect(c.counts).toEqual([{ value: "#a0a0a0", videos: 2 }, { value: "#e0e0e0", videos: 2 }, { value: "#c0c0c0", videos: 1 }]);
    expect(c.says).toBe("Captions: the colour is close to #A0A0A0 in 3 of 5 videos (2 with #A0A0A0, 1 with #C0C0C0, all within 32 of each other on red, green and blue).");
  });

  it("with no usual colour the counts, the group and the sentence say the same thing", () => {
    // The first review's second case: two near whites and three colours far from everything.
    const c = find(colours(["#ffffff", "#f0f0f0", "#000000", "#ff0000", "#00ff00"]), "color")!;
    expect([c.usual, c.value, c.seen, c.of, c.agreeing]).toEqual([false, null, 2, 5, ["v00", "v01"]]);
    expect(c.counts.every((x) => x.videos === 1)).toBe(true);
    expect(c.says).toBe("Captions: the colour has no usual value across 5 videos: 1 with #000000, 1 with #00FF00, 1 with #F0F0F0, 1 with #FF0000, 1 with #FFFFFF. At most 2 are within 32 of each other on red, green and blue.");
    // Nothing near anything: the group is one video, and nothing more is said of it.
    const far = find(colours(["#ffffff", "#000000", "#ff0000", "#00ff00"]), "color")!;
    expect([far.usual, far.seen, far.says]).toEqual([false, 1, "Captions: the colour has no usual value across 4 videos: 1 with #000000, 1 with #00FF00, 1 with #FF0000, 1 with #FFFFFF."]);
  });

  it("one colour read slightly differently is one colour; the same colour everywhere is said plainly; 32 is in and 33 is out", () => {
    const whites = find(colours(["#ffffff", "#FAFAFA", "#e0e0e0", "#dfdfdf", "#ff0000"]), "color")!;
    expect([whites.usual, whites.seen, whites.of, whites.differing]).toEqual([true, 4, 5, ["v04"]]);
    expect(whites.says).toMatch(/^Captions: the colour is close to #[0-9A-F]{6} in 4 of 5 videos \(1 with #DFDFDF, 1 with #E0E0E0, 1 with #FAFAFA, 1 with #FFFFFF, all within 32 of each other on red, green and blue\)\.$/);
    expect(find(colours(["#ffffff", "#FFFFFF", "#ffffff"]), "color")).toMatchObject({ value: "#ffffff", seen: 3, of: 3, counts: [{ value: "#ffffff", videos: 3 }], says: "Captions: the colour is #FFFFFF in 3 of 3 videos." });
    const edge = (last: string) => find(colours(["#808080", "#808080", last]), "color")!;
    expect([edge("#a08080").seen, edge("#a18080").seen, edge("#a18080").differing]).toEqual([3, 2, ["v02"]]);
    // Between groups of the same size, the one with the least red at its lowest is named. That order says nothing
    // about the colours (the second review: it is not "the darkest"); it makes the answer the same every time.
    const tie = find(colours(["#00c8c8", "#00c8c8", "#640000", "#640000"]), "color")!;
    expect([tie.usual, tie.seen, tie.agreeing]).toEqual([false, 2, ["v00", "v01"]]);
    // Then the least green, then the least blue, whichever came first in the list.
    for (const list of [["#006400", "#006400", "#000000", "#000000"], ["#000064", "#000064", "#000000", "#000000"]]) {
      expect(find(colours(list), "color")!.agreeing).toEqual(["v02", "v03"]);
      expect(find(colours([...list].reverse()), "color")!.agreeing).toEqual(["v00", "v01"]);
    }
    // Whatever is counted together is within 32 of each other on every channel, and no larger such group exists
    // (every box whose lowest corner is made of channel values that were read is tried here the slow way).
    const largest = (list: string[]) => {
      const pts = list.map(channels);
      let most = 0;
      for (const r of pts) for (const g of pts) for (const b of pts) most = Math.max(most, pts.filter((x) => x[0] >= r[0] && x[0] <= r[0] + 32 && x[1] >= g[1] && x[1] <= g[1] + 32 && x[2] >= b[2] && x[2] <= b[2] + 32).length);
      return most;
    };
    let seed = 5;
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    const hex = () => `#${[0, 1, 2].map(() => (96 + Math.floor(rnd() * 5) * 20).toString(16).padStart(2, "0")).join("")}`;
    for (let n = 0; n < 200; n++) {
      const list = Array.from({ length: 3 + Math.floor(rnd() * 9) }, hex);
      const c = find(colours(list), "color")!;
      const group = c.agreeing.map((id) => channels(list[Number(id.slice(1))]));
      for (const ch of [0, 1, 2]) expect(Math.max(...group.map((g) => g[ch])) - Math.min(...group.map((g) => g[ch]))).toBeLessThanOrEqual(32);
      expect(c.counts.reduce((t, x) => t + x.videos, 0)).toBe(c.of);
      expect(c.seen).toBeGreaterThanOrEqual(c.counts[0].videos);
      expect(c.seen).toBe(largest(list));
    }
    // The same over colours that vary freely on each channel.
    const free = () => `#${[0, 1, 2].map(() => Math.floor(rnd() * 256).toString(16).padStart(2, "0")).join("")}`;
    const tight = () => `#${[0, 1, 2].map(() => (100 + Math.floor(rnd() * 70)).toString(16).padStart(2, "0")).join("")}`;
    for (let n = 0; n < 200; n++) {
      const list = Array.from({ length: 3 + Math.floor(rnd() * 12) }, n % 2 ? free : tight);
      expect(find(colours(list), "color")!.seen).toBe(largest(list));
    }
  });

  it("the grouping is quick however many videos have been looked at", () => {
    // The second review timed the first version: 240 videos in distinct colours took 23 seconds for one kind of text.
    let seed = 11;
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    const hex = () => `#${[0, 1, 2].map(() => Math.floor(rnd() * 256).toString(16).padStart(2, "0")).join("")}`;
    // The limits leave a great deal of room for a busy machine: the first version would need about a quarter of an
    // hour for 600 videos and far longer for 2,000.
    for (const [videos, withinMs] of [[600, 30_000], [2_000, 60_000]] as [number, number][]) {
      const made = Array.from({ length: videos }, (_, i) => video(i, seen(el({ color: hex(), outlineColor: hex(), background: "box", backgroundColor: hex(), highlightColor: hex() }))));
      const began = Date.now();
      const p = textPatternsFrom(made);
      const took = Date.now() - began;
      expect([videos, took < withinMs, find(p, "color")?.of, find(p, "backgroundColor")?.of]).toEqual([videos, true, videos, videos]);
    }
  }, 180_000);

  it("a colour is counted only where the thing it colours has one", () => {
    const three = (more: Record<string, unknown>) => textPatternsFrom([0, 1, 2].map((n) => video(n, seen(el(more)))));
    // An outline's colour with an outline, and not without.
    expect(find(three({ outline: "thin", outlineColor: "#101010" }), "outlineColor")).toMatchObject({ value: "#101010", seen: 3, of: 3 });
    expect(find(three({ outline: "none", outlineColor: "#101010" }), "outlineColor")).toBeUndefined();
    // A background's colour with a background, and not without.
    expect(find(three({ background: "box", backgroundColor: "#101010" }), "backgroundColor")).toMatchObject({ value: "#101010", seen: 3, of: 3 });
    expect(find(three({ background: "none", backgroundColor: "#101010" }), "backgroundColor")).toBeUndefined();
    expect(find(three({ background: "cannot_tell", backgroundColor: "#101010" }), "backgroundColor")).toBeUndefined();
    expect(find(three({ outline: "cannot_tell", outlineColor: "#101010" }), "outlineColor")).toBeUndefined();
    // A highlight's colour where key words stand out by a colour or a background, and not by weight or size or not at all
    // (the first review found "the highlight's colour is #00FF00 in 3 of 3" for a highlight of weight).
    for (const [highlight, counted] of [["color", true], ["background", true], ["weight", false], ["size", false], ["none", false], ["cannot_tell", false]] as [string, boolean][]) {
      const p = three({ highlight, highlightColor: "#00ff00" });
      expect([highlight, Boolean(find(p, "highlightColor"))]).toEqual([highlight, counted]);
      if (!counted) expect(JSON.stringify(p.patterns)).not.toContain("#00ff00");
    }
  });
});

describe("other properties", () => {
  it("a typeface's name is counted only where one was kept, which is only one of the editor's own fonts", () => {
    const p = textPatternsFrom(captions(["bold", "bold", "bold", "bold"], (i) => ({ font: { category: "condensed", width: "condensed", name: ["Anton", "anton", "TEST Sale now on", null][i] } })));
    expect(find(p, "font.name")).toBeUndefined();
    expect(p.notes).toContain(TEXT_NOTES.tooFew("caption", "the typeface", 2, 4));
    expect(find(p, "font.category")).toMatchObject({ value: "condensed", seen: 4, of: 4 });
    expect(JSON.stringify(p)).not.toMatch(/Sale/);
  });

  it("the amount of text on screen at once is a property of captions only, and every value has words that read in a sentence", () => {
    const p = textPatternsFrom([0, 1, 2].map((n) => video(n, seen(el({ role: "headline" })))));
    expect(p.patterns.some((x) => x.property === "grouping")).toBe(false);
    expect(find(p, "weight", "headline")?.says).toBe("Headlines: the weight is bold in 3 of 3 videos.");
    expect(TEXT_PROPERTIES.filter((x) => x.roles).map((x) => [x.key, x.roles])).toEqual([["grouping", ["caption"]]]);
    const grouping = TEXT_PROPERTIES.find((x) => x.key === "grouping")!;
    expect(["one_word", "two_or_three_words", "one_line", "two_lines", "more"].map((v) => valueWords(v, grouping))).toEqual(["one word", "two or three words", "one line", "two lines", "more than two lines"]);
    const highlight = TEXT_PROPERTIES.find((x) => x.key === "highlight")!;
    expect(["none", "color", "background", "weight", "size"].map((v) => valueWords(v, highlight))).toEqual(["nothing", "a colour", "a background", "a heavier weight", "a larger size"]);
    expect([valueWords("center", TEXT_PROPERTIES.find((x) => x.key === "align")), valueWords("lower_middle"), valueWords("#ffd400")]).toEqual(["centre", "lower middle", "#FFD400"]);
    const kind = TEXT_PROPERTIES.find((x) => x.key === "font.category")!;
    expect(["sans", "serif", "slab", "script", "mono", "display", "condensed", "rounded"].map((v) => valueWords(v, kind))).toEqual(["sans serif", "serif", "slab serif", "a script", "monospaced", "a display face", "condensed", "rounded"]);
  });

  it("a kind of text whose name is not a plural is said as one thing", () => {
    const p = textPatternsFrom([0, 1, 2].map((n) => video(n, seen(el({ role: "supporting" })))));
    expect(p.roles[0].says).toBe("Supporting text was seen in 3 of 3 videos looked at.");
    expect(TEXT_NOTES.roleTooFew("supporting", 2)).toBe("Supporting text was seen in only 2 videos, so no pattern is stated for it.");
    expect(TEXT_NOTES.roleUnsure("supporting", 4, 1)).toBe("Supporting text was seen in 4 videos, and the reading of it counts in only 1 (the model marked the rest as unsure), so no pattern is stated for it.");
    expect(TEXT_NOTES.roleTooFew("caption", 1)).toBe("Captions were seen in only 1 video, so no pattern is stated for them.");
  });
});

describe("each kind of text is counted on its own", () => {
  it("captions and end cards in the same videos have their own counts; a kind seen in too few is named and has no pattern", () => {
    const p = textPatternsFrom([
      video(0, seen(el(), el({ role: "end_card", frames: [4], weight: "light" }))),
      video(1, seen(el(), el({ role: "end_card", frames: [4], weight: "light" }))),
      video(2, seen(el(), el({ role: "end_card", frames: [4], weight: "light" }))),
      video(3, seen(el(), el({ role: "headline", frames: [0] }))),
      video(4, seen()),
    ]);
    expect([p.looked, p.withText]).toEqual([5, 4]);
    expect(p.roles.map((r) => [r.role, r.seen, r.of])).toEqual([["caption", 4, 5], ["headline", 1, 5], ["end_card", 3, 5]]);
    expect(p.roles[1].says).toBe("Headlines were seen in 1 of 5 videos looked at.");
    expect(find(p, "weight")?.value).toBe("bold");
    expect(find(p, "weight", "end_card")).toMatchObject({ value: "light", seen: 3, of: 3 });
    expect(p.patterns.some((x) => x.role === "headline")).toBe(false);
    expect(p.notes).toContain(TEXT_NOTES.roleTooFew("headline", 1));
    expect(Object.keys(ROLE_WORDS).sort()).toEqual([...TEXT_ROLES].sort());
  });

  it("no video looked at, and videos with no text in their frames, are each said as what they are", () => {
    expect(textPatternsFrom([])).toEqual({ looked: 0, withText: 0, roles: [], patterns: [], notes: [TEXT_NOTES.noneLooked] });
    expect(textPatternsFrom([video(0, seen()), video(1, seen())])).toEqual({ looked: 2, withText: 0, roles: [], patterns: [], notes: [TEXT_NOTES.noText(2), TEXT_NOTES.basis] });
  });
});

describe("which videos are counted", () => {
  const fp = (c: string) => c.repeat(64);
  const row = (id: string, over: Record<string, unknown> = {}) => ({ id, origin: "connected" as const, fingerprint: fp(id.slice(-1)), excludedAt: null, createdAt: `2026-11-01T00:00:0${id.slice(-1)}.000Z`, analysisStatus: "completed" as const, measurements: { durationSec: 10 }, publishedAt: "2026-11-01T00:00:00.000Z", ...over });
  const T = seen(el());
  const everything = new Map<string, Typography>(["1", "2", "3", "4", "5", "6", "7"].map((c) => [fp(c), T]));

  it("the videos the measured patterns count, with the same dates, of which those that were looked at", () => {
    const rows = [
      row("a1"), row("a2"), row("a3"),
      row("a4", { origin: "reference" }),
      row("a5", { excludedAt: "2026-12-01T00:00:00.000Z" }),
      row("a6", { analysisStatus: "pending" }),
      row("a7"),
      // The same file as a1 under another post.
      row("a8", { fingerprint: fp("1") }),
      row("a9", { fingerprint: null }),
    ];
    const looked = new Map<string, Typography>(["1", "2", "3", "4", "5", "6"].map((c) => [fp(c), T]));
    expect(lookedVideos(rows as never, looked).map((v) => v.id)).toEqual(["a1", "a2", "a3"]);
    const p = textPatternsOf(rows as never, looked);
    expect([p.looked, find(p, "weight")?.of]).toEqual([3, 3]);
    expect(textPatternsOf(rows as never, new Map())).toEqual({ looked: 0, withText: 0, roles: [], patterns: [], notes: [TEXT_NOTES.noneLooked] });
    // Looked at all of them: exactly the measured patterns' videos, each with the date the measured patterns give
    // it. (All but the one with no fingerprint, which no look can have been kept for.)
    expect(measuredVideos(rows as never).map((v) => v.id)).toEqual(["a1", "a2", "a3", "a7", "a9"]);
    expect(lookedVideos(rows as never, everything).map((v) => [v.id, v.publishedAt])).toEqual(measuredVideos(rows as never).filter((v) => v.id !== "a9").map((v) => [v.id, v.publishedAt]));
  });

  it("a file listed under two posts takes its date the way the measured patterns do: from the post that was read where the counted one has none", () => {
    // The post stored first was not read and has no date; the same file was read under a later post, which has one.
    const rows = [row("b1", { analysisStatus: "pending", publishedAt: null }), row("b2", { fingerprint: fp("1"), publishedAt: "2026-10-05T00:00:00.000Z" }), row("b3"), row("b4")];
    const got = lookedVideos(rows as never, everything);
    expect(got.map((v) => [v.id, v.publishedAt])).toEqual(measuredVideos(rows as never).map((v) => [v.id, v.publishedAt]));
    expect(got.find((v) => v.id === "b1")?.publishedAt).toBe("2026-10-05T00:00:00.000Z");
  });

  it("looked at and then all taken out of the profile is said as that, and only when that is what happened", () => {
    const rows = [row("c1"), row("c2"), row("c3")].map((r) => ({ ...r, excludedAt: "2026-12-01T00:00:00.000Z" }));
    expect(textPatternsOf(rows as never, everything)).toEqual({ looked: 0, withText: 0, roles: [], patterns: [], notes: [TEXT_NOTES.allTakenOut] });
    // A reference that was looked at is not the brand's own video and changes nothing.
    expect(textPatternsOf([row("c4", { origin: "reference" })] as never, everything).notes).toEqual([TEXT_NOTES.noneLooked]);
    // The second review's case: rows here that were never read, whose files were looked at for the same customer
    // under another brand. Nothing was taken out of anything, and it is not said that something was.
    for (const analysisStatus of ["pending", "failed", "unavailable"]) expect(textPatternsOf([row("c5", { analysisStatus }), row("c6", { analysisStatus })] as never, everything).notes, analysisStatus).toEqual([TEXT_NOTES.noneLooked]);
    // An unread row the customer took out: it was never read, so nothing that was read and looked at was taken out.
    expect(textPatternsOf([row("c7", { analysisStatus: "pending", excludedAt: "2026-12-01T00:00:00.000Z" })] as never, everything).notes).toEqual([TEXT_NOTES.noneLooked]);
    // A file that was read and looked at under one post and taken out under another post of it: taken out.
    expect(textPatternsOf([row("c8"), row("c9", { fingerprint: fp("8"), analysisStatus: "pending", excludedAt: "2026-12-01T00:00:00.000Z" })] as never, new Map([[fp("8"), T]])).notes).toEqual([TEXT_NOTES.allTakenOut]);
    // Videos that count and were not looked at, beside one that was looked at and taken out: something was taken out.
    expect(textPatternsOf([row("c1"), row("c2", { excludedAt: "2026-12-01T00:00:00.000Z" })] as never, new Map([[fp("2"), T]])).notes).toEqual([TEXT_NOTES.allTakenOut]);
    expect(TEXT_NOTES.noneLooked).toBe("None of the brand's own videos that count here has been looked at, so nothing is known about the text on screen in them.");
  });
});

describe("what a pattern never is", () => {
  it("it never says how text moves, never claims to change a cut, and says where the counts come from", () => {
    const p = textPatternsFrom(captions(["bold", "bold", "bold"]));
    expect(TEXT_PROPERTIES.map((x) => x.key)).not.toContain("animation");
    expect(JSON.stringify(p)).not.toMatch(/animation|recommend|should|—|–/i);
    for (const x of p.patterns) { expect(x.status).toBe("observed"); expect(Object.keys(x)).not.toContain("preference"); }
    expect(p.notes.at(-1)).toBe(TEXT_NOTES.basis);
    expect(TEXT_NOTES.basis).toContain("Nothing here says how text moves or when it appears, and nothing here changes a cut.");
    // What a customer can answer is made from these patterns (./seenFindings.ts): the note no longer says no preference is suggested.
    expect(TEXT_NOTES.basis).not.toMatch(/suggests? a preference/);
  });

  it("the same videos in any order give the same patterns, and nothing on a row that is not in the shape a look keeps is counted or makes it throw", () => {
    const videos = [
      ...captions(["bold", "regular", "bold", "light", "bold", "bold", "heavy"], (i) => ({ color: i % 2 ? "#ffffff" : "#f0f0f0", position: i % 3 ? "bottom" : "top" })),
      video(7, seen(el({ role: "headline", frames: [0] }), el({ frames: [1], weight: "thin" }), el({ frames: [2], weight: "bold" }))),
    ];
    const want = textPatternsFrom(videos);
    let seed = 7;
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    for (let n = 0; n < 25; n++) {
      const shuffled = videos.map((v) => ({ v, k: rnd() })).sort((a, b) => a.k - b.k).map((x) => x.v);
      const got = textPatternsFrom(shuffled);
      // The ids listed follow the order the videos came in; everything counted is the same.
      const flat = (t: typeof want) => t.patterns.map((x) => ({ ...x, agreeing: [...x.agreeing].sort(), differing: [...x.differing].sort() }));
      expect(flat(got)).toEqual(flat(want));
      expect(got.notes).toEqual(want.notes);
    }
    const good = seen(el()).elements[0];
    // The first review's case: a weight that is a number. And other things that are not what a look keeps.
    const odd = [null, undefined, {}, { elements: "none" }, { elements: [null, 5, "x", {}, { role: "caption" }, { role: "nonsense", font: {}, seen: { frames: 1 } }] },
      { elements: [{ ...good, weight: 5 }] }, { elements: [{ ...good, color: "white" }] }, { elements: [{ ...good, seen: { firstSec: 0, lastSec: 1, frames: 0 } }] }, { elements: [{ ...good, extra: "TEST words" }] }] as unknown as Typography[];
    expect(() => textPatternsFrom(odd.map((t, i) => video(i, t)))).not.toThrow();
    expect(textPatternsFrom(odd.map((t, i) => video(i, t)))).toMatchObject({ looked: odd.length, withText: 0, patterns: [] });
    expect(() => textPatternsFrom([null, undefined, 5, "x"] as never)).not.toThrow();
    // Things a look could not have kept, though each element is in the shape: a count of frames that is not the
    // frames named (it would make the treatment lead), more elements than a look keeps, and a name that is not
    // one of the editor's fonts as the editor writes it.
    const lead = textPatternsFrom([0, 1, 2].map((n) => video(n, { ...seen(el()), elements: [{ ...good, weight: "thin", seen: { ...good.seen, frames: 1_000_000_000 } }, good] } as Typography)));
    expect(find(lead, "weight")).toMatchObject({ value: "bold", seen: 3, of: 3 });
    const many = textPatternsFrom([0, 1, 2].map((n) => video(n, { ...seen(el()), elements: Array.from({ length: 13 }, () => good) } as Typography)));
    expect([many.withText, many.patterns]).toEqual([0, []]);
    const named = textPatternsFrom([0, 1, 2].map((n) => video(n, { ...seen(el()), elements: [{ ...good, font: { ...good.font, name: n === 0 ? "Anton" : "TEST Sale now on" } }] } as Typography)));
    expect([find(named, "font.name"), JSON.stringify(named).includes("Sale"), find(named, "weight")?.of]).toEqual([undefined, false, 3]);
  });

  it("over many made-up brands: the counts add up, a usual value is exactly three in five or more, and every sentence carries its own counts in plain words", () => {
    let seed = 99;
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)];
    let checked = 0;
    for (let b = 0; b < 150; b++) {
      const n = 1 + Math.floor(rnd() * 14);
      const videos = Array.from({ length: n }, (_, i) => video(i, seen(...Array.from({ length: Math.floor(rnd() * 3) }, () => el({
        role: pick(TEXT_ROLES), frames: [Math.floor(rnd() * 5)], weight: pick(["bold", "bold", "bold", "regular", "cannot_tell"]), size: pick(["large", "medium"]), color: pick(["#ffffff", "#fefefe", "#000000", "cannot_tell"]),
        confidence: pick(["high", "high", "medium", "low"]), background: pick(["none", "box"]), backgroundColor: pick(["#111111", "#eeeeee"]), align: pick(["center", "left"]), highlight: pick(["color", "weight", "none"]),
      }))), rnd() < 0.2 ? null : undefined));
      const p = textPatternsFrom(videos);
      expect(p.looked).toBe(n);
      for (const r of p.roles) { expect(r.seen).toBeLessThanOrEqual(r.of); expect(r.of).toBe(n); expect(r.videos).toHaveLength(r.seen); }
      for (const x of p.patterns) {
        checked++;
        const colour = /Color$|^color$/.test(x.property);
        expect(x.of).toBeGreaterThanOrEqual(PATTERN_RULE.minVideos);
        expect(x.agreeing.length + x.differing.length).toBe(x.of);
        expect(x.seen).toBe(x.agreeing.length);
        expect(x.counts.reduce((t, c) => t + c.videos, 0)).toBe(x.of);
        expect(x.usual).toBe(x.seen / x.of >= PATTERN_RULE.usualShare);
        expect(x.value === null).toBe(!x.usual);
        expect(new Set([...x.agreeing, ...x.differing]).size).toBe(x.of);
        // What is not a colour: N is the number of videos with the most common single value, exactly.
        const single = x.counts.filter((c) => c.value !== MORE_THAN_ONE);
        if (!colour) expect(x.seen).toBe(single.length ? Math.max(...single.map((c) => c.videos)) : 0);
        expect(x.says).toContain(x.usual ? `in ${x.seen} of ${x.of} videos` : `across ${x.of} videos`);
        expect(x.says).not.toMatch(/\bcenter\b|\bcolor\b|_|—|–/);
        if (x.recent) { expect(x.recent.seen).toBeLessThanOrEqual(x.recent.of); expect(x.recent.of).toBeLessThanOrEqual(x.of); }
        if (!x.usual) expect(x.confidence).toBe("low");
      }
    }
    expect(checked).toBeGreaterThan(200);
  });
});
