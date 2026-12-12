// Nothing is dropped silently before the conflicts (Noah, 2026-11-30): from the moment an item is loaded it reaches the
// package, or budget.omitted, or package.filtered says which place dropped it (the inventory id in
// docs/editing-knowledge/README.md) and why. What the person stated, chose, named or confirmed is recorded by name with
// its real rank; supporting material and rows that are not this brand's are counted per place and reason; another
// brand's rows and another project's temporary preferences are never named. In-memory loaders and fake clients, no
// database, no AI call (the PGlite side is supabase/tests/editingKnowledgeAccounting.test.ts). Every record is a
// synthetic TEST record.
//
// The regression tests (1a to 1f) fail on 32d860e0, before package.filtered existed.

import { describe, expect, it } from "vitest";
import { CAPABILITIES } from "./capabilities";
import { readExistingStyle, existingStylePreferences } from "./existingStyle";
import { loadBrandPatterns, type BrandPattern } from "./patternStore";
import { RETRIEVAL_CAPS, retrieveEditingContext, storeDeps, type RetrievalDeps, type RetrieveInput } from "./retrieve";
import type { StyleCategory, StyleSpec } from "./style";
import type { BrandCtx } from "./store";
import {
  PACKAGE_PARTS, type ConflictRank, type EditingContextPackage, type FilteredCount, type FilteredItem, type Preference, type PreferenceInput,
  type ReferenceInput, type ReferenceVideo, type Technique, type TechniqueCategory,
} from "./types";
import { P1, P2, WS_A, WS_B, deps, metadataOnly, pref, ref, seedTechniques, seen } from "./testFixtures";
import { studyEvidenceLeftOut, studyPatterns } from "@/lib/editPatterns/seed";

const AT = "2026-11-28T10:00:00.000Z";
const everyItem = (pkg: EditingContextPackage) => PACKAGE_PARTS.flatMap((p) => pkg.parts[p]);
const strip = (p: EditingContextPackage) => ({ ...p, stats: { ...p.stats, latencyMs: 0 } });
const items = (pkg: EditingContextPackage) => pkg.filtered.items;
const counts = (pkg: EditingContextPackage) => pkg.filtered.counts;
const count = (pkg: EditingContextPackage, inventory: string, m: Partial<FilteredCount> = {}) =>
  counts(pkg).filter((c) => c.inventory === inventory && Object.entries(m).every(([k, v]) => (c as Record<string, unknown>)[k] === v));
const constraintsWith = (pkg: EditingContextPackage, kind: string, re: RegExp | string) =>
  pkg.constraints.filter((c) => c.kind === kind && (typeof re === "string" ? c.text.includes(re) : re.test(c.text)));

const BASE = seedTechniques().find((t) => t.id === "clean-default-text")!;
const tech = (id: string, style: StyleSpec, over: Partial<Technique> = {}): Technique => ({
  ...BASE, id, name: `TEST ${id.replace(/-/g, " ")}`, description: `TEST technique ${id}.`, category: "cutting", industries: [], formats: [], platforms: [],
  style, capabilities: [], evidenceClass: "professional_principle", confidence: "high", isSynthetic: true, ...over,
});
const NONE_CAP = Object.entries(CAPABILITIES).find(([, c]) => c.status === "none")![0];

type Kind = "explicit" | "observed" | "inferred" | "temporary" | "rejected";
const prefOf = (kind: Kind, name: string, value: StyleSpec, over: Partial<PreferenceInput> = {}, ws = WS_A, row: Partial<Preference> = {}): Preference => {
  const confirmed = kind === "explicit" || kind === "temporary" || kind === "rejected";
  return pref(ws, {
    kind, confidence: confirmed ? "confirmed" : kind === "observed" ? "medium" : "low", source: `TEST ${kind} source`, isSynthetic: true,
    category: Object.keys(value)[0] as PreferenceInput["category"], name, value, ...(kind === "temporary" ? { projectId: P1 } : {}), ...over,
  }, row);
};
const refOf = (tag: string, o: Partial<ReferenceInput> = {}, ws = WS_A, row: Partial<ReferenceVideo> = {}): ReferenceVideo => ref(ws, {
  platform: "instagram", contentUrl: `https://www.instagram.com/reel/TEST_${tag}/`, accountHandle: `TEST_${tag}`, industry: null, format: "educational",
  source: "test_fixture", isSynthetic: true, availability: seen, analysisStatus: "completed", characteristics: {}, ...o,
}, row);
const scanRow = (i: number, workspaceId: string | null, platform: string) => ({
  id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`, workspace_id: workspaceId, key: `scan:test-${i}`, source: "scan", niche: "restaurant",
  category: "pacing", platform, technique: `TEST scan ${i}`, summary: "TEST", characteristics: {}, applies_to: ["any"], evidence: [],
  // Three Reels: the fewest a scan pattern is counted from before retrieval gives it to a cut (patternStore.ts).
  observed: { reels: 3, accounts: 2, measured: 0, medianMultiplier: null }, confidence: "low", limitations: [], verified_at: "2026-11-29T00:00:00.000Z",
});
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const fakePatternSvc = (rows: unknown[]): any => ({ from: () => ({ select: () => ({ eq: () => ({ order: async () => ({ data: rows, error: null }) }) }) }) });

/**
 * A fake Supabase client: every query chain answers with no rows and no error; maybeSingle answers `single`. Enough for
 * storeDeps' loaders to run without a database (the store reads nothing it needs from the rows).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function fakeClient(single: unknown = null): any {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const chain: any = new Proxy({}, {
    get(_t, prop) {
      if (prop === "then") return (ok: (r: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok);
      if (prop === "maybeSingle" || prop === "single") return () => Promise.resolve({ data: single, error: null });
      return () => chain;
    },
  });
  return { from: () => chain };
}

/** A confirmed (or read) video style in lib/videoStyle.ts's shape. */
const videoStyle = (confirmed_at: string | null, over: Record<string, unknown> = {}, identity: Record<string, unknown> = {}, own: Record<string, unknown> = {}) => ({
  version: 1, read_at: "2026-11-20T00:00:00.000Z", confirmed_at, limitations: [],
  sources: [1, 2, 3].map((i) => ({ id: String(i), from: "own", account: "TEST", permalink: null, thumb: null, views: null, multiple: null, seconds: 20 + i })),
  measured: { own: { seconds: 22, cutsPer10s: 2.5, palette: [], ...own } },
  identity: { background: "", text: "#FFFFFF", accent: "", palette: ["#111111"], font: "condensed", type: "", logo: { spot: "none", what: "" }, characters: "", stage: "", formats: [], ...identity },
  ...over,
});

const request = (over: Partial<RetrieveInput> = {}): RetrieveInput => ({ brandId: WS_A, brief: { prompt: "TEST a video" }, maxChars: 1e9, ...over });

// ===========================================================================
// 1. Regressions (each fails on 32d860e0)
// ===========================================================================

describe("1a. format-scoped temporary and confirmed preferences with no format in the request", () => {
  const tmp = prefOf("temporary", "TEST tmp talking head pace", { pacing: { rhythm: "slow" } }, { formats: ["talking_head"] });
  const conf = prefOf("explicit", "TEST conf cinematic upper", { captions: { case: "upper" } }, { formats: ["cinematic"] });
  const run = () => retrieveEditingContext(request({ projectId: P1 }), deps({ prefs: [tmp, conf], techniques: [] }));

  it("are recorded with their real rank, the stage and the reason", async () => {
    const pkg = await run();
    expect(items(pkg)).toContainEqual({ inventory: "D35", stage: "filter", library: "preferences", kind: "temporary", entryId: tmp.id, name: tmp.name, rank: "project_instruction", reason: "it applies to talking head only and the request named no format" });
    expect(items(pkg)).toContainEqual({ inventory: "D35", stage: "filter", library: "preferences", kind: "stated", entryId: conf.id, name: conf.name, rank: "confirmed_preference", reason: "it applies to cinematic only and the request named no format" });
    // Out of the decisions: a value made for another kind of video decides nothing.
    expect(pkg.decisions.some((d) => [tmp.id, conf.id].includes(d.winner.provenance.entryId ?? ""))).toBe(false);
  });

  it("the format-unknown constraint counts them", async () => {
    const pkg = await run();
    const c = constraintsWith(pkg, "missing_data", /^The content format is unknown/);
    expect(c).toHaveLength(1);
    expect(c[0].text).toContain("Made for particular formats, so left out: 1 stated preference, 1 temporary preference for this project.");
  });

  it("with the format named, one made for another format says this request's format and adds no unknown-format constraint", async () => {
    const pkg = await retrieveEditingContext(request({ projectId: P1, format: "talking_head" }), deps({ prefs: [tmp, conf], techniques: [] }));
    expect(items(pkg)).toContainEqual(expect.objectContaining({ inventory: "D35", entryId: conf.id, rank: "confirmed_preference", reason: "it applies to cinematic only and this request is for talking head" }));
    expect(items(pkg).some((x) => x.entryId === tmp.id)).toBe(false);
    expect(pkg.parts.personal_dna.some((i) => i.provenance.entryId === tmp.id)).toBe(true);
    expect(constraintsWith(pkg, "missing_data", /^The content format is unknown/)).toEqual([]);
  });
});

describe("1b. a named technique that is deprecated", () => {
  const dep = tech("test-zebra-crossing", { pacing: { rhythm: "fast" } }, { name: "TEST zebra crossing", status: "deprecated" });
  const depHyp = tech("test-okapi-step", {}, { name: "TEST okapi step", status: "deprecated", evidenceClass: "hypothesis" });
  const quiet = tech("test-quiet-old", {}, { status: "deprecated" });

  it("is recorded as named and unusable, with its real rank and the reason, and said in a constraint", async () => {
    const pkg = await retrieveEditingContext(request({ brief: { prompt: "use the TEST zebra crossing and the TEST okapi step" } }), deps({ techniques: [dep, depHyp, quiet] }));
    expect(constraintsWith(pkg, "missing_data", `The person named the technique "TEST zebra crossing" ("test zebra crossing"), but it could not be used: it is deprecated`)).toHaveLength(1);
    expect(items(pkg)).toContainEqual({ inventory: "D39", stage: "filter", library: "techniques", kind: "named_technique", entryId: dep.id, name: dep.name, rank: "professional_principle", reason: `named by the person ("test zebra crossing"), but it is deprecated in SOCIA's library, so it is no longer used` });
    expect(items(pkg)).toContainEqual(expect.objectContaining({ inventory: "D39", kind: "named_technique", entryId: depHyp.id, rank: "hypothesis" }));
    expect(pkg.constraints.find((c) => c.text.includes("TEST zebra crossing"))!.provenance).toMatchObject({ library: "techniques", entryId: dep.id });
    // Its value decides nothing; the unnamed deprecated one is counted, never named.
    expect(pkg.decisions.some((d) => d.winner.provenance.entryId === dep.id)).toBe(false);
    expect(items(pkg).some((x) => x.entryId === quiet.id)).toBe(false);
    expect(count(pkg, "D39", { library: "techniques", what: "techniques that are not active", count: 1 })).toHaveLength(1);
  });
});

describe("1c. the category case", () => {
  const named = tech("test-yak-shave", { pacing: { rhythm: "fast" } }, { name: "TEST yak shave", category: "cutting" });
  const other = tech("test-other-cut", {}, { category: "cutting" });
  const conf = prefOf("explicit", "TEST conf upper captions", { captions: { case: "upper" } });
  const obs = prefOf("observed", "TEST observed handheld", { shots: { cameraMovement: "handheld" } });

  it("a named technique outside techniqueCategories and a confirmed preference outside styleCategories are recorded", async () => {
    const pkg = await retrieveEditingContext(
      request({ brief: { prompt: "please do the TEST yak shave" }, techniqueCategories: ["typography"], styleCategories: ["pacing"] }),
      deps({ prefs: [conf, obs], techniques: [named, other] }),
    );
    expect(constraintsWith(pkg, "missing_data", `The person named the technique "TEST yak shave"`)).toHaveLength(1);
    expect(items(pkg)).toContainEqual({ inventory: "D40", stage: "filter", library: "techniques", kind: "named_technique", entryId: named.id, name: named.name, rank: "professional_principle", reason: `named by the person ("test yak shave"), but it is in the cutting category and the request asked only for typography` });
    expect(items(pkg)).toContainEqual({ inventory: "D37", stage: "filter", library: "preferences", kind: "stated", entryId: conf.id, name: conf.name, rank: "confirmed_preference", reason: "it is about captions and the request asked only for pacing" });
    expect(items(pkg)).toContainEqual(expect.objectContaining({ inventory: "D37", kind: "observed", entryId: obs.id, rank: "observed_preference" }));
    expect(count(pkg, "D40", { library: "techniques", what: "techniques outside the categories asked for", count: 1 })).toHaveLength(1);
  });
});

describe("1d. a format-scoped rejection with no format in the request", () => {
  const rej = prefOf("rejected", "TEST no fast talking head", { pacing: { rhythm: "fast" } }, { formats: ["talking_head"] });
  const fast = tech("test-fast-pace", { pacing: { rhythm: "fast" } }, { name: "TEST fast pace" });

  it("its avoid constraint still stands, with its scope, and it is recorded at the rank it strikes at", async () => {
    const pkg = await retrieveEditingContext(request(), deps({ prefs: [rej], techniques: [] }));
    const avoid = pkg.constraints.filter((c) => c.kind === "avoid" && c.provenance.entryId === rej.id);
    expect(avoid).toHaveLength(1);
    expect(avoid[0].text).toBe(`The customer rejected, for talking head only: ${rej.name} (pacing.rhythm "fast"). The request named no format, so this decided no style path; it applies if the video is for talking head.`);
    expect(items(pkg)).toContainEqual({ inventory: "D35", stage: "filter", library: "preferences", kind: "rejection", entryId: rej.id, name: rej.name, rank: "confirmed_preference", reason: "it applies to talking head only and the request named no format" });
    expect(constraintsWith(pkg, "missing_data", "1 rejection (still an avoid constraint for its scope)")).toHaveLength(1);
  });

  it("it decides no path: a fast pace from a named technique still wins", async () => {
    const pkg = await retrieveEditingContext(request({ brief: { prompt: "use TEST fast pace" } }), deps({ prefs: [rej], techniques: [fast] }));
    expect(pkg.decisions.find((d) => d.path === "pacing.rhythm")!.winner).toMatchObject({ value: "fast", provenance: { entryId: fast.id } });
  });

  it("scoped to a format other than the request's known one: only its record, no avoid constraint", async () => {
    const pkg = await retrieveEditingContext(request({ format: "cinematic" }), deps({ prefs: [rej], techniques: [] }));
    expect(pkg.constraints.some((c) => c.kind === "avoid" && c.provenance.entryId === rej.id)).toBe(false);
    expect(items(pkg)).toContainEqual(expect.objectContaining({ inventory: "D35", entryId: rej.id, reason: "it applies to talking head only and this request is for cinematic" }));
  });

  it("platform-scoped, with no platform: the same, under D36 and the platform-unknown constraint", async () => {
    const r = prefOf("rejected", "TEST no tiktok fast", { pacing: { rhythm: "fast" } }, { platforms: ["tiktok"] });
    const pkg = await retrieveEditingContext(request(), deps({ prefs: [r], techniques: [] }));
    expect(pkg.constraints.filter((c) => c.kind === "avoid" && c.provenance.entryId === r.id).map((c) => c.text)).toEqual([expect.stringMatching(/^The customer rejected, for TikTok only: .*The request named no platform/)]);
    expect(items(pkg)).toContainEqual(expect.objectContaining({ inventory: "D36", kind: "rejection", entryId: r.id, rank: "confirmed_preference" }));
    expect(constraintsWith(pkg, "missing_data", /^The platform is unknown: .*1 rejection/)).toHaveLength(1);
  });
});

describe("1e. chosen references that cannot be used", () => {
  const old = refOf("old_chosen", { analysisStatus: "outdated", characteristics: { pacing: { rhythm: "slow" } } });
  const oldUnchosen = refOf("old_other", { analysisStatus: "outdated" });
  const theirs = refOf("SECRETB_theirs", {}, WS_B);
  const unknown = "99999999-0000-4000-8000-000000000999";

  it("an outdated chosen reference reports outdated, by name, with its rank; an unchosen outdated one is counted", async () => {
    const pkg = await retrieveEditingContext(request({ referenceIds: [old.id] }), deps({ refs: [old, oldUnchosen], techniques: [] }));
    expect(items(pkg)).toContainEqual({ inventory: "D7", stage: "filter", library: "references", kind: "chosen_reference", entryId: old.id, name: "Reference @TEST_old_chosen", rank: "competitive_pattern", reason: expect.stringMatching(/^its analysis is outdated/) });
    expect(constraintsWith(pkg, "missing_data", /^A reference the person chose for this edit \(@TEST_old_chosen\) could not be used: its analysis is outdated/)).toHaveLength(1);
    expect(count(pkg, "D7", { library: "references", count: 1 })).toHaveLength(1);
    expect(items(pkg).some((x) => x.entryId === oldUnchosen.id)).toBe(false);
  });

  it("another brand's and an unknown id are named only by the id sent (D6); another brand's row is counted (D44)", async () => {
    const pkg = await retrieveEditingContext(request({ referenceIds: [theirs.id, unknown] }), deps({ refs: [theirs], techniques: [] }));
    for (const id of [theirs.id, unknown]) {
      expect(items(pkg)).toContainEqual({ inventory: "D6", stage: "filter", library: "references", kind: "chosen_reference", entryId: id, name: `Reference ${id}`, rank: "competitive_pattern", reason: "no reference with this id is in this brand's references" });
    }
    expect(count(pkg, "D44", { library: "references", count: 1 })).toHaveLength(1);
    expect(JSON.stringify(pkg)).not.toContain("SECRETB");
  });

  it("when the references cannot be read, a chosen one is recorded at the load stage (D1)", async () => {
    const pkg = await retrieveEditingContext(request({ referenceIds: [unknown] }), { ...deps({ techniques: [] }), loadReferences: async () => { throw new Error("TEST outage"); } });
    expect(items(pkg)).toContainEqual({ inventory: "D1", stage: "load", library: "references", kind: "chosen_reference", entryId: unknown, name: `Reference ${unknown}`, rank: "competitive_pattern", reason: "the references could not be read" });
  });
});

describe("1f. the pattern cap goes through removal, after the platform filter", () => {
  // Newest first: 45 of this brand's scan patterns for TikTok, then 5 older ones for Instagram.
  const rows = [...Array.from({ length: 45 }, (_, i) => scanRow(i, WS_A, "tiktok")), ...Array.from({ length: 5 }, (_, i) => scanRow(100 + i, WS_A, "instagram"))];
  const instagramIds = rows.slice(45).map((r) => r.id);

  it("every Instagram scan pattern reaches removal; removal keeps 3 and records the rest as capped; the TikTok ones are counted", async () => {
    const d: RetrievalDeps = { ...deps({ techniques: [] }), loadPatterns: () => loadBrandPatterns(fakePatternSvc(rows), "TEST scope", WS_A) };
    const pkg = await retrieveEditingContext(request({ platform: "instagram" }), d);
    const kept = pkg.parts.competitive.filter((i) => i.provenance.library === "patterns" && i.text.startsWith("Pattern"));
    expect(kept).toHaveLength(RETRIEVAL_CAPS.patterns);
    // The scan patterns come before the study patterns, so the three kept are Instagram scan patterns.
    expect(kept.every((i) => instagramIds.includes(i.provenance.entryId!))).toBe(true);
    const capped = pkg.budget.omitted.filter((o) => o.part === "competitive" && o.stage === "cap" && o.role !== "attached");
    for (const id of instagramIds) expect(kept.some((i) => i.provenance.entryId === id) || capped.some((o) => o.entryId === id), id).toBe(true);
    expect(capped.every((o) => o.reason.startsWith(`count cap: at most ${RETRIEVAL_CAPS.patterns} patterns`))).toBe(true);
    expect(capped).toHaveLength(5 + studyPatterns().length - RETRIEVAL_CAPS.patterns);
    expect(count(pkg, "D47", { library: "patterns", count: 45 })).toHaveLength(1);
  });
});

// ===========================================================================
// 3. Mutation guards: each place that records now has a test
// ===========================================================================

describe("loads: libraries, loaders and the brand context (D1, D2, D5, D9, D10, D11, D13, D17)", () => {
  it("D1: a library that throws is a constraint and a count with no number", async () => {
    const pkg = await retrieveEditingContext(request(), { ...deps(), loadPreferences: async () => { throw new Error("TEST prefs outage"); } });
    expect(constraintsWith(pkg, "missing_data", "Personal Editing DNA (editing_preferences) could not be read (TEST prefs outage)")).toHaveLength(1);
    expect(count(pkg, "D1", { stage: "load", library: "preferences", count: null })).toHaveLength(1);
  });

  it("D2, D5, D10: a context with no brand: storeDeps says each per-brand library could not be read", async () => {
    const ctx: BrandCtx = { client: fakeClient(), ownerId: "u", workspace: null };
    const pkg = await retrieveEditingContext(request(), { ...storeDeps(ctx, fakeClient(), { patternScope: null }), sequential: true });
    for (const library of ["preferences", "references", "brand"] as const) {
      expect(count(pkg, "D1", { library, count: null }), library).toHaveLength(1);
    }
    expect(constraintsWith(pkg, "missing_data", /^Personal Editing DNA \(editing_preferences\) could not be read \(the request context names no brand/)).toHaveLength(1);
    expect(constraintsWith(pkg, "missing_data", /^Competitive references \(reference_videos\) could not be read \(the request context names no brand/)).toHaveLength(1);
    expect(constraintsWith(pkg, "missing_data", /^The brand's existing style \(brand_detail\) could not be read \(the request context names no brand/)).toHaveLength(1);
  });

  it("D11: the brand's workspace not found for its owner: the existing style could not be read", async () => {
    const ctx: BrandCtx = { client: fakeClient(null), ownerId: "u", workspace: { id: WS_A } };
    const pkg = await retrieveEditingContext(request(), { ...storeDeps(ctx, fakeClient(), { patternScope: "TEST scope" }), sequential: true });
    expect(count(pkg, "D1", { library: "brand", count: null })).toHaveLength(1);
    expect(constraintsWith(pkg, "missing_data", "could not be read (the brand's workspace was not found for its owner)")).toHaveLength(1);
    // The other libraries were read (no rows), so they say nothing.
    expect(count(pkg, "D1", { library: "preferences" })).toEqual([]);
  });

  it("D13: no niche scan scope: the brand's scan patterns are counted as not read", async () => {
    const ctx: BrandCtx = { client: fakeClient(), ownerId: "u", workspace: { id: WS_A } };
    const pkg = await retrieveEditingContext(request(), { ...storeDeps(ctx, fakeClient(), { patternScope: null }), sequential: true });
    expect(count(pkg, "D13", { stage: "load", library: "patterns", count: null })).toHaveLength(1);
    const withScope = await retrieveEditingContext(request(), { ...storeDeps(ctx, fakePatternSvc([]), { patternScope: "TEST scope" }), sequential: true });
    expect(count(withScope, "D13")).toEqual([]);
  });

  it("D9: a read that returns the API's row cap says rows may be missing", async () => {
    const many = Array.from({ length: 1000 }, (_, i) => prefOf("observed", `TEST b ${i}`, { pacing: { rhythm: "slow" } }, {}, WS_B));
    const pkg = await retrieveEditingContext(request(), deps({ prefs: many, techniques: [] }));
    expect(constraintsWith(pkg, "missing_data", /^Personal Editing DNA \(editing_preferences\) returned 1000 rows, the API's row cap/)).toHaveLength(1);
    expect(count(pkg, "D9", { stage: "load", library: "preferences", count: null })).toHaveLength(1);
    const fewer = await retrieveEditingContext(request(), deps({ prefs: many.slice(1), techniques: [] }));
    expect(count(fewer, "D9")).toEqual([]);
  });

  it("D17: the study Reels a study pattern does not list as evidence are counted", async () => {
    const left = Object.values(studyEvidenceLeftOut()).reduce((a, b) => a + b, 0);
    expect(left).toBeGreaterThan(0);
    const pkg = await retrieveEditingContext(request(), { ...deps({ techniques: [] }), loadPatterns: () => loadBrandPatterns(fakePatternSvc([]), null, WS_A) });
    expect(count(pkg, "D17", { stage: "load", library: "patterns", count: left })).toHaveLength(1);
  });

  it("D16: the loader caps nothing: all 45 of the brand's scan patterns reach retrieval", async () => {
    const rows = Array.from({ length: 45 }, (_, i) => scanRow(i, WS_A, "instagram"));
    const got = await loadBrandPatterns(fakePatternSvc(rows), "TEST scope", WS_A);
    expect(got.filter((p) => p.source === "scan")).toHaveLength(45);
  });
});

describe("the request (D30, D31, D48)", () => {
  it("D30: a bare instruction with no brief: a constraint and a record", async () => {
    const pkg = await retrieveEditingContext({ brandId: WS_A, instruction: "TEST do it" }, deps({ techniques: [] }));
    expect(constraintsWith(pkg, "missing_data", /^An instruction came without the brief's parts/)).toHaveLength(1);
    expect(items(pkg)).toContainEqual({ inventory: "D30", stage: "filter", library: "request", kind: "instruction", name: "instruction", rank: null, reason: "no brief came with it, so who wrote it is unknown and it was not used" });
  });

  it("D31: an instruction with a brief: ignored, with a constraint and a record", async () => {
    const pkg = await retrieveEditingContext(request({ instruction: "TEST do it" }), deps({ techniques: [] }));
    expect(constraintsWith(pkg, "missing_data", /^An instruction came with the brief's parts and was not used/)).toHaveLength(1);
    expect(items(pkg)).toContainEqual(expect.objectContaining({ inventory: "D31", kind: "instruction", rank: null }));
  });

  it("D48: projectOverrides outside the schema: a constraint naming the paths, and a record at project_instruction", async () => {
    const pkg = await retrieveEditingContext(request({ projectOverrides: { pacing: { rhythm: "warp" } } as unknown as StyleSpec }), deps({ techniques: [] }));
    expect(constraintsWith(pkg, "missing_data", /^This project's settings were not in the shared style schema and were not used: pacing\.rhythm/)).toHaveLength(1);
    expect(items(pkg)).toContainEqual({ inventory: "D48", stage: "filter", library: "request", kind: "project_overrides", name: "This project's instruction (projectOverrides)", rank: "project_instruction", reason: expect.stringContaining("pacing.rhythm") });
  });
});

describe("preferences (D32 to D38, D55)", () => {
  it("D32: another brand's and inactive preferences are counted, never named", async () => {
    const b = prefOf("explicit", "TEST SECRETB pref", { pacing: { rhythm: "fast" } }, {}, WS_B);
    const off = prefOf("explicit", "TEST deprecated pref", { pacing: { rhythm: "fast" } }, {}, WS_A, { status: "deprecated" });
    const pkg = await retrieveEditingContext(request(), deps({ prefs: [b, off], techniques: [] }));
    expect(count(pkg, "D32", { what: "preferences of another brand", count: 1 })).toHaveLength(1);
    expect(count(pkg, "D32", { what: "preferences that are not active", count: 1 })).toHaveLength(1);
    expect(JSON.stringify(pkg)).not.toContain("SECRETB");
    expect(JSON.stringify(pkg)).not.toContain("TEST deprecated pref");
  });

  it("D33: the existing style of another brand is counted", async () => {
    const detail = { video: { sheet: { direction: { pace: "fast" }, notes: ["TEST SECRETB note"], at: AT } } };
    const pkg = await retrieveEditingContext(request(), deps({ detail, detailWorkspace: WS_B, techniques: [] }));
    expect(count(pkg, "D33", { library: "brand", count: existingStylePreferences(detail, WS_B).length })).toHaveLength(1);
    expect(JSON.stringify(pkg)).not.toContain("SECRETB");
  });

  it("D34: temporary preferences of another project, or with no project in the request, are counted, never named", async () => {
    const other = prefOf("temporary", "TEST OTHERPROJ pace", { pacing: { rhythm: "fast" } }, { projectId: P2 });
    const mine = prefOf("temporary", "TEST OTHERPROJ mine", { pacing: { rhythm: "slow" } });
    const withProject = await retrieveEditingContext(request({ projectId: P1 }), deps({ prefs: [other, mine], techniques: [] }));
    expect(count(withProject, "D34", { library: "preferences", reason: "made for another project", count: 1 })).toHaveLength(1);
    const noProject = await retrieveEditingContext(request(), deps({ prefs: [other, mine], techniques: [] }));
    expect(count(noProject, "D34", { library: "preferences", reason: "the request names no project", count: 2 })).toHaveLength(1);
    expect(JSON.stringify(noProject)).not.toContain("OTHERPROJ");
  });

  it("D36: a platform-scoped confirmed preference with no platform: recorded, and the platform-unknown constraint counts it", async () => {
    const p = prefOf("explicit", "TEST tiktok captions", { captions: { case: "upper" } }, { platforms: ["tiktok"] });
    const o = prefOf("observed", "TEST tiktok handheld", { shots: { cameraMovement: "handheld" } }, { platforms: ["tiktok"] });
    const pkg = await retrieveEditingContext(request(), deps({ prefs: [p, o], techniques: [] }));
    expect(items(pkg)).toContainEqual({ inventory: "D36", stage: "filter", library: "preferences", kind: "stated", entryId: p.id, name: p.name, rank: "confirmed_preference", reason: "it applies to TikTok only and the request named no platform" });
    expect(items(pkg)).toContainEqual(expect.objectContaining({ inventory: "D36", kind: "observed", entryId: o.id, rank: "observed_preference" }));
    expect(constraintsWith(pkg, "missing_data", "The platform is unknown: the request named none. Made for particular platforms, so left out: 1 observed preference, 1 stated preference.")).toHaveLength(1);
    const known = await retrieveEditingContext(request({ platform: "instagram" }), deps({ prefs: [p], techniques: [] }));
    expect(items(known)).toContainEqual(expect.objectContaining({ inventory: "D36", entryId: p.id, reason: "it applies to TikTok only and this request is for Instagram" }));
  });

  it("D35: an inferred format-scoped preference counts in the format-unknown constraint", async () => {
    const p = prefOf("inferred", "TEST guess", { pacing: { rhythm: "fast" } }, { formats: ["educational"] });
    const pkg = await retrieveEditingContext(request(), deps({ prefs: [p], techniques: [] }));
    expect(items(pkg)).toContainEqual(expect.objectContaining({ inventory: "D35", kind: "inferred", entryId: p.id, rank: "hypothesis" }));
    expect(constraintsWith(pkg, "missing_data", "so left out: 1 inferred preference.")).toHaveLength(1);
  });

  it("D38: a rejection with no style value is still an avoid constraint", async () => {
    const p = { ...prefOf("rejected", "TEST no wobble", { pacing: { rhythm: "fast" } }), value: null } as unknown as Preference;
    const pkg = await retrieveEditingContext(request(), deps({ prefs: [p], techniques: [] }));
    expect(pkg.constraints.filter((c) => c.kind === "avoid" && c.provenance.entryId === p.id).map((c) => c.text)).toEqual(["The customer rejected: TEST no wobble (no style value is stored for it, so it decides no style path)"]);
  });

  it("D55: a preference's text says its platform scope", async () => {
    const p = prefOf("explicit", "TEST ig only", { captions: { case: "upper" } }, { platforms: ["instagram"] });
    const pkg = await retrieveEditingContext(request({ platform: "instagram" }), deps({ prefs: [p], techniques: [] }));
    expect(pkg.parts.personal_dna.find((i) => i.provenance.entryId === p.id)!.text).toContain("TEST ig only (on Instagram)");
  });
});

describe("techniques (D39 to D42, D51)", () => {
  it("D41: unnamed format-scoped techniques are counted, and the format-unknown constraint counts them", async () => {
    const t = tech("test-fmt-only", {}, { formats: ["educational"] });
    const pkg = await retrieveEditingContext(request(), deps({ techniques: [t] }));
    expect(count(pkg, "D41", { library: "techniques", reason: "the request named no format", count: 1 })).toHaveLength(1);
    expect(constraintsWith(pkg, "missing_data", "Made for particular formats, so left out: 1 technique.")).toHaveLength(1);
    const known = await retrieveEditingContext(request({ format: "talking_head" }), deps({ techniques: [t] }));
    expect(count(known, "D41", { reason: "made for other formats than the request's", count: 1 })).toHaveLength(1);
  });

  it("D42: unnamed platform-scoped techniques are counted, and the platform-unknown constraint counts them", async () => {
    const t = tech("test-plat-only", {}, { platforms: ["tiktok"] });
    const pkg = await retrieveEditingContext(request(), deps({ techniques: [t] }));
    expect(count(pkg, "D42", { library: "techniques", reason: "the request named no platform", count: 1 })).toHaveLength(1);
    expect(constraintsWith(pkg, "missing_data", "Made for particular platforms, so left out: 1 technique.")).toHaveLength(1);
    const known = await retrieveEditingContext(request({ platform: "instagram" }), deps({ techniques: [t] }));
    expect(count(known, "D42", { reason: "made for other platforms than the request's", count: 1 })).toHaveLength(1);
  });

  it("D51: a selected technique the editor cannot carry out says so", async () => {
    const t = tech("test-cannot", { pacing: { rhythm: "fast" } }, { name: "TEST cannot do", capabilities: [NONE_CAP] });
    const pkg = await retrieveEditingContext(request({ brief: { prompt: "TEST cannot do" } }), deps({ techniques: [t] }));
    expect(pkg.constraints.filter((c) => c.kind === "unsupported_capability" && c.text.startsWith(`Technique "test-cannot" is not executable`))).toHaveLength(1);
  });
});

describe("references and patterns (D44 to D47, D49)", () => {
  it("D45: an unchosen reference made in another format is counted", async () => {
    const r = refOf("pov", { format: "pov" });
    const pkg = await retrieveEditingContext(request({ format: "educational" }), deps({ refs: [r], techniques: [] }));
    expect(count(pkg, "D45", { library: "references", count: 1 })).toHaveLength(1);
  });

  it("D46: another brand's patterns are counted, never named", async () => {
    const theirs = { ...studyPatterns()[0], id: "TEST-SECRETB-pat", key: "scan:SECRETB", source: "scan", workspaceId: WS_B, technique: "TEST SECRETB pattern" } as BrandPattern;
    const pkg = await retrieveEditingContext(request(), { ...deps({ techniques: [] }), loadPatterns: async () => [theirs] });
    expect(count(pkg, "D46", { library: "patterns", count: 1 })).toHaveLength(1);
    expect(JSON.stringify(pkg)).not.toContain("SECRETB");
  });

  it("D49: a chosen reference's claims SOCIA could not see stay a constraint even when the budget removes it", async () => {
    const r = { ...refOf("claims", { availability: metadataOnly, format: null }), characteristics: { pacing: { rhythm: "fast" } } } as ReferenceVideo;
    const pkg = await retrieveEditingContext(request({ referenceIds: [r.id], maxChars: 0 }), deps({ refs: [r], techniques: [] }));
    expect(pkg.budget.omitted.some((o) => o.entryId === r.id)).toBe(true);
    expect(constraintsWith(pkg, "missing_data", "Reference TEST_claims claimed what SOCIA could not see or hear (pacing)")).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// The brand's existing style (D18 to D28, B1 to B3): confirmed values by name and in a constraint; read ones counted
// ---------------------------------------------------------------------------

const F_SHEET = "brand_detail.video.sheet";
const F_BRAND = "brand_detail.video.brand.style";
const F_VS = "brand_detail.videoStyle";
/** Everything a confirmed store can hold that is not translated, in one brand_detail. */
const DETAIL_CONFIRMED = {
  video: {
    sheet: {
      direction: { pace: "calm", Pace: "fast", zzz: "qqq" },
      notes: [`TEST long note ${"x".repeat(240)}`, ...Array.from({ length: 8 }, (_, i) => `TEST note ${i}`)],
      at: AT,
    },
    brand: { style: { font: "anton", textBox: "dark", captions: { position: "lower", size: "s", highlight: "#ff0000", box: true, uppercase: true, preset: "classic" }, accent: "#00ff00" } },
  },
  videoStyle: videoStyle(AT, { structure: { hooks: [] } }, { font: "comic", text: "red", palette: ["red", ...Array.from({ length: 9 }, (_, i) => `#00000${i}`)], logo: { spot: "top-left", what: "" }, background: "#123456" }, { cutsPer10s: -1, seconds: 1e7 }),
};
const CONFIRMED_RECORDS: [string, string, RegExp][] = [
  ["B1", `${F_SHEET}.direction.Pace`, /^Style sheet choice Pace: "fast"$/],
  ["B2", `${F_SHEET}.notes`, /^1 style sheet note past the 8th$/],
  ["B2", `${F_SHEET}.notes`, /^1 style sheet note over 200 characters$/],
  ["D19", `${F_SHEET}.direction.zzz`, /^Style sheet choice zzz: qqq$/],
  ["D22", `${F_BRAND}.captions.position`, /^Brand video style caption position lower$/],
  ["D22", F_BRAND, /^Brand video style caption size s, highlight #ff0000, accent #00ff00$/],
  ["D24", `${F_VS}.identity.font`, /^Video style font comic$/],
  ["D24", `${F_VS}.identity.text`, /^Video style text colour "red"$/],
  ["D25", `${F_VS}.identity.palette`, /^Video style palette "red"$/],
  ["D25", `${F_VS}.identity.palette`, /^Video style palette #000008$/],
  ["D26", `${F_VS}.identity.logo.spot`, /^Video style logo spot top-left$/],
  ["D28", `${F_VS}.identity`, /^Video style background #123456$/],
];
const DETAIL_BROKEN = { video: { sheet: { direction: { Bad: "x" }, notes: [] }, brand: { style: "TEST not a style" } }, videoStyle: { version: 2, confirmed_at: AT } };
const BROKEN_RECORDS: [string, string, RegExp][] = [
  ["D18", F_SHEET, /^The style sheet the person approved$/],
  ["B3", F_BRAND, /^The brand video style saved by the owner or an Admin$/],
  ["D23", F_VS, /^The video style the person confirmed$/],
];

describe("existing style the person set or confirmed: by name, at confirmed_preference, and in a constraint", () => {
  const check = (detail: unknown) => async ([inventory, field, what]: [string, string, RegExp]) => {
    const pkg = await retrieveEditingContext(request(), deps({ detail, techniques: [] }));
    const hit = items(pkg).filter((x) => x.inventory === inventory && x.entryId === field && what.test(x.name));
    expect(hit, `${inventory} ${field}`).toHaveLength(1);
    expect(hit[0]).toMatchObject({ stage: "load", library: "brand", kind: "confirmed", rank: "confirmed_preference" });
    expect(hit[0].reason.length).toBeGreaterThan(10);
    expect(pkg.constraints.filter((c) => c.kind === "missing_data" && c.provenance.entryId === field && c.text === `${hit[0].name} (set or confirmed by the person) was not used: ${hit[0].reason}.`)).toHaveLength(1);
  };
  it.each(CONFIRMED_RECORDS)("%s %s", (...a) => check(DETAIL_CONFIRMED)(a));
  it.each(BROKEN_RECORDS)("%s %s", (...a) => check(DETAIL_BROKEN)(a));
});

describe("existing style SOCIA only read, or a default nobody chose: counted", () => {
  const read = { videoStyle: videoStyle(null, { structure: { hooks: [] } }, { font: "comic", text: "red", palette: ["red", ...Array.from({ length: 9 }, (_, i) => `#00000${i}`)], logo: { spot: "bottom-right", what: "" }, background: "#123456" }, { cutsPer10s: -1, seconds: 1e7 }) };
  const READ = "values SOCIA read for the brand's existing style";
  it.each([["D24", 2], ["D25", 2], ["D26", 1], ["D27", 1], ["D28", 2], ["D20", 1]] as const)("%s: %i counted", async (inventory, n) => {
    const pkg = await retrieveEditingContext(request(), deps({ detail: read, techniques: [] }));
    expect(count(pkg, inventory, { stage: "load", library: "brand", what: READ }).reduce((a, c) => a + (c.count ?? 0), 0)).toBe(n);
    expect(items(pkg).filter((x) => x.library === "brand")).toEqual([]);
  });

  it("D23: a video style that cannot be read and was not confirmed is counted", async () => {
    const pkg = await retrieveEditingContext(request(), deps({ detail: { videoStyle: { version: 2 } }, techniques: [] }));
    expect(count(pkg, "D23", { library: "brand", what: READ, count: 1 })).toHaveLength(1);
  });

  it("B3: brand video style fields with a default are counted and not carried as the person's", async () => {
    const pkg = await retrieveEditingContext(request(), deps({ detail: { video: { brand: { style: { font: "anton" } } } }, techniques: [] }));
    expect(count(pkg, "B3", { library: "brand", what: "brand video style fields with a default", count: 5 })).toHaveLength(1);
    const typo = pkg.parts.personal_dna.find((i) => i.provenance.entryId === `${F_BRAND}.text`)!;
    expect(typo.text).toContain("Brand video style: font anton");
    expect(typo.text).not.toContain("text box");
    expect(pkg.parts.personal_dna.some((i) => i.provenance.entryId === `${F_BRAND}.captions`)).toBe(false);
  });
});

// ===========================================================================
// 2. Accounting property: from the loaders to the package, every loaded item is somewhere
// ===========================================================================

/** mulberry32: a small seeded generator, so every run makes the same cases. */
function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, int: (n: number) => Math.floor(next() * n), pick: <T>(xs: readonly T[]): T => xs[Math.floor(next() * xs.length)], chance: (p: number) => next() < p };
}
type Rng = ReturnType<typeof rng>;
function shuffled<T>(xs: readonly T[], r: Rng): T[] {
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) { const j = r.int(i + 1); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

const VALUES: ((r: Rng) => StyleSpec)[] = [
  (r) => ({ pacing: { rhythm: r.pick(["slow", "steady", "fast"] as const) } }),
  (r) => ({ captions: { case: r.pick(["upper", "as_spoken"] as const) } }),
  (r) => ({ shots: { cameraMovement: r.pick(["static", "handheld", "smooth"] as const) } }),
  (r) => ({ transitions: { frequency: r.pick(["minimal", "moderate", "frequent"] as const) } }),
];
const FORMATS_USED = ["educational", "talking_head", "cinematic"] as const;
const WORDS = ["kiwi", "lime", "fig", "date", "yuzu", "pomelo"];
const rankOfPref = (p: Preference, projectId: string | null): ConflictRank =>
  p.kind === "rejected" ? "confirmed_preference" : p.kind === "temporary" && projectId && p.projectId === projectId ? "project_instruction"
    : p.confidence === "confirmed" ? "confirmed_preference" : p.kind === "inferred" ? "hypothesis" : "observed_preference";
const kindOfPref = (p: Preference) => (p.kind === "rejected" ? "rejection" : p.kind === "explicit" ? "stated" : p.kind);
const techRankOf = (t: Technique): ConflictRank => (["hypothesis", "inferred", "missing"].includes(t.evidenceClass) ? "hypothesis" : "professional_principle");

/**
 * Where each loaded item must end up, from how the generator made it (not from retrieve.ts): `present` (an item in the
 * package or budget.omitted; a rejection in an avoid constraint), `filtered` (filtered.items, with this inventory and
 * rank), or `counted` (only in filtered.counts, under this inventory).
 */
type Fate = { lib: "preferences" | "brand" | "techniques" | "references" | "patterns"; fate: "present" | "avoid" | "filtered" | "counted"; inventory?: string; rank?: ConflictRank; kind?: string; protected: boolean; name: string };

type Case = {
  input: RetrieveInput; prefs: Preference[]; techniques: Technique[]; refs: ReferenceVideo[]; patterns: BrandPattern[];
  detail: { workspaceId: string; detail: unknown } | null; throws: Set<string>; fates: Map<string, Fate>; overridesBroken: boolean;
};

function genDetail(r: Rng, secret: boolean): unknown {
  const tag = secret ? "SECRETB" : "TEST";
  const video: Record<string, unknown> = {};
  if (r.chance(0.6)) {
    if (r.chance(0.15)) video.sheet = { direction: { Bad: "x" }, notes: [] };
    else {
      const direction: Record<string, string> = {};
      if (r.chance(0.6)) direction.pace = r.pick(["calm", "steady", "fast", "zippy"]);
      if (r.chance(0.4)) direction.look = r.pick(["natural", "cinematic", "bright"]);
      if (r.chance(0.3)) direction.music = r.pick(["calm", "upbeat"]);
      if (r.chance(0.2)) direction.Pace = "fast";
      if (r.chance(0.2)) direction.zzz = "qqq";
      const notes = Array.from({ length: r.int(11) }, (_, k) => `${tag} note ${k}${r.chance(0.15) ? " long".repeat(60) : ""}`);
      video.sheet = { direction, notes, at: AT };
    }
  }
  if (r.chance(0.5)) {
    if (r.chance(0.1)) video.brand = { style: `${tag} not a style` };
    else {
      const style: Record<string, unknown> = {};
      if (r.chance(0.7)) style.font = r.pick(["anton", "inter", "kaushan", "nope"]);
      if (r.chance(0.6)) style.textBox = r.pick(["dark", "none", "accent", "light"]);
      if (r.chance(0.4)) style.accent = r.pick(["#5b4bd6", "#ABCDEF"]);
      const captions: Record<string, unknown> = {};
      if (r.chance(0.6)) captions.position = r.pick(["top", "bottom", "lower", "middle"]);
      if (r.chance(0.4)) captions.size = r.pick(["s", "m", "l"]);
      if (r.chance(0.4)) captions.box = r.chance(0.5);
      if (r.chance(0.4)) captions.uppercase = r.chance(0.5);
      if (r.chance(0.5)) captions.preset = r.pick(["classic", "boxed", "pop"]);
      if (r.chance(0.3)) captions.highlight = "#ffd60a";
      if (Object.keys(captions).length) style.captions = captions;
      video.brand = { style };
    }
  }
  const out: Record<string, unknown> = {};
  if (Object.keys(video).length) out.video = video;
  if (r.chance(0.5)) {
    out.videoStyle = r.chance(0.1) ? { version: 2, ...(r.chance(0.5) ? { confirmed_at: AT } : {}) } : videoStyle(r.chance(0.5) ? AT : null, r.chance(0.4) ? { structure: { hooks: [] } } : {}, {
      font: r.pick(["condensed", "sans", "comic"]), text: r.pick(["#FFFFFF", "red", ""]),
      palette: r.chance(0.3) ? ["red", ...Array.from({ length: 9 }, (_, i) => `#00000${i}`)] : ["#111111"],
      logo: { spot: r.pick(["none", "top-left", "top", "center", "bottom-right"]), what: r.chance(0.3) ? `${tag} logo` : "" },
      background: r.chance(0.3) ? "#123456" : "",
    }, { cutsPer10s: r.pick([2.5, -1, 1000]), seconds: r.pick([22, 1e7]) });
  }
  return Object.keys(out).length ? out : null;
}

function generate(seed: number): Case {
  const r = rng(seed);
  const fates = new Map<string, Fate>();
  const format = r.pick([null, null, "educational", "talking_head"] as const);
  const platform = r.pick([null, "instagram", "tiktok"] as const);
  const projectId = r.chance(0.7) ? P1 : null;
  const styleCategories: StyleCategory[] | undefined = r.chance(0.25) ? r.pick([["pacing", "captions"], ["shots"], ["typography", "color"]] as StyleCategory[][]) : undefined;
  const techniqueCategories: TechniqueCategory[] | undefined = r.chance(0.25) ? r.pick([["cutting"], ["typography", "captions"], ["transitions", "cutting"]] as TechniqueCategory[][]) : undefined;
  // With no brief there are no words of the person's, so nothing is named (a bare instruction is never read).
  const noBrief = r.chance(0.08);
  const throws = new Set<string>();
  for (const lib of ["preferences", "techniques", "references", "patterns", "brand"]) if (r.chance(0.04)) throws.add(lib);

  // Library 1: this brand's preferences of every kind and scope, another brand's, another project's.
  const prefs: Preference[] = [];
  for (let i = r.int(14); i > 0; i--) {
    const kind = r.pick(["explicit", "explicit", "observed", "inferred", "temporary", "rejected"] as const);
    const value = r.pick(VALUES)(r);
    const formats = r.chance(0.35) ? [r.pick(FORMATS_USED)] : [];
    const platforms = r.chance(0.25) ? [r.pick(["instagram", "tiktok"] as const)] : [];
    const otherProject = kind === "temporary" && r.chance(0.3);
    const name = `TEST ${otherProject ? "OTHERPROJ" : "pref"} ${seed} ${i} ${r.pick(WORDS)}`;
    const p0 = prefOf(kind, name, value, { formats, platforms, ...(otherProject ? { projectId: P2 } : {}) }, WS_A, { status: r.chance(0.1) ? "deprecated" : "active", updatedAt: `2026-11-${String(10 + r.int(19)).padStart(2, "0")}T00:00:00.000Z` });
    const p = kind === "rejected" && r.chance(0.2) ? ({ ...p0, value: null } as unknown as Preference) : p0;
    prefs.push(p);
    const fate = ((): Omit<Fate, "lib" | "protected" | "name"> => {
      if (p.status !== "active") return { fate: "counted", inventory: "D32" };
      if (p.kind === "temporary" && (!projectId || p.projectId !== projectId)) return { fate: "counted", inventory: "D34" };
      const rank = rankOfPref(p, projectId);
      const kindName = kindOfPref(p);
      if (p.formats.length && (!format || !p.formats.includes(format))) return { fate: "filtered", inventory: "D35", rank, kind: kindName };
      if (p.platforms.length && (!platform || !p.platforms.includes(platform))) return { fate: "filtered", inventory: "D36", rank, kind: kindName };
      if (styleCategories && !styleCategories.includes(p.category)) return { fate: "filtered", inventory: "D37", rank, kind: kindName };
      return { fate: p.kind === "rejected" ? "avoid" : "present", rank };
    })();
    // What the person stated or confirmed for this brand (withdrawn ones and another project's are not).
    const isProtected = p.status === "active" && (p.kind === "explicit" || p.kind === "rejected" || (p.kind === "temporary" && !!projectId && p.projectId === projectId));
    fates.set(p.id, { lib: "preferences", protected: isProtected, name, ...fate });
  }
  for (let i = r.int(4); i > 0; i--) {
    const p = prefOf(r.pick(["explicit", "observed"] as const), `TEST SECRETB pref ${seed} ${i}`, r.pick(VALUES)(r), {}, WS_B);
    prefs.push(p);
    fates.set(p.id, { lib: "preferences", fate: "counted", inventory: "D32", protected: false, name: p.name });
  }

  // The brand's existing style, this brand's or (rarely) another brand's.
  const detailWs = r.chance(0.12) ? WS_B : WS_A;
  const raw = genDetail(r, detailWs === WS_B);
  const detail = raw ? { workspaceId: detailWs, detail: raw } : null;
  if (detail) {
    for (const p of existingStylePreferences(raw, detailWs)) {
      const confirmed = p.confidence === "confirmed";
      // The existing style holds explicit (approved or confirmed) and observed preferences only, never inferred ones.
      const rank: ConflictRank = confirmed ? "confirmed_preference" : "observed_preference";
      // An existing-style preference the person approved or confirmed is recorded as "confirmed"; one SOCIA read, "observed".
      const fate: Omit<Fate, "lib" | "protected" | "name"> = detailWs !== WS_A ? { fate: "counted", inventory: "D33" }
        : styleCategories && p.category && !styleCategories.includes(p.category) ? { fate: "filtered", inventory: "D37", rank, kind: p.kind === "observed" ? "observed" : "confirmed" }
        : { fate: "present", rank };
      fates.set(p.id, { lib: "brand", protected: detailWs === WS_A && confirmed, name: p.name, ...fate });
    }
  }

  // Library 2: the seed and generated techniques: named, deprecated, off-category, scoped.
  const techniques: Technique[] = [...seedTechniques()];
  const named: string[] = [];
  for (let i = r.int(12); i > 0; i--) {
    const isNamed = r.chance(0.35);
    const name = `TEST ${isNamed ? "named" : "gen"} ${r.pick(WORDS)} ${seed} ${i}`;
    const t = tech(`test-t-${seed}-${i}`, r.chance(0.5) ? r.pick(VALUES)(r) : {}, {
      name, status: r.chance(0.2) ? "deprecated" : "active", category: r.pick(["cutting", "typography", "transitions"] as const),
      formats: r.chance(0.4) ? [r.pick(FORMATS_USED)] : [], platforms: r.chance(0.3) ? [r.pick(["instagram", "tiktok"] as const)] : [],
      evidenceClass: r.pick(["professional_principle", "hypothesis", "statistical_association"] as const),
    });
    techniques.push(t);
    if (isNamed) named.push(name);
  }
  for (const t of techniques) {
    const isNamed = !noBrief && named.includes(t.name);
    const notActive = t.status !== "active";
    const offCategory = !!techniqueCategories && !techniqueCategories.includes(t.category);
    // An editor rule (reach "editor_rule", the seed's since branch ws-rules) is held apart before any filter: counted
    // under D67 (D39 when deprecated), never named, never in the package (it is in pkg.editorRules, checked below).
    // A combination of techniques (Phase 4) likewise: counted under D68 (D39 when deprecated), only ever a group in pkg.combinations.
    const fate: Omit<Fate, "lib" | "protected" | "name"> = t.reach === "editor_rule" ? { fate: "counted", inventory: notActive ? "D39" : "D67" }
      : t.combination ? { fate: "counted", inventory: notActive ? "D39" : "D68" }
      // A staged technique, while staged knowledge is not released (the default here): counted under D69 (D39 when deprecated).
      : t.reach === "staged" ? { fate: "counted", inventory: notActive ? "D39" : "D69" }
      : notActive || offCategory
      ? (isNamed ? { fate: "filtered", inventory: notActive ? "D39" : "D40", rank: techRankOf(t), kind: "named_technique" } : { fate: "counted", inventory: notActive ? "D39" : "D40" })
      : !isNamed && t.formats.length && (!format || !t.formats.includes(format)) ? { fate: "counted", inventory: "D41" }
      : !isNamed && t.platforms.length && (!platform || !t.platforms.includes(platform)) ? { fate: "counted", inventory: "D42" }
      : { fate: "present" };
    fates.set(t.id, { lib: "techniques", protected: isNamed && t.reach !== "editor_rule" && t.reach !== "staged" && !t.combination, name: t.name, ...fate });
  }

  // Library 3: this brand's references (chosen or not, outdated, formats, metadata only), another brand's, unknown ids.
  const refs: ReferenceVideo[] = [];
  const chosenIds: string[] = [];
  for (let i = r.int(10); i > 0; i--) {
    const chosen = r.chance(0.35);
    const outdated = r.chance(0.2);
    const footage = r.chance(0.8);
    const x = refOf(`r_${seed}_${i}`, {
      analysisStatus: outdated ? "outdated" : "completed", format: r.pick([null, ...FORMATS_USED]), availability: footage ? seen : metadataOnly,
      characteristics: footage && r.chance(0.6) ? r.pick(VALUES)(r) : {}, industry: r.pick([null, "restaurant"]),
    });
    refs.push(x);
    if (chosen) chosenIds.push(x.id);
    const fate: Omit<Fate, "lib" | "protected" | "name"> = outdated
      ? (chosen ? { fate: "filtered", inventory: "D7", rank: "competitive_pattern", kind: "chosen_reference" } : { fate: "counted", inventory: "D7" })
      : !chosen && format && x.format && x.format !== format ? { fate: "counted", inventory: "D45" }
      : { fate: "present" };
    fates.set(x.id, { lib: "references", protected: chosen, name: `@${x.accountHandle}`, ...fate });
  }
  for (let i = r.int(3); i > 0; i--) {
    const x = refOf(`SECRETB_${seed}_${i}`, { characteristics: r.pick(VALUES)(r) }, WS_B);
    refs.push(x);
    if (r.chance(0.4)) chosenIds.push(x.id);
    fates.set(x.id, { lib: "references", fate: "counted", inventory: "D44", protected: false, name: x.accountHandle! });
  }
  if (r.chance(0.2)) chosenIds.push(`99999999-0000-4000-8000-${String(seed).padStart(12, "0")}`);

  // Patterns: this brand's scan patterns for any platform, another brand's, SOCIA's study patterns.
  const patterns: BrandPattern[] = [];
  for (let i = r.int(8); i > 0; i--) {
    const p = { ...studyPatterns()[0], id: `test-pat-${seed}-${i}`, key: `scan:test-${seed}-${i}`, source: "scan", workspaceId: r.chance(0.5) ? WS_A : null, platform: r.pick(["any", "instagram", "tiktok"]), technique: `TEST pattern ${seed} ${i}`, evidenceLeftOut: undefined } as BrandPattern;
    patterns.push(p);
  }
  for (let i = r.int(3); i > 0; i--) {
    patterns.push({ ...studyPatterns()[0], id: `test-patb-${seed}-${i}`, key: `scan:SECRETB-${seed}-${i}`, source: "scan", workspaceId: WS_B, technique: `TEST SECRETB pattern ${seed} ${i}` } as BrandPattern);
  }
  if (r.chance(0.5)) { const left = studyEvidenceLeftOut(); patterns.push(...studyPatterns().map((p) => ({ ...p, evidenceLeftOut: left[p.key] ?? 0 }))); }
  for (const p of patterns) {
    const id = p.id ?? p.key;
    const theirs = !!p.workspaceId && p.workspaceId !== WS_A;
    fates.set(id, { lib: "patterns", protected: false, name: p.technique, ...(theirs ? { fate: "counted", inventory: "D46" } : platform && p.platform !== "any" && p.platform !== platform ? { fate: "counted", inventory: "D47" } : { fate: "present" }) });
  }

  // The request: the person's words (naming techniques), a bare instruction sometimes, project settings (valid or not).
  const prompt = ["TEST a video", ...named.map((n) => `use ${n}`)].join(", ");
  const overridesBroken = r.chance(0.3) && r.chance(0.3);
  const overrides = overridesBroken ? ({ pacing: { rhythm: "warp" } } as unknown as StyleSpec) : r.chance(0.3) ? r.pick(VALUES)(r) : null;
  const input: RetrieveInput = {
    brandId: WS_A, format, platform, projectId, referenceIds: chosenIds, styleCategories, techniqueCategories,
    ...(noBrief ? { instruction: prompt } : { brief: { prompt, ...(r.chance(0.3) ? { guide: "TEST_GUIDE keep it short" } : {}) }, ...(r.chance(0.12) ? { instruction: "TEST bare" } : {}) }),
    ...(overrides ? { projectOverrides: overrides } : {}),
    maxChars: r.pick([0, 400, 1500, 4000, 1e9]),
  };
  // A library that throws loads nothing: its rows are not loaded items.
  const lost = (lib: string) => throws.has(lib === "brand" ? "brand" : lib);
  for (const [id, f] of fates) if (lost(f.lib)) fates.delete(id);
  return { input, prefs, techniques, refs, patterns, detail, throws, fates, overridesBroken };
}

const depsOf = (c: Case, r?: Rng, sequential = false): RetrievalDeps => {
  const fail = (lib: string) => async (): Promise<never> => { throw new Error(`TEST ${lib} outage`); };
  const sh = <T,>(xs: T[]) => (r ? shuffled(xs, r) : xs);
  return {
    loadPreferences: c.throws.has("preferences") ? fail("preferences") : async () => sh(c.prefs),
    loadTechniques: c.throws.has("techniques") ? fail("techniques") : async () => sh(c.techniques),
    loadReferences: c.throws.has("references") ? fail("references") : async () => sh(c.refs),
    loadPatterns: c.throws.has("patterns") ? fail("patterns") : async () => sh(c.patterns),
    loadBrandDetail: c.throws.has("brand") ? fail("brand") : async () => c.detail,
    today: () => new Date("2026-11-29T12:00:00.000Z"),
    sequential,
  };
};

/** The inventories each library counts loaded items under (never named). */
const COUNTED: Record<Fate["lib"], string[]> = { preferences: ["D32", "D34"], brand: ["D33", "D34"], techniques: ["D39", "D40", "D41", "D42", "D67", "D68", "D69"], references: ["D7", "D44", "D45"], patterns: ["D46", "D47"] };
const EXISTING_DROPS = new Set(["D18", "D19", "D20", "D21", "D22", "D23", "D24", "D25", "D26", "D27", "D28", "B1", "B2", "B3"]);
const libOfPart: Record<string, Fate["lib"][]> = { personal_dna: ["preferences", "brand"], professional: ["techniques"], competitive: ["references", "patterns"] };

function checkAccounting(c: Case, pkg: EditingContextPackage, label: string) {
  const inParts = new Set(everyItem(pkg).filter((i) => i.provenance.entryId).map((i) => `${i.provenance.library}|${i.provenance.entryId}`));
  const omitted = new Set(pkg.budget.omitted.filter((o) => o.role !== "attached" && o.entryId).map((o) => `${o.part}|${o.entryId}`));
  const avoid = new Set(pkg.constraints.filter((c2) => c2.kind === "avoid" && c2.provenance.entryId).map((c2) => c2.provenance.entryId!));
  const filteredBy = new Map<string, FilteredItem[]>();
  for (const x of items(pkg)) if (x.entryId) filteredBy.set(x.entryId, [...(filteredBy.get(x.entryId) ?? []), x]);
  const partOf: Record<Fate["lib"], string> = { preferences: "personal_dna", brand: "personal_dna", techniques: "professional", references: "competitive", patterns: "competitive" };
  const provLib: Record<Fate["lib"], string> = { preferences: "preferences", brand: "brand", techniques: "techniques", references: "references", patterns: "patterns" };

  const tallies: Record<Fate["lib"], { loaded: number; present: number; filtered: number; counted: Record<string, number> }> = {
    preferences: { loaded: 0, present: 0, filtered: 0, counted: {} }, brand: { loaded: 0, present: 0, filtered: 0, counted: {} },
    techniques: { loaded: 0, present: 0, filtered: 0, counted: {} }, references: { loaded: 0, present: 0, filtered: 0, counted: {} }, patterns: { loaded: 0, present: 0, filtered: 0, counted: {} },
  };
  for (const [id, f] of c.fates) {
    const t = tallies[f.lib];
    t.loaded++;
    const kept = inParts.has(`${provLib[f.lib]}|${id}`);
    const gone = omitted.has(`${partOf[f.lib]}|${id}`);
    // The existing style's untranslated values are records of their own (a field can share an id with a preference).
    const rec = (filteredBy.get(id) ?? []).filter((x) => x.library === provLib[f.lib] && !EXISTING_DROPS.has(x.inventory));
    const where = `${label}: ${f.lib} ${id} (${f.name}) expected ${f.fate}${f.inventory ? ` ${f.inventory}` : ""}`;
    // Never in two places at once.
    expect(kept && gone, `${where}: both kept and omitted`).toBe(false);
    if (f.fate === "present") {
      expect(kept || gone, `${where}: absent from the package and budget.omitted`).toBe(true);
      expect(rec, `${where}: also in filtered`).toEqual([]);
      t.present++;
    } else if (f.fate === "avoid") {
      expect(avoid.has(id), `${where}: no avoid constraint`).toBe(true);
      expect(kept || gone || rec.length > 0, `${where}: a rejection is not an item`).toBe(false);
      t.present++;
    } else if (f.fate === "filtered") {
      expect(rec, `${where}: filtered records`).toEqual([expect.objectContaining({ inventory: f.inventory, stage: "filter", rank: f.rank, kind: f.kind, entryId: id })]);
      expect(rec[0].reason.length, `${where}: reason`).toBeGreaterThan(10);
      expect(kept || gone, `${where}: filtered yet in the package`).toBe(false);
      // A rejection left out for a scope the request did not name stands as an avoid constraint; one for another known scope does not.
      if (f.kind === "rejection") expect(avoid.has(id), `${where}: avoid for a scope not named`).toBe(rec[0].reason.includes("the request named no"));
      t.filtered++;
    } else {
      // Another brand's row the person chose is named only by the id they sent (checked below with the chosen references).
      const named = rec.filter((x) => !(f.inventory === "D44" && x.kind === "chosen_reference" && x.name === `Reference ${id}`));
      expect(kept || gone || named.length > 0 || avoid.has(id), `${where}: counted items are never named`).toBe(false);
      t.counted[f.inventory!] = (t.counted[f.inventory!] ?? 0) + 1;
    }
  }
  // Counts reconcile per library: loaded = kept + omitted + filtered items + counted, and each count is exactly what was dropped there.
  for (const [lib, t] of Object.entries(tallies) as [Fate["lib"], (typeof tallies)[Fate["lib"]]][]) {
    const recorded: Record<string, number> = {};
    for (const x of counts(pkg)) {
      if (x.library !== provLib[lib] || !COUNTED[lib].includes(x.inventory)) continue;
      expect(x.count, `${label}: ${lib} ${x.inventory} has a number`).not.toBeNull();
      recorded[x.inventory] = (recorded[x.inventory] ?? 0) + (x.count ?? 0);
    }
    expect(recorded, `${label}: ${lib} counts`).toEqual(t.counted);
    const sum = Object.values(recorded).reduce((a, b) => a + b, 0);
    expect(t.present + t.filtered + sum, `${label}: ${lib} reconciles`).toBe(t.loaded);
  }
  // Nothing in a library part comes from nowhere: every kept or omitted library item is a loaded one.
  for (const i of everyItem(pkg)) {
    const libs = libOfPart[i.part];
    if (!libs || !i.provenance.entryId || i.part === "capabilities") continue;
    expect(c.fates.has(i.provenance.entryId), `${label}: ${i.part} ${i.provenance.entryId} not loaded`).toBe(true);
  }

  // Editor rules: every active one loaded is held in pkg.editorRules, and nothing else is.
  if (!c.throws.has("techniques")) expect((pkg.editorRules ?? []).map((r) => r.id), `${label}: editor rules`).toEqual(c.techniques.filter((t) => t.reach === "editor_rule" && t.status === "active").map((t) => t.id).sort());
  // What the person stated, chose, named or confirmed is never only counted, and has a real rank where it is filtered.
  for (const [id, f] of c.fates) if (f.protected) expect(f.fate === "counted", `${label}: protected ${id} counted`).toBe(false);
  // Chosen references: every id the person sent is in the package, budget.omitted or filtered.items (named by the id sent when not this brand's).
  for (const id of c.input.referenceIds ?? []) {
    const somewhere = inParts.has(`references|${id}`) || omitted.has(`competitive|${id}`) || items(pkg).some((x) => x.kind === "chosen_reference" && x.entryId === id);
    expect(somewhere, `${label}: chosen reference ${id}`).toBe(true);
    const f = c.fates.get(id);
    if (!f || f.inventory === "D44") {
      const rec = items(pkg).filter((x) => x.entryId === id);
      expect(rec, `${label}: chosen ${id} not this brand's`).toEqual([expect.objectContaining({ kind: "chosen_reference", name: `Reference ${id}`, rank: "competitive_pattern", inventory: c.throws.has("references") ? "D1" : "D6" })]);
    }
  }
  // The request's own: a bare instruction and broken project settings are recorded.
  const bare = !!c.input.instruction;
  expect(items(pkg).filter((x) => x.kind === "instruction").map((x) => x.inventory), `${label}: instruction`).toEqual(bare ? [c.input.brief ? "D31" : "D30"] : []);
  if (c.input.projectOverrides) {
    if (c.overridesBroken) expect(items(pkg), `${label}: overrides`).toContainEqual(expect.objectContaining({ inventory: "D48", kind: "project_overrides", rank: "project_instruction" }));
    else expect(pkg.parts.customer_instructions.some((i) => i.text.startsWith("For this project only:")), `${label}: overrides kept`).toBe(true);
  }

  // The existing style: every value not translated is named and said (confirmed) or counted (read), this brand's only.
  if (c.detail && !c.throws.has("brand")) {
    const drops = readExistingStyle(c.detail.detail, c.detail.workspaceId).dropped;
    const brandItems = items(pkg).filter((x) => EXISTING_DROPS.has(x.inventory));
    const brandCounts = counts(pkg).filter((x) => EXISTING_DROPS.has(x.inventory)).reduce((a, x) => a + (x.count ?? 0), 0);
    if (c.detail.workspaceId !== WS_A) {
      expect(brandItems, `${label}: another brand's style named`).toEqual([]);
      expect(brandCounts).toBe(0);
    } else {
      const confirmed = drops.filter((d) => d.confirmed);
      expect(brandItems.map((x) => `${x.inventory}|${x.entryId}|${x.name}`).sort(), `${label}: confirmed drops`).toEqual(confirmed.map((d) => `${d.inventory}|${d.field}|${d.what}`).sort());
      for (const x of brandItems) {
        expect(x, `${label}: ${x.inventory}`).toMatchObject({ stage: "load", library: "brand", kind: "confirmed", rank: "confirmed_preference" });
        expect(pkg.constraints.some((k) => k.kind === "missing_data" && k.provenance.entryId === x.entryId && k.text.startsWith(x.name)), `${label}: ${x.inventory} constraint`).toBe(true);
      }
      expect(brandCounts, `${label}: read drops counted`).toBe(drops.length - confirmed.length);
    }
  }
  // Libraries that could not be read say so.
  const LIB_NAME: Record<string, string> = { preferences: "preferences", techniques: "techniques", references: "references", patterns: "patterns", brand: "brand" };
  for (const lib of c.throws) expect(count(pkg, "D1", { library: LIB_NAME[lib] as FilteredCount["library"], count: null }), `${label}: D1 ${lib}`).toHaveLength(1);

  // Every record is well formed.
  for (const x of items(pkg)) {
    expect(["load", "filter"], `${label}: stage`).toContain(x.stage);
    expect(x.reason.trim().length, `${label}: reason of ${x.inventory}`).toBeGreaterThan(0);
    expect(x.name.trim().length).toBeGreaterThan(0);
  }
  for (const x of counts(pkg)) {
    expect(x.count === null || x.count > 0, `${label}: count ${x.inventory} ${x.count}`).toBe(true);
    expect(x.reason.trim().length).toBeGreaterThan(0);
  }

  // Another brand's rows and another project's temporary preferences are never named anywhere in the package.
  const all = JSON.stringify(pkg);
  expect(all.includes("SECRETB"), `${label}: another brand named`).toBe(false);
  expect(all.includes("OTHERPROJ"), `${label}: another project named`).toBe(false);
}

describe("2. accounting property: from the loaders to the package", () => {
  it("520 seeded cases: every loaded item is kept, omitted, filtered with its rank, or counted; counts reconcile; nothing of another brand is named", async () => {
    const seenFates: Record<string, number> = {};
    const seenProtectedFiltered: Record<string, number> = {};
    let throwsSeen = 0, omittedSeen = 0, avoidScoped = 0;
    for (let seed = 1; seed <= 520; seed++) {
      const c = generate(seed);
      const pkg = await retrieveEditingContext(c.input, depsOf(c));
      checkAccounting(c, pkg, `seed ${seed}`);
      // The loaders in any order, together or one after another: the same package.
      const again = await retrieveEditingContext(c.input, depsOf(c, rng(seed * 7919), seed % 2 === 0));
      expect(strip(again), `seed ${seed} shuffled`).toEqual(strip(pkg));
      for (const f of c.fates.values()) {
        seenFates[`${f.lib}:${f.fate}${f.inventory ? `:${f.inventory}` : ""}`] = (seenFates[`${f.lib}:${f.fate}${f.inventory ? `:${f.inventory}` : ""}`] ?? 0) + 1;
        if (f.protected && f.fate === "filtered") seenProtectedFiltered[`${f.lib}:${f.inventory}`] = (seenProtectedFiltered[`${f.lib}:${f.inventory}`] ?? 0) + 1;
        if (f.kind === "rejection") avoidScoped++;
      }
      if (c.throws.size) throwsSeen++;
      if (pkg.budget.omitted.length) omittedSeen++;
    }
    // The generator reaches every place, more than ten times each.
    const expected = [
      "preferences:present", "preferences:avoid", "preferences:filtered:D35", "preferences:filtered:D36", "preferences:filtered:D37", "preferences:counted:D32", "preferences:counted:D34",
      "brand:present", "brand:filtered:D37", "brand:counted:D33",
      "techniques:present", "techniques:filtered:D39", "techniques:filtered:D40", "techniques:counted:D39", "techniques:counted:D40", "techniques:counted:D41", "techniques:counted:D42", "techniques:counted:D67",
      "references:present", "references:filtered:D7", "references:counted:D7", "references:counted:D44", "references:counted:D45",
      "patterns:present", "patterns:counted:D46", "patterns:counted:D47",
    ];
    for (const k of expected) expect(seenFates[k] ?? 0, k).toBeGreaterThan(10);
    for (const k of ["preferences:D35", "preferences:D36", "preferences:D37", "techniques:D39", "techniques:D40", "references:D7"]) expect(seenProtectedFiltered[k] ?? 0, k).toBeGreaterThan(10);
    expect(throwsSeen).toBeGreaterThan(10);
    expect(omittedSeen).toBeGreaterThan(100);
    expect(avoidScoped).toBeGreaterThan(10);
  }, 60_000);
});
