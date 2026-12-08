// A live cut's retrieval request, filled from what the server knows (cutInputs.ts filledInputs, cut.ts requestFor):
// the source table as built, nothing filled from words or the niche, the request unchanged where nothing is filled,
// and a chosen reference lending only below every preference and the person's words. No model, no database.
import { describe, expect, it } from "vitest";
import { cutRequest, requestFor, type CutKnowledgeArgs } from "./cut";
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

  it("the footage analysis, the brand line and SOCIA's guidance are never left out for length; everything else goes first, by rank", async () => {
    // A budget too small for the techniques, the references and the preferences.
    const pkg = await run({ ...WITH_GUIDANCE, sources: { kind: "talking head", startedReel: "TESTstart01" } }, 900);
    for (const part of PROTECTED_PARTS) expect(pkg.parts[part].length, part).toBeGreaterThan(0);
    expect(pkg.budget.omitted.filter((o) => PROTECTED_PARTS.includes(o.part))).toEqual([]);
    expect(pkg.budget.omitted.some((o) => o.part === "professional" || o.part === "competitive")).toBe(true);
    expect(pkg.budget.protectedChars).toBeGreaterThan(0);
    // Nothing filled (the step on, nothing chosen): the budget is as before, and supporting text goes first.
    const before = await run({ ...WITH_GUIDANCE, sources: {} }, 900);
    expect(before.budget.protectedChars).toBeUndefined();
    expect(before.budget.omitted.some((o) => PROTECTED_PARTS.includes(o.part))).toBe(true);
  });

  it("what is never removed alone over the budget: kept, each within its own length, and said", async () => {
    const pkg = await run({ ...WITH_GUIDANCE, sources: { kind: "talking head" } }, 50);
    for (const part of PROTECTED_PARTS) expect(pkg.parts[part].length, part).toBeGreaterThan(0);
    expect(pkg.budget.overBudget).toBe(true);
    expect(pkg.constraints.some((c) => /footage analysis, the brand line and SOCIA's guidance alone are/.test(c.text))).toBe(true);
  });

  it("removal never takes a protected unit, and refuses one that is ranked, mandatory or capped", () => {
    const u = (label: string, over: object) => ({ label, rank: null, mandatory: false, chars: 100, capKey: null, value: null, ...over });
    const order = [u("pref", { rank: "confirmed_preference" }), u("technique", { rank: "professional_principle" }), u("footage", { protected: true }), u("data", {})];
    const out = removeFromBottom(order as never, { caps: {}, maxChars: 150 }, new Map());
    expect(out.kept.map((x) => x.label)).toEqual(["footage"]);
    expect(out.protectedChars).toBe(100);
    expect(() => removeFromBottom([u("x", { protected: true, rank: "hypothesis" })] as never, { caps: {}, maxChars: 0 }, new Map())).toThrow(/Only uncapped supporting text is protected/);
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
