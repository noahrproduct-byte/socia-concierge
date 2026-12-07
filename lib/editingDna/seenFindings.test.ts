// What a look at a brand's own videos saw, grouped into findings a customer can answer (./seenFindings.ts,
// workstream B item B3). Pure. Every observation and pattern here is made up ("TEST"): no model was called.
// Each test is one claim of the module's header.

import { describe, expect, it } from "vitest";
import { SEEN_LEAVES, styleSpec } from "@/lib/editingKnowledge/style";
import { typographyFrom, type Typography } from "@/lib/videoObservations/typography";
import { colorFrom, compositionFrom, techniquesFrom, GRAPHICS } from "@/lib/videoObservations/visual";
import { ALIGNS, FONT_CATEGORIES, FONT_WIDTHS, GROUPINGS, HIGHLIGHTS, LETTER_CASES, LINE_SPACINGS, OUTLINES, POSITIONS, SHADOWS, SIZES, TEXT_BACKGROUNDS, TEXT_ROLES, WEIGHTS } from "@/lib/videoObservations/vocab";
import { ANGLES, BACKGROUNDS, CONTRASTS, EFFECTS, FRAMINGS, GRADES, LAYOUTS, LIGHTS, PEOPLE, PLACES, STRENGTHS, SUBJECTS, TEMPERATURES } from "@/lib/videoObservations/visual";
import type { PatternConfidence } from "./patterns";
import { PATTERN_CONFIDENCE } from "./patterns";
import { SEEN_CONFIDENCE, SEEN_NAMES, SEEN_WHY, wholeConfidence, SEEN_PATH, SEEN_SAYS_MAX, isSeenPath, seenFindingsFrom, seenKindWords, seenSays, type SeenFinding } from "./seenFindings";
import { MORE_THAN_ONE, TEXT_NOTES, TEXT_PROPERTIES, textPatternsFrom, type LookedVideo, type TextPattern, type TextPatterns } from "./textPatterns";
import { COLOR_PROPERTIES, COMPOSITION_PROPERTIES, SEEN, TECHNIQUES_PROPERTIES, VISUAL_NOTES, visualPatternsFrom, type LookedVisual, type VisualPattern, type VisualPatterns } from "./visualPatterns";

// --- patterns made by hand, for the rules on their own ---------------------------------------------------------------

type Over = { usual?: boolean; seen?: number; of?: number; confidence?: PatternConfidence };
const ids = (n: number, from = 0) => Array.from({ length: n }, (_, i) => `v${from + i}`);
const tp = (role: string, property: string, value: string | null, o: Over = {}): TextPattern => {
  const of = o.of ?? 5, seen = o.seen ?? (value == null ? 2 : 4), usual = o.usual ?? value != null;
  return {
    role: role as TextPattern["role"], property, what: `TEST ${role} ${property}`, status: "observed", usual, value: usual ? value : null, seen, of, confidence: o.confidence ?? "medium",
    counts: [], agreeing: ids(seen), differing: ids(of - seen, seen), recent: null, says: `TEST ${role} ${property} in ${seen} of ${of} videos.`,
  };
};
const vp = (kind: VisualPattern["kind"], property: string, value: string | null, o: Over = {}): VisualPattern => {
  const of = o.of ?? 5, seen = o.seen ?? (value == null ? 2 : 4), usual = o.usual ?? value != null;
  return {
    kind, property, what: `TEST ${kind} ${property}`, status: "observed", usual, value: usual ? value : null, seen, of, confidence: o.confidence ?? "medium",
    counts: [], agreeing: ids(seen), differing: ids(of - seen, seen), recent: null, says: `TEST ${kind} ${property} in ${seen} of ${of} videos.`,
  };
};
const text = (patterns: TextPattern[], notes: string[] = [TEXT_NOTES.basis], looked = 5): TextPatterns => ({ looked, withText: looked, roles: [], patterns, notes });
const visual = (patterns: VisualPattern[], notes: string[] = [VISUAL_NOTES.basis], looked = 5): VisualPatterns => ({ looked, kinds: [], patterns, notes });
const NONE_T = text([], [TEXT_NOTES.noneLooked], 0);
const NONE_V = visual([], [VISUAL_NOTES.noneLooked], 0);
const at = (f: { findings: SeenFinding[] }, of: string) => f.findings.find((x) => x.of === of);

/** One value of each property's own vocabulary: every value a look can say. */
const TEXT_VOCAB: Record<string, readonly string[]> = {
  "font.category": FONT_CATEGORIES, "font.width": FONT_WIDTHS, "font.name": ["Playfair Display", "Montserrat"], weight: WEIGHTS, size: SIZES, letterCase: LETTER_CASES,
  color: ["#ffffff", "#0a0b0c"], align: ALIGNS, position: POSITIONS, lineSpacing: LINE_SPACINGS, shadow: SHADOWS, outline: OUTLINES, outlineColor: ["#000000", "#ff00aa"],
  background: TEXT_BACKGROUNDS, backgroundColor: ["#123456"], highlight: HIGHLIGHTS, highlightColor: ["#ffd400"], grouping: GROUPINGS,
};
const VISUAL_VOCAB: Record<string, readonly string[]> = {
  framing: FRAMINGS, subject: SUBJECTS, angle: ANGLES, subjectPlace: PLACES, people: PEOPLE, layout: LAYOUTS, background: BACKGROUNDS, effect: EFFECTS,
  temperature: TEMPERATURES, saturation: STRENGTHS, contrast: CONTRASTS, brightness: LIGHTS, grade: GRADES, "palette.main": ["#ffffff", "#c0ffee"],
  ...Object.fromEntries(GRAPHICS.map((g) => [`graphics.${g}`, [SEEN]])),
};
/** A parent value under which a colour that belongs to something is kept. */
const PARENT: Record<string, [string, string]> = { outlineColor: ["outline", "thick"], backgroundColor: ["background", "box"], highlightColor: ["highlight", "color"] };

// --- the same, counted by the product's own rule ------------------------------------------------------------------------

const TFRAMES = [{ atSec: 0.2 }, { atSec: 2 }, { atSec: 4 }, { atSec: 6 }, { atSec: 8 }];
const el = (over: Record<string, unknown> = {}) => ({
  role: "caption", frames: [1, 2], font: { category: "sans", width: "normal", name: null }, weight: "bold", size: "large", letterCase: "upper", color: "#ffffff",
  align: "center", position: "lower_middle", lineSpacing: "tight", shadow: "none", outline: "thick", outlineColor: "#000000", background: "none", backgroundColor: "cannot_tell",
  highlight: "none", highlightColor: "cannot_tell", grouping: "two_or_three_words", animation: "cannot_tell", confidence: "high", ...over,
});
const typo = (...elements: Record<string, unknown>[]): Typography => typographyFrom({ hasText: elements.length > 0, elements }, TFRAMES);
const tvideo = (n: number, t: Typography): LookedVideo => ({ id: `t${String(n).padStart(2, "0")}`, publishedAt: `2026-11-${String(n + 1).padStart(2, "0")}T12:00:00.000Z`, typography: t });
const VFRAMES = Array.from({ length: 6 }, (_, i) => ({ atSec: 0.2 + i * 2 }));
const tech = (n: number, f: Record<string, unknown> = {}) => techniquesFrom({ frames: Array.from({ length: n }, (_, i) => ({ frame: i, layout: "full_frame", graphics: [], background: "as_filmed", effect: "none", confidence: "high", ...f })) }, VFRAMES);
const vvideo = (n: number, seen: Omit<LookedVisual, "id" | "publishedAt">): LookedVisual => ({ id: `p${String(n).padStart(2, "0")}`, publishedAt: `2026-11-${String(n + 1).padStart(2, "0")}T12:00:00.000Z`, ...seen });

describe("one finding for each of the nine places, with its parts", () => {
  it("the nine are the schema's own places, named once each", () => {
    expect(Object.keys(SEEN_PATH).sort()).toEqual(Object.keys(SEEN_NAMES).sort());
    expect(Object.values(SEEN_PATH).sort()).toEqual(Object.keys(SEEN_LEAVES).sort());
    for (const path of Object.keys(SEEN_LEAVES)) expect(isSeenPath(path), path).toBe(true);
    for (const path of ["captions.style", "typography.headline", "composition.subject", "color.grade", "seen", "captions", "toString", "__proto__"]) expect(isSeenPath(path), path).toBe(false);
    expect(TEXT_ROLES.map((r) => seenKindWords(r))).toEqual(["Captions", "Headlines", "Supporting text", "Labels", "Calls to action", "End cards"]);
    expect(["composition", "techniques", "color"].map((k) => seenKindWords(k as never))).toEqual(["Composition", "Editing techniques", "Colour"]);
  });

  it("every counted pattern of a kind is a part, exactly as counted; no part's count stands in for another's", () => {
    const ps = [tp("caption", "weight", "bold", { seen: 5, of: 6, confidence: "high" }), tp("caption", "size", null, { seen: 2, of: 4 }), tp("headline", "weight", "heavy", { seen: 3, of: 3, confidence: "low" })];
    const f = seenFindingsFrom(text(ps), NONE_V);
    const cap = at(f, "caption")!;
    expect(cap.parts.map((p) => [p.property, p.usual, p.value, p.seen, p.of, p.confidence, p.says, p.kept])).toEqual([
      ["weight", true, "bold", 5, 6, "high", ps[0].says, true], ["size", false, null, 2, 4, "medium", ps[1].says, false],
    ]);
    expect(cap.parts[0]).toMatchObject({ label: "the weight", words: "bold", agreeing: ps[0].agreeing, differing: ps[0].differing, recent: null });
    expect(cap.parts[1].words).toBeNull();
    expect(cap).toMatchObject({ path: "captions.seen", of: "caption", what: SEEN_NAMES.caption, status: "observed", usual: true, value: { captions: { seen: { weight: "bold" } } } });
    expect(at(f, "headline")).toMatchObject({ path: "typography.headlineSeen", value: { typography: { headlineSeen: { weight: "heavy" } } }, count: 3, confidence: "low" });
    expect(Object.keys(cap).sort()).toEqual(["confidence", "count", "from", "of", "parts", "path", "rule", "says", "status", "together", "usual", "value", "what"]);
    expect(cap.from).toBe("look");
  });

  it("no finding for a kind with no counted pattern", () => {
    const f = seenFindingsFrom(text([tp("caption", "weight", "bold")]), visual([vp("composition", "framing", "wide")]));
    expect(f.findings.map((x) => x.of)).toEqual(["caption", "composition"]);
    expect(seenFindingsFrom(NONE_T, NONE_V)).toEqual({ looked: { text: 0, visual: 0 }, findings: [], notes: [TEXT_NOTES.noneLooked, VISUAL_NOTES.noneLooked] });
    // A pattern of a property no place holds (none exists today) is not a part: only the listed properties are read.
    const odd = seenFindingsFrom(text([tp("caption", "animation", "pop")]), NONE_V);
    expect(odd.findings).toEqual([]);
  });

  it("a finding with parts and none kept: usual false, value null, count 0, low, and its line says nothing here can be kept", () => {
    const f = at(seenFindingsFrom(text([tp("label", "weight", null, { seen: 2, of: 5, confidence: "high" }), tp("label", "size", null)]), NONE_V), "label")!;
    expect(f).toMatchObject({ usual: false, value: null, count: 0, confidence: "low" });
    expect(f.parts.every((p) => !p.kept)).toBe(true);
    expect(f.says).toBe(`${SEEN_NAMES.label}: nothing here can be kept as a usual look across the videos counted.`);
  });

  it("notes: each module's in its own words, one said by both said once, in order", () => {
    const f = seenFindingsFrom(text([], ["TEST shared", "TEST text", TEXT_NOTES.basis]), visual([], ["TEST visual", "TEST shared", VISUAL_NOTES.basis]));
    expect(f.notes).toEqual(["TEST shared", "TEST text", TEXT_NOTES.basis, "TEST visual", VISUAL_NOTES.basis]);
    expect(f.looked).toEqual({ text: 5, visual: 5 });
  });
});

describe("what is kept in the value an answer would save", () => {
  it("a part is kept only with a usual value", () => {
    const f = at(seenFindingsFrom(text([tp("caption", "weight", "bold"), tp("caption", "size", "large", { usual: false })]), NONE_V), "caption")!;
    expect(f.parts.map((p) => [p.property, p.kept])).toEqual([["weight", true], ["size", false]]);
    expect(f.value).toEqual({ captions: { seen: { weight: "bold" } } });
    // A value with no usual flag (counting never hands one back, and it is still not kept), for text and for the picture.
    const t = at(seenFindingsFrom(text([tp("caption", "weight", "bold"), { ...tp("caption", "size", "large"), usual: false }]), NONE_V), "caption")!;
    expect([t.parts.map((p) => p.kept), t.value]).toEqual([[true, false], { captions: { seen: { weight: "bold" } } }]);
    const v = at(seenFindingsFrom(NONE_T, visual([vp("composition", "framing", "wide"), { ...vp("composition", "angle", "low"), usual: false }])), "composition")!;
    expect([v.parts.map((p) => p.kept), v.value]).toEqual([[true, false], { composition: { seen: { framing: "wide" } } }]);
    // A usual flag with no value is not a usual value either.
    const g = at(seenFindingsFrom(text([{ ...tp("caption", "weight", "bold"), value: null }, tp("caption", "size", "large")]), NONE_V), "caption")!;
    expect(g.parts.map((p) => [p.property, p.kept, p.words])).toEqual([["weight", false, null], ["size", true, "large"]]);
  });

  it("\"more than one treatment\" is never kept: counted by the rule, a part most videos hold two treatments of has no usual value, and the rest is kept", () => {
    // Four of five videos show bold and regular captions level for the most frames: "more than one" for the weight.
    const videos = [0, 1, 2, 3, 4].map((n) => tvideo(n, n < 4 ? typo(el({ weight: "bold", frames: [1, 2] }), el({ weight: "regular", frames: [3, 4] })) : typo(el({ frames: [1, 2] }))));
    const t = textPatternsFrom(videos);
    const w = t.patterns.find((p) => p.role === "caption" && p.property === "weight")!;
    expect([w.usual, w.value]).toEqual([false, null]);
    expect(w.counts.map((c) => c.value)).toContain(MORE_THAN_ONE);
    const f = at(seenFindingsFrom(t, NONE_V), "caption")!;
    expect(f.parts.find((p) => p.property === "weight")!.kept).toBe(false);
    expect(f.usual).toBe(true);
    expect(JSON.stringify(f.value)).not.toContain(MORE_THAN_ONE);
    expect((f.value!.captions!.seen as Record<string, unknown>).size).toBe("large");
    // Made by hand as if it were usual: the schema refuses it, and then the finding has no value at all (header: "a
    // value the schema would refuse is no value").
    const h = at(seenFindingsFrom(text([tp("caption", "weight", MORE_THAN_ONE), tp("caption", "size", "large")]), NONE_V), "caption")!;
    expect([h.usual, h.value, h.count, h.parts.some((p) => p.kept)]).toEqual([false, null, 0, false]);
  });

  it("a colour that belongs to something is kept only with that thing's usual value in the right set, by hand", () => {
    for (const [colour, [parent, yes]] of Object.entries(PARENT)) {
      const kept = at(seenFindingsFrom(text([tp("caption", parent, yes), tp("caption", colour, "#00ff00")]), NONE_V), "caption")!;
      expect([colour, kept.parts.map((p) => p.kept)]).toEqual([colour, [true, true]]);
      // Its parent says there is nothing to have a colour.
      for (const no of { outline: ["none"], background: ["none"], highlight: ["none", "weight", "size"] }[parent]!) {
        const f = at(seenFindingsFrom(text([tp("caption", parent, no), tp("caption", colour, "#00ff00")]), NONE_V), "caption")!;
        expect([colour, no, f.parts.map((p) => [p.property, p.kept])]).toEqual([colour, no, [[parent, true], [colour, false]]]);
        expect(JSON.stringify(f.value), `${colour} ${no}`).not.toContain("#00ff00");
      }
      // Its parent has no usual value, or no pattern at all.
      for (const ps of [[tp("caption", parent, null), tp("caption", colour, "#00ff00")], [tp("caption", colour, "#00ff00")]]) {
        const f = at(seenFindingsFrom(text(ps), NONE_V), "caption")!;
        expect([colour, f.parts.find((p) => p.property === colour)!.kept, f.value]).toEqual([colour, false, null]);
      }
    }
  });

  it("counted by the rule: the usual outline is \"none\" over six videos and three others share an outline colour; the colour is not kept", () => {
    const videos = Array.from({ length: 9 }, (_, n) => tvideo(n, typo(el(n < 6 ? { outline: "none", outlineColor: "#ff0000" } : { outline: "thin", outlineColor: "#00ff00" }))));
    const t = textPatternsFrom(videos);
    const outline = t.patterns.find((p) => p.role === "caption" && p.property === "outline")!;
    const colour = t.patterns.find((p) => p.role === "caption" && p.property === "outlineColor")!;
    expect([outline.usual, outline.value, outline.seen, outline.of]).toEqual([true, "none", 6, 9]);
    expect([colour.usual, colour.value, colour.seen, colour.of]).toEqual([true, "#00ff00", 3, 3]);
    const f = at(seenFindingsFrom(t, NONE_V), "caption")!;
    expect(f.parts.find((p) => p.property === "outline")!.kept).toBe(true);
    expect(f.parts.find((p) => p.property === "outlineColor")).toMatchObject({ usual: true, value: "#00ff00", kept: false });
    const v = f.value!.captions!.seen as Record<string, unknown>;
    expect([v.outline, "outlineColor" in v]).toEqual(["none", false]);
    expect(f.says).not.toMatch(/00FF00|outline's colour/i);
    // The same with the usual outline thin: the colour goes with it.
    const thin = Array.from({ length: 5 }, (_, n) => tvideo(n, typo(el({ outline: "thin", outlineColor: "#00ff00" }))));
    expect((at(seenFindingsFrom(textPatternsFrom(thin), NONE_V), "caption")!.value!.captions!.seen as Record<string, unknown>).outlineColor).toBe("#00ff00");
  });

  it("a graphic is kept only where it was seen in three in five of the videos counted; one not seen is never kept", () => {
    const run = (seenIn: number, of = 5) => {
      const videos = Array.from({ length: of }, (_, n) => vvideo(n, { techniques: tech(4, { graphics: n < seenIn ? ["logo_or_watermark"] : [] }) }));
      return at(seenFindingsFrom(NONE_T, visualPatternsFrom(videos)), "techniques")!;
    };
    expect(run(3).parts.find((p) => p.property === "graphics.logo_or_watermark")).toMatchObject({ usual: true, value: SEEN, words: "seen", kept: true, seen: 3, of: 5 });
    expect((run(3).value!.composition!.treatmentSeen as Record<string, unknown>).graphics).toEqual(["logo_or_watermark"]);
    for (const n of [0, 1, 2]) {
      const f = run(n);
      expect([n, f.parts.find((p) => p.property === "graphics.logo_or_watermark")!.kept]).toEqual([n, false]);
      expect(f.value!.composition!.treatmentSeen as Record<string, unknown>, String(n)).not.toHaveProperty("graphics");
    }
    // Every other graphic was not seen in any video: each is a part, none kept, and none is listed.
    const f = run(5);
    for (const g of GRAPHICS.filter((x) => x !== "logo_or_watermark")) expect(f.parts.find((p) => p.property === `graphics.${g}`), g).toMatchObject({ kept: false, usual: false });
    // By hand, a graphic whose "usual value" were "not seen" is still not kept.
    const h = at(seenFindingsFrom(NONE_T, visual([vp("techniques", "layout", "full_frame"), vp("techniques", "graphics.progress_bar", "not_seen")])), "techniques")!;
    expect(h.parts.map((p) => [p.property, p.kept])).toEqual([["layout", true], ["graphics.progress_bar", false]]);
    expect(h.value).toEqual({ composition: { treatmentSeen: { layout: "full_frame" } } });
  });

  it("count and together are the whole's own M and N (the videos that tell every kept part, and those that agree on all of them), and the confidence word is the whole's", () => {
    const f = at(seenFindingsFrom(text([
      tp("caption", "weight", "bold", { seen: 5, of: 6, confidence: "high" }),
      tp("caption", "size", "large", { seen: 4, of: 5, confidence: "medium" }),
      // Not kept: it says nothing about the whole.
      tp("caption", "align", null, { seen: 1, of: 3, confidence: "low" }),
      tp("caption", "outline", "none", { seen: 7, of: 8, confidence: "high" }),
      tp("caption", "outlineColor", "#000000", { seen: 3, of: 3, confidence: "low" }),
    ]), NONE_V), "caption")!;
    // Outline (v0 to v7 tell it), weight (v0 to v5), size (v0 to v4): five videos tell all three, four agree on all three.
    expect([f.count, f.together, f.confidence, f.rule]).toEqual([5, 4, "medium", SEEN_CONFIDENCE.medium]);
    // The parts' own confidence words do not decide it: two parts each "high" over videos that overlap in seven give a whole over seven.
    const g = at(seenFindingsFrom(text([tp("caption", "weight", "bold", { seen: 8, of: 9, confidence: "high" }), tp("caption", "size", "large", { seen: 6, of: 7, confidence: "high" })]), NONE_V), "caption")!;
    expect([g.count, g.together, g.confidence]).toEqual([7, 6, "medium"]);
    const h = at(seenFindingsFrom(text([tp("caption", "weight", "bold", { seen: 8, of: 8, confidence: "low" }), tp("caption", "size", "large", { seen: 9, of: 12, confidence: "low" })]), NONE_V), "caption")!;
    expect([h.count, h.together, h.confidence]).toEqual([8, 8, "high"]);
    expect(wholeConfidence(0, 0)).toBe("low");
  });

  it("the schema has the last word: a value it refuses is no value, and nothing is kept", () => {
    const f = at(seenFindingsFrom(text([tp("caption", "weight", "ultra"), tp("caption", "size", "large")]), NONE_V), "caption")!;
    expect([f.usual, f.value, f.count, f.confidence, f.parts.map((p) => p.kept)]).toEqual([false, null, 0, "low", [false, false]]);
    expect(f.says).toBe(`${SEEN_NAMES.caption}: nothing here can be kept as a usual look across the videos counted.`);
    const g = at(seenFindingsFrom(NONE_T, visual([vp("color", "palette.main", "not a colour")])), "color")!;
    expect([g.usual, g.value]).toEqual([false, null]);
  });
});

describe("every value it can build parses under the style schema", () => {
  it("each text property, every value of its vocabulary, at each of the six text places", () => {
    for (const role of TEXT_ROLES) {
      for (const prop of TEXT_PROPERTIES.filter((p) => !p.roles || p.roles.includes(role))) {
        for (const value of TEXT_VOCAB[prop.key]) {
          const parent = PARENT[prop.key];
          const ps = [...(parent ? [tp(role, parent[0], parent[1])] : []), tp(role, prop.key, value)];
          const f = seenFindingsFrom(text(ps), NONE_V).findings[0];
          expect([role, prop.key, value, f.usual, f.parts.every((p) => p.kept)]).toEqual([role, prop.key, value, true, true]);
          expect(styleSpec.safeParse(f.value).success, `${role} ${prop.key} ${value}`).toBe(true);
          expect(f.path).toBe(SEEN_PATH[role]);
        }
      }
    }
  });

  it("each picture property, every value of its vocabulary; every part at once; hex colours of either case", () => {
    for (const [kind, props] of [["composition", COMPOSITION_PROPERTIES], ["techniques", TECHNIQUES_PROPERTIES], ["color", COLOR_PROPERTIES]] as const) {
      for (const prop of props) {
        for (const value of VISUAL_VOCAB[prop.key]) {
          const f = seenFindingsFrom(NONE_T, visual([vp(kind, prop.key, value)])).findings[0];
          expect([kind, prop.key, value, f.usual]).toEqual([kind, prop.key, value, true]);
          expect(styleSpec.safeParse(f.value).success, `${kind} ${prop.key} ${value}`).toBe(true);
        }
      }
      // Every part kept at once: all six graphics, the main colour. (The frame is of food, not a person: a person beside "no one" is a pair that is left out.)
      const all = seenFindingsFrom(NONE_T, visual(props.map((p) => vp(kind, p.key, p.key === "subject" ? "food_or_drink" : VISUAL_VOCAB[p.key][0])))).findings[0];
      expect([kind, all.parts.length, all.parts.every((p) => p.kept), styleSpec.safeParse(all.value).success]).toEqual([kind, props.length, true, true]);
    }
    const t = seenFindingsFrom(text(TEXT_PROPERTIES.map((p) => tp("caption", p.key, p.key === "outline" ? "thin" : p.key === "background" ? "pill" : p.key === "highlight" ? "background" : TEXT_VOCAB[p.key][0]))), NONE_V).findings[0];
    expect([t.parts.length, t.parts.filter((p) => p.kept).length, styleSpec.safeParse(t.value).success]).toEqual([18, 18, true]);
    // An upper case colour from a hand-made pattern is kept, lower case, as the schema keeps colours.
    const c = seenFindingsFrom(text([tp("caption", "color", "#ABCDEF")]), NONE_V).findings[0];
    expect(c.value).toEqual({ captions: { seen: { color: "#abcdef" } } });
  });
});

describe("the one line", () => {
  const LONG = "Playfair Display Extra Condensed Italic Sx"; // a long name, inside the schema's 60
  const all18 = () => text(TEXT_PROPERTIES.map((p) => tp("caption", p.key, p.key === "font.name" ? LONG : p.key === "outline" ? "thick" : p.key === "background" ? "per_line" : p.key === "highlight" ? "background" : p.key === "grouping" ? "two_or_three_words" : p.key === "position" ? "upper_middle" : TEXT_VOCAB[p.key].at(-1)!, { seen: 123, of: 150 })));

  it("never longer than SEEN_SAYS_MAX, with all eighteen caption parts kept and long values; the parts left out of the line are counted right and still in the value", () => {
    const f = seenFindingsFrom(all18(), NONE_V).findings[0];
    expect(f.parts.filter((p) => p.kept)).toHaveLength(18);
    expect(f.says.length).toBeLessThanOrEqual(SEEN_SAYS_MAX);
    // The line ends with how many videos agree on every kept part, after the parts (and the count of those left out of the line).
    const TAIL = ` ${f.together} of the ${f.count} videos that tell all of these agree on all of them.`;
    expect(f.says.endsWith(TAIL)).toBe(true);
    const body = f.says.slice(0, -TAIL.length);
    const m = body.match(/; and (\d+) more, counted the same way\.$/);
    expect(m).not.toBeNull();
    const shown = body.slice(`${SEEN_NAMES.caption}: `.length).replace(/; and \d+ more, counted the same way\.$/, "").split("; ");
    expect(shown.length + Number(m![1])).toBe(18);
    // As many whole parts as fit: one more would not.
    const lines = f.parts.map((p) => `${p.label} ${p.value === SEEN ? "was" : "is"} ${p.words} (${p.seen} of ${p.of} videos)`);
    expect(shown).toEqual(lines.slice(0, shown.length));
    const more = `${SEEN_NAMES.caption}: ${lines.slice(0, shown.length + 1).join("; ")}; and ${18 - shown.length - 1} more, counted the same way.${TAIL}`;
    expect(more.length).toBeGreaterThan(SEEN_SAYS_MAX);
    expect(Object.keys(f.value!.captions!.seen as object).length).toBe(16); // the typeface holds three of the eighteen in one key
    // With the note an answer adds after it, the evidence fits in 500 characters.
    for (const word of ["confirmed", "rejected"]) expect(`${f.says} That was the count when this was ${word}.`.length).toBeLessThanOrEqual(500);
  });

  it("parts that fit are all said, with no \"more\"; a graphic \"was seen\"", () => {
    const f = seenFindingsFrom(text([tp("caption", "weight", "bold", { seen: 5, of: 6 }), tp("caption", "align", "center", { seen: 3, of: 5 })]), NONE_V).findings[0];
    expect(f.says).toBe(`${SEEN_NAMES.caption}: the weight is bold (5 of 6 videos); the alignment is centre (3 of 5 videos). 3 of the 5 videos that tell all of these agree on all of them.`);
    expect([f.together, f.count]).toEqual([3, 5]);
    const g = seenFindingsFrom(NONE_T, visual([vp("techniques", "graphics.progress_bar", SEEN, { seen: 3, of: 4 })])).findings[0];
    expect(g.says).toBe(`${SEEN_NAMES.techniques}: a progress bar was seen (3 of 4 videos).`);
    // A single part longer than the cap on its own is still said whole: n never goes below 1.
    const huge = seenSays("TEST ".repeat(100), [{ ...f.parts[0] }]);
    expect(huge).toBe(`${"TEST ".repeat(100)}: the weight is bold (5 of 6 videos).`);
  });

  it("no dash standing in for a pause, no underscore or code name in any line, name or part a finding can carry", () => {
    const all = [
      ...seenFindingsFrom(all18(), NONE_V).findings,
      ...seenFindingsFrom(NONE_T, visual([...COMPOSITION_PROPERTIES, ...TECHNIQUES_PROPERTIES, ...COLOR_PROPERTIES].map((p) => vp(p.key in { framing: 1, subject: 1, angle: 1, subjectPlace: 1, people: 1 } ? "composition" : COLOR_PROPERTIES.includes(p as never) ? "color" : "techniques", p.key, VISUAL_VOCAB[p.key].at(-1)!)))).findings,
    ];
    for (const f of all) {
      expect(f.says, f.says).not.toMatch(/—|–|_|undefined|null/);
      for (const p of f.parts) expect([p.label, p.words].join(" "), p.property).not.toMatch(/—|–|_/);
    }
    for (const n of Object.values(SEEN_NAMES)) expect(n).not.toMatch(/—|–/);
  });
});

// --- what the reviews found ------------------------------------------------------------------------------------------

describe("what a finding says is no more than was seen", () => {
  const caps = (videos: Record<string, unknown>[]) => at(seenFindingsFrom(textPatternsFrom(videos.map((over, i) => tvideo(i, typo(el(over))))), NONE_V), "caption")!;

  it("a colour counted as a group of near colours is said as close to it, in the part's words, the finding's line and its count, never as that colour in every video", () => {
    const f = caps([{ color: "#ffffff" }, { color: "#ffffff" }, { color: "#f4f4f4" }, { color: "#f6f6f6" }, { color: "#000000" }]);
    const colour = f.parts.find((p) => p.property === "color")!;
    expect(colour).toMatchObject({ kept: true, close: true, value: "#ffffff", words: "close to #FFFFFF", seen: 4, of: 5 });
    expect(colour.says).toContain("is close to #FFFFFF in 4 of 5 videos");
    expect(f.says).toContain("the colour is close to #FFFFFF (4 of 5 videos)");
    expect(f.says).not.toContain("the colour is #FFFFFF");
    // The value an answer keeps is the group's most common colour.
    expect((f.value as { captions: { seen: { color: string } } }).captions.seen.color).toBe("#ffffff");
    // The same colour in every agreeing video is said as that colour.
    const exact = caps([{ color: "#ffffff" }, { color: "#ffffff" }, { color: "#ffffff" }, { color: "#ffffff" }, { color: "#000000" }]);
    expect(exact.parts.find((p) => p.property === "color")).toMatchObject({ close: false, words: "#FFFFFF", seen: 4 });
    expect(exact.says).toContain("the colour is #FFFFFF (4 of 5 videos)");
    // A part that is not a colour is never "close".
    for (const p of f.parts.filter((x) => !/olor$/i.test(x.property))) expect(p.close, p.property).toBe(false);
  });

  it("the picture's main colour is said the same way", () => {
    const col = (hex: string) => ({ color: { version: 1, palette: [hex], temperature: "warm", saturation: "vivid", contrast: "medium", brightness: "bright", grade: "warm_film", consistent: "yes", confidence: "high", frames: 4, notes: [] } });
    const f = at(seenFindingsFrom(NONE_T, visualPatternsFrom(["#c8742a", "#c8742a", "#d0803a", "#cc7a30", "#203040"].map((hex, i) => vvideo(i, col(hex))))), "color")!;
    const main = f.parts.find((p) => p.property === "palette.main")!;
    expect(main).toMatchObject({ kept: true, close: true, seen: 4, of: 5 });
    expect(main.words).toMatch(/^close to #/);
    expect(f.says).toMatch(/the main colour is close to #[0-9A-F]{6} \(4 of 5 videos\)/);
  });

  it("a usual colour held back by its owner does not make the line say nothing was seen: it says nothing can be kept", () => {
    const f = at(seenFindingsFrom(text([tp("label", "backgroundColor", "#111111", { seen: 4, of: 4 }), tp("label", "background", null)]), NONE_V), "label")!;
    expect(f).toMatchObject({ usual: false, value: null, count: 0, together: 0, confidence: "low" });
    expect(f.says).toBe(`${SEEN_NAMES.label}: nothing here can be kept as a usual look across the videos counted.`);
    expect(f.parts.find((p) => p.property === "backgroundColor")!.why).toBe(SEEN_WHY.noOwner("a background"));
  });

  it("the consistency sentences never say measured, and each is true of the whole it is said of", () => {
    for (const s of Object.values(SEEN_CONFIDENCE)) expect(s).not.toMatch(/measur/i);
    // The measured patterns' sentences do say it; they are not the ones a finding from a look carries.
    for (const s of Object.values(PATTERN_CONFIDENCE)) expect(s).toMatch(/^Measured/);
    expect(SEEN_CONFIDENCE.low).toBe("Fewer than 5 of the brand's own videos tell every part in the answer.");
    // By the product's own counting: four videos alike is low (fewer than five tell it all), five is medium, eight is high.
    for (const [n, word] of [[4, "low"], [5, "medium"], [7, "medium"], [8, "high"]] as const) {
      const f = caps(Array.from({ length: n }, () => ({})));
      expect([n, f.confidence, f.rule, f.count, f.together]).toEqual([n, word, SEEN_CONFIDENCE[word], n, n]);
    }
  });
});

describe("the answer as a whole is counted by the rule every pattern has", () => {
  const caps = (videos: Record<string, unknown>[]) => at(seenFindingsFrom(textPatternsFrom(videos.map((over, i) => tvideo(i, typo(el(over))))), NONE_V), "caption")!;
  const frames = (over: Record<string, unknown>) => ({ composition: compositionFrom({ frames: [0, 1, 2, 3].map((frame) => ({ frame, framing: "medium", subject: "food_or_drink", angle: "eye_level", subjectPlace: "center", people: "none", confidence: "high", ...over })) }, VFRAMES) });
  const comp = (videos: Record<string, unknown>[]) => at(seenFindingsFrom(NONE_T, visualPatternsFrom(videos.map((over, i) => vvideo(i, frames(over))))), "composition")!;
  const col = (over: Record<string, unknown>) => ({ color: colorFrom({ palette: ["#808080"], temperature: "neutral", saturation: "natural", contrast: "medium", brightness: "medium", grade: "none_apparent", consistent: "yes", confidence: "high", ...over }, VFRAMES) });
  const colour = (videos: Record<string, unknown>[]) => at(seenFindingsFrom(NONE_T, visualPatternsFrom(videos.map((over, i) => vvideo(i, col(over))))), "color")!;
  const kept = (f: SeenFinding) => f.parts.filter((p) => p.kept).map((p) => p.property).sort();
  const both = (lists: string[][]) => lists.reduce((a, b) => a.filter((id) => b.includes(id)));
  /** The whole's M and N, worked out here from the kept parts' own videos. */
  const whole = (f: SeenFinding) => { const k = f.parts.filter((p) => p.kept); return { told: both(k.map((p) => [...p.agreeing, ...p.differing])).length, agree: both(k.map((p) => p.agreeing)).length }; };
  /** What must hold of every finding that can be answered. */
  const holds = (f: SeenFinding, what: unknown) => {
    const w = whole(f);
    expect([what, f.count, f.together]).toEqual([what, w.told, w.agree]);
    expect([what, w.told >= 3, w.agree / w.told >= 0.6]).toEqual([what, true, true]);
    expect([what, f.confidence, f.rule]).toEqual([what, wholeConfidence(w.told, w.agree), SEEN_CONFIDENCE[wholeConfidence(w.told, w.agree)]]);
    // A part with a usual value that is not kept says why; a kept one and one with no usual value say nothing.
    for (const p of f.parts) expect([what, p.property, p.why !== null]).toEqual([what, p.property, p.usual && p.value != null && !p.kept]);
    expect(styleSpec.safeParse(f.value).success).toBe(true);
  };

  it("parts each in eight of ten videos, but not the same eight: the whole is what six of ten have, and it is not called consistent", () => {
    // Weight is bold in all but v0 and v1; size large in all but v2 and v3; upper case in all but v4 and v5; centred in all but v6 and v7.
    const f = caps(Array.from({ length: 10 }, (_, i) => ({ ...(i < 2 ? { weight: "light" } : {}), ...(i === 2 || i === 3 ? { size: "small" } : {}), ...(i === 4 || i === 5 ? { letterCase: "lower" } : {}), ...(i === 6 || i === 7 ? { align: "left" } : {}) })));
    for (const k of ["weight", "size", "letterCase", "align"]) expect(f.parts.find((p) => p.property === k)).toMatchObject({ usual: true, seen: 8, of: 10, confidence: "high" });
    holds(f, "staggered");
    // Each of the four is "high" by itself; all four together are had by two videos in ten. Two of them are kept, and the whole says its own count.
    expect(["weight", "size", "letterCase", "align"].filter((k) => f.parts.find((p) => p.property === k)!.kept)).toEqual(["weight", "size"]);
    expect([f.together, f.count, f.confidence]).toEqual([6, 10, "medium"]);
    expect(f.says).toMatch(/ 6 of the 10 videos that tell all of these agree on all of them\.$/);
    for (const k of ["letterCase", "align"]) expect(f.parts.find((p) => p.property === k)!.why).toBe(SEEN_WHY.notTogether);
  });

  it("two parts each usual over different videos are never both kept", () => {
    // Three videos of a person to camera where the people could not be told; three of something else with no one in them.
    const person = { subject: "person_to_camera", people: "cannot_tell" };
    const f = comp([person, person, person, { subject: "food_or_drink" }, { subject: "food_or_drink" }, { subject: "cannot_tell" }]);
    const part = (k: string) => f.parts.find((p) => p.property === k)!;
    expect(part("subject")).toMatchObject({ usual: true, value: "person_to_camera", seen: 3, of: 5 });
    expect(part("people")).toMatchObject({ usual: true, value: "none", seen: 3, of: 3 });
    expect(part("subject").kept && part("people").kept).toBe(false);
    holds(f, "person and no one");
    // Every pair the reviews built from parts usual over different videos.
    const pairs: [Record<string, unknown>, Record<string, unknown>, string, string][] = [
      [{ grade: "black_and_white", saturation: "cannot_tell" }, { grade: "cannot_tell", saturation: "vivid" }, "grade", "saturation"],
      [{ grade: "black_and_white", temperature: "cannot_tell" }, { grade: "cannot_tell", temperature: "warm" }, "grade", "temperature"],
      [{ grade: "high_contrast", contrast: "cannot_tell" }, { grade: "cannot_tell", contrast: "low" }, "grade", "contrast"],
      [{ grade: "warm_film", temperature: "cannot_tell" }, { grade: "cannot_tell", temperature: "cool" }, "grade", "temperature"],
      [{ grade: "pastel", saturation: "cannot_tell" }, { grade: "cannot_tell", saturation: "vivid" }, "grade", "saturation"],
      [{ grade: "black_and_white", palette: [] }, { grade: "cannot_tell", palette: ["#ff0000"] }, "grade", "palette.main"],
    ];
    for (const [a, b, ka, kb] of pairs) {
      const g = colour([a, a, a, b, b, b]);
      const [pa, pb] = [g.parts.find((p) => p.property === ka)!, g.parts.find((p) => p.property === kb)!];
      expect([ka, kb, pa.usual, pb.usual, pa.kept && pb.kept]).toEqual([ka, kb, true, true, false]);
      holds(g, `${ka} ${kb}`);
    }
  });

  it("a part told in few videos does not turn a look counted over many into one counted over few", () => {
    // Eight sans captions, three of them with a name the model was sure of: the name is left out, and the whole stays over eight.
    const named = { font: { category: "sans", width: "normal", name: "Playfair Display" } };
    const f = caps([named, named, named, {}, {}, {}, {}, {}]);
    expect(f.parts.find((p) => p.property === "font.name")).toMatchObject({ usual: true, seen: 3, of: 3, kept: false, why: SEEN_WHY.notTogether });
    expect([f.count, f.together, f.confidence]).toEqual([8, 8, "high"]);
    holds(f, "sparse name");
    // Where every video tells the name, it is kept beside its kind.
    const all = caps([named, named, named, named, named]);
    expect((all.value as { captions: { seen: { font: Record<string, string> } } }).captions.seen.font).toEqual({ category: "sans", width: "normal", name: "Playfair Display" });
    holds(all, "name in all");
    // A name on serif captions beside a usual "sans serif" over other videos is never kept with it.
    const serif = { font: { category: "serif", width: "normal", name: "Playfair Display" } };
    const mixed = caps([serif, serif, serif, {}, {}, {}, {}, {}]);
    expect(mixed.parts.find((p) => p.property === "font.category")).toMatchObject({ value: "sans", kept: true });
    expect(mixed.parts.find((p) => p.property === "font.name")).toMatchObject({ usual: true, kept: false });
    expect(mixed.says).not.toContain("Playfair");
    holds(mixed, "serif name beside sans");
    // With fewer than five videos in all there is no "five or more" to protect: three of four named is kept, over those three.
    const few = caps([named, named, named, {}]);
    expect(few.parts.find((p) => p.property === "font.name")!.kept).toBe(true);
    expect([few.count, few.together, few.confidence]).toEqual([3, 3, "low"]);
    holds(few, "few videos");
  });

  it("the colours that belong to something are taken after every other part, however many videos agree on them", () => {
    // Outline thick in v0 to v3; its colour black in v0, v1, v2 (not v3); position lower middle in v2 and v3, told in v1, v2, v3.
    const f = at(seenFindingsFrom(text([
      { ...tp("caption", "outline", "thick", { seen: 4, of: 4 }), agreeing: ["v0", "v1", "v2", "v3"], differing: [] },
      { ...tp("caption", "outlineColor", "#000000", { seen: 3, of: 4 }), agreeing: ["v0", "v1", "v2"], differing: ["v3"] },
      { ...tp("caption", "position", "lower_middle", { seen: 2, of: 3 }), agreeing: ["v2", "v3"], differing: ["v1"] },
    ]), NONE_V), "caption")!;
    // Outline first, then position (a part that belongs to nothing, though fewer agree on it than on the colour): three videos tell both, two agree on both.
    expect(kept(f)).toEqual(["outline", "position"]);
    expect([f.count, f.together]).toEqual([3, 2]);
    // Then the colour: with it only v2 would agree of the three, so it is left out. (Taken before the position, the colour would have been kept and the position left out.)
    expect(f.parts.find((p) => p.property === "outlineColor")).toMatchObject({ usual: true, kept: false, why: SEEN_WHY.notTogether });
  });

  it("for any looks at all: the whole stands by the rule, the numbers given are its own, and every part left out says why", () => {
    // 300 made-up brands: each video tells or does not tell each part, with values drawn from a few.
    let seed = 7;
    const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
    const pick = <T,>(xs: readonly T[]) => xs[rnd(xs.length)];
    let answered = 0;
    for (let b = 0; b < 300; b++) {
      const n = 3 + rnd(9);
      const pics = Array.from({ length: n }, () => ({
        grade: pick(["black_and_white", "warm_film", "cannot_tell", "cannot_tell"]), saturation: pick(["vivid", "muted", "cannot_tell"]), temperature: pick(["warm", "warm", "cool", "cannot_tell"]),
        contrast: pick(["low", "high", "high", "cannot_tell"]), brightness: pick(["bright", "bright", "dark"]), palette: pick([["#ff0000"], ["#fa0505"], ["#101010"], []]),
      }));
      const texts = Array.from({ length: n }, () => ({
        weight: pick(["bold", "bold", "bold", "light", "cannot_tell"]), size: pick(["large", "large", "small", "cannot_tell"]), letterCase: pick(["upper", "upper", "upper", "lower"]),
        color: pick(["#ffffff", "#fafafa", "#ffffff", "#000000"]), outline: pick(["thick", "thick", "none", "cannot_tell"]), outlineColor: pick(["#000000", "#000000", "#101010", "cannot_tell"]),
        font: { category: pick(["sans", "sans", "serif", "cannot_tell"]), width: "normal", name: pick(["Playfair Display", null, null]) }, confidence: "high",
      }));
      for (const f of [at(seenFindingsFrom(NONE_T, visualPatternsFrom(pics.map((over, i) => vvideo(i, col(over))))), "color"), at(seenFindingsFrom(textPatternsFrom(texts.map((over, i) => tvideo(i, typo(el(over))))), NONE_V), "caption")]) {
        if (!f) continue;
        if (!f.usual) { expect([b, f.count, f.together, f.confidence, f.value]).toEqual([b, 0, 0, "low", null]); continue; }
        answered++;
        holds(f, b);
        expect(f.says.length).toBeLessThanOrEqual(SEEN_SAYS_MAX);
      }
    }
    expect(answered).toBeGreaterThan(200);
  });

  it("the same videos in another order give the same finding", () => {
    const videos = [{ weight: "light" }, {}, { size: "small" }, {}, { letterCase: "lower" }, {}, {}, { align: "left" }, {}, {}];
    const sorted = (f: SeenFinding) => JSON.stringify({ kept: kept(f), count: f.count, together: f.together, confidence: f.confidence, value: f.value });
    const a = at(seenFindingsFrom(textPatternsFrom(videos.map((over, i) => tvideo(i, typo(el(over))))), NONE_V), "caption")!;
    const b = at(seenFindingsFrom(textPatternsFrom(videos.map((over, i) => tvideo(i, typo(el(over)))).reverse()), NONE_V), "caption")!;
    expect(sorted(b)).toBe(sorted(a));
  });
});
