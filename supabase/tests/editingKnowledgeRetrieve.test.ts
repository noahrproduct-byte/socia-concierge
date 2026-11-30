// Retrieval through the store on the real migrations (PGlite): the libraries
// are read with each brand's own context (store.ts filters plus row-level
// security), the seed techniques from editing-knowledge-seed.sql, the existing
// style from workspaces.brand_detail and the patterns from edit_patterns.
//
// Covers test B's isolation through retrieval, test C through the store, and
// the TEST Brand A / TEST Brand B demonstration items 2 to 6:
//   2 each brand gets only its own preferences
//   3 professional knowledge is retrieved (the same shared library for both)
//   4 competitive references and patterns are retrieved, the brand's own only
//   5 an explicit instruction for this project beats an inferred preference
//   6 a technique the editor cannot carry out is identified
// Every record here is synthetic: "TEST" in its name or handle, is_synthetic true.

import { beforeAll, describe, expect, it } from "vitest";
import { freshDatabase, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U, W } from "./seed";
import { createPreference, saveReference, type BrandCtx } from "@/lib/editingKnowledge/store";
import { retrieveEditingContext, storeDeps, type RetrieveInput } from "@/lib/editingKnowledge/retrieve";
import { PACKAGE_PARTS, PART_KINDS, type EditingContextPackage, type PreferenceInput, type ReferenceInput } from "@/lib/editingKnowledge/types";

let db: Db;
let A: BrandCtx;
let B: BrandCtx;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let svc: any;
const SCOPE_A = `${U.A}:TEST`;
const SCOPE_B = `${U.B}:TEST`;
const P1 = "11111111-5555-4000-8000-000000000001";

const stated = { kind: "explicit", confidence: "confirmed", source: "TEST customer instruction", isSynthetic: true } as const;
const BRAND_A: PreferenceInput[] = [
  { ...stated, category: "typography", name: "TEST A white text, no background", value: { typography: { color: "#FFFFFF", background: { kind: "none" } } } },
  { ...stated, category: "transitions", name: "TEST A minimal transitions", value: { transitions: { frequency: "minimal", preferred: ["cut"] } } },
  { ...stated, category: "pacing", name: "TEST A slow cinematic pacing", value: { pacing: { rhythm: "slow" } }, formats: ["cinematic"] },
  { kind: "inferred", confidence: "low", source: "TEST SOCIA guess from two videos", isSynthetic: true, category: "captions", name: "TEST A inferred: every word highlighted", value: { captions: { highlight: { mode: "every_word" } } } },
];
const BRAND_B: PreferenceInput[] = [
  { ...stated, category: "typography", name: "TEST B bold type", value: { typography: { font: { category: "sans", weight: 800, match: "unknown" } } } },
  { ...stated, category: "captions", name: "TEST B selective word highlight", value: { captions: { highlight: { mode: "selective", color: "#FFD400" } } } },
  { ...stated, category: "pacing", name: "TEST B energetic pacing", value: { pacing: { rhythm: "fast" } } },
];
const reference = (handle: string, industry: string, footage: boolean): ReferenceInput => ({
  platform: "instagram", contentUrl: `https://www.instagram.com/reel/${handle}/`, accountHandle: handle, accountName: `TEST ${industry} account`, industry,
  source: "test_fixture", isSynthetic: true, analysisStatus: footage ? "completed" : "unavailable",
  availability: { metadata: true, thumbnail: true, footage, audio: footage, transcript: false },
  limitations: ["TEST record"],
  ...(footage ? {
    characteristics: { typography: { background: { kind: "box" as const, color: "#000000" } } },
    observations: [{ fromSec: 0, toSec: 2, kind: "shot" as const, text: "TEST finished plate, close", basis: "described" as const }],
  } : {}),
});

const CINEMATIC_RESTAURANT: Omit<RetrieveInput, "brandId"> = {
  format: "cinematic", industry: "restaurant", platform: "instagram", objective: "appetite",
  brief: { prompt: "A cinematic video of our signature pasta: the sizzle of the pan, clean white text with the dish name and hard cuts between shots.", guide: "TEST_GUIDE show the making in order" },
};

// The PGlite test client runs one statement at a time, so the loaders run in turn here; the app's HTTP client runs them together.
const depsFor = (ctx: BrandCtx, scope: string) => ({ ...storeDeps(ctx, svc, { patternScope: scope }), sequential: true });
const items = (pkg: EditingContextPackage) => PACKAGE_PARTS.flatMap((p) => pkg.parts[p]);

beforeAll(async () => {
  ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed } }));
  await db.exec(`
    update public.workspaces set name = 'TEST Brand A', brand_detail = '${JSON.stringify({ video: { sheet: { direction: { look: "cinematic" }, notes: ["TEST A: warm light"], cutPauses: false, sources: ["TEST"], at: "2026-11-28T10:00:00.000Z" } } })}'::jsonb where id = '${W.WA}';
    update public.workspaces set name = 'TEST Brand B', brand_detail = '${JSON.stringify({ video: { sheet: { direction: { look: "bright" }, notes: ["TEST B: punchy colour"], cutPauses: true, sources: ["TEST"], at: "2026-11-28T10:00:00.000Z" } } })}'::jsonb where id = '${W.WB}';`);
  A = { client: pgClient(db, { role: "authenticated", uid: U.A }), ownerId: U.A, workspace: { id: W.WA } };
  B = { client: pgClient(db, { role: "authenticated", uid: U.B }), ownerId: U.B, workspace: { id: W.WB } };
  svc = pgClient(db, { role: "service_role" });
  for (const p of BRAND_A) expect((await createPreference(A, p, "TEST seed")).ok).toBe(true);
  for (const p of BRAND_B) expect((await createPreference(B, p, "TEST seed")).ok).toBe(true);
  for (const r of [reference("TEST_a_resto", "restaurant", true), reference("TEST_a_meta", "restaurant", false), reference("TEST_a_gym", "fitness", false)]) expect((await saveReference(A, r, "TEST")).ok).toBe(true);
  expect((await saveReference(B, reference("TEST_b_resto", "restaurant", true), "TEST")).ok).toBe(true);
  for (const [scope, ws, who] of [[SCOPE_A, W.WA, "A"], [SCOPE_B, W.WB, "B"]]) {
    await db.query(
      `insert into public.edit_patterns (scope, workspace_id, key, source, niche, category, platform, technique, summary, characteristics, applies_to, evidence, observed, confidence, limitations)
       values ($1, $2, $3, 'scan', 'food', 'food_reel', 'instagram', $4, 'TEST pattern', '{}'::jsonb, array['restaurant'], '[]'::jsonb, '{"reels":4,"accounts":3,"measured":3,"medianMultiplier":2.1}'::jsonb, 'medium', array['TEST record'])`,
      [scope, ws, `scan:test-${who}`, `TEST ${who} finished dish first`],
    );
  }
}, 180_000);

describe("Test C through the store: a cinematic restaurant video", () => {
  it("retrieves the relevant seed techniques and not the unrelated ones", async () => {
    const pkg = await retrieveEditingContext({ brandId: W.WA, ...CINEMATIC_RESTAURANT }, depsFor(A, SCOPE_A));
    const got = pkg.parts.professional.map((i) => i.provenance.entryId);
    for (const id of ["sound-of-the-action", "clean-default-text", "hard-cuts-by-default"]) expect(got, id).toContain(id);
    for (const id of ["matched-before-after", "burst-then-hold", "strongest-line-first", "caption-pages-mid-frame", "question-hook"]) expect(got, id).not.toContain(id);
    // Read from the database: each carries its stored version.
    expect(pkg.parts.professional.every((i) => i.provenance.library === "techniques" && i.provenance.version === 1)).toBe(true);
  });
});

describe("TEST Brand A and TEST Brand B", () => {
  let a: EditingContextPackage;
  let b: EditingContextPackage;
  beforeAll(async () => {
    a = await retrieveEditingContext({ brandId: W.WA, ...CINEMATIC_RESTAURANT }, depsFor(A, SCOPE_A));
    b = await retrieveEditingContext({ brandId: W.WB, ...CINEMATIC_RESTAURANT }, depsFor(B, SCOPE_B));
  });

  it("2: each brand gets only its own preferences, from its table rows and its own brand_detail", async () => {
    const namesA = a.parts.personal_dna.map((i) => i.text);
    const namesB = b.parts.personal_dna.map((i) => i.text);
    expect(namesA.some((t) => t.startsWith("TEST A white text, no background"))).toBe(true);
    expect(namesA.some((t) => t.startsWith("TEST A slow cinematic pacing (for cinematic)"))).toBe(true);
    expect(namesA.some((t) => t.includes("TEST A: warm light"))).toBe(true);
    expect(namesB.some((t) => t.startsWith("TEST B selective word highlight"))).toBe(true);
    expect(namesB.some((t) => t.includes("TEST B: punchy colour"))).toBe(true);
    expect(JSON.stringify(a)).not.toMatch(/TEST B|TEST_b_/);
    expect(JSON.stringify(b)).not.toMatch(/TEST A|TEST_a_/);
    // The sheet item names its source field and is confirmed (the person approved it); it is not copied into a table.
    const sheet = a.parts.personal_dna.find((i) => i.provenance.entryId === "brand_detail.video.sheet.direction.look")!;
    expect(sheet.provenance).toMatchObject({ library: "brand", confidence: "confirmed" });
    const rows = await db.query<{ n: number }>("select count(*)::int as n from public.editing_preferences where workspace_id = $1", [W.WA]);
    expect(rows.rows[0].n).toBe(BRAND_A.length);
    // The difference reaches the decisions.
    expect(a.decisions.find((d) => d.path === "pacing.rhythm")!.winner.value).toBe("slow");
    expect(b.decisions.find((d) => d.path === "pacing.rhythm")!.winner.value).toBe("fast");
    expect(a.decisions.find((d) => d.path === "color.grade")!.winner.value).toMatch(/^Cinematic/);
    expect(b.decisions.find((d) => d.path === "color.grade")!.winner.value).toMatch(/^Bright/);
  });

  it("3: professional knowledge is retrieved, from the one shared library", () => {
    expect(a.parts.professional.length).toBeGreaterThan(0);
    expect(a.parts.professional.map((i) => i.provenance.entryId)).toEqual(b.parts.professional.map((i) => i.provenance.entryId));
  });

  it("4: competitive references and patterns are retrieved, the brand's own only, niche first", () => {
    const refsA = a.parts.competitive.filter((i) => i.provenance.library === "references").map((i) => i.text);
    expect(refsA[0]).toContain("@TEST_a_resto");
    expect(refsA.some((t) => t.includes("@TEST_a_meta") && t.includes("SOCIA could not reach the footage"))).toBe(true);
    // The fitness reference is not niche: after both restaurant ones, if the budget has room for it at all.
    const gym = refsA.findIndex((t) => t.includes("@TEST_a_gym"));
    expect(gym === -1 || gym === 2).toBe(true);
    expect(a.parts.competitive.some((i) => i.provenance.library === "patterns" && i.text.includes("TEST A finished dish first"))).toBe(true);
    expect(b.parts.competitive.some((i) => i.text.includes("@TEST_b_resto"))).toBe(true);
    // The confirmed transparent background beats A's reference black box (test E through the store).
    const bg = a.decisions.find((d) => d.path === "typography.background")!;
    expect(bg.winner).toMatchObject({ rank: "confirmed_preference", value: { kind: "none" } });
    expect(bg.losers).toContainEqual(expect.objectContaining({ rank: "competitive_pattern", value: { kind: "box", color: "#000000" } }));
  });

  it("5: an explicit instruction for this project beats an inferred preference", async () => {
    const before = await retrieveEditingContext({ brandId: W.WA, brief: { prompt: "captions on" } }, depsFor(A, SCOPE_A));
    expect(before.decisions.find((d) => d.path === "captions.highlight")!.winner).toMatchObject({ rank: "hypothesis", value: { mode: "every_word" } });
    const pkg = await retrieveEditingContext({ brandId: W.WA, projectId: P1, projectOverrides: { captions: { highlight: { mode: "none" } } }, brief: { prompt: "captions on" } }, depsFor(A, SCOPE_A));
    const d = pkg.decisions.find((x) => x.path === "captions.highlight")!;
    expect(d.winner).toMatchObject({ rank: "project_instruction", value: { mode: "none" } });
    expect(d.losers).toEqual([expect.objectContaining({ rank: "hypothesis", value: { mode: "every_word" } })]);
  });

  it("6: a technique the editor cannot carry out is identified, and lends no style", async () => {
    const pkg = await retrieveEditingContext({ brandId: W.WA, techniqueCategories: ["typography"], brief: { prompt: "a boxed native label on the hook line, everything else clean white text" } }, depsFor(A, SCOPE_A));
    const t = pkg.parts.professional.find((i) => i.provenance.entryId === "per-line-text-box")!;
    expect(t.text).toContain("Not executable in SOCIA's editor: needs text_background_per_line.");
    expect(pkg.parts.capabilities).toContainEqual(expect.objectContaining({ kind: "capability", text: expect.stringMatching(/^per-line-text-box needs text_background_per_line: Not supported/) }));
    expect(pkg.constraints).toContainEqual(expect.objectContaining({ kind: "unsupported_capability", text: expect.stringContaining('Technique "per-line-text-box" is not executable') }));
    // Its white box is not a candidate anywhere.
    expect(pkg.decisions.some((d) => d.winner.provenance.entryId === "per-line-text-box" || d.losers.some((l) => l.provenance.entryId === "per-line-text-box"))).toBe(false);
  });

  it("keeps every item in a part that allows its kind; SOCIA's guide is never a customer instruction", () => {
    for (const pkg of [a, b]) {
      for (const i of items(pkg)) expect(PART_KINDS[i.part]).toContain(i.kind);
      expect(pkg.parts.customer_instructions.some((i) => i.text.includes("TEST_GUIDE"))).toBe(false);
      expect(pkg.parts.socia_guidance.map((i) => i.kind)).toEqual(["internal_guidance"]);
    }
  });
});

describe("test B through retrieval: the store's brand filter is a wall", () => {
  it("brand A's context asked for brand B's id still reads only A's rows, so nothing of B's appears", async () => {
    const pkg = await retrieveEditingContext({ brandId: W.WB, ...CINEMATIC_RESTAURANT }, depsFor(A, SCOPE_A));
    expect(pkg.parts.personal_dna).toEqual([]);
    expect(pkg.parts.competitive.filter((i) => i.provenance.library === "references")).toEqual([]);
    expect(JSON.stringify(pkg)).not.toMatch(/TEST B|TEST_b_/);
  });

  it("a context with no brand gets no preferences or references", async () => {
    const none: BrandCtx = { ...A, workspace: null };
    const pkg = await retrieveEditingContext({ brandId: W.WA, ...CINEMATIC_RESTAURANT }, depsFor(none, SCOPE_A));
    expect(pkg.parts.personal_dna).toEqual([]);
    expect(pkg.parts.competitive.filter((i) => i.provenance.library === "references")).toEqual([]);
  });

  it("measures a real retrieval against the database", async () => {
    const pkg = await retrieveEditingContext({ brandId: W.WA, ...CINEMATIC_RESTAURANT }, depsFor(A, SCOPE_A));
    console.log(`[retrieval, PGlite] considered ${pkg.stats.considered}, returned ${pkg.stats.returned}, context ${pkg.stats.chars} chars, ${pkg.stats.latencyMs} ms`);
    expect(pkg.stats.returned).toBeLessThan(pkg.stats.considered);
  });
});
