// A live cut's retrieval request, filled from what the server knows (cutInputs.ts filledInputs, cut.ts requestFor):
// the source table as built, nothing filled from words or the niche, the request unchanged where nothing is filled,
// and a chosen reference lending only below every preference and the person's words. No model, no database.
import { describe, expect, it } from "vitest";
import { cutRequest, requestFor, type CutKnowledgeArgs } from "./cut";
import { KIND_FORMAT, STYLE_FORMAT, filledInputs, requestRecordOf, sourcesOf } from "./cutInputs";
import { LEND_MIN_REFERENCES } from "./patternStore";
import { retrieveEditingContext } from "./retrieve";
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
  it("format: a chosen kind named as a format, else the style decided before the answer where it is one format exactly, else none", () => {
    // The kind's key must BE a format's name in words; the table is the schema's own ten formats, nothing else.
    expect(Object.keys(KIND_FORMAT).sort()).toEqual(FORMATS.map((f) => f.replace(/_/g, " ")).sort());
    expect(filledInputs({ kind: "talking head" })).toMatchObject({ format: "talking_head", sources: { format: "kind" } });
    expect(filledInputs({ kind: "behind the scenes" })).toMatchObject({ format: "behind_the_scenes", sources: { format: "kind" } });
    for (const kind of ["test recipes", "talking", "talking heads", "a talking head", "Talking head"]) expect(filledInputs({ kind }), kind).toMatchObject({ format: null, sources: { format: "none" } });
    // Only "Talking to camera" is one format; "Product demo or how-to" is two, the others none of the ten.
    expect(STYLE_FORMAT).toEqual({ talking: "talking_head" });
    expect(filledInputs({ styleBefore: "talking" })).toMatchObject({ format: "talking_head", sources: { format: "footage_style" } });
    for (const s of ["demo", "process", "energetic", "calm"] as const) expect(filledInputs({ styleBefore: s }), s).toMatchObject({ format: null, sources: { format: "none" } });
    // The person's chosen kind comes first.
    expect(filledInputs({ kind: "product demo", styleBefore: "talking" })).toMatchObject({ format: "product_demo", sources: { format: "kind" } });
    expect(filledInputs({ kind: "test recipes", styleBefore: "talking" })).toMatchObject({ format: "talking_head", sources: { format: "footage_style" } });
  });

  it("platform and objective only from a destination set by the person or the plan; categories never", () => {
    expect(filledInputs({})).toEqual({ format: null, platform: null, objective: null, referenceIds: null, techniqueCategories: null, sources: { format: "none", platform: "none", objective: "none", references: "none", categories: "none" } });
    expect(filledInputs({ destination: { platform: "instagram", objective: " more lunch visits ", from: "plan_post" } })).toMatchObject({ platform: "instagram", objective: "more lunch visits", sources: { platform: "plan_post", objective: "plan_post" } });
    expect(filledInputs({ destination: { platform: null, objective: "  ", from: "opportunity" } })).toMatchObject({ platform: null, objective: null, sources: { platform: "none", objective: "none" } });
    expect(filledInputs({ kind: "talking head", styleBefore: "talking", destination: { platform: "tiktok", from: "brief" } }).techniqueCategories).toBeNull();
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
    expect(sourcesOf(null, null, null)).toEqual({});
    expect(sourcesOf("talking", "test recipes", "TESTstart01")).toEqual({ styleBefore: "talking", kind: "test recipes", startedReel: "TESTstart01" });
    expect(requestRecordOf(filledInputs({}))).toBeNull();
    expect(requestRecordOf(null)).toBeNull();
    const rec = requestRecordOf(filledInputs({ styleBefore: "talking", destination: { platform: "instagram", objective: "TEST secret goal words", from: "plan_post" } }));
    expect(rec).toEqual({ format: { value: "talking_head", from: "footage_style" }, platform: { value: "instagram", from: "plan_post" }, objective: { given: true, from: "plan_post" }, references: { count: 0, from: "none" }, categories: { count: 0, from: "none" } });
    expect(JSON.stringify(rec)).not.toContain("secret");
  });
});

describe("requestFor", () => {
  it("without sources, or with nothing filled, the request is cutRequest's, key for key", async () => {
    const d = deps();
    for (const a of [ARGS, { ...ARGS, sources: {} }, { ...ARGS, sources: { styleBefore: "process" as const, kind: "test recipes" } }]) {
      const { req } = await requestFor(a, d);
      expect(JSON.stringify(req)).toBe(JSON.stringify(cutRequest(ARGS)));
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
    const { req, deps: d, filled } = await requestFor({ ...ARGS, sources: { styleBefore: "talking", startedReel: "TESTstart01" } }, counting);
    expect(req).toMatchObject({ format: "talking_head", platform: null, objective: null, referenceIds: [row.id] });
    expect(req && "techniqueCategories" in req).toBe(false);
    expect(filled?.sources).toEqual({ format: "footage_style", platform: "none", objective: "none", references: "started_reel", categories: "none" });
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
