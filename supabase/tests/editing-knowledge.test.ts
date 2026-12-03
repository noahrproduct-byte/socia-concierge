// The editing knowledge libraries (supabase/editing-knowledge.sql,
// lib/editingKnowledge/store.ts) on the real migrations and row policies:
// persistence across a database restart (A), two brands each reading only
// their own Editing DNA (B), cross-customer access refused (K), versioning and
// history, no silent downgrade, and no visual facts without footage.
//
// TEST Brand A = seed user A, workspace WA. TEST Brand B = user B, workspace WB.
// Every record here is synthetic: "TEST" in its name and is_synthetic true.

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asRequest, freshDatabase, openDatabase, refused, rowsAs, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U, W } from "./seed";
import {
  createPreference, deprecatePreference, deprecateReference, getPreference, getReference, listHistory, listPreferences, listReferences,
  removePreference, removeReference, saveReference, updatePreference, updateReference, upsertTechnique, type BrandCtx,
} from "@/lib/editingKnowledge/store";
import type { PreferenceInput, ReferenceInput, TechniqueInput } from "@/lib/editingKnowledge/types";
import type { StyleCategory, StyleSpec } from "@/lib/editingKnowledge/style";

let db: Db;
const anon = { role: "anon" } as const;
const as = (uid: string) => ({ role: "authenticated", uid }) as const;
const service = { role: "service_role" } as const;
let A: BrandCtx;
let B: BrandCtx;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let svc: any;

const stated = { kind: "explicit", confidence: "confirmed", source: "TEST customer instruction", isSynthetic: true } as const;
const BRAND_A: PreferenceInput[] = [
  { ...stated, category: "typography", name: "TEST A white text, no background", value: { typography: { color: "#FFFFFF", background: { kind: "none" } } } },
  { ...stated, category: "transitions", name: "TEST A minimal transitions", value: { transitions: { frequency: "minimal", preferred: ["cut"] } } },
  { ...stated, category: "pacing", name: "TEST A slow cinematic pacing", value: { pacing: { rhythm: "slow", avgShotSec: { min: 2.5, max: 4 } } }, formats: ["cinematic"] },
];
const BRAND_B: PreferenceInput[] = [
  { ...stated, category: "typography", name: "TEST B bold type", value: { typography: { font: { category: "sans", weight: 800, match: "unknown" } } } },
  { ...stated, category: "captions", name: "TEST B selective word highlight", value: { captions: { highlight: { mode: "selective", color: "#FFD400" } } } },
  { ...stated, category: "pacing", name: "TEST B energetic pacing", value: { pacing: { rhythm: "fast" } } },
  { ...stated, category: "transitions", name: "TEST B frequent changes", value: { transitions: { frequency: "frequent" } } },
];
const metaOnly = (url: string): ReferenceInput => ({
  platform: "instagram", contentUrl: url, accountHandle: "test_account", accountName: "TEST reference account", source: "test_fixture", isSynthetic: true,
  availability: { metadata: true, thumbnail: true, footage: false, audio: false, transcript: false },
  limitations: ["TEST: metadata only, the video could not be reached"],
});

const renameBrands = (d: Db) => d.exec(`
  update public.workspaces set name = 'TEST Brand A' where id = '${W.WA}';
  update public.workspaces set name = 'TEST Brand B' where id = '${W.WB}';`);

beforeAll(async () => {
  ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed }, rerun: ["editing-knowledge.sql"] }));
  await renameBrands(db);
  A = { client: pgClient(db, as(U.A)), ownerId: U.A, workspace: { id: W.WA } };
  B = { client: pgClient(db, as(U.B)), ownerId: U.B, workspace: { id: W.WB } };
  svc = pgClient(db, service);
  for (const p of BRAND_A) expect((await createPreference(A, p, "TEST seed")).ok).toBe(true);
  for (const p of BRAND_B) expect((await createPreference(B, p, "TEST seed")).ok).toBe(true);
}, 180_000);

describe("Test A: a preference survives a database restart", () => {
  const dir = mkdtempSync(join(tmpdir(), "socia-ek-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("is read back by a new Postgres instance started from the same data directory", async () => {
    const { db: first } = await freshDatabase({ before: { "security-hardening.sql": seed }, dataDir: dir });
    await renameBrands(first);
    const ctx1: BrandCtx = { client: pgClient(first, as(U.A)), ownerId: U.A, workspace: { id: W.WA } };
    const made = await createPreference(ctx1, BRAND_A[0], "TEST persistence");
    expect(made.ok).toBe(true);
    if (!made.ok) return;
    await first.close();
    expect(first.closed).toBe(true);

    const second = await openDatabase(dir);
    try {
      const ctx2: BrandCtx = { client: pgClient(second, as(U.A)), ownerId: U.A, workspace: { id: W.WA } };
      const back = await getPreference(ctx2, made.data.id);
      expect(back.ok).toBe(true);
      if (!back.ok) return;
      expect(back.data).toMatchObject({ name: "TEST A white text, no background", kind: "explicit", confidence: "confirmed", version: 1, isSynthetic: true });
      expect(back.data.value).toEqual({ typography: { color: "#ffffff", background: { kind: "none" } } });
      // The row policies and history came back with it.
      const otherCtx: BrandCtx = { client: pgClient(second, as(U.B)), ownerId: U.B, workspace: { id: W.WB } };
      expect((await getPreference(otherCtx, made.data.id)).ok).toBe(false);
      const hist = await listHistory(pgClient(second, service), "preferences", made.data.id, ctx2);
      expect(hist.ok && hist.data.map((h) => h.change)).toEqual(["create"]);
    } finally {
      await second.close();
    }
  }, 240_000);
});

describe("Test B: two brands, each reads only its own Editing DNA", () => {
  it("through the store", async () => {
    const a = await listPreferences(A);
    const b = await listPreferences(B);
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) return;
    expect(a.data.map((p) => p.name).sort()).toEqual(BRAND_A.map((p) => p.name).sort());
    expect(b.data.map((p) => p.name).sort()).toEqual(BRAND_B.map((p) => p.name).sort());
    expect(a.data.every((p) => p.workspaceId === W.WA && p.userId === U.A && p.isSynthetic)).toBe(true);
    expect(b.data.every((p) => p.workspaceId === W.WB && p.userId === U.B && p.isSynthetic)).toBe(true);
    // The differences the editor will see.
    const typoA = a.data.find((p) => p.category === "typography")!.value.typography;
    expect(typoA).toEqual({ color: "#ffffff", background: { kind: "none" } });
    expect(b.data.find((p) => p.category === "captions")!.value.captions?.highlight).toEqual({ mode: "selective", color: "#ffd400" });
    expect(a.data.find((p) => p.category === "pacing")!.value.pacing?.rhythm).toBe("slow");
    expect(b.data.find((p) => p.category === "pacing")!.value.pacing?.rhythm).toBe("fast");
  });

  it("through row-level security, with no filter at all", async () => {
    const seenA = await rowsAs<{ name: string; workspace_id: string }>(db, as(U.A), `select name, workspace_id from public.editing_preferences`);
    const seenB = await rowsAs<{ name: string; workspace_id: string }>(db, as(U.B), `select name, workspace_id from public.editing_preferences`);
    expect(seenA.length).toBe(BRAND_A.length);
    expect(seenB.length).toBe(BRAND_B.length);
    expect(seenA.every((r) => r.workspace_id === W.WA && r.name.startsWith("TEST A"))).toBe(true);
    expect(seenB.every((r) => r.workspace_id === W.WB && r.name.startsWith("TEST B"))).toBe(true);
    // An agency's team members see nothing directly; they act through the server.
    for (const who of [U.AD, U.M, U.O]) expect((await rowsAs(db, as(who), `select id from public.editing_preferences`)).length).toBe(0);
  });
});

describe("Test K: cross-customer access is refused", () => {
  let aPref: string;
  let aRef: string;
  beforeAll(async () => {
    const prefs = await listPreferences(A);
    if (!prefs.ok) throw new Error(prefs.error);
    aPref = prefs.data[0].id;
    const r = await saveReference(A, metaOnly("https://www.instagram.com/reel/TEST-k-a/"), "TEST");
    if (!r.ok) throw new Error(r.error);
    aRef = r.data.id;
    // B owns a reference too, so B's attempt to move it is a real attempt.
    const rb = await saveReference(B, metaOnly("https://www.instagram.com/reel/TEST-k-b/"), "TEST");
    if (!rb.ok) throw new Error(rb.error);
  });

  it("B cannot read, insert into, update or delete A's rows (RLS)", async () => {
    for (const t of ["editing_preferences", "reference_videos"]) {
      expect((await rowsAs(db, as(U.B), `select id from public.${t} where workspace_id = $1`, [W.WA])).length).toBe(0);
      expect((await refused(db, as(U.B), `update public.${t} set user_id = user_id where workspace_id = $1`, [W.WA])).rows).toBe(0);
      expect((await refused(db, as(U.B), `delete from public.${t} where workspace_id = $1`, [W.WA])).rows).toBe(0);
    }
    const insPref = `insert into public.editing_preferences (user_id, workspace_id, category, name, value, kind, source, confidence, is_synthetic)
      values ($1, $2, 'typography', 'TEST intrusion', '{"typography":{}}', 'explicit', 'TEST', 'confirmed', true)`;
    // As A (another user id): refused by the row policy.
    expect((await refused(db, as(U.B), insPref, [U.A, W.WA])).refused).toBe(true);
    // As B, naming A's workspace: refused by the workspace guard.
    const guard = await refused(db, as(U.B), insPref, [U.B, W.WA]);
    expect(guard.refused).toBe(true);
    expect(guard.error).toMatch(/not yours/);
    const insRef = `insert into public.reference_videos (user_id, workspace_id, platform, content_url, source, is_synthetic) values ($1, $2, 'instagram', 'https://x.test/TEST', 'test_fixture', true)`;
    expect((await refused(db, as(U.B), insRef, [U.A, W.WA])).refused).toBe(true);
    const guardRef = await refused(db, as(U.B), insRef, [U.B, W.WA]);
    expect(guardRef.refused).toBe(true);
    expect(guardRef.error).toMatch(/not yours/);
    // B moving its own row into A's workspace: refused, first by the version
    // trigger (no entry moves brand); the workspace guard's own refusal of the
    // same update is proven separately below.
    for (const t of ["editing_preferences", "reference_videos"]) {
      const move = await refused(db, as(U.B), `update public.${t} set workspace_id = $1 where user_id = $2`, [W.WA, U.B]);
      expect(move.refused).toBe(true);
      expect(move.error).toMatch(/cannot move to another owner or brand/);
    }
    // And B's own write into B's brand works, so the refusals are about A.
    expect((await refused(db, as(U.B), insRef, [U.B, W.WB])).refused).toBe(false);
    // A's rows are untouched.
    expect((await rowsAs(db, as(U.A), `select id from public.editing_preferences`)).length).toBe(BRAND_A.length);
    expect((await rowsAs(db, as(U.A), `select id from public.reference_videos where id = $1`, [aRef])).length).toBe(1);
  });

  it("the workspace guard alone refuses moving a row into another customer's workspace", async () => {
    // With the version trigger switched off (test database only, restored
    // below), the update reaches the workspace guard, which must refuse it on
    // its own: two walls, each proven.
    const tables = ["editing_preferences", "reference_videos"];
    try {
      for (const t of tables) await db.exec(`alter table public.${t} disable trigger ek_b_version`);
      for (const t of tables) {
        const r = await refused(db, as(U.B), `update public.${t} set workspace_id = $1 where user_id = $2`, [W.WA, U.B]);
        expect(r.refused).toBe(true);
        expect(r.error).toMatch(/That workspace is not yours/);
      }
    } finally {
      for (const t of tables) await db.exec(`alter table public.${t} enable trigger ek_b_version`);
    }
  });

  it("the store given B's context never returns or changes A's rows", async () => {
    expect(await getPreference(B, aPref)).toMatchObject({ ok: false, code: "not_found" });
    expect(await updatePreference(B, aPref, { name: "TEST hijack" }, { reason: "TEST" })).toMatchObject({ ok: false, code: "not_found" });
    expect(await removePreference(B, aPref, "TEST")).toMatchObject({ ok: false, code: "not_found" });
    expect(await getReference(B, aRef)).toMatchObject({ ok: false, code: "not_found" });
    expect(await removeReference(B, aRef)).toMatchObject({ ok: false, code: "not_found" });
    const listB = await listReferences(B);
    expect(listB.ok && listB.data.some((r) => r.workspaceId === W.WA)).toBe(false);
    // Even a context with the wrong ids on B's session gets nothing: RLS is the second wall.
    const forged: BrandCtx = { client: pgClient(db, as(U.B)), ownerId: U.A, workspace: { id: W.WA } };
    expect(await listPreferences(forged)).toEqual({ ok: true, data: [] });
    expect(await getPreference(forged, aPref)).toMatchObject({ ok: false, code: "not_found" });
    // And B's history read never shows A's entry.
    const h = await listHistory(svc, "preferences", aPref, B);
    expect(h.ok && h.data.length).toBe(0);
    // A context with no brand gets nothing.
    expect(await listPreferences({ ...A, workspace: null })).toEqual({ ok: true, data: [] });
    expect((await getPreference(A, aPref)).ok).toBe(true);
  });

  it("signed-out visitors and signed-in sessions cannot reach techniques or history", async () => {
    for (const t of ["editing_preferences", "reference_videos", "editing_techniques", "editing_knowledge_history"]) {
      expect((await refused(db, anon, `select 1 from public.${t}`)).refused).toBe(true);
    }
    for (const t of ["editing_techniques", "editing_knowledge_history"]) {
      for (const who of [U.A, U.B]) {
        expect((await refused(db, as(who), `select 1 from public.${t}`)).refused).toBe(true);
        expect((await refused(db, as(who), `delete from public.${t}`)).refused).toBe(true);
      }
    }
    expect((await refused(db, as(U.A), `insert into public.editing_knowledge_history (library, entry_id, version, snapshot, change, changed_by) values ('preferences', 'x', 1, '{}', 'create', 'TEST')`)).refused).toBe(true);
    expect((await refused(db, as(U.A), `select public.socia_ek_history_write('preferences', '{}'::jsonb, 'create', null, null)`)).refused).toBe(true);
  });
});

describe("the wider style schema (Phase 3)", () => {
  it("a preference keeps a look for one kind of text, the pace of a part and an order of beats, and gives them back as stored", async () => {
    const values: [StyleCategory, StyleSpec][] = [
      ["typography", { typography: { headline: { font: { family: "TEST Serif", category: "serif", match: "approximation" }, italic: true }, label: { case: "upper", sizeFrac: 0.02 } } }],
      ["pacing", { pacing: { opening: { rhythm: "fast", avgShotSec: { min: 0.8, max: 1.2 } }, middle: { rhythm: "slow" }, shotLengthCv: { min: 0.4, max: 0.9 } } }],
      ["storytelling", { storytelling: { beats: [{ role: "hook" }, { role: "demonstration" }, { role: "result" }] } }],
    ];
    for (const [category, value] of values) {
      const made = await createPreference(A, { ...stated, category, name: `TEST A wider ${category}`, value }, "TEST created");
      if (!made.ok) throw new Error(made.error);
      const back = await getPreference(A, made.data.id);
      expect(back.ok && back.data.value, category).toEqual(value);
      // B's context does not reach it.
      expect((await getPreference(B, made.data.id)).ok, category).toBe(false);
      // Removed again, so the brand's preferences are as the tests after this one expect them.
      expect((await removePreference(A, made.data.id, "TEST tidy")).ok, category).toBe(true);
    }
    // What the schema refuses is refused here too, before anything is written.
    expect((await createPreference(A, { ...stated, category: "typography", name: "TEST A empty look", value: { typography: { headline: {} } } }, "TEST")).ok).toBe(false);
    expect((await createPreference(A, { ...stated, category: "storytelling", name: "TEST A unnamed beat", value: { storytelling: { beats: [{ role: "other" }] } } }, "TEST")).ok).toBe(false);
  });
});

describe("versioning and history", () => {
  it("an update bumps the version and keeps the old version with the reason", async () => {
    const made = await createPreference(A, { ...stated, category: "captions", name: "TEST A captions bottom", value: { captions: { placement: { slot: "bottom" } } } }, "TEST created");
    if (!made.ok) throw new Error(made.error);
    const up = await updatePreference(A, made.data.id, { value: { captions: { placement: { slot: "middle" } } } }, { reason: "TEST customer moved captions" });
    expect(up).toMatchObject({ ok: true, data: { version: 2 } });
    const fix = await updatePreference(A, made.data.id, { name: "TEST A captions middle" }, { reason: "TEST name was wrong", change: "correct" });
    expect(fix).toMatchObject({ ok: true, data: { version: 3 } });
    const h = await listHistory(svc, "preferences", made.data.id, A);
    if (!h.ok) throw new Error(h.error);
    expect(h.data.map((e) => [e.change, e.version, e.reason])).toEqual([
      ["create", 1, "TEST created"],
      ["update", 1, "TEST customer moved captions"],
      ["correct", 2, "TEST name was wrong"],
    ]);
    expect(h.data[1].snapshot.value).toEqual({ captions: { placement: { slot: "bottom" } } });
    expect(h.data.every((e) => e.changedBy === U.A && e.workspaceId === W.WA)).toBe(true);
    expect("change_reason" in h.data[1].snapshot).toBe(false);
  });

  it("deprecation and removal are recorded, and removed preferences are not listed", async () => {
    const made = await createPreference(A, { ...stated, kind: "rejected", category: "animation", name: "TEST A no glitch effects", value: { animation: { avoidEffects: ["glitch"] } } });
    if (!made.ok) throw new Error(made.error);
    expect(await deprecatePreference(A, made.data.id, "TEST no longer matters")).toMatchObject({ ok: true, data: { status: "deprecated", version: 2 } });
    expect(await removePreference(A, made.data.id, "TEST customer removed it")).toMatchObject({ ok: true, data: { status: "removed", version: 3 } });
    const h = await listHistory(svc, "preferences", made.data.id, A);
    expect(h.ok && h.data.map((e) => [e.change, e.reason])).toEqual([["create", null], ["deprecate", "TEST no longer matters"], ["remove", "TEST customer removed it"]]);
    const active = await listPreferences(A);
    expect(active.ok && active.data.some((p) => p.id === made.data.id)).toBe(false);
    const all = await listPreferences(A, { includeInactive: true });
    expect(all.ok && all.data.some((p) => p.id === made.data.id)).toBe(true);
    expect(await updatePreference(A, made.data.id, { name: "x" }, { reason: "" })).toMatchObject({ ok: false, code: "invalid" });
  });

  it("an observed or inferred value never silently replaces an explicit preference", async () => {
    const list = await listPreferences(A, { category: "typography" });
    if (!list.ok) throw new Error(list.error);
    const explicit = list.data[0];
    // The store refuses with a clear answer.
    const viaStore = await updatePreference(A, explicit.id, { kind: "observed", confidence: "high", value: { typography: { background: { kind: "box", color: "#000000" } } } }, { reason: "TEST scan saw boxes" });
    expect(viaStore).toMatchObject({ ok: false, code: "downgrade" });
    // The database refuses too, for the owner's session and for SOCIA's server.
    for (const who of [as(U.A), service]) {
      const r = await refused(db, who, `update public.editing_preferences set kind = 'inferred', confidence = 'low', value = '{"typography":{"background":{"kind":"box"}}}' where id = $1`, [explicit.id]);
      expect(r.refused).toBe(true);
      expect(r.error).toMatch(/cannot be replaced by an observed or inferred/);
    }
    const still = await getPreference(A, explicit.id);
    expect(still.ok && still.data.value.typography?.background).toEqual({ kind: "none" });
    // An observation may update an observation, and the customer may change their own preference.
    const obs = await createPreference(A, { kind: "observed", confidence: "low", category: "audio", name: "TEST A music low", value: { audio: { musicVolume: 0.2 } }, source: "TEST scan", observations: 1, isSynthetic: true });
    if (!obs.ok) throw new Error(obs.error);
    expect(await updatePreference(A, obs.data.id, { observations: 3, confidence: "medium" }, { reason: "TEST seen again" })).toMatchObject({ ok: true, data: { version: 2, observations: 3 } });
    expect(await updatePreference(A, obs.data.id, { kind: "explicit", confidence: "confirmed" }, { reason: "TEST customer confirmed", change: "override" })).toMatchObject({ ok: true, data: { kind: "explicit" } });
  });

  it("a stated preference cannot be stepped down to observed through temporary and a lower confidence", async () => {
    const made = await createPreference(A, { ...stated, category: "color", name: "TEST A warm grade", value: { color: { grade: "TEST warm" } } }, "TEST customer said");
    if (!made.ok) throw new Error(made.error);
    const id = made.data.id;
    // The store cannot make a preference temporary (a patch has no project),
    // so the steps are direct writes, each committed and each allowed on its own:
    // explicit -> temporary for one project -> confidence low.
    for (const step of [{ kind: "temporary", project_id: "aaaaaaaa-9999-4000-8000-000000000001", change_reason: "TEST one project only" }, { confidence: "low", change_reason: "TEST less sure" }]) {
      const r = await svc.from("editing_preferences").update(step).eq("id", id).select("kind, confidence, version").single();
      expect(r.error).toBeNull();
    }
    expect(await getPreference(A, id)).toMatchObject({ ok: true, data: { kind: "temporary", confidence: "low", version: 3 } });
    // The row alone no longer looks stated, but its history does: the last step
    // is refused for the owner's session and for SOCIA's server.
    for (const who of [as(U.A), service]) {
      for (const kind of ["observed", "inferred"]) {
        const r = await refused(db, who, `update public.editing_preferences set kind = $2, project_id = null where id = $1`, [id, kind]);
        expect(r.refused).toBe(true);
        expect(r.error).toMatch(/cannot be replaced by an observed or inferred/);
      }
    }
    const still = await getPreference(A, id);
    expect(still.ok && still.data.kind).toBe("temporary");
    // A preference that was only ever observed can still be re-observed or inferred.
    const obs = await createPreference(A, { kind: "observed", confidence: "low", category: "color", name: "TEST A cool shadows", value: { color: { grade: "TEST cool shadows" } }, source: "TEST scan", observations: 1, isSynthetic: true });
    if (!obs.ok) throw new Error(obs.error);
    expect(await updatePreference(A, obs.data.id, { kind: "inferred" }, { reason: "TEST" })).toMatchObject({ ok: true, data: { kind: "inferred" } });
  });

  it("an entry cannot be moved to another owner or brand, even by the server", async () => {
    const list = await listPreferences(A);
    if (!list.ok) throw new Error(list.error);
    const r = await refused(db, service, `update public.editing_preferences set workspace_id = $1, user_id = $2 where id = $3`, [W.WB, U.B, list.data[0].id]);
    expect(r.refused).toBe(true);
    expect(r.error).toMatch(/cannot move/);
  });

  it("a technique revision keeps the old version", async () => {
    const t: TechniqueInput = {
      id: "test-product-reveal", name: "TEST Product reveal", category: "storytelling", isSynthetic: true,
      description: "TEST: hold back the finished product until the end.", purpose: "Build anticipation before the payoff.",
      useCases: ["food preparation"], avoidCases: ["when the delay hides what the video is about"],
      evidence: [{ kind: "professional_principle", source: "TEST brief section 6", note: "The brief's example technique." }],
      evidenceClass: "professional_principle", confidence: "medium",
    };
    expect(await upsertTechnique(svc, t, { reason: "TEST seed" })).toMatchObject({ ok: true, data: { version: 1, created: true } });
    expect(await upsertTechnique(svc, { ...t, purpose: "Build anticipation, then pay it off clearly." }, { reason: "TEST curriculum revision" })).toMatchObject({ ok: true, data: { version: 2, created: false } });
    const h = await listHistory(svc, "techniques", t.id);
    expect(h.ok && h.data.map((e) => [e.change, e.version, e.snapshot.purpose])).toEqual([
      ["create", 1, "Build anticipation before the payoff."],
      ["update", 1, "Build anticipation before the payoff."],
    ]);
    // A session cannot write techniques.
    expect((await upsertTechnique(pgClient(db, as(U.A)), t, { reason: "TEST" })).ok).toBe(false);
  });

  it("edit_patterns gains its columns and counts its versions", async () => {
    await db.exec(`insert into public.edit_patterns (scope, key, source, category, technique, summary, confidence) values ('${U.A}:${W.WA}', 'scan:test', 'scan', 'process', 'TEST pattern', 'TEST', 'low')`);
    const [p] = (await db.query<{ id: string; version: number; explanation_basis: string; contradictions: unknown[]; reference_ids: string[] }>(`select id, version, explanation_basis, contradictions, reference_ids from public.edit_patterns where key = 'scan:test'`)).rows;
    expect(p).toMatchObject({ version: 1, explanation_basis: "hypothesis", contradictions: [], reference_ids: [] });
    await db.exec(`update public.edit_patterns set confidence = 'medium', workspace_id = '${W.WA}' where key = 'scan:test'`);
    expect((await db.query<{ version: number }>(`select version from public.edit_patterns where key = 'scan:test'`)).rows[0].version).toBe(2);
    expect((await db.query(`select 1 from public.editing_knowledge_history where library = 'patterns' and entry_id = $1 and change = 'update'`, [p.id])).rows.length).toBe(1);
    expect((await refused(db, service, `update public.edit_patterns set explanation_basis = 'measured' where key = 'scan:test'`)).refused).toBe(true);
    expect((await refused(db, as(U.A), `select 1 from public.edit_patterns`)).refused).toBe(true);
  });
});

describe("reference videos: no visual facts without footage, never analysed twice", () => {
  it("a metadata-only reference is kept, and the same link is not stored twice", async () => {
    const first = await saveReference(A, metaOnly("https://www.instagram.com/reel/TEST-meta/"), "TEST");
    expect(first).toMatchObject({ ok: true, data: { created: true, analysisStatus: "pending", characteristics: {}, observations: [] } });
    const again = await saveReference(A, metaOnly("https://www.instagram.com/reel/TEST-meta/"));
    expect(again.ok && again.data.created).toBe(false);
    expect(again.ok && first.ok && again.data.id === first.data.id).toBe(true);
    // B may keep the same public video in B's own library.
    expect(await saveReference(B, metaOnly("https://www.instagram.com/reel/TEST-meta/"))).toMatchObject({ ok: true, data: { created: true } });
    // The database holds the same rule for a direct insert.
    expect((await refused(db, service, `insert into public.reference_videos (user_id, workspace_id, platform, content_url, source, is_synthetic) values ($1, $2, 'instagram', 'https://www.instagram.com/reel/TEST-meta/', 'test_fixture', true)`, [U.A, W.WA])).refused).toBe(true);
  });

  it("a metadata-only reference that carries visual observations or characteristics is rejected", async () => {
    const shots = await saveReference(A, { ...metaOnly("https://www.instagram.com/reel/TEST-fake-shots/"), observations: [{ fromSec: 0, toSec: 1.5, kind: "shot", text: "TEST close-up product shot", basis: "described" }] });
    expect(shots).toMatchObject({ ok: false, code: "invalid" });
    const caps = await saveReference(A, { ...metaOnly("https://www.instagram.com/reel/TEST-fake-caps/"), characteristics: { captions: { style: "boxed" } } });
    expect(caps).toMatchObject({ ok: false, code: "invalid" });
    // An update can't add them later either.
    const ok = await saveReference(A, metaOnly("https://www.instagram.com/reel/TEST-later/"));
    if (!ok.ok) throw new Error(ok.error);
    expect(await updateReference(A, ok.data.id, { characteristics: { pacing: { rhythm: "fast" } } }, { reason: "TEST" })).toMatchObject({ ok: false, code: "invalid" });
    // And the database refuses it for a direct write.
    const direct = await refused(db, as(U.A), `insert into public.reference_videos (user_id, workspace_id, platform, content_url, source, is_synthetic, observations) values ($1, $2, 'instagram', 'https://x.test/TEST-direct', 'test_fixture', true, '[{"fromSec":0,"toSec":1,"kind":"caption","text":"TEST","basis":"described"}]')`, [U.A, W.WA]);
    expect(direct.refused).toBe(true);
    expect(direct.error).toMatch(/metadata_only/);
    // With a transcript but no footage, what was said can be kept.
    const heard = await saveReference(A, {
      ...metaOnly("https://www.instagram.com/reel/TEST-heard/"), availability: { metadata: true, thumbnail: false, footage: false, audio: false, transcript: true },
      observations: [{ fromSec: 0, toSec: 2, kind: "speech", text: "TEST opening line", basis: "measured" }],
    });
    expect(heard.ok).toBe(true);
  });

  it("deprecating marks it outdated with history; removing deletes it and records the removal", async () => {
    const r = await saveReference(A, metaOnly("https://www.instagram.com/reel/TEST-old/"), "TEST");
    if (!r.ok) throw new Error(r.error);
    expect(await updateReference(A, r.data.id, { metrics: { views: 1200 }, metricsAt: "2026-11-29T12:00:00Z" }, { reason: "TEST metrics refreshed" })).toMatchObject({ ok: true, data: { version: 2, metrics: { views: 1200 } } });
    expect(await updateReference(A, r.data.id, { performance: "outperformer" }, { reason: "TEST" })).toMatchObject({ ok: false, code: "invalid" });
    expect(await deprecateReference(A, r.data.id, "TEST stale")).toMatchObject({ ok: true, data: { analysisStatus: "outdated" } });
    const listed = await listReferences(A);
    expect(listed.ok && listed.data.some((x) => x.id === r.data.id)).toBe(false);
    expect(await removeReference(A, r.data.id)).toMatchObject({ ok: true });
    const h = await listHistory(svc, "references", r.data.id, A);
    expect(h.ok && h.data.map((e) => e.change)).toEqual(["create", "update", "deprecate", "remove"]);
  });
});

// One owner (O) with two brands (W1, W2): the database lets O's session reach
// both, so the store's workspace filter is the wall between them, and for an
// invited Admin (AD) or Member (M) of W1 the service-role client bypasses row
// policies entirely. These tests fail if any store query loses its workspace
// filter.
describe("one owner, two brands: W1 never sees or changes W2", () => {
  let O1: BrandCtx;
  let O2: BrandCtx;
  let M1: BrandCtx;
  let AD1: BrandCtx;
  let J1: BrandCtx;
  const SAME_URL = "https://www.instagram.com/reel/TEST-o-both/";
  const ids = { w1Pref: "", w2Pref: "", w1Ref: "", w2Ref: "", w2Pattern: "", w1Pattern: "" };
  const prefW1: PreferenceInput[] = [
    { ...stated, category: "captions", name: "TEST W1 captions bottom", value: { captions: { placement: { slot: "bottom" } } } },
    { ...stated, category: "pacing", name: "TEST W1 slow", value: { pacing: { rhythm: "slow" } } },
  ];
  const prefW2: PreferenceInput[] = [
    { ...stated, category: "captions", name: "TEST W2 confidential captions top", value: { captions: { placement: { slot: "top" } } } },
    { ...stated, category: "pacing", name: "TEST W2 confidential fast", value: { pacing: { rhythm: "fast" } } },
  ];

  beforeAll(async () => {
    O1 = { client: pgClient(db, as(U.O)), ownerId: U.O, workspace: { id: W.W1 }, viewerId: U.O };
    O2 = { client: pgClient(db, as(U.O)), ownerId: U.O, workspace: { id: W.W2 }, viewerId: U.O };
    // lib/context.ts: a guest acts through the service client, as the owner, in the active workspace.
    M1 = { client: svc, ownerId: U.O, workspace: { id: W.W1 }, viewerId: U.M };
    AD1 = { client: svc, ownerId: U.O, workspace: { id: W.W1 }, viewerId: U.AD };
    // A job for W1: the service client with no signed-in person.
    J1 = { client: svc, ownerId: U.O, workspace: { id: W.W1 } };
    // W2 first, so a lookup that ignored the brand would find W2's rows.
    for (const p of prefW2) {
      const r = await createPreference(O2, p, "TEST seed W2");
      if (!r.ok) throw new Error(r.error);
      ids.w2Pref ||= r.data.id;
    }
    for (const p of prefW1) {
      const r = await createPreference(O1, p, "TEST seed W1");
      if (!r.ok) throw new Error(r.error);
      ids.w1Pref ||= r.data.id;
    }
    const r2 = await saveReference(O2, metaOnly(SAME_URL), "TEST W2 reference");
    if (!r2.ok) throw new Error(r2.error);
    ids.w2Ref = r2.data.id;
    // The same public video saved for W1 is W1's own row, not W2's.
    const r1 = await saveReference(O1, metaOnly(SAME_URL), "TEST W1 reference");
    if (!r1.ok) throw new Error(r1.error);
    expect(r1.data).toMatchObject({ created: true, workspaceId: W.W1 });
    ids.w1Ref = r1.data.id;
    // Scan patterns as the niche scan keys them (lib/context.ts nicheScopeId):
    // the default brand W1 by the owner's id, W2 by owner:workspace. Each updated once so it has history.
    const pat = await db.query<{ id: string; scope: string }>(`insert into public.edit_patterns (scope, key, source, category, technique, summary, confidence) values
      ('${U.O}', 'scan:test-o', 'scan', 'process', 'TEST W1 pattern', 'TEST', 'low'),
      ('${U.O}:${W.W2}', 'scan:test-o', 'scan', 'process', 'TEST W2 confidential pattern', 'TEST', 'low') returning id, scope`);
    ids.w1Pattern = pat.rows.find((r) => r.scope === U.O)!.id;
    ids.w2Pattern = pat.rows.find((r) => r.scope !== U.O)!.id;
    await db.exec(`update public.edit_patterns set confidence = 'medium' where key = 'scan:test-o'`);
  });

  const w2Untouched = async () => {
    const p = await getPreference(O2, ids.w2Pref);
    expect(p).toMatchObject({ ok: true, data: { version: 1, status: "active", workspaceId: W.W2 } });
    expect(p.ok && p.data.name.startsWith("TEST W2")).toBe(true);
    expect(await getReference(O2, ids.w2Ref)).toMatchObject({ ok: true, data: { version: 1, analysisStatus: "pending", workspaceId: W.W2 } });
    const h = await listHistory(svc, "preferences", ids.w2Pref, O2);
    expect(h.ok && h.data.map((e) => e.change)).toEqual(["create"]);
    // Not even the person's name was written onto W2's rows.
    for (const [t, id] of [["editing_preferences", ids.w2Pref], ["reference_videos", ids.w2Ref]]) {
      expect((await db.query<{ change_by: string | null }>(`select change_by from public.${t} where id = $1`, [id])).rows[0].change_by).toBeNull();
    }
  };

  for (const [who, ctx] of [["the owner's own session", () => O1], ["an invited Member, through the server", () => M1], ["an invited Admin, through the server", () => AD1], ["a job for W1, through the server", () => J1]] as const) {
    it(`${who} in W1 lists, reads and finds only W1`, async () => {
      const c = ctx();
      const prefs = await listPreferences(c, { includeInactive: true });
      if (!prefs.ok) throw new Error(prefs.error);
      expect(prefs.data.map((p) => p.name).sort()).toEqual(prefW1.map((p) => p.name).sort());
      expect(prefs.data.every((p) => p.workspaceId === W.W1)).toBe(true);
      const caps = await listPreferences(c, { category: "captions" });
      expect(caps.ok && caps.data.map((p) => p.name)).toEqual(["TEST W1 captions bottom"]);
      expect(await getPreference(c, ids.w2Pref)).toMatchObject({ ok: false, code: "not_found" });
      const refs = await listReferences(c, { includeOutdated: true });
      expect(refs.ok && refs.data.map((r) => r.id)).toEqual([ids.w1Ref]);
      expect(await getReference(c, ids.w2Ref)).toMatchObject({ ok: false, code: "not_found" });
      // Saving the shared link again finds W1's row, never W2's.
      const again = await saveReference(c, metaOnly(SAME_URL));
      expect(again).toMatchObject({ ok: true, data: { created: false, id: ids.w1Ref } });
    });

    it(`${who} in W1 cannot change or remove W2's entries`, async () => {
      const c = ctx();
      expect(await updatePreference(c, ids.w2Pref, { name: "TEST hijack" }, { reason: "TEST" })).toMatchObject({ ok: false, code: "not_found" });
      expect(await deprecatePreference(c, ids.w2Pref, "TEST")).toMatchObject({ ok: false, code: "not_found" });
      expect(await removePreference(c, ids.w2Pref, "TEST")).toMatchObject({ ok: false, code: "not_found" });
      expect(await updateReference(c, ids.w2Ref, { industry: "TEST hijack" }, { reason: "TEST" })).toMatchObject({ ok: false, code: "not_found" });
      expect(await deprecateReference(c, ids.w2Ref, "TEST")).toMatchObject({ ok: false, code: "not_found" });
      expect(await removeReference(c, ids.w2Ref)).toMatchObject({ ok: false, code: "not_found" });
      await w2Untouched();
    });

    it(`${who} in W1 reads no history of W2's entries`, async () => {
      const c = ctx();
      for (const [lib, id] of [["preferences", ids.w2Pref], ["references", ids.w2Ref], ["patterns", ids.w2Pattern]] as const) {
        const h = await listHistory(svc, lib, id, c);
        expect(h).toEqual({ ok: true, data: [] });
      }
      const own = await listHistory(svc, "patterns", ids.w1Pattern, c);
      expect(own.ok && own.data.map((e) => [e.change, e.workspaceId, e.snapshot.technique])).toEqual([["update", W.W1, "TEST W1 pattern"]]);
    });
  }

  it("W2's owner context sees W2 only, and pattern history is brand-filtered both ways", async () => {
    const prefs = await listPreferences(O2);
    expect(prefs.ok && prefs.data.map((p) => p.name).sort()).toEqual(prefW2.map((p) => p.name).sort());
    expect(await getPreference(O2, ids.w1Pref)).toMatchObject({ ok: false, code: "not_found" });
    const h = await listHistory(svc, "patterns", ids.w2Pattern, O2);
    expect(h.ok && h.data.map((e) => [e.workspaceId, e.snapshot.technique])).toEqual([[W.W2, "TEST W2 confidential pattern"]]);
    expect(await listHistory(svc, "patterns", ids.w1Pattern, O2)).toEqual({ ok: true, data: [] });
    // A brand's pattern history needs a brand.
    expect(await listHistory(svc, "patterns", ids.w2Pattern)).toMatchObject({ ok: false, code: "no_brand" });
  });
});

describe("history records who made the change", () => {
  it("a Member's and an Admin's changes through the server name them, not \"service\"", async () => {
    const M1: BrandCtx = { client: svc, ownerId: U.O, workspace: { id: W.W1 }, viewerId: U.M };
    const AD1: BrandCtx = { client: svc, ownerId: U.O, workspace: { id: W.W1 }, viewerId: U.AD };
    const made = await createPreference(M1, { ...stated, category: "cta", name: "TEST W1 member CTA", value: { cta: { kind: "follow" } } }, "TEST member added");
    if (!made.ok) throw new Error(made.error);
    expect(await updatePreference(M1, made.data.id, { name: "TEST W1 member CTA, renamed" }, { reason: "TEST member renamed" })).toMatchObject({ ok: true, data: { version: 2 } });
    expect(await deprecatePreference(AD1, made.data.id, "TEST admin retired it")).toMatchObject({ ok: true, data: { version: 3 } });
    const h = await listHistory(svc, "preferences", made.data.id, M1);
    expect(h.ok && h.data.map((e) => [e.change, e.changedBy])).toEqual([["create", U.M], ["update", U.M], ["deprecate", U.AD]]);

    const ref = await saveReference(M1, metaOnly("https://www.instagram.com/reel/TEST-member-ref/"), "TEST member saved");
    if (!ref.ok) throw new Error(ref.error);
    expect(await removeReference(AD1, ref.data.id)).toMatchObject({ ok: true });
    const rh = await listHistory(svc, "references", ref.data.id, M1);
    // Naming the person before the delete is not a change: create, then remove.
    expect(rh.ok && rh.data.map((e) => [e.change, e.version, e.changedBy])).toEqual([["create", 1, U.M], ["remove", 1, U.AD]]);

    // The column is cleared after every write, so a later change is not misattributed.
    const row = await db.query<{ change_by: string | null }>(`select change_by from public.editing_preferences where id = $1`, [made.data.id]);
    expect(row.rows[0].change_by).toBeNull();
    const job: BrandCtx = { client: svc, ownerId: U.O, workspace: { id: W.W1 } };
    expect(await updatePreference(job, made.data.id, { name: "TEST W1 job rename" }, { reason: "TEST job" })).toMatchObject({ ok: true });
    const after = await listHistory(svc, "preferences", made.data.id, M1);
    expect(after.ok && after.data.at(-1)?.changedBy).toBe("service");
    // A direct service write that names nobody is "service" too. It is
    // committed, so the entry checked is the one this write made.
    const before = after.ok ? after.data.length : -1;
    await asRequestDirect(`update public.editing_preferences set name = 'TEST W1 direct' where id = '${made.data.id}'`);
    const direct = await listHistory(svc, "preferences", made.data.id, M1);
    expect(direct.ok && direct.data.length).toBe(before + 1);
    expect(direct.ok && direct.data.at(-1)).toMatchObject({ change: "update", changedBy: "service", snapshot: { name: "TEST W1 job rename" } });
    expect(await getPreference(M1, made.data.id)).toMatchObject({ ok: true, data: { name: "TEST W1 direct" } });
  });

  it("a person's own session is always recorded as that person; it cannot name someone else", async () => {
    const forged: BrandCtx = { client: pgClient(db, as(U.O)), ownerId: U.O, workspace: { id: W.W1 }, viewerId: U.M };
    const made = await createPreference(forged, { ...stated, category: "hooks", name: "TEST W1 owner hook", value: { hooks: { styles: ["direct"] } } }, "TEST");
    if (!made.ok) throw new Error(made.error);
    expect(await updatePreference(forged, made.data.id, { name: "TEST W1 owner hook 2" }, { reason: "TEST" })).toMatchObject({ ok: true });
    const h = await listHistory(svc, "preferences", made.data.id, forged);
    expect(h.ok && h.data.map((e) => e.changedBy)).toEqual([U.O, U.O]);
  });
});


describe("who made a change cannot be planted or carried to another row", () => {
  const O1 = () => ({ client: pgClient(db, as(U.O)), ownerId: U.O, workspace: { id: W.W1 }, viewerId: U.O }) as BrandCtx;
  const J1 = () => ({ client: svc, ownerId: U.O, workspace: { id: W.W1 } }) as BrandCtx;
  const changeBy = async (t: string, id: string) =>
    (await db.query<{ change_by: string | null }>(`select change_by from public.${t} where id = $1`, [id])).rows[0]?.change_by;
  const refHistory = async (id: string) => {
    const h = await listHistory(svc, "references", id, O1());
    if (!h.ok) throw new Error(h.error);
    return h.data.map((e) => [e.change, e.changedBy]);
  };
  const saved = async (url: string) => {
    const r = await saveReference(O1(), metaOnly(url), "TEST");
    if (!r.ok) throw new Error(r.error);
    return r.data.id;
  };

  it("a Member's id planted by the owner's session is not kept, and a later job delete is recorded as the job", async () => {
    // The owner-update policy allows this write; it must leave nothing behind.
    for (const url of ["https://www.instagram.com/reel/TEST-plant-sql/", "https://www.instagram.com/reel/TEST-plant-store/"]) {
      const id = await saved(url);
      await commitAs(as(U.O), `update public.reference_videos set change_by = $1 where id = $2`, [U.M, id]);
      expect(await changeBy("reference_videos", id)).toBeNull();
      // Writing only change_by is no change: no version, no history.
      expect(await getReference(O1(), id)).toMatchObject({ ok: true, data: { version: 1 } });
      if (url.endsWith("sql/")) {
        // A job deleting with plain SQL, naming nobody.
        await commitAs(service, `delete from public.reference_videos where id = $1`, [id]);
      } else {
        // A job deleting through the store (no viewerId).
        expect(await removeReference(J1(), id)).toMatchObject({ ok: true, data: { id } });
      }
      expect(await refHistory(id)).toEqual([["create", U.O], ["remove", "service"]]);
    }
    // The same for a preference: a planted id is not kept, and a later job update is "service".
    const p = await createPreference(O1(), { ...stated, category: "storytelling", name: "TEST W1 plant", value: { storytelling: {} } }, "TEST");
    if (!p.ok) throw new Error(p.error);
    await commitAs(as(U.O), `update public.editing_preferences set change_by = $1 where id = $2`, [U.AD, p.data.id]);
    expect(await changeBy("editing_preferences", p.data.id)).toBeNull();
    expect(await updatePreference(J1(), p.data.id, { name: "TEST W1 plant, job" }, { reason: "TEST job" })).toMatchObject({ ok: true, data: { version: 2 } });
    const ph = await listHistory(svc, "preferences", p.data.id, O1());
    expect(ph.ok && ph.data.map((e) => [e.change, e.changedBy])).toEqual([["create", U.O], ["update", "service"]]);
  });

  it("a person named by the server without a change (a stamp whose delete then failed) is not left for the next delete", async () => {
    const id = await saved("https://www.instagram.com/reel/TEST-stamp-left/");
    await commitAs(service, `update public.reference_videos set change_by = $1 where id = $2`, [U.AD, id]);
    expect(await changeBy("reference_videos", id)).toBeNull();
    await commitAs(service, `delete from public.reference_videos where id = $1`, [id]);
    expect(await refHistory(id)).toEqual([["create", U.O], ["remove", "service"]]);
  });

  it("one insert of two rows records each row's own person", async () => {
    const ins = await commitAs(service, `insert into public.reference_videos (user_id, workspace_id, platform, content_url, source, is_synthetic, change_by) values
      ($1, $2, 'instagram', 'https://www.instagram.com/reel/TEST-multi-m/', 'test_fixture', true, $3),
      ($1, $2, 'instagram', 'https://www.instagram.com/reel/TEST-multi-ad/', 'test_fixture', true, $4),
      ($1, $2, 'instagram', 'https://www.instagram.com/reel/TEST-multi-none/', 'test_fixture', true, null)
      returning id, content_url, change_by`, [U.O, W.W1, U.M, U.AD]);
    expect(ins.rows.every((r) => r.change_by === null)).toBe(true);
    const by = Object.fromEntries(await Promise.all(ins.rows.map(async (r) => [String(r.content_url).split("TEST-multi-")[1], await refHistory(String(r.id))])));
    expect(by).toEqual({ "m/": [["create", U.M]], "ad/": [["create", U.AD]], "none/": [["create", "service"]] });
    // A session's multi-row insert is that session for every row, whatever it names.
    const own = await commitAs(as(U.O), `insert into public.reference_videos (user_id, workspace_id, platform, content_url, source, is_synthetic, change_by) values
      ($1, $2, 'instagram', 'https://www.instagram.com/reel/TEST-multi-own-1/', 'test_fixture', true, $3),
      ($1, $2, 'instagram', 'https://www.instagram.com/reel/TEST-multi-own-2/', 'test_fixture', true, $4) returning id`, [U.O, W.W1, U.M, U.AD]);
    for (const r of own.rows) expect(await refHistory(String(r.id))).toEqual([["create", U.O]]);
    // A row skipped by ON CONFLICT records nothing.
    const skipped = await commitAs(service, `insert into public.reference_videos (user_id, workspace_id, platform, content_url, source, is_synthetic, change_by)
      values ($1, $2, 'instagram', 'https://www.instagram.com/reel/TEST-multi-m/', 'test_fixture', true, $3) on conflict do nothing returning id`, [U.O, W.W1, U.AD]);
    expect(skipped.rows.length).toBe(0);
    const creates = await db.query(`select 1 from public.editing_knowledge_history h where library = 'references' and change = 'create' and snapshot ->> 'content_url' = 'https://www.instagram.com/reel/TEST-multi-m/'`);
    expect(creates.rows.length).toBe(1);
    for (const r of [...ins.rows, ...own.rows]) await commitAs(service, `delete from public.reference_videos where id = $1`, [r.id]);
  });

  it("a session's delete is always that session, whatever it names", async () => {
    const viaSetting = await saved("https://www.instagram.com/reel/TEST-del-setting/");
    await asRequest(db, as(U.O), async (tx) => {
      await tx.query(`select set_config('socia.ek_delete_by', $1, true)`, [U.M]);
      await tx.query(`delete from public.reference_videos where id = $1`, [viaSetting]);
    }, true);
    expect(await refHistory(viaSetting)).toEqual([["create", U.O], ["remove", U.O]]);
    const viaFn = await saved("https://www.instagram.com/reel/TEST-del-fn/");
    const forged: BrandCtx = { ...O1(), viewerId: U.M };
    expect(await removeReference(forged, viaFn)).toMatchObject({ ok: true });
    expect(await refHistory(viaFn)).toEqual([["create", U.O], ["remove", U.O]]);
    // Signed-out visitors cannot call the delete function at all.
    expect((await refused(db, anon, `select public.socia_ek_remove_reference($1, $2, $3, null)`, [viaFn, U.O, W.W1])).refused).toBe(true);
    // And it never reaches another brand: W1's owner session naming W2.
    const other = await saveReference({ ...O1(), workspace: { id: W.W2 } }, metaOnly("https://www.instagram.com/reel/TEST-del-w2/"), "TEST");
    if (!other.ok) throw new Error(other.error);
    expect(await removeReference(J1(), other.data.id)).toMatchObject({ ok: false, code: "not_found" });
    expect(await removeReference({ ...O1(), workspace: { id: W.W2 } }, other.data.id)).toMatchObject({ ok: true });
  });
});

/** One statement as its own committed request, as an API call would. */
async function commitAs(who: Parameters<typeof refused>[1], sql: string, params: unknown[] = []) {
  return asRequest(db, who, (tx) => tx.query<Record<string, unknown>>(sql, params), true);
}

async function asRequestDirect(sql: string) {
  await commitAs(service, sql);
}
