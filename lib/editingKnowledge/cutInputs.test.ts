// A live cut's retrieval request, filled from what the server knows (cutInputs.ts filledInputs, cut.ts requestFor):
// the source table as built, nothing filled from words or the niche, the request unchanged where nothing is filled,
// and a chosen reference lending only below every preference and the person's words. No model, no database.
import { describe, expect, it } from "vitest";
import { CUT_LIMITS, cutRequest, requestFor, type CutKnowledgeArgs } from "./cut";
import { contextBlock } from "./contextBlock";
import { KIND_FORMAT, filledInputs, requestRecordOf, sourcesOf } from "./cutInputs";
import { LEND_MIN_REFERENCES } from "./patternStore";
import { PROTECTED_PARTS, retrieveEditingContext } from "./retrieve";
import { removeFromBottom } from "./removal";
import { withLeftOut } from "@/lib/creativeDecision/record";
import { cutDecisionSchema, type CutDecision } from "@/lib/creativeDecision/types";
import type { EditingContextPackage } from "./types";
import { FORMATS } from "./style";
import { P1, WS_A, WS_B, brandAPrefs, deps, ref, seen } from "./testFixtures";

const STARTED = "https://www.instagram.com/reel/TESTstart01/";
const started = (workspaceId = WS_A, over: Record<string, unknown> = {}) => ref(workspaceId, {
  platform: "instagram", contentUrl: STARTED, accountHandle: null, accountName: null, industry: "cafe",
  source: "user_selected", isSynthetic: true, availability: seen, analysisStatus: "completed", analyzedAt: "2026-11-20T00:00:00.000Z",
  characteristics: { typography: { background: { kind: "box", color: "#c1121f", opacity: 0.8 } }, captions: { seen: { background: "box" } } },
  observations: [{ fromSec: 0, toSec: 3, kind: "caption", text: "TEST white words on a red box", basis: "described" }],
  ...over,
} as never, { id: `eeeeeeee-6f00-4000-8000-${workspaceId === WS_A ? "00000000000a" : "00000000000b"}` });

const ARGS: CutKnowledgeArgs = { client: null, ownerId: "u-test", wsId: WS_A, brief: { prompt: "TEST a short video about our morning dish", expanded: null, chosen: null, guide: null }, industry: "TEST cafe", projectId: P1, decisionStep: true };

describe("the source table (filledInputs)", () => {
  it("format: only a chosen kind named as a format; nothing about the footage fills it", () => {
    // The kind's key must BE a format's name in words; the table is the schema's own ten formats, nothing else.
    expect(Object.keys(KIND_FORMAT).sort()).toEqual(FORMATS.map((f) => f.replace(/_/g, " ")).sort());
    expect(filledInputs({ kind: "talking head" })).toMatchObject({ format: "talking_head", sources: { format: "kind" } });
    expect(filledInputs({ kind: "behind the scenes" })).toMatchObject({ format: "behind_the_scenes", sources: { format: "kind" } });
    for (const kind of ["test recipes", "talking", "talking heads", "a talking head", "Talking head"]) expect(filledInputs({ kind }), kind).toMatchObject({ format: null, sources: { format: "none" } });
    // Footage measured as talk is not a person talking to camera, so there is no source for it: the function takes none.
    expect(filledInputs({ styleBefore: "talking" } as never)).toMatchObject({ format: null, sources: { format: "none" } });
  });

  it("platform and objective only from a destination set by the person or the plan; categories never", () => {
    expect(filledInputs({})).toEqual({ format: null, platform: null, objective: null, referenceIds: null, techniqueCategories: null, sources: { format: "none", platform: "none", objective: "none", references: "none", categories: "none" } });
    expect(filledInputs({ destination: { platform: "instagram", objective: " more lunch visits ", from: "plan_post" } })).toMatchObject({ platform: "instagram", objective: "more lunch visits", sources: { platform: "plan_post", objective: "plan_post" } });
    expect(filledInputs({ destination: { platform: null, objective: "  ", from: "opportunity" } })).toMatchObject({ platform: null, objective: null, sources: { platform: "none", objective: "none" } });
    expect(filledInputs({ kind: "talking head", destination: { platform: "tiktok", from: "brief" } }).techniqueCategories).toBeNull();
  });

  it("referenceIds: only the brand's own row for the Reel the person started from", () => {
    const a = started(WS_A), b = started(WS_B);
    expect(filledInputs({ startedReel: "TESTstart01" }, { brandId: WS_A, references: [b, a] })).toMatchObject({ referenceIds: [a.id], sources: { references: "started_reel" } });
    // Another brand's row for the same Reel, no row yet (the first cut from a Reel: the row is written after it), a
    // malformed code, or no brand: none.
    expect(filledInputs({ startedReel: "TESTstart01" }, { brandId: WS_A, references: [b] }).referenceIds).toBeNull();
    expect(filledInputs({ startedReel: "TESTstart01" }, { brandId: WS_A, references: [] }).referenceIds).toBeNull();
    expect(filledInputs({ startedReel: "../x" }, { brandId: WS_A, references: [a] }).referenceIds).toBeNull();
    expect(filledInputs({ startedReel: "TESTstart01" }, { brandId: null, references: [a] }).referenceIds).toBeNull();
    // Any other reference is never chosen.
    expect(filledInputs({}, { brandId: WS_A, references: [a] }).referenceIds).toBeNull();
  });

  it("sourcesOf passes only what exists; the record names each field and source, never the objective's words, and is null when nothing is filled", () => {
    expect(sourcesOf(null, null)).toEqual({});
    expect(sourcesOf("test recipes", "TESTstart01")).toEqual({ kind: "test recipes", startedReel: "TESTstart01" });
    expect(requestRecordOf(filledInputs({}))).toBeNull();
    expect(requestRecordOf(null)).toBeNull();
    const rec = requestRecordOf(filledInputs({ kind: "talking head", destination: { platform: "instagram", objective: "TEST secret goal words", from: "plan_post" } }));
    expect(rec).toEqual({ format: { value: "talking_head", from: "kind" }, platform: { value: "instagram", from: "plan_post" }, objective: { given: true, from: "plan_post" }, references: { count: 0, from: "none" }, categories: { count: 0, from: "none" } });
    expect(JSON.stringify(rec)).not.toContain("secret");
  });
});

describe("requestFor", () => {
  it("without sources, or with nothing filled, the request is cutRequest's, key for key", async () => {
    const d = deps();
    for (const a of [ARGS, { ...ARGS, sources: {} }, { ...ARGS, sources: { kind: "test recipes" } }]) {
      const { req, deps: same } = await requestFor(a, d);
      expect(JSON.stringify(req)).toBe(JSON.stringify(cutRequest(ARGS)));
      // Nothing filled: the loaders are the ones given, so nothing is protected or bound.
      expect(same).toBe(d);
    }
  });

  it("no format from the person's words or the business type: a brief that says \"talking head\" in a niche of talking heads names none", async () => {
    const { req, filled } = await requestFor({ ...ARGS, industry: "talking head studio", brief: { prompt: "TEST a talking head video, product demo style", expanded: null, chosen: null, guide: null }, sources: {} }, deps());
    expect(req?.format).toBeNull();
    expect(filled?.sources.format).toBe("none");
  });

  it("fills the format and the started Reel's id, reading the brand's references once and handing that read to retrieval", async () => {
    let reads = 0;
    const row = started(WS_A);
    const base = deps({ refs: [row] });
    const counting = { ...base, loadReferences: async () => { reads++; return base.loadReferences(); } };
    const { req, deps: d, filled } = await requestFor({ ...ARGS, sources: { kind: "talking head", startedReel: "TESTstart01" } }, counting);
    expect(req).toMatchObject({ format: "talking_head", platform: null, objective: null, referenceIds: [row.id] });
    expect(req && "techniqueCategories" in req).toBe(false);
    expect(d.protectSupport).toBe(true);
    // The plan was not asked for: nothing bounds the techniques.
    expect(d.planBound).toBeUndefined();
    expect(filled?.sources).toEqual({ format: "kind", platform: "none", objective: "none", references: "started_reel", categories: "none" });
    await retrieveEditingContext(req!, d);
    expect(reads).toBe(1);
  });

  it("a references read that fails is failed again inside retrieval, which says so; nothing is chosen", async () => {
    const failing = { ...deps(), loadReferences: async () => { throw new Error("TEST outage"); } };
    const { req, deps: d } = await requestFor({ ...ARGS, sources: { startedReel: "TESTstart01" } }, failing);
    expect(req && "referenceIds" in req).toBe(false);
    const pkg = await retrieveEditingContext(req!, d);
    expect(pkg.filtered.counts.some((c) => c.inventory === "D1" && c.library === "references")).toBe(true);
  });
});

describe("a chosen reference lends only at its rank, below every preference and the person's words", () => {
  const decided = (pkg: Awaited<ReturnType<typeof retrieveEditingContext>>, path: string) => pkg.decisions.find((x) => x.path === path);

  it("lends where nothing above it speaks; never what a look saw; the pattern threshold is unchanged", async () => {
    const row = started(WS_A);
    const { req, deps: d } = await requestFor({ ...ARGS, sources: { startedReel: "TESTstart01" } }, deps({ refs: [row] }));
    const pkg = await retrieveEditingContext(req!, d);
    const bg = decided(pkg, "typography.background");
    expect(bg?.winner.rank).toBe("competitive_pattern");
    expect(bg?.winner.provenance).toMatchObject({ library: "references", entryId: row.id });
    // What a look saw ("as seen", style.ts FOUND_LEAVES) is taken out before anything is lent.
    expect(pkg.decisions.some((x) => x.path.startsWith("captions.seen"))).toBe(false);
    expect(LEND_MIN_REFERENCES).toBe(3);
  });

  it("a confirmed preference beats it on the same path, the reference named as the loser", async () => {
    const row = started(WS_A);
    const { req, deps: d } = await requestFor({ ...ARGS, sources: { startedReel: "TESTstart01" } }, deps({ prefs: brandAPrefs(), refs: [row] }));
    const bg = decided(await retrieveEditingContext(req!, d), "typography.background");
    expect(bg?.winner.rank).toBe("confirmed_preference");
    expect(bg?.losers.some((l) => l.rank === "competitive_pattern" && l.provenance.library === "references" && l.provenance.entryId === row.id)).toBe(true);
  });

  it("the person's instruction for this video beats both", async () => {
    const row = started(WS_A);
    const { req, deps: d } = await requestFor({ ...ARGS, sources: { startedReel: "TESTstart01" } }, deps({ prefs: brandAPrefs(), refs: [row] }));
    const pkg = await retrieveEditingContext({ ...req!, projectOverrides: { typography: { background: { kind: "box", color: "#000000", opacity: 0.72 } } } }, d);
    const bg = decided(pkg, "typography.background");
    expect(bg?.winner.rank).toBe("project_instruction");
    expect(bg?.losers.map((l) => l.rank)).toEqual(expect.arrayContaining(["confirmed_preference", "competitive_pattern"]));
  });
});

describe("the budget rule of a filled request", () => {
  const FOOTAGE = { summary: "2 clips, 19 s; 1 with speech, 1 without. clip 1, 11 s, speech: TEST owner; clip 2, 8 s, no speech: TEST pizza.", counts: { clips: 2, seconds: 19, withSpeech: 1, silent: 1, unread: 0, repeats: 0 }, assets: [] };
  const WITH_GUIDANCE: CutKnowledgeArgs = { ...ARGS, brief: { prompt: "TEST a short video about our morning dish", expanded: "TEST SOCIA's fuller version of it, the dish first.", chosen: null, guide: "TEST SOCIA's guidance: short white captions." }, footage: FOOTAGE, lessons: "TEST lessons: close-ups beat the median.", decisionStep: true };
  const run = async (a: CutKnowledgeArgs, maxChars: number) => {
    const { req, deps: d } = await requestFor(a, deps({ prefs: brandAPrefs(), refs: [started(WS_A)] }));
    return retrieveEditingContext({ ...req!, maxChars }, d);
  };

  // The review's scenario (2026-12-07): the real 4,000 budget, Brand A's four confirmed preferences, a typed prompt of
  // about 1,200 characters, and SOCIA's fuller version, its guidance, the lessons and the footage summary at their quote
  // limits (600, 600, 600, 500).
  const LONG = (w: string, n: number) => Array.from({ length: n }, (_, i) => `${w} ${i}`).join(" ");
  const REVIEW: CutKnowledgeArgs = {
    ...ARGS,
    brief: { prompt: LONG("TEST the morning dish, the plate, the steam", 40).slice(0, 1200), expanded: LONG("TEST SOCIA's fuller version", 60), chosen: null, guide: LONG("TEST SOCIA's guidance", 60) },
    footage: { ...FOOTAGE, summary: LONG("TEST clip described", 60) },
    lessons: LONG("TEST lesson", 80),
  };
  const confirmedIn = (pkg: Awaited<ReturnType<typeof run>>) => pkg.parts.personal_dna.filter((i) => i.provenance.confidence === "confirmed").length;

  it("the review's scenario, filled: all four confirmed preferences kept (and in the block); SOCIA's guidance shed whole, recorded as left out for length", async () => {
    const pkg = await run({ ...REVIEW, sources: { kind: "talking head" } }, CUT_LIMITS.packageChars);
    expect(confirmedIn(pkg)).toBe(4);
    expect(pkg.budget.omitted.filter((o) => o.part === "personal_dna")).toEqual([]);
    expect(pkg.parts.socia_guidance).toEqual([]);
    const shed = pkg.budget.omitted.filter((o) => o.part === "socia_guidance");
    expect(shed.map((o) => [o.stage, o.role])).toEqual([["budget", "supporting"], ["budget", "supporting"]]);
    // Only as much as needed: the footage analysis and the brand line stay.
    expect(pkg.parts.footage_analysis.length).toBe(1);
    expect(pkg.parts.brand.length).toBe(2);
    expect(pkg.stats.chars).toBeLessThanOrEqual(CUT_LIMITS.packageChars);
    expect(pkg.budget.overBudget).toBe(false);
    const block = contextBlock(pkg, { keyWords: "enforced", maxChars: CUT_LIMITS.blockChars, namesBudgetCuts: true });
    for (const p of brandAPrefs()) expect(block.text, p.name).toContain(p.name);
    // The record: guidance left out for length, never "absent" (decide.ts decidedRecord on a filled request).
    expect(withLeftOut({ guidance: { status: "absent", count: 0, unit: "items" } } as unknown as CutDecision["inputs"], pkg).guidance).toEqual({ status: "left_out", count: 2, unit: "items" });
  });

  it("the same cut with nothing chosen is budgeted as before (byte for byte the unfilled request): no protection", async () => {
    const pkg = await run({ ...REVIEW, sources: {} }, CUT_LIMITS.packageChars);
    expect(pkg.budget.protectedChars).toBeUndefined();
    expect(confirmedIn(pkg)).toBe(4);
    expect(pkg.budget.omitted.some((o) => o.part === "socia_guidance")).toBe(true);
  });

  it("with room, a filled request keeps everything protected and sheds nothing protected; unprotected text goes first, by rank", async () => {
    const pkg = await run({ ...WITH_GUIDANCE, sources: { kind: "talking head", startedReel: "TESTstart01" } }, CUT_LIMITS.packageChars);
    for (const part of PROTECTED_PARTS) expect(pkg.parts[part].length, part).toBeGreaterThan(0);
    expect(confirmedIn(pkg)).toBe(4);
    // Without the plan asked for, the twelve talking-head techniques are all selected: some go, nothing protected does.
    expect(pkg.budget.omitted.filter((o) => [...PROTECTED_PARTS, "personal_dna"].includes(o.part))).toEqual([]);
    // At a tight budget: the technique and the started Reel go, the confirmed preferences and the protected sections stay.
    const tight = await run({ ...WITH_GUIDANCE, sources: { kind: "talking head", startedReel: "TESTstart01" } }, 1500);
    expect(confirmedIn(tight)).toBe(4);
    expect(tight.budget.omitted.some((o) => o.part === "professional" || o.part === "competitive")).toBe(true);
  });

  it("shedding goes whole section by whole section: SOCIA's guidance, then the lessons, then the footage analysis; never a confirmed preference or the industry line", async () => {
    const pkg = await run({ ...REVIEW, sources: { kind: "talking head" } }, 2400);
    expect(confirmedIn(pkg)).toBe(4);
    expect(pkg.parts.socia_guidance).toEqual([]);
    expect(pkg.parts.brand.map((i) => i.provenance.source)).toEqual(["the request's brand fields"]);
    const tiny = await run({ ...REVIEW, sources: { kind: "talking head" } }, 50);
    expect(confirmedIn(tiny)).toBe(4);
    expect(tiny.parts.footage_analysis).toEqual([]);
    expect(tiny.parts.brand.map((i) => i.provenance.source)).toEqual(["the request's brand fields"]);
    expect(tiny.budget.overBudget).toBe(true);
    expect(tiny.constraints.some((c) => /brand's requirements and confirmed preferences and the industry line alone are/.test(c.text))).toBe(true);
    // The industry line is bounded on a filled request, so a long niche cannot grow what is never removed.
    const long = await run({ ...REVIEW, industry: LONG("TEST niche", 200), sources: { kind: "talking head" } }, CUT_LIMITS.packageChars);
    expect(long.parts.brand.find((i) => i.provenance.source === "the request's brand fields")!.text.length).toBeLessThan(260);
  });

  it("removal sheds protected sections whole, lowest first, and never a protected unit without a shed order", () => {
    const u = (label: string, over: object) => ({ label, rank: null, mandatory: false, chars: 100, capKey: null, value: null, ...over });
    const order = [u("pref", { rank: "confirmed_preference", protected: true }), u("technique", { rank: "professional_principle" }), u("footage", { protected: true, shed: 3 }), u("guide-a", { protected: true, shed: 1 }), u("guide-b", { protected: true, shed: 1 }), u("data", {})];
    const room = removeFromBottom(order as never, { caps: {}, maxChars: 400 }, new Map());
    expect(room.kept.map((x) => x.label)).toEqual(["pref", "footage", "guide-a", "guide-b"]);
    const tight = removeFromBottom(order as never, { caps: {}, maxChars: 250 }, new Map());
    expect(tight.kept.map((x) => x.label)).toEqual(["pref", "footage"]);
    const none = removeFromBottom(order as never, { caps: {}, maxChars: 0 }, new Map());
    expect(none.kept.map((x) => x.label)).toEqual(["pref"]);
    expect([none.protectedChars, none.overBudget]).toEqual([100, true]);
    expect(() => removeFromBottom([u("x", { protected: true, rank: "hypothesis", shed: 1 })] as never, { caps: {}, maxChars: 0 }, new Map())).toThrow(/only supporting text is shed/);
    expect(() => removeFromBottom([u("x", { shed: 1 })] as never, { caps: {}, maxChars: 0 }, new Map())).toThrow(/Only a protected unit has a shed order/);
  });

  it("the record says an input was left out for length, never \"absent\", and only where the request was filled", () => {
    const inputs = { competitive: { status: "absent", count: 0, unit: "items" }, professional: { status: "present", count: 2, unit: "items" }, footage: { status: "present", count: 2, unit: "clips" } } as unknown as CutDecision["inputs"];
    const omitted = (part: string, stage: "budget" | "cap") => ({ part, kind: "data", source: "TEST", rank: null, role: "supporting", wins: [], chars: 10, stage, reason: "TEST" });
    const pkg = { budget: { omitted: [omitted("competitive", "budget"), omitted("competitive", "budget"), omitted("professional", "budget"), omitted("professional", "cap")] } } as unknown as EditingContextPackage;
    const out = withLeftOut(inputs, pkg);
    expect(out.competitive).toEqual({ status: "left_out", count: 2, unit: "items" });
    expect(out.professional).toEqual({ status: "present", count: 2, unit: "items", leftOut: 1 });
    expect(out.footage).toEqual(inputs.footage);
    expect(withLeftOut(inputs, { budget: { omitted: [] } } as unknown as EditingContextPackage)).toBe(inputs);
    // The schema keeps both, and a "left_out" with no count is unknown, never a number it does not mean.
    const input = cutDecisionSchema.shape.inputs.shape.competitive;
    expect(input.parse({ status: "left_out", count: 2, unit: "items" })).toEqual({ status: "left_out", count: 2, unit: "items" });
    expect(input.parse({ status: "left_out", count: null, unit: null }).status).toBe("unknown");
    expect(input.parse({ status: "present", count: 2, unit: "items", leftOut: 1 })).toEqual({ status: "present", count: 2, unit: "items", leftOut: 1 });
  });
});

// Branch ws-auto (2026-12-10): a cut with no kind chosen takes its format from the brand's own studied videos.
import { DNA_MIN_VIDEOS, dnaFormat } from "./cutInputs";

describe("the format from the brand's own studied videos (dnaFormat)", () => {
  const counts = (o: Record<string, number>) => new Map(Object.entries(o));
  it("fills only from a strict-majority kind of at least DNA_MIN_VIDEOS videos whose key is a format's name", () => {
    expect(dnaFormat({ counts: counts({ "talking head": 3, "food reel": 2 }), confirmed: [], speech: true })).toEqual({ format: "talking_head", from: "dna_dominant" });
    expect(dnaFormat({ counts: counts({ "talking head": 3 }), confirmed: ["talking head"], speech: null })).toEqual({ format: "talking_head", from: "dna_confirmed" });
    expect(dnaFormat({ counts: counts({ "talking head": DNA_MIN_VIDEOS - 1 }), confirmed: [], speech: true })).toBeNull();
    expect(dnaFormat({ counts: counts({ "talking head": 3, "product demo": 3 }), confirmed: [], speech: true })).toBeNull();
    // A kind that is not a format's name, in words, fills nothing.
    expect(dnaFormat({ counts: counts({ "morning specials": 9 }), confirmed: [], speech: true })).toBeNull();
    expect(dnaFormat({ counts: new Map(), confirmed: [], speech: true })).toBeNull();
  });
  it("a talking head is not filled for footage with no speech; other formats are", () => {
    expect(dnaFormat({ counts: counts({ "talking head": 4 }), confirmed: [], speech: false })).toBeNull();
    expect(dnaFormat({ counts: counts({ "product demo": 4 }), confirmed: [], speech: false })).toEqual({ format: "product_demo", from: "dna_dominant" });
  });
  it("a chosen kind wins; the record names the source", () => {
    const dna = { format: "product_demo", from: "dna_dominant" } as const;
    expect(filledInputs(sourcesOf(null, null, null, dna))).toMatchObject({ format: "product_demo", sources: { format: "dna_dominant" } });
    expect(sourcesOf("talking head", null, null, dna).dna).toBeUndefined();
    expect(filledInputs({ kind: "morning specials", dna })).toMatchObject({ format: null, sources: { format: "none" } });
    expect(requestRecordOf(filledInputs(sourcesOf(null, null, null, dna)))?.format).toEqual({ value: "product_demo", from: "dna_dominant" });
    expect(cutDecisionSchema.shape.request).toBeDefined();
  });
});
