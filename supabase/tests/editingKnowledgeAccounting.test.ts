// Nothing dropped silently before the conflicts, through the real store loaders on the real migrations (PGlite):
// what the loaders used to leave out before retrieval could see it (a deprecated technique the person names, an
// outdated reference they chose, scan patterns past a cap of 40 that ran before the platform filter, a context with no
// brand) now reaches package.filtered with its place and reason. lib/editingKnowledge/retrieveAccounting.test.ts holds
// the in-memory side. Every record is synthetic: "TEST" in its name or handle, is_synthetic true.

import { beforeAll, describe, expect, it } from "vitest";
import { freshDatabase, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U, W } from "./seed";
import { createPreference, deprecateReference, saveReference, type BrandCtx } from "@/lib/editingKnowledge/store";
import { RETRIEVAL_CAPS, retrieveEditingContext, storeDeps, type RetrieveInput } from "@/lib/editingKnowledge/retrieve";
import type { EditingContextPackage, ReferenceInput } from "@/lib/editingKnowledge/types";

let db: Db;
let A: BrandCtx;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let svc: any;
const SCOPE_A = `${U.A}:TEST-accounting`;
const ids: Record<string, string> = {};

const reference = (handle: string): ReferenceInput => ({
  platform: "instagram", contentUrl: `https://www.instagram.com/reel/${handle}/`, accountHandle: handle, source: "test_fixture", isSynthetic: true,
  analysisStatus: "completed", format: "educational", availability: { metadata: true, thumbnail: true, footage: true, audio: true, transcript: false },
  characteristics: { pacing: { rhythm: "slow" } }, limitations: ["TEST record"],
});
const depsFor = (ctx: BrandCtx, scope: string | null) => ({ ...storeDeps(ctx, svc, { patternScope: scope }), sequential: true });
const req = (over: Partial<RetrieveInput> = {}): RetrieveInput => ({ brandId: W.WA, brief: { prompt: "TEST a video" }, maxChars: 1e9, ...over });
const counted = (pkg: EditingContextPackage, inventory: string, library: string) => pkg.filtered.counts.filter((c) => c.inventory === inventory && c.library === library);

beforeAll(async () => {
  ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed } }));
  A = { client: pgClient(db, { role: "authenticated", uid: U.A }), ownerId: U.A, workspace: { id: W.WA } };
  svc = pgClient(db, { role: "service_role" });
  // A seed technique withdrawn from SOCIA's library.
  await db.exec(`update public.editing_techniques set status = 'deprecated' where id = 'product-reveal'`);
  // A confirmed preference made for talking-head videos only.
  const p = await createPreference(A, { kind: "explicit", confidence: "confirmed", source: "TEST customer instruction", isSynthetic: true, category: "captions", name: "TEST A talking head capitals", value: { captions: { case: "upper" } }, formats: ["talking_head"] }, "TEST");
  expect(p.ok).toBe(true);
  ids.pref = p.ok ? p.data.id : "";
  // Two references whose analysis is outdated: one the person will choose, one they will not.
  for (const h of ["TEST_acc_chosen_old", "TEST_acc_other_old"]) {
    const r = await saveReference(A, reference(h), "TEST");
    expect(r.ok).toBe(true);
    if (!r.ok) continue;
    ids[h] = r.data.id;
    expect((await deprecateReference(A, r.data.id, "TEST analysis is old")).ok).toBe(true);
  }
  // 45 newer scan patterns for TikTok, then 5 older ones for Instagram, all brand A's.
  for (let i = 0; i < 50; i++) {
    const platform = i < 45 ? "tiktok" : "instagram";
    await db.query(
      `insert into public.edit_patterns (scope, workspace_id, key, source, niche, category, platform, technique, summary, characteristics, applies_to, evidence, observed, confidence, limitations, verified_at)
       values ($1, $2, $3, 'scan', 'food', 'food_reel', $4, $5, 'TEST pattern', '{}'::jsonb, array['any'], '[]'::jsonb, '{"reels":4,"accounts":3,"measured":3,"medianMultiplier":2.1}'::jsonb, 'medium', array['TEST record'], $6)`,
      [SCOPE_A, W.WA, `scan:test-acc-${i}`, platform, `TEST acc ${platform} ${i}`, new Date(Date.UTC(2026, 10, 29) - i * 60_000).toISOString()],
    );
  }
}, 180_000);

describe("through the store loaders", () => {
  it("a deprecated technique the person names is recorded as named and unusable (the loader reads deprecated techniques, D8, D39)", async () => {
    const pkg = await retrieveEditingContext(req({ brief: { prompt: "end on a product reveal" } }), depsFor(A, SCOPE_A));
    expect(pkg.constraints.filter((c) => c.kind === "missing_data" && c.provenance.entryId === "product-reveal" && c.text.startsWith(`The person named the technique "Product reveal"`))).toHaveLength(1);
    expect(pkg.filtered.items).toContainEqual({
      inventory: "D39", stage: "filter", library: "techniques", kind: "named_technique", entryId: "product-reveal", name: "Product reveal", rank: "professional_principle",
      reason: `named by the person ("product reveal"), but it is deprecated in SOCIA's library, so it is no longer used`,
    });
    expect(pkg.parts.professional.some((i) => i.provenance.entryId === "product-reveal")).toBe(false);
  });

  it("an outdated reference the person chose reports outdated (the loader reads outdated references, D7); the unchosen one is counted", async () => {
    const id = ids.TEST_acc_chosen_old;
    const pkg = await retrieveEditingContext(req({ referenceIds: [id] }), depsFor(A, SCOPE_A));
    expect(pkg.constraints.filter((c) => c.kind === "missing_data" && c.provenance.entryId === id).map((c) => c.text)).toEqual([expect.stringContaining("could not be used: its analysis is outdated")]);
    expect(pkg.filtered.items).toContainEqual({ inventory: "D7", stage: "filter", library: "references", kind: "chosen_reference", entryId: id, name: "Reference @TEST_acc_chosen_old", rank: "competitive_pattern", reason: expect.stringMatching(/^its analysis is outdated/) });
    expect(counted(pkg, "D7", "references")).toEqual([expect.objectContaining({ count: 1 })]);
    expect(JSON.stringify(pkg)).not.toContain("TEST_acc_other_old");
  });

  it("a format-scoped confirmed preference with no format in the request is recorded and counted in the format-unknown constraint (D35)", async () => {
    const pkg = await retrieveEditingContext(req(), depsFor(A, SCOPE_A));
    expect(pkg.filtered.items).toContainEqual({ inventory: "D35", stage: "filter", library: "preferences", kind: "stated", entryId: ids.pref, name: "TEST A talking head capitals", rank: "confirmed_preference", reason: "it applies to talking head only and the request named no format" });
    expect(pkg.constraints.some((c) => c.kind === "missing_data" && c.text.startsWith("The content format is unknown") && c.text.includes("1 stated preference"))).toBe(true);
  });

  it("the pattern cap runs in removal, after the platform filter: every Instagram scan pattern reaches removal (D16, D47)", async () => {
    const pkg = await retrieveEditingContext(req({ platform: "instagram" }), depsFor(A, SCOPE_A));
    const isInstagramScan = (s: string) => /^scan pattern scan:test-acc-(4[5-9])$/.test(s);
    const kept = pkg.parts.competitive.filter((i) => i.provenance.library === "patterns" && isInstagramScan(i.provenance.source));
    const capped = pkg.budget.omitted.filter((o) => o.stage === "cap" && isInstagramScan(o.source));
    expect(kept).toHaveLength(RETRIEVAL_CAPS.patterns);
    expect(kept.length + capped.length).toBe(5);
    expect(counted(pkg, "D47", "patterns")).toEqual([expect.objectContaining({ count: 45 })]);
  });

  it("a context with no brand: each per-brand library says it could not be read (D2, D5, D10)", async () => {
    const none: BrandCtx = { ...A, workspace: null };
    const pkg = await retrieveEditingContext(req(), depsFor(none, SCOPE_A));
    expect(pkg.constraints.filter((c) => c.kind === "missing_data" && c.text.includes("could not be read (the request context names no brand")), "constraints").toHaveLength(3);
    for (const lib of ["preferences", "references", "brand"]) expect(counted(pkg, "D1", lib), lib).toEqual([expect.objectContaining({ count: null })]);
  });

  it("another owner's workspace: the existing style could not be read (D11); no pattern scope is counted (D13)", async () => {
    const wrong: BrandCtx = { ...A, workspace: { id: W.WB } };
    const pkg = await retrieveEditingContext(req({ brandId: W.WB }), depsFor(wrong, null));
    expect(pkg.constraints.some((c) => c.kind === "missing_data" && c.text.includes("could not be read (the brand's workspace was not found for its owner)"))).toBe(true);
    expect(counted(pkg, "D1", "brand")).toEqual([expect.objectContaining({ count: null })]);
    expect(counted(pkg, "D13", "patterns")).toEqual([expect.objectContaining({ count: null })]);
  });
});
