// The admin inspection page's reads (lib/editingKnowledge/admin.ts) on the real
// migrations (PGlite), with the service-role client the page uses: techniques
// with their versions and history, one brand's preferences, references,
// patterns and existing style by workspace id, and the retrieval debug view.
// Every record is synthetic ("TEST", is_synthetic true).

import { beforeAll, describe, expect, it } from "vitest";
import { freshDatabase, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U, W } from "./seed";
import { loadEditingKnowledgeAdmin, type AdminInputs } from "@/lib/editingKnowledge/admin";
import { createPreference, saveReference, upsertTechnique, type BrandCtx } from "@/lib/editingKnowledge/store";
import { SEED_TECHNIQUES } from "@/lib/editingKnowledge/seed/techniques";

let db: Db;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let svc: any;
const inputs = (workspace: string | null, over: Partial<AdminInputs> = {}): AdminInputs => ({ workspace, format: "cinematic", platform: "instagram", objective: null, prompt: "TEST clean white text", ...over });

beforeAll(async () => {
  ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed } }));
  // Brand A is a default brand: its brand fields live on the owner's profile row. Workspace W2 is a second brand of owner O.
  await db.exec(`
    update public.profiles set brand_detail = '${JSON.stringify({ video: { brand: { style: { font: "montserrat", accent: "#5b4bd6", textBox: "none", captions: { position: "lower", size: "l", box: false, uppercase: false, preset: "classic", highlight: "#ffd60a" } }, width: 1080, height: 1920 } } })}'::jsonb where user_id = '${U.A}';
    update public.workspaces set brand_detail = '${JSON.stringify({ video: { sheet: { direction: { pace: "fast" }, notes: [], cutPauses: false, sources: ["TEST"], at: "2026-11-28T10:00:00.000Z" } } })}'::jsonb, niche = 'TEST bakery' where id = '${W.W2}';
    update public.profiles set niche = 'TEST cafe' where user_id = '${U.A}';`);
  svc = pgClient(db, { role: "service_role" });
  const A: BrandCtx = { client: pgClient(db, { role: "authenticated", uid: U.A }), ownerId: U.A, workspace: { id: W.WA } };
  const B: BrandCtx = { client: pgClient(db, { role: "authenticated", uid: U.B }), ownerId: U.B, workspace: { id: W.WB } };
  expect((await createPreference(A, { kind: "explicit", confidence: "confirmed", source: "TEST customer instruction", isSynthetic: true, category: "pacing", name: "TEST A slow pacing", value: { pacing: { rhythm: "slow" } } }, "TEST")).ok).toBe(true);
  expect((await createPreference(B, { kind: "explicit", confidence: "confirmed", source: "TEST customer instruction", isSynthetic: true, category: "pacing", name: "TEST B fast pacing", value: { pacing: { rhythm: "fast" } } }, "TEST")).ok).toBe(true);
  expect((await saveReference(A, {
    platform: "instagram", contentUrl: "https://www.instagram.com/reel/TEST_admin_ref/", accountHandle: "TEST_admin_ref", industry: "restaurant", source: "test_fixture", isSynthetic: true,
    availability: { metadata: true, thumbnail: true, footage: false, audio: false, transcript: false }, analysisStatus: "unavailable", limitations: ["TEST metadata only"],
  }, "TEST")).ok).toBe(true);
  // A technique revised once: version 2, with version 1 in the history.
  const t = SEED_TECHNIQUES[0].technique;
  expect((await upsertTechnique(svc, { ...t, purpose: `${t.purpose} TEST revision.` }, { reason: "TEST curriculum revision" })).ok).toBe(true);
}, 180_000);

describe("the admin page's reads", () => {
  it("techniques with their version and history", async () => {
    const v = await loadEditingKnowledgeAdmin(svc, inputs(null), { sequential: true });
    expect(v.brand).toBeNull();
    if (!v.techniques.ok) throw new Error(v.techniques.reason);
    expect(v.techniques.data.length).toBe(SEED_TECHNIQUES.length);
    const revised = v.techniques.data.find((x) => x.id === SEED_TECHNIQUES[0].technique.id)!;
    expect(revised.version).toBe(2);
    if (!revised.history.ok) throw new Error(revised.history.reason);
    expect(revised.history.data.some((h) => h.version === 1 && h.reason === "TEST curriculum revision")).toBe(true);
  });

  it("one brand by workspace id: its own rows, its existing style from the profile (a default brand), and the retrieval with why", async () => {
    const v = await loadEditingKnowledgeAdmin(svc, inputs(W.WA), { sequential: true });
    if (!v.brand?.ok) throw new Error(v.brand ? v.brand.reason : "no brand");
    const b = v.brand.data;
    expect(b.workspace).toMatchObject({ id: W.WA, ownerId: U.A, isDefault: true });
    // The request is the cut's: the niche from the profile (a default brand) as industry, the owner's scan scope,
    // and what the person typed as their own words.
    expect(b.request).toEqual({ ok: true, data: { industry: "TEST cafe", patternScope: U.A } });
    expect(b.preferences.ok && b.preferences.data.map((p) => p.name)).toEqual(["TEST A slow pacing"]);
    expect(b.existing.ok && b.existing.data.find((p) => p.id === "brand_detail.video.brand.style.text")).toMatchObject({ kind: "explicit", confidence: "confirmed" });
    expect(b.references.ok && b.references.data.map((r) => r.accountHandle)).toEqual(["TEST_admin_ref"]);
    if (!b.retrieval.ok) throw new Error(b.retrieval.reason);
    const pkg = b.retrieval.data;
    expect(pkg.decisions.find((d) => d.path === "typography.background")!.winner).toMatchObject({ rank: "confirmed_preference", value: { kind: "none" } });
    expect(pkg.parts.personal_dna.every((i) => typeof i.why === "string")).toBe(true);
    expect(pkg.stats.returned).toBeGreaterThan(0);
    expect(pkg.parts.customer_instructions.map((i) => i.text)).toEqual([expect.stringContaining("TEST clean white text")]);
    // Nothing of brand B.
    expect(JSON.stringify(v)).not.toContain("TEST B fast pacing");
  });

  it("a second brand reads its existing style from its own workspace row", async () => {
    const v = await loadEditingKnowledgeAdmin(svc, inputs(W.W2), { sequential: true });
    if (!v.brand?.ok) throw new Error(v.brand ? v.brand.reason : "no brand");
    expect(v.brand.data.workspace.isDefault).toBe(false);
    expect(v.brand.data.request).toEqual({ ok: true, data: { industry: "TEST bakery", patternScope: `${v.brand.data.workspace.ownerId}:${W.W2}` } });
    expect(v.brand.data.existing.ok && v.brand.data.existing.data.map((p) => p.id)).toEqual(["brand_detail.video.sheet.direction.pace"]);
  });

  it("an unknown workspace id says so", async () => {
    const v = await loadEditingKnowledgeAdmin(svc, inputs("99999999-9999-4999-8999-999999999999"), { sequential: true });
    expect(v.brand).toEqual({ ok: false, reason: "No workspace has that id." });
  });
});
