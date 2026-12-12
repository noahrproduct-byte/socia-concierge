// What a look saw, for the brand as a whole and for each of its own kinds of video (./seenKindFindings.ts; slice
// "kinds", plan property test 4). Pure. Every row and observation is made up ("TEST"); no model was called.

import { describe, expect, it } from "vitest";
import { kindKey } from "@/lib/editingKnowledge/kindScope";
import { typographyFrom, type Typography } from "@/lib/videoObservations/typography";
import { colorFrom, compositionFrom, techniquesFrom } from "@/lib/videoObservations/visual";
import { COLOR_NEAR } from "./countRule";
import { kindsOf } from "./kinds";
import { KIND_NOTES, patternsByKind } from "./kindPatterns";
import { measuredVideos } from "./patterns";
import { seenFindingsFrom } from "./seenFindings";
import { SEEN_KIND_NOTES, disagree, seenByKind } from "./seenKindFindings";
import { TEXT_NOTES, lookedVideos, textPatternsFrom, textPatternsOf } from "./textPatterns";
import { OWN_ORIGINS, type DnaVideo } from "./types";
import { VISUAL_NOTES, lookedVisualVideos, visualPatternsFrom, visualPatternsOf, type VisualSeenByFile } from "./visualPatterns";

const fp = (n: number) => n.toString(16).padStart(2, "0").repeat(32);
let next = 0;
const row = (over: Partial<DnaVideo> = {}): DnaVideo => {
  const n = ++next;
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, origin: "connected", fingerprint: fp(n % 250), excludedAt: null, createdAt: `2026-11-01T00:${String(Math.floor(n / 60) % 60).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}.000Z`,
    analysisStatus: "completed", measurements: { durationSec: 10 }, publishedAt: `2026-11-${String((n % 27) + 1).padStart(2, "0")}T12:00:00.000Z`, format: null, formatBasis: "unknown", ...over,
  } as DnaVideo;
};
const FRAMES = [{ atSec: 0.2 }, { atSec: 2 }, { atSec: 4 }, { atSec: 6 }];
const typo = (o: { weight?: string; position?: string; color?: string; confidence?: string } = {}): Typography => typographyFrom({ hasText: true, elements: [{
  role: "caption", frames: [1, 2], font: { category: "sans", width: "normal", name: null }, weight: o.weight ?? "bold", size: "large", letterCase: "upper", color: o.color ?? "#ffffff", align: "center",
  position: o.position ?? "lower_middle", lineSpacing: "tight", shadow: "none", outline: "none", outlineColor: "cannot_tell", background: "none", backgroundColor: "cannot_tell", highlight: "none",
  highlightColor: "cannot_tell", grouping: "one_word", animation: "cannot_tell", confidence: o.confidence ?? "high",
}] }, FRAMES);
const comp = (framing: string) => compositionFrom({ frames: [0, 1, 2, 3].map((frame) => ({ frame, framing, subject: "food_or_drink", angle: "top_down", subjectPlace: "center", people: "none", confidence: "high" })) }, FRAMES);
const tech = (layout: string) => techniquesFrom({ frames: [0, 1, 2, 3].map((frame) => ({ frame, layout, graphics: [], background: "as_filmed", effect: "none", confidence: "high" })) }, FRAMES);
const col = (temperature: string, main = "#ffffff") => colorFrom({ palette: [main], temperature, saturation: "natural", contrast: "medium", brightness: "bright", grade: "none_apparent", consistent: "yes", confidence: "high" }, FRAMES);
const noVisual = (): VisualSeenByFile => ({ composition: new Map(), techniques: new Map(), color: new Map() });

/** A small seeded generator, so a failure names its brand and can be run again. */
function rng(seed: number) {
  let a = seed >>> 0;
  const nextR = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { next: nextR, pick: <T,>(xs: readonly T[]): T => xs[Math.floor(nextR() * xs.length)], chance: (p: number) => nextR() < p };
}

/** One made-up brand: posts (some of one file), kinds on the customer's word, on SOCIA's, on nobody's, references, and looks. */
function brand(seed: number) {
  const r = rng(seed);
  const NAMES = ["TEST Recipes", "test  recipes", "TEST Vlogs", "TEST Café", "TEST Café", "TEST Tours", null] as const;
  const rows: DnaVideo[] = [];
  const files = 4 + Math.floor(r.next() * 14);
  const base = seed * 40;
  for (let f = 0; f < files; f++) {
    const posts = r.chance(0.15) ? 2 : 1;
    for (let p = 0; p < posts; p++) {
      const name = r.pick(NAMES);
      const basis = name === null ? "unknown" : r.pick(["customer", "observed", "observed", "unknown"] as const);
      rows.push(row({
        fingerprint: r.chance(0.05) ? null : fp(base + f), origin: r.chance(0.1) ? "selected_reference" : r.pick(["connected", "own_upload"] as const),
        excludedAt: r.chance(0.08) ? "2026-12-01T00:00:00.000Z" : null, analysisStatus: r.chance(0.1) ? "pending" : "completed",
        format: basis === "unknown" ? null : name, formatBasis: basis === "unknown" ? "unknown" : basis,
      }));
    }
  }
  const text = new Map<string, Typography>();
  const visual = noVisual();
  for (let f = 0; f < files; f++) {
    if (r.chance(0.8)) text.set(fp(base + f), typo({ weight: r.pick(["bold", "bold", "regular"]), position: r.pick(["lower_middle", "top", "lower_middle"]), color: r.pick(["#ffffff", "#f4f4f4", "#000000", "#ffffff"]), confidence: r.chance(0.1) ? "low" : "high" }));
    if (r.chance(0.7)) (visual.composition as Map<string, unknown>).set(fp(base + f), comp(r.pick(["close_up", "close_up", "wide"])));
    if (r.chance(0.5)) (visual.techniques as Map<string, unknown>).set(fp(base + f), tech(r.pick(["full_frame", "collage"])));
    if (r.chance(0.6)) (visual.color as Map<string, unknown>).set(fp(base + f), col(r.pick(["warm", "cool", "warm"]), r.pick(["#ffffff", "#101010"])));
  }
  return { rows, text, visual, shuffled: rows.map((x) => ({ x, k: r.next() })).sort((a, b) => a.k - b.k).map((y) => y.x) };
}

/** What a kind says, without the order the counting happened to list videos in. */
const shape = (k: ReturnType<typeof seenByKind>["kinds"][number]) => ({
  ...k, findings: k.findings.map((f) => ({ ...f, parts: f.parts.map((p) => ({ ...p, agreeing: [...p.agreeing].sort(), differing: [...p.differing].sort() })) })),
});

describe("seenByKind over many made-up brands", () => {
  const BRANDS = 200;

  it(`for ${BRANDS} brands: the brand's own findings are exactly today's; each kind is the same counting over its own videos; no kind is made up; any row order`, () => {
    let kinds = 0, withFindings = 0, differing = 0, tooFew = 0;
    for (let seed = 1; seed <= BRANDS; seed++) {
      const { rows, text, visual, shuffled } = brand(seed);
      const got = seenByKind(rows, text, visual);
      // `all` is exactly what the brand's findings are without kinds.
      expect(got.all, `brand ${seed}`).toEqual(seenFindingsFrom(textPatternsOf(rows, text), visualPatternsOf(rows, visual)));
      // A kind exists only where one of the brand's own rows names it on somebody's word.
      const named = new Set(rows.filter((x) => OWN_ORIGINS.includes(x.origin) && x.format && x.formatBasis !== "unknown").map((x) => kindKey(x.format!)));
      for (const k of got.kinds) expect(named.has(k.key), `brand ${seed}: ${k.key}`).toBe(true);
      // The same kinds as the measured patterns by kind, under the same names.
      expect(got.kinds.map((k) => [k.key, k.kind]), `brand ${seed}`).toEqual(patternsByKind(rows).kinds.map((k) => [k.key, k.kind]));
      // Each kind is the counters run on its own videos, and nothing else.
      const of = kindsOf(rows).of;
      const lookedText = lookedVideos(rows, text), lookedPicture = lookedVisualVideos(rows, visual);
      let sumText = 0, sumVisual = 0;
      for (const k of got.kinds) {
        const t = lookedText.filter((v) => of.get(v.id)?.key === k.key);
        const v = lookedPicture.filter((x) => of.get(x.id)?.key === k.key);
        const want = seenFindingsFrom(t.length ? textPatternsFrom(t) : { looked: 0, withText: 0, roles: [], patterns: [], notes: [] }, v.length ? visualPatternsFrom(v) : { looked: 0, kinds: [], patterns: [], notes: [] });
        expect(k.findings.map(({ differs: _d, ...f }) => f), `brand ${seed}, ${k.key}`).toEqual(want.findings);
        expect(k.looked).toEqual({ text: t.length, visual: v.length });
        sumText += t.length; sumVisual += v.length;
        // "None of the brand's own videos ... has been looked at" is never said of a kind.
        expect(k.notes).not.toContain(TEXT_NOTES.noneLooked);
        expect(k.notes).not.toContain(VISUAL_NOTES.noneLooked);
        // Too few looked at: one sentence that the brand as a whole is what there is.
        expect(k.notes.includes(SEEN_KIND_NOTES.tooFew)).toBe(k.findings.length === 0);
        // Whose word, from the looked-at videos.
        const ids = new Set([...t, ...v].map((x) => x.id));
        expect(k.byCustomer + k.bySocia).toBe(ids.size);
        const inKind = Array.from(of.values()).filter((x) => x.key === k.key);
        const all = ids.size === inKind.length;
        expect(k.notes.includes(KIND_NOTES.suggested)).toBe(all && ids.size > 0 && k.byCustomer === 0);
        expect(k.notes.includes(SEEN_KIND_NOTES.suggested)).toBe(!all && ids.size > 0 && k.byCustomer === 0);
        // A count of "the videos of this kind" is never of only some of them.
        for (const note of k.notes) if (/ of the \d+ videos of this kind/.test(note)) expect(note.includes("that were looked at") || all, note).toBe(true);
        expect(k.whose).toBe(inKind.every((x) => x.customer) ? null : inKind.some((x) => x.customer) ? KIND_NOTES.mixed(inKind.filter((x) => x.customer).length, inKind.length) : KIND_NOTES.suggested);
        // Differs: only where both have a usual value and they disagree; and wherever that is so.
        for (const f of k.findings) {
          const whole = got.all.findings.find((w) => w.path === f.path);
          for (const p of f.parts) {
            const w = whole?.parts.find((x) => x.property === p.property);
            const both = p.usual && p.value != null && Boolean(w?.usual && w.value != null);
            expect(f.differs.includes(p.property), `brand ${seed} ${k.key} ${f.path} ${p.property}`).toBe(both && disagree(p.value!, w!.value!));
          }
          differing += f.differs.length ? 1 : 0;
        }
        kinds += 1; withFindings += k.findings.length ? 1 : 0; tooFew += k.findings.length ? 0 : 1;
      }
      // Each video is in at most one kind: the kinds' videos add up to no more than the brand's.
      expect(sumText).toBeLessThanOrEqual(got.all.looked.text);
      expect(sumVisual).toBeLessThanOrEqual(got.all.looked.visual);
      // Any row order gives the same answer.
      const again = seenByKind(shuffled, text, visual);
      expect(again.kinds.map(shape), `brand ${seed}`).toEqual(got.kinds.map(shape));
    }
    // The made-up brands reach the cases the claims are about.
    expect([kinds > 150, withFindings > 30, differing > 5, tooFew > 30], JSON.stringify({ kinds, withFindings, differing, tooFew })).toEqual([true, true, true, true]);
  });
});

describe("seenByKind, by hand", () => {
  it("a kind whose videos were looked at only for the picture: the text counter is not run for it, and nothing says none of the brand's videos was looked at", () => {
    const rows = [1, 2, 3, 4].map((n) => row({ fingerprint: fp(200 + n), format: "TEST Recipes", formatBasis: "customer" }));
    const visual = noVisual();
    for (const n of [1, 2, 3, 4]) (visual.composition as Map<string, unknown>).set(fp(200 + n), comp("close_up"));
    const got = seenByKind(rows, new Map(), visual);
    expect(got.kinds).toHaveLength(1);
    const k = got.kinds[0];
    expect([k.kind, k.key, k.looked, k.byCustomer, k.bySocia]).toEqual(["TEST Recipes", "test recipes", { text: 0, visual: 4 }, 4, 0]);
    expect(k.findings.map((f) => f.path)).toEqual(["composition.seen"]);
    expect(k.notes.some((n) => /None of the brand's own videos/.test(n))).toBe(false);
    // The brand's own note about the text is the brand's; it is not repeated for the kind.
    expect(got.all.notes).toContain(TEXT_NOTES.noneLooked);
  });

  it("too few of a kind's videos looked at: no finding, and the one sentence; SOCIA's grouping says it is a suggestion", () => {
    const rows = [...[1, 2, 3, 4].map((n) => row({ fingerprint: fp(210 + n), format: "TEST Recipes", formatBasis: "customer" })), ...[5, 6].map((n) => row({ fingerprint: fp(210 + n), format: "TEST Vlogs", formatBasis: "observed" }))];
    const text = new Map(rows.map((x) => [x.fingerprint!, typo()] as const));
    const got = seenByKind(rows, text, noVisual());
    const vlogs = got.kinds.find((k) => k.key === "test vlogs")!;
    expect(vlogs.findings).toEqual([]);
    expect(vlogs.notes[0]).toBe(KIND_NOTES.suggested);
    expect(vlogs.notes).toContain(SEEN_KIND_NOTES.tooFew);
    const recipes = got.kinds.find((k) => k.key === "test recipes")!;
    expect(recipes.findings.map((f) => f.path)).toEqual(["captions.seen"]);
    expect(recipes.notes).not.toContain(SEEN_KIND_NOTES.tooFew);
    // A kind's notes never repeat what the brand's notes already say (what the counts rest on is said once).
    for (const k of got.kinds) for (const n of k.notes) expect(got.all.notes).not.toContain(n);
  });

  it("differs: a word that is not the same, or a colour farther than the counting's nearness on a channel; never a colour within it", () => {
    expect([disagree("bold", "bold"), disagree("bold", "regular"), disagree("#ffffff", "#FFFFFF")]).toEqual([false, true, false]);
    const step = (n: number) => `#${(255 - n).toString(16).padStart(2, "0")}ffff`;
    expect([disagree("#ffffff", step(COLOR_NEAR)), disagree("#ffffff", step(COLOR_NEAR + 1))]).toEqual([false, true]);
    // Five white-caption videos, five black and three grey: the brand has no usual colour, so nothing differs on it.
    const mk = (n: number, name: string, color: string, weight: string) => ({ r: row({ fingerprint: fp(220 + n), format: name, formatBasis: "customer" }), t: typo({ color, weight }) });
    const set = [...[1, 2, 3, 4, 5].map((n) => mk(n, "TEST A", "#ffffff", "bold")), ...[6, 7, 8, 9, 10].map((n) => mk(n, "TEST B", "#000000", "bold")), ...[11, 12, 13].map((n) => mk(n, "TEST C", "#808080", "regular"))];
    const got = seenByKind(set.map((x) => x.r), new Map(set.map((x) => [x.r.fingerprint!, x.t] as const)), noVisual());
    const cap = (key: string) => got.kinds.find((k) => k.key === key)!.findings.find((f) => f.path === "captions.seen")!;
    expect(got.all.findings.find((f) => f.path === "captions.seen")!.parts.find((p) => p.property === "color")!.usual).toBe(false);
    expect(cap("test a").differs).not.toContain("color");
    // The brand's weight is bold (10 of 13); TEST C's is regular: that is said to differ.
    expect(cap("test c").differs).toContain("weight");
    expect(cap("test a").differs).not.toContain("weight");
  });

  it("a file under two posts is one video in one kind, the customer's word first; a reference's kind is not the brand's", () => {
    const shared = fp(240);
    const rows = [
      row({ fingerprint: shared, format: "TEST Vlogs", formatBasis: "observed" }), row({ fingerprint: shared, format: "TEST Recipes", formatBasis: "customer" }),
      row({ fingerprint: fp(241), format: "TEST Recipes", formatBasis: "customer" }), row({ fingerprint: fp(242), format: "TEST Recipes", formatBasis: "customer" }),
      row({ fingerprint: fp(243), format: "TEST Tours", formatBasis: "customer", origin: "selected_reference" }),
    ];
    const text = new Map([240, 241, 242, 243].map((n) => [fp(n), typo()] as const));
    const got = seenByKind(rows, text, noVisual());
    expect(got.kinds.map((k) => [k.key, k.looked.text])).toEqual([["test recipes", 3]]);
    expect(measuredVideos(rows)).toHaveLength(3);
  });

  it("no kinds: nothing by kind, and `all` alone", () => {
    const rows = [1, 2, 3].map((n) => row({ fingerprint: fp(230 + n) }));
    const text = new Map(rows.map((x) => [x.fingerprint!, typo()] as const));
    expect(seenByKind(rows, text, noVisual())).toEqual({ all: seenFindingsFrom(textPatternsOf(rows, text), visualPatternsOf(rows, noVisual())), kinds: [] });
  });
});
