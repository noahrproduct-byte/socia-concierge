// What the text on screen in a brand's videos has in common (lib/editingDna/textPatterns.ts, part 14e). Pure. Every
// observation here is made up ("TEST"): no model was called, and no real answer from one has been seen yet.

import { describe, expect, it } from "vitest";
import { PATTERN_RULE } from "./patterns";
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
const find = (p: ReturnType<typeof textPatternsFrom>, property: string, role = "caption") => p.patterns.find((x) => x.property === property && x.role === role);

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
    // Every property of the same captions that could be told has its own count.
    expect(find(p, "position")?.says).toBe("Captions: the position is lower middle in 5 of 5 videos.");
    expect(find(p, "grouping")?.says).toBe("Captions: how many words are on screen together is two or three words in 5 of 5 videos.");
  });

  it("fewer videos than the rule asks for state no pattern, for a kind of text and for one property of it", () => {
    expect(PATTERN_RULE.minVideos).toBe(3);
    const two = textPatternsFrom(captions(["bold", "bold"]));
    expect([two.patterns, two.roles.map((r) => [r.role, r.seen, r.of])]).toEqual([[], [["caption", 2, 2]]]);
    expect(two.notes).toEqual([TEXT_NOTES.roleTooFew("caption", 2), TEXT_NOTES.basis]);
    // Captions in four videos, their weight told in two.
    const p = textPatternsFrom(captions(["bold", "cannot_tell", "bold", "cannot_tell"]));
    expect(find(p, "weight")).toBeUndefined();
    expect(p.notes).toContain(TEXT_NOTES.tooFew("caption", "the weight", 2));
    expect(find(p, "size")?.of).toBe(4);
  });

  it("when the videos do not agree there is no usual value, and the counts are given as they are", () => {
    const p = textPatternsFrom(captions(["bold", "bold", "regular", "regular", "light", "heavy"]));
    expect(find(p, "weight")).toMatchObject({ usual: false, value: null, seen: 2, of: 6, confidence: "low", agreeing: ["v00", "v01"], differing: ["v02", "v03", "v04", "v05"] });
    expect(find(p, "weight")?.says).toBe("Captions: the weight has no usual value across 6 videos: bold in 2, regular in 2, heavy in 1, light in 1.");
    // Half and half is not a usual value either, whichever came first.
    for (const order of [["bold", "regular"], ["regular", "bold"]]) {
      const half = textPatternsFrom(captions([order[0], order[1], order[0], order[1]]));
      expect([find(half, "weight")?.usual, find(half, "weight")?.value, find(half, "weight")?.seen]).toEqual([false, null, 2]);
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
    // The oldest is the odd one out: the newest third (two of six) both agree.
    const p = textPatternsFrom(captions(["regular", "bold", "bold", "bold", "bold", "bold"]));
    expect(find(p, "weight")).toMatchObject({ seen: 5, of: 6, differing: ["v00"], recent: { seen: 2, of: 2 } });
    // The newest is the odd one out.
    const q = textPatternsFrom(captions(["bold", "bold", "bold", "bold", "bold", "regular"]));
    expect(find(q, "weight")).toMatchObject({ seen: 5, of: 6, differing: ["v05"], recent: { seen: 1, of: 2 } });
    // Fewer than three with a date: nothing is said about the newest.
    const undated = textPatternsFrom(["bold", "bold", "bold"].map((weight, i) => video(i, seen(el({ weight })), i === 0 ? "2026-11-01T00:00:00.000Z" : null)));
    expect(find(undated, "weight")?.recent).toBeNull();
  });
});

describe("what counts as a video's value", () => {
  it("\"cannot tell\" is not a value, and a reading the model marked as unsure is not counted for any property", () => {
    const p = textPatternsFrom([
      ...captions(["bold", "bold", "bold"]),
      video(3, seen(el({ weight: "cannot_tell" }))),
      video(4, seen(el({ weight: "thin", confidence: "low" }))),
    ]);
    expect(find(p, "weight")).toMatchObject({ seen: 3, of: 3, agreeing: ["v00", "v01", "v02"], differing: [] });
    // The kind of text is still counted as seen in all five.
    expect(p.roles[0]).toMatchObject({ seen: 5, of: 5 });
    expect(p.notes).toContain(TEXT_NOTES.unsure(1));
    expect(JSON.stringify(p.patterns)).not.toContain("thin");
  });

  it("a video with two treatments of one kind of text is counted by the one seen in more frames; level and different is \"more than one\", which agrees with nothing", () => {
    const p = textPatternsFrom([
      ...captions(["bold", "bold", "bold"]),
      video(3, seen(el({ weight: "bold", frames: [0, 1, 2] }), el({ weight: "light", frames: [3] }))),
      video(4, seen(el({ weight: "bold", frames: [0, 1] }), el({ weight: "light", frames: [2, 3] }))),
      video(5, seen(el({ weight: "bold", frames: [0, 1] }), el({ weight: "bold", frames: [2, 3], size: "small" }))),
      // The treatment seen in more frames counts wherever it comes in the answer.
      video(6, seen(el({ weight: "light", frames: [3] }), el({ weight: "bold", frames: [0, 1, 2] }))),
      video(7, seen(el({ weight: "bold", frames: [3] }), el({ weight: "light", frames: [0, 1, 2] }))),
    ]);
    expect(find(p, "weight")).toMatchObject({ value: "bold", seen: 6, of: 8, differing: ["v04", "v07"], counts: [{ value: "bold", videos: 6 }, { value: "light", videos: 1 }, { value: MORE_THAN_ONE, videos: 1 }] });
    expect(find(p, "size")).toMatchObject({ value: "large", seen: 7, of: 8, differing: ["v05"] });
    expect(valueWords(MORE_THAN_ONE)).toBe("more than one in a video");
    // Every video with more than one: nothing is called usual.
    const all = textPatternsFrom([0, 1, 2].map((n) => video(n, seen(el({ weight: "bold", frames: [0] }), el({ weight: "thin", frames: [1] })))));
    expect(find(all, "weight")).toMatchObject({ usual: false, value: null, seen: 0, of: 3, agreeing: [], differing: ["v00", "v01", "v02"] });
  });

  it("a colour agrees with the usual one when it is near it; the colour of a thing that is not there is not counted", () => {
    const near = TEXT_RULE.colorNear;
    expect(near).toBe(32);
    const p = textPatternsFrom(captions(["bold", "bold", "bold", "bold", "bold"], (i) => ({ color: ["#ffffff", "#FAFAFA", "#e0e0e0", "#dfdfdf", "#ff0000"][i] })));
    // #e0e0e0 is 31 from white on each channel and agrees; #dfdfdf is 32 from #ffffff but the usual colour is the one with the most near it.
    const c = find(p, "color")!;
    expect([c.usual, c.seen, c.of, c.differing]).toEqual([true, 4, 5, ["v04"]]);
    expect(c.says).toMatch(/^Captions: the colour is #[0-9A-F]{6} in 4 of 5 videos\.$/);
    // A background's colour where there is no background is not a colour of anything.
    expect(find(p, "backgroundColor")).toBeUndefined();
    expect(p.notes).toContain(TEXT_NOTES.tooFew("caption", "the background's colour", 0));
    expect(find(p, "outlineColor")).toMatchObject({ value: "#000000", seen: 5, of: 5 });
    const boxed = textPatternsFrom(captions(["bold", "bold", "bold"], () => ({ background: "box", backgroundColor: "#101010" })));
    expect(find(boxed, "backgroundColor")).toMatchObject({ value: "#101010", seen: 3, of: 3 });
    // The edge of near: 32 on a channel agrees, 33 does not.
    const edge = (last: string) => find(textPatternsFrom(captions(["bold", "bold", "bold"], (i) => ({ color: ["#808080", "#808080", last][i] }))), "color");
    expect([edge("#a08080")?.seen, edge("#a18080")?.seen, edge("#a18080")?.differing]).toEqual([3, 2, ["v02"]]);
    // Far apart: no usual colour.
    const far = textPatternsFrom(captions(["bold", "bold", "bold", "bold"], (i) => ({ color: ["#ffffff", "#000000", "#ff0000", "#00ff00"][i] })));
    expect(find(far, "color")).toMatchObject({ usual: false, value: null, seen: 1 });
  });

  it("a typeface's name is counted only where one was kept, which is only one of the editor's own fonts", () => {
    const p = textPatternsFrom(captions(["bold", "bold", "bold", "bold"], (i) => ({ font: { category: "condensed", width: "condensed", name: ["Anton", "anton", "TEST Sale now on", null][i] } })));
    expect(find(p, "font.name")).toBeUndefined();
    expect(p.notes).toContain(TEXT_NOTES.tooFew("caption", "the typeface", 2));
    expect(find(p, "font.category")).toMatchObject({ value: "condensed", seen: 4, of: 4 });
    expect(JSON.stringify(p)).not.toMatch(/Sale/);
  });

  it("how many words are on screen together is a property of captions only", () => {
    const p = textPatternsFrom([0, 1, 2].map((n) => video(n, seen(el({ role: "headline" })))));
    expect(p.patterns.some((x) => x.property === "grouping")).toBe(false);
    expect(find(p, "weight", "headline")?.says).toBe("Headlines: the weight is bold in 3 of 3 videos.");
    expect(TEXT_PROPERTIES.filter((x) => x.roles).map((x) => [x.key, x.roles])).toEqual([["grouping", ["caption"]]]);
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
  const row = (id: string, over: Record<string, unknown> = {}) => ({ id, origin: "connected" as const, fingerprint: fp(id.slice(-1)), excludedAt: null, createdAt: `2026-11-01T00:00:0${id.slice(-1)}.000Z`, analysisStatus: "completed" as const, publishedAt: "2026-11-01T00:00:00.000Z", ...over });
  const T = seen(el());

  it("the brand's own, each file once, read, not taken out, and looked at; a reference, an unread file and a file nobody looked at are not", () => {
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
  });
});

describe("what a pattern never is", () => {
  it("it never says how text moves, never suggests a preference, and says where the counts come from", () => {
    const p = textPatternsFrom(captions(["bold", "bold", "bold"]));
    expect(TEXT_PROPERTIES.map((x) => x.key)).not.toContain("animation");
    expect(JSON.stringify(p)).not.toMatch(/animation|recommend|should|—|–/i);
    for (const x of p.patterns) { expect(x.status).toBe("observed"); expect(Object.keys(x)).not.toContain("preference"); }
    expect(p.notes.at(-1)).toBe(TEXT_NOTES.basis);
    expect(TEXT_NOTES.basis).toContain("nothing here suggests a preference or changes a cut");
  });

  it("the same videos in any order give the same patterns, and nothing odd on a row makes it throw", () => {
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
    const odd = [null, undefined, {}, { elements: "none" }, { elements: [null, 5, "x", {}, { role: "caption" }, { role: "nonsense", font: {}, seen: { frames: 1 } }] }] as unknown as Typography[];
    expect(() => textPatternsFrom(odd.map((t, i) => video(i, t)))).not.toThrow();
    expect(textPatternsFrom(odd.map((t, i) => video(i, t)))).toMatchObject({ looked: 5, withText: 0, patterns: [] });
  });

  it("over many made-up brands: the counts add up, a usual value is exactly three in five or more, and every sentence carries its own counts", () => {
    let seed = 99;
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)];
    let checked = 0;
    for (let b = 0; b < 150; b++) {
      const n = 1 + Math.floor(rnd() * 14);
      const videos = Array.from({ length: n }, (_, i) => video(i, seen(...Array.from({ length: Math.floor(rnd() * 3) }, () => el({
        role: pick(TEXT_ROLES), frames: [Math.floor(rnd() * 5)], weight: pick(["bold", "bold", "bold", "regular", "cannot_tell"]), size: pick(["large", "medium"]), color: pick(["#ffffff", "#fefefe", "#000000", "cannot_tell"]),
        confidence: pick(["high", "high", "medium", "low"]), background: pick(["none", "box"]), backgroundColor: pick(["#111111", "#eeeeee"]),
      }))), rnd() < 0.2 ? null : undefined));
      const p = textPatternsFrom(videos);
      expect(p.looked).toBe(n);
      for (const r of p.roles) { expect(r.seen).toBeLessThanOrEqual(r.of); expect(r.of).toBe(n); expect(r.videos).toHaveLength(r.seen); }
      for (const x of p.patterns) {
        checked++;
        expect(x.of).toBeGreaterThanOrEqual(PATTERN_RULE.minVideos);
        expect(x.agreeing.length + x.differing.length).toBe(x.of);
        expect(x.seen).toBe(x.agreeing.length);
        expect(x.counts.reduce((t, c) => t + c.videos, 0)).toBe(x.of);
        expect(x.usual).toBe(x.seen / x.of >= PATTERN_RULE.usualShare);
        expect(x.value === null).toBe(!x.usual);
        expect(new Set([...x.agreeing, ...x.differing]).size).toBe(x.of);
        expect(x.says).toContain(x.usual ? `in ${x.seen} of ${x.of} videos.` : `across ${x.of} videos`);
        if (x.recent) { expect(x.recent.seen).toBeLessThanOrEqual(x.recent.of); expect(x.recent.of).toBeLessThanOrEqual(x.of); }
        if (!x.usual) expect(x.confidence).toBe("low");
      }
    }
    expect(checked).toBeGreaterThan(200);
  });
});
