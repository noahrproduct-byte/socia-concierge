// The production rollout pack for the editing knowledge system
// (docs/editing-knowledge/PRODUCTION-ROLLOUT.md), proven on a database built
// like production before the files ran, with rows already in the table they
// alter (edit_patterns) and in the customers' tables:
//   - the precheck and postcheck are read only (they run in a READ ONLY
//     transaction and take only ACCESS SHARE locks); the precheck's first row
//     is the verdict: fresh, fully applied or partly applied (each tested, the
//     partly applied ones by stopping each file halfway), with exactly what is
//     present and missing per file;
//   - the baseline records what was there; applying the four files in order
//     passes the postcheck, which compares the row counts and the
//     edit_patterns fingerprint with the baseline; every existing row is
//     unchanged; applying everything twice changes nothing;
//   - the rollback removes only what the pack created after the baseline: the
//     catalog returns exactly to the starting one (tables, columns,
//     constraints, indexes, policies, triggers, functions, grants, types) with
//     every pre-existing row intact; it is safe twice, does nothing without a
//     baseline (never applied, or applied earlier by hand), keeps same-named
//     tables, columns and indexes that were there before, with their rows, and
//     refuses while a brand's data is in the pack's tables; after any rollback,
//     applying again as the precheck says passes the postcheck;
//   - the optional test preferences file stores rows for one brand only, is
//     safe to re-run and removes only its own rows;
//   - the locks each file takes on existing tables are the ones the guide says.
//
// The pack's file order (edit-patterns.sql, editing-knowledge.sql, the seed,
// editing-knowledge-rollout.sql) lives here, not in harness.ts MIGRATIONS.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { freshDatabase, refused, type Db } from "./harness";
import { seed, U, W } from "./seed";
import { SEED_TECHNIQUES } from "@/lib/editingKnowledge/seed/techniques";
import { preferenceInput } from "@/lib/editingKnowledge/types";
import { CAPABILITIES, styleCapabilities } from "@/lib/editingKnowledge/capabilities";
import type { StyleSpec } from "@/lib/editingKnowledge/style";

const file = (name: string) => readFileSync(join(process.cwd(), "supabase", name), "utf8");
const EP = "edit-patterns.sql";
const EK = "editing-knowledge.sql";
const SEED = "editing-knowledge-seed.sql";
const ROLLOUT = "editing-knowledge-rollout.sql";
const BASE = "editing-knowledge-baseline.sql";
const ROLLBACK = "editing-knowledge-rollback.sql";
const PRE = "editing-knowledge-precheck.sql";
const POST = "editing-knowledge-postcheck.sql";
const PREFS = "editing-knowledge-test-preferences.sql";
/** What editing-knowledge.sql adds to edit_patterns. updated_at is edit-patterns.sql's own. */
const ADDED_TO_EDIT_PATTERNS = ["workspace_id", "contradictions", "explanation", "explanation_basis", "reference_ids", "version"];
const S1 = "1 edit-patterns.sql";
const S2 = "2 editing-knowledge.sql";
const S3 = "3 editing-knowledge-seed.sql";
const S4 = "4 editing-knowledge-rollout.sql";

type Row = { step: string; check: string; expected: string; found: string; result: string };
type Report = { action: string; object: string; detail: string };

/** Production before the rollout: every migration before `stopBefore`, with customers' rows. */
async function production(stopBefore: typeof EP | typeof EK): Promise<Db> {
  const { db } = await freshDatabase({ stopBefore, before: { "security-hardening.sql": seed } });
  if (stopBefore === EK) await existingPatterns(db);
  return db;
}

/** edit_patterns rows as the niche scan and the study leave them. */
async function existingPatterns(db: Db) {
  await db.exec(`
    insert into public.edit_patterns (id, scope, key, source, niche, category, platform, technique, summary, characteristics, applies_to, evidence, observed, confidence, limitations, results, verified_at, updated_at) values
      ('aaaaaaaa-9999-4000-8000-000000000001', '${U.O}', 'scan:hook-o', 'scan', 'cafe', 'hook', 'instagram', 'TEST open on the pour', 'TEST summary O',
       '{"pace": "fast"}', '{cafe}', '[{"url": "https://example.com/r/1"}]', '{"cutsPerSec": 0.5}', 'medium', '{"TEST: 6 reels"}', '{"used": 2}', '2026-11-20T10:00:00Z', '2026-11-20T10:00:00Z'),
      ('aaaaaaaa-9999-4000-8000-000000000002', '${U.O}:${W.W2}', 'scan:hook-w2', 'scan', 'gym', 'pacing', 'instagram', 'TEST quick cuts', 'TEST summary W2',
       '{}', '{}', '[]', '{}', 'low', '{}', null, '2026-11-21T10:00:00Z', '2026-11-21T10:00:00Z'),
      ('aaaaaaaa-9999-4000-8000-000000000003', '${U.A}', 'study:length', 'study', null, 'length', 'instagram', 'TEST short', 'TEST summary A',
       '{}', '{}', '[]', '{}', 'high', '{}', null, '2026-11-22T10:00:00Z', '2026-11-22T10:00:00Z');
  `);
}

const run = async (db: Db, name: string, sql = file(name)) => {
  try {
    return await db.exec(sql);
  } catch (e) {
    throw new Error(`${name} failed: ${(e as Error).message}`);
  }
};
/** Apply files in order. */
const apply = async (db: Db, ...names: string[]) => {
  for (const n of names) await run(db, n);
};
/** The rollback, and the table it ends with. */
const rollback = async (db: Db): Promise<Report[]> => {
  const res = await run(db, ROLLBACK);
  return res[res.length - 1].rows as Report[];
};

/** Run a check file in a READ ONLY transaction; return its rows and the locks it took. */
async function check(db: Db, name: string, sql = file(name)): Promise<{ rows: Row[]; locks: string[] }> {
  await db.exec("begin read only");
  try {
    const res = await db.exec(sql);
    const locks = (await db.query<{ mode: string }>(
      `select distinct mode from pg_locks where pid = pg_backend_pid() and locktype = 'relation'`)).rows.map((r) => r.mode);
    return { rows: res[res.length - 1].rows as Row[], locks };
  } finally {
    await db.exec("rollback");
  }
}
const pick = (rows: Row[], step: string, check: string) => {
  const r = rows.find((x) => x.step === step && x.check === check);
  if (!r) throw new Error(`no row ${step} / ${check}`);
  return r;
};
const verdict = (rows: Row[]) => {
  expect(rows[0].check).toBe("VERDICT");
  return rows[0];
};
/** FAIL and STOP rows, without the summary rows that count them. */
const fails = (rows: Row[]) => rows.filter((r) => r.check !== "summary" && r.result.startsWith("FAIL"));
const stops = (rows: Row[]) => rows.filter((r) => r.check !== "STOP rows" && r.result.startsWith("STOP"));

/** The catalog as text lines, for exact before/after comparison. */
async function snapshot(db: Db): Promise<string[]> {
  const q = async (sql: string) => (await db.query<{ s: string }>(sql)).rows.map((r) => r.s);
  const schemas = `('public', 'auth', 'storage')`;
  return [
    ...(await q(`select 'relation ' || n.nspname || '.' || c.relname || ' kind=' || c.relkind::text || ' rls=' || c.relrowsecurity || ' force=' || c.relforcerowsecurity || ' acl=' || coalesce(c.relacl::text, '') as s
      from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname in ${schemas}`)),
    ...(await q(`select 'column ' || a.attrelid::regclass::text || '.' || a.attname || ' ' || format_type(a.atttypid, a.atttypmod) || ' notnull=' || a.attnotnull
        || ' default=' || coalesce(pg_get_expr(d.adbin, d.adrelid), '') || ' acl=' || coalesce(a.attacl::text, '') as s
      from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
      left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
      where n.nspname in ${schemas} and a.attnum > 0 and not a.attisdropped`)),
    ...(await q(`select 'constraint ' || c.conrelid::regclass::text || '.' || c.conname || ' ' || pg_get_constraintdef(c.oid) as s
      from pg_constraint c join pg_namespace n on n.oid = c.connamespace where n.nspname in ${schemas}`)),
    ...(await q(`select 'index ' || schemaname || '.' || indexname || ' ' || indexdef as s from pg_indexes where schemaname in ${schemas}`)),
    ...(await q(`select 'policy ' || schemaname || '.' || tablename || '.' || policyname || ' ' || permissive || ' ' || roles::text || ' ' || cmd
        || ' using=' || coalesce(qual, '') || ' check=' || coalesce(with_check, '') as s from pg_policies where schemaname in ${schemas}`)),
    // Internal (foreign key) triggers on existing tables such as workspaces and auth.users count too.
    ...(await q(`select 'trigger ' || t.tgrelid::regclass::text || '.' || case when t.tgisinternal then 'internal:' || coalesce(con.conname, '') || ':' || t.tgfoid::regproc::text else t.tgname end
        || ' ' || t.tgfoid::regprocedure::text || ' enabled=' || t.tgenabled::text || ' type=' || t.tgtype as s
      from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
      left join pg_constraint con on con.oid = t.tgconstraint where n.nspname in ${schemas}`)),
    ...(await q(`select 'function ' || p.oid::regprocedure::text || ' definer=' || p.prosecdef || ' config=' || coalesce(p.proconfig::text, '')
        || ' acl=' || coalesce(p.proacl::text, '') || ' src=' || md5(p.prosrc) as s
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ${schemas}`)),
    ...(await q(`select 'type ' || n.nspname || '.' || t.typname as s from pg_type t join pg_namespace n on n.oid = t.typnamespace where n.nspname in ${schemas}`)),
    ...(await q(`select 'default acl ' || coalesce(defaclnamespace::regnamespace::text, '') || ' ' || defaclobjtype::text || ' ' || defaclacl::text as s from pg_default_acl`)),
    ...(await q(`select 'comment ' || objoid::regclass::text || ' ' || objsubid || ' ' || md5(description) as s
      from pg_description where classoid = 'pg_class'::regclass and objoid in (select c.oid from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname in ${schemas})`)),
  ].sort();
}

/** Two catalog snapshots are the same; on a difference, the lines that differ. */
const sameCatalog = (now: string[], was: string[]) => {
  const a = new Set(now), b = new Set(was);
  expect({ added: now.filter((x) => !b.has(x)), removed: was.filter((x) => !a.has(x)) }).toEqual({ added: [], removed: [] });
};

/** Every row of every table given, in a stable order (edit_patterns without `strip`). */
async function rows(db: Db, tables: string[], strip: string[] = []): Promise<Record<string, string[]>> {
  const out: Record<string, string[]> = {};
  for (const t of tables) {
    const r = await db.query<{ j: string }>(`select (to_jsonb(x) - $1::text[])::text as j from ${t} x`, [t === "public.edit_patterns" ? strip : []]);
    out[t] = r.rows.map((x) => x.j).sort();
  }
  return out;
}
const tablesOf = async (db: Db) => (await db.query<{ t: string }>(
  `select n.nspname || '.' || c.relname as t from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname in ('public', 'auth', 'storage') and c.relkind in ('r', 'p') order by 1`)).rows.map((r) => r.t);
const has = async (db: Db, rel: string) => (await db.query<{ ok: boolean }>(`select to_regclass($1) is not null as ok`, [rel])).rows[0].ok;

const APPLY_REST = [EK, SEED, ROLLOUT];

/** The files the precheck's verdict says to run next, in its order (without "the postcheck"). */
const runNext = (rows: Row[]) => {
  const next = verdict(rows).expected;
  expect(next).toMatch(/^run next: /);
  return next.slice("run next: ".length).split(", then ").filter((f) => f !== "the postcheck");
};
/** Apply what the precheck says, then: the postcheck has no FAIL and the precheck reads fully applied. */
async function reapplyPasses(db: Db) {
  const pre = await check(db, PRE);
  expect(stops(pre.rows)).toEqual([]);
  const files = runNext(pre.rows);
  // Nothing to apply only when what the rollback kept is already complete (the account list
  // stopped before its comment: the table was there at the baseline, so it stays).
  if (files[0] !== "nothing to apply: run the postcheck") {
    expect(files[0]).toBe(BASE);
    await apply(db, ...files);
  }
  const post = await check(db, POST);
  expect(fails(post.rows)).toEqual([]);
  expect(post.rows[0]).toMatchObject({ check: "summary", result: "ok" });
  expect(verdict((await check(db, PRE)).rows)).toMatchObject({ result: "fully applied", expected: "run next: nothing to apply: run the postcheck" });
  return post;
}

describe("fresh: edit_patterns is there with rows, nothing of the pack yet", () => {
  it("precheck, baseline, apply, postcheck, rows unchanged, apply again, rollback, rollback again, apply again", async () => {
    const db = await production(EK);
    const start = await snapshot(db);
    const tables = await tablesOf(db);
    const startRows = await rows(db, tables);
    expect(startRows["public.edit_patterns"]).toHaveLength(3);

    // Precheck: read only; the verdict says fresh; step 1 is there, so it is not in "run next".
    const pre = await check(db, PRE);
    expect(pre.locks.every((m) => m === "AccessShareLock"), pre.locks.join()).toBe(true);
    expect(stops(pre.rows)).toEqual([]);
    expect(verdict(pre.rows)).toMatchObject({
      result: "nothing applied (fresh)",
      expected: "run next: editing-knowledge-baseline.sql, then editing-knowledge.sql, then editing-knowledge-seed.sql, then editing-knowledge-rollout.sql, then the postcheck",
    });
    expect(verdict(pre.rows).found).toContain("1 edit-patterns.sql: applied; 2 editing-knowledge.sql: not applied");
    expect(pre.rows[1]).toMatchObject({ check: "STOP rows", result: "ok" });
    expect(pick(pre.rows, "0 requirements", "starting point recorded (editing-knowledge-baseline.sql)").found).toBe("not recorded");
    expect(pick(pre.rows, S1, "rows in public.edit_patterns").found).toBe("3");
    const fingerprint = pick(pre.rows, S1, "edit_patterns fingerprint now").found;
    expect(fingerprint).toMatch(/^[0-9a-f]{32}$/);
    sameCatalog(await snapshot(db), start);

    // Baseline: records the starting point; nothing of the pack yet, so only step 1's objects as there.
    const base = await run(db, BASE);
    const recorded = base[base.length - 1].rows as { kind: string; name: string; detail: string }[];
    expect(recorded[0]).toMatchObject({ kind: "baseline", name: "recorded" });
    expect(recorded.find((r) => r.kind === "fingerprint")!.detail).toBe(fingerprint);
    expect(recorded.find((r) => r.kind === "rows" && r.name === "public.edit_patterns")!.detail).toBe("3");
    const afterBase = await check(db, PRE);
    expect(verdict(afterBase.rows).result).toBe("nothing applied (fresh)");
    expect(verdict(afterBase.rows).expected).not.toContain("baseline");

    // Apply in order (edit-patterns.sql is skipped: the precheck says it was applied).
    await apply(db, ...APPLY_REST);
    const applied = await snapshot(db);

    // Postcheck: read only; passes; the row counts and the fingerprint match the baseline.
    const post = await check(db, POST);
    expect(post.locks.every((m) => m === "AccessShareLock"), post.locks.join()).toBe(true);
    expect(fails(post.rows)).toEqual([]);
    expect(post.rows[0]).toMatchObject({ check: "summary", result: "ok" });
    for (const t of ["edit_patterns", "editing_preferences", "reference_videos", "editing_knowledge_accounts"]) {
      expect(post.rows.find((r) => r.check === `rows in ${t}`)!.result, t).toBe("ok");
    }
    expect(pick(post.rows, S1, "edit_patterns fingerprint")).toMatchObject({ found: fingerprint, result: "ok" });
    // Every policy is listed with its rule, and row level security is on for every table.
    expect(post.rows.filter((r) => r.check.startsWith("policy ") && r.check.includes("owner"))).toHaveLength(16);
    expect(post.rows.filter((r) => r.check.startsWith("row level security on ")).map((r) => r.result)).toEqual(Array(6).fill("ok"));
    expect(post.rows.find((r) => r.check === "number of policies on editing_knowledge_accounts")).toMatchObject({ step: S4, found: "0", result: "ok" });
    // Access rows are filed under the step whose file makes the table.
    for (const [tbl, step] of [["edit_patterns", S1], ["editing_preferences", S2], ["editing_techniques", S2], ["reference_videos", S2],
      ["editing_knowledge_history", S2], ["editing_knowledge_accounts", S4]]) {
      const about = post.rows.filter((r) => / on (\S+)$/.exec(r.check)?.[1] === tbl);
      expect(about.length, tbl).toBeGreaterThanOrEqual(4);
      for (const r of about) expect(r.step, `${r.check}`).toBe(step);
    }
    expect(pick(post.rows, "all steps", "policies that let everyone in (using true)").result).toBe("ok");
    // The precheck now reads fully applied.
    const preAfter = await check(db, PRE);
    expect(verdict(preAfter.rows)).toMatchObject({ result: "fully applied", expected: "run next: nothing to apply: run the postcheck" });

    // Every pre-existing row is unchanged, row by row (edit_patterns gains only the new columns, at their defaults).
    expect(await rows(db, tables, ADDED_TO_EDIT_PATTERNS)).toEqual(startRows);
    const added = (await db.query(`select workspace_id, contradictions, explanation, explanation_basis, reference_ids, version from public.edit_patterns`)).rows;
    expect(added).toEqual(Array(3).fill({ workspace_id: null, contradictions: [], explanation: null, explanation_basis: "hypothesis", reference_ids: [], version: 1 }));

    // Apply everything a second time (edit-patterns.sql and the baseline too): nothing changes, not a row, not the catalog.
    const allTables = await tablesOf(db);
    const appliedRows = await rows(db, allTables);
    await apply(db, EP, BASE, ...APPLY_REST);
    sameCatalog(await snapshot(db), applied);
    expect(await rows(db, allTables)).toEqual(appliedRows);

    // Rollback: the catalog is exactly the starting one, every pre-existing row intact.
    const report = await rollback(db);
    expect(report.filter((r) => r.action === "removed").map((r) => r.object)).toEqual(expect.arrayContaining([
      "table public.editing_preferences", "table public.reference_videos", "table public.editing_techniques",
      "table public.editing_knowledge_history", "table public.editing_knowledge_accounts", "column edit_patterns.workspace_id",
      "trigger edit_patterns.ek_b_version", "table public.editing_knowledge_rollout_baseline"]));
    expect(report.filter((r) => r.action === "kept").map((r) => r.object)).toEqual(expect.arrayContaining(["table public.edit_patterns", "column edit_patterns.updated_at"]));
    expect(report.some((r) => r.action === "nothing removed")).toBe(false);
    sameCatalog(await snapshot(db), start);
    expect(await rows(db, tables)).toEqual(startRows);
    const preRolledBack = await check(db, PRE);
    expect(verdict(preRolledBack.rows).result).toBe("nothing applied (fresh)");
    expect(pick(preRolledBack.rows, S1, "edit_patterns fingerprint now").found).toBe(fingerprint);

    // Rollback twice: no starting point any more, so it removes nothing and says so.
    const again = await rollback(db);
    expect(again).toEqual([expect.objectContaining({ action: "nothing removed" })]);
    sameCatalog(await snapshot(db), start);
    expect(await rows(db, tables)).toEqual(startRows);

    // Apply, rollback, apply: works, and passes the postcheck again.
    await apply(db, BASE, ...APPLY_REST);
    sameCatalog(await snapshot(db), applied);
    expect(fails((await check(db, POST)).rows)).toEqual([]);
    await rollback(db);
    sameCatalog(await snapshot(db), start);
    expect(await rows(db, tables)).toEqual(startRows);
  }, 180_000);

  it("the postcheck fails when a table the files never write has a different row count than the baseline (an enabled account: expected, and it says so)", async () => {
    const db = await production(EK);
    await apply(db, BASE, ...APPLY_REST);
    await db.exec(`insert into public.editing_knowledge_accounts (user_id, note) values ('${U.A}', 'TEST')`);
    const post = await check(db, POST);
    expect(fails(post.rows).map((r) => r.check)).toEqual(["rows in editing_knowledge_accounts"]);
    // Enabling an account after the rollout makes this row fail by design, and the row says so.
    expect(pick(post.rows, S4, "rows in editing_knowledge_accounts")).toMatchObject({
      expected: "0 (recorded at the starting point), until an account is enabled", found: "1",
      result: expect.stringContaining("expected once an account has been enabled since the starting point") });
  }, 120_000);

  it("a signed-in customer cannot remove another customer's reference through socia_ek_remove_reference", async () => {
    const db = await production(EK);
    await apply(db, ...APPLY_REST);
    const ref = (await db.query<{ id: string }>(`insert into public.reference_videos (user_id, workspace_id, platform, content_url, source)
      values ('${U.A}', '${W.WA}', 'instagram', 'https://example.com/TEST-a', 'user_selected') returning id`)).rows[0].id;
    const r = await refused(db, { role: "authenticated", uid: U.B }, `select public.socia_ek_remove_reference($1, $2, $3, null) as removed`, [ref, U.A, W.WA]);
    expect(r.refused).toBe(false);
    expect((await db.query(`select 1 from public.reference_videos where id = $1`, [ref])).rows).toHaveLength(1);
  }, 120_000);
});

describe("the account list (step 4) is server only", () => {
  it("signed-out visitors and signed-in customers can neither read it nor add themselves; the server can", async () => {
    const db = await production(EK);
    await apply(db, ...APPLY_REST);
    await db.exec(`insert into public.editing_knowledge_accounts (user_id, note) values ('${U.B}', 'TEST')`);
    for (const who of [{ role: "anon" } as const, { role: "authenticated", uid: U.A } as const, { role: "authenticated", uid: U.B } as const]) {
      expect((await refused(db, who, `select * from public.editing_knowledge_accounts`)).refused, JSON.stringify(who)).toBe(true);
      expect((await refused(db, who, `insert into public.editing_knowledge_accounts (user_id) values ('${U.A}')`)).refused, JSON.stringify(who)).toBe(true);
      expect((await refused(db, who, `delete from public.editing_knowledge_accounts`)).refused, JSON.stringify(who)).toBe(true);
    }
    expect((await refused(db, { role: "service_role" }, `select * from public.editing_knowledge_accounts`)).rows).toBe(1);
  }, 120_000);
});

describe("the rollback without a starting point removes nothing", () => {
  it("on a database where the pack never ran: nothing removed, and it says so", async () => {
    const db = await production(EK);
    const start = await snapshot(db);
    const startRows = await rows(db, await tablesOf(db));
    expect(await rollback(db)).toEqual([expect.objectContaining({ action: "nothing removed", detail: expect.stringContaining("No starting point is recorded") })]);
    sameCatalog(await snapshot(db), start);
    expect(await rows(db, await tablesOf(db))).toEqual(startRows);
  }, 120_000);

  it("with a starting point but nothing applied: removes only the starting point", async () => {
    const db = await production(EK);
    const start = await snapshot(db);
    await run(db, BASE);
    const report = await rollback(db);
    expect(report.filter((r) => r.action === "removed").map((r) => r.object)).toEqual(["table public.editing_knowledge_rollout_baseline"]);
    expect(report[0]).toMatchObject({ action: "nothing removed" });
    sameCatalog(await snapshot(db), start);
  }, 120_000);
});

describe("applied earlier by hand, before any baseline existed (the likely production case)", () => {
  it("precheck says fully applied for steps 1 to 3; the rollback keeps all of it; baseline then step 4; the rollback then removes step 4 only", async () => {
    const db = await production(EK);
    await apply(db, EK, SEED);
    const handApplied = await snapshot(db);
    const handRows = await rows(db, await tablesOf(db));

    const pre = await check(db, PRE);
    expect(verdict(pre.rows)).toMatchObject({
      result: "fully applied (steps 1 to 3); step 4 not run yet",
      expected: "run next: editing-knowledge-baseline.sql, then editing-knowledge-rollout.sql, then the postcheck",
    });
    // Without a baseline the rollback cannot tell, so it touches nothing.
    expect((await rollback(db))[0]).toMatchObject({ action: "nothing removed" });
    sameCatalog(await snapshot(db), handApplied);

    await run(db, BASE);
    const before = await snapshot(db);
    await run(db, ROLLOUT);
    const post = await check(db, POST);
    expect(fails(post.rows)).toEqual([]);
    expect(pick(post.rows, S1, "edit_patterns fingerprint").result).toBe("ok");
    expect(verdict((await check(db, PRE)).rows).result).toBe("fully applied");

    const report = await rollback(db);
    expect(report.filter((r) => r.action === "removed").map((r) => r.object).sort()).toEqual(
      ["table public.editing_knowledge_accounts", "table public.editing_knowledge_rollout_baseline"]);
    expect(report.filter((r) => r.action === "kept").map((r) => r.object)).toEqual(expect.arrayContaining(
      ["table public.editing_preferences", "table public.editing_techniques", "column editing_techniques.seed_version", "function public.socia_ek_before_update()"]));
    // Back to the state before the baseline, the hand-applied part and its rows intact.
    expect((await snapshot(db)).filter((s) => !s.includes("editing_knowledge_rollout_baseline"))).toEqual(handApplied);
    expect(before.some((s) => s.includes("editing_knowledge_rollout_baseline"))).toBe(true);
    expect(await rows(db, Object.keys(handRows))).toEqual(handRows);
  }, 180_000);

  it("editing-knowledge.sql by hand, then baseline, seed and step 4: the rollback removes the seed's techniques (and an admin's edit to one), keeps an admin's own technique; applying again passes", async () => {
    const db = await production(EK);
    await run(db, EK);
    const handApplied = await snapshot(db);
    await apply(db, BASE, SEED, ROLLOUT);
    // Since the rollout: an admin edits a seed technique and makes one of their own.
    await db.exec(`update public.editing_techniques set purpose = 'TEST admin edit' where id = 'hero-shot-first'`);
    await db.exec(`insert into public.editing_techniques (id, name, category, description, purpose, evidence_class)
      values ('house-style-after', 'TEST house style after', 'cutting', 'TEST made by an admin', 'TEST', 'hypothesis')`);
    const mine = (await db.query<{ j: string }>(`select to_jsonb(t)::text as j from public.editing_techniques t where id = 'house-style-after'`)).rows[0].j;

    const report = await rollback(db);
    expect(report.find((r) => r.object === `${SEED_TECHNIQUES.length} rows of public.editing_techniques`)).toMatchObject({
      action: "removed", detail: expect.stringContaining("1 of them had been changed since") });
    // seed_version held a value in the seed's rows only, which are gone: the report says so truthfully.
    expect(report.find((r) => r.object === "column editing_techniques.seed_version")).toMatchObject({
      action: "removed", detail: expect.stringContaining("no row held a value other than its default") });
    // Only the admin's own technique is left, with its own history; none of the seed's history.
    expect((await db.query(`select id from public.editing_techniques`)).rows).toEqual([{ id: "house-style-after" }]);
    const kept = JSON.parse((await db.query<{ j: string }>(`select to_jsonb(t)::text as j from public.editing_techniques t`)).rows[0].j);
    // The seed adds three columns to the table that stays (seed_version; reach, branch ws-rules; detail, branch
    // ws-phase4), and the rollback drops all three.
    const { seed_version, reach, detail, ...rest } = JSON.parse(mine);
    expect(seed_version).toBeNull();
    expect(reach).toBe("text");
    expect(detail).toBeNull();
    expect(report.find((r) => r.object === "column editing_techniques.detail")).toMatchObject({
      action: "removed", detail: expect.stringContaining("no row held a value other than its default") });
    expect(report.find((r) => r.object === "column editing_techniques.reach")).toMatchObject({
      action: "removed", detail: expect.stringContaining("no row held a value other than its default") });
    expect(kept).toEqual(rest);
    expect((await db.query(`select entry_id from public.editing_knowledge_history where library = 'techniques' group by 1`)).rows)
      .toEqual([{ entry_id: "house-style-after" }]);
    // The catalog is the hand-applied one again (row level security and grants were never changed here).
    sameCatalog(await snapshot(db), handApplied);

    // Applied again as the precheck says: the seed's techniques come back at their seed version, one create each.
    const post = await reapplyPasses(db);
    expect(post.rows.filter((r) => r.check.startsWith("technique ")).map((r) => r.result)).toEqual(Array(SEED_TECHNIQUES.length).fill("ok"));
    expect(pick(post.rows, S3, "all techniques stored")).toMatchObject({ found: String(SEED_TECHNIQUES.length + 1), result: "note: techniques beyond the seed exist" });
  }, 180_000);

  it("the postcheck stands alone on a database where all four files were run by hand: no FAIL, the row comparisons say to compare by eye", async () => {
    const db = await production(EK);
    await apply(db, ...APPLY_REST);
    const post = await check(db, POST);
    expect(fails(post.rows)).toEqual([]);
    expect(pick(post.rows, S1, "edit_patterns fingerprint").result).toMatch(/^note: no starting point recorded/);
    expect(post.rows.find((r) => r.check === "rows in editing_preferences")!.result).toMatch(/^note: no starting point recorded/);
  }, 120_000);
});

describe("edit_patterns never applied", () => {
  it("precheck says fresh and to run step 1; all four apply; the rollback returns exactly to the start (edit_patterns empty, so dropped)", async () => {
    const db = await production(EP);
    const start = await snapshot(db);
    const tables = await tablesOf(db);
    const startRows = await rows(db, tables);

    const pre = await check(db, PRE);
    expect(stops(pre.rows)).toEqual([]);
    expect(verdict(pre.rows)).toMatchObject({
      result: "nothing applied (fresh)",
      expected: "run next: editing-knowledge-baseline.sql, then edit-patterns.sql, then editing-knowledge.sql, then editing-knowledge-seed.sql, then editing-knowledge-rollout.sql, then the postcheck",
    });
    expect(pick(pre.rows, "0 requirements", "edit_patterns before step 2").result).toMatch(/^note: run step 1/);
    expect(pick(pre.rows, S1, "rows in public.edit_patterns").found).toBe("no table");

    await apply(db, BASE, EP, ...APPLY_REST);
    expect(fails((await check(db, POST)).rows)).toEqual([]);
    expect(await rows(db, tables)).toEqual(startRows);

    const report = await rollback(db);
    expect(report.map((r) => r.object)).toContain("table public.edit_patterns");
    sameCatalog(await snapshot(db), start);
    expect(await rows(db, tables)).toEqual(startRows);
  }, 180_000);

  it("if the niche scan wrote patterns since, the rollback keeps edit_patterns with its rows and removes only what editing-knowledge.sql added to it", async () => {
    const db = await production(EP);
    await apply(db, BASE, EP, ...APPLY_REST);
    await existingPatterns(db);
    const patterns = await rows(db, ["public.edit_patterns"], ADDED_TO_EDIT_PATTERNS);
    const report = await rollback(db);
    expect(report.find((r) => r.object === "table public.edit_patterns")).toMatchObject({ action: "kept", detail: expect.stringContaining("holds 3 rows") });
    expect(await rows(db, ["public.edit_patterns"])).toEqual(patterns);
    const cols = (await db.query<{ a: string }>(`select attname as a from pg_attribute where attrelid = 'public.edit_patterns'::regclass and attnum > 0 and not attisdropped`)).rows.map((r) => r.a);
    for (const c of ADDED_TO_EDIT_PATTERNS) expect(cols).not.toContain(c);
    expect(await has(db, "public.edit_patterns_scope_idx")).toBe(true);
    expect(verdict((await check(db, PRE)).rows).result).toBe("nothing applied (fresh)");
  }, 180_000);
});

describe("partly applied: each file stopped halfway", () => {
  // A file that stopped midway, as when it is run statement by statement and one fails:
  // only the part before the marker ran.
  const cuts: [string, string, string][] = [
    [EP, "create index if not exists edit_patterns_scope_idx", S1],
    [EK, "-- 2. Library 2: editing_techniques", S2],
    [EK, "-- 3. Library 3: reference_videos", S2],
    [EK, "-- 4. Library 3: edit_patterns gains", S2],
    [EK, "-- 5. History: every earlier version", S2],
    [EK, "-- 7. No silent downgrade", S2],
    [EK, "-- 9. Row-level security", S2],
    [SEED, "insert into public.editing_techniques (", S3],
    [ROLLOUT, "comment on table public.editing_knowledge_accounts", S4],
  ];
  const ORDER = [EP, EK, SEED, ROLLOUT];
  it.each(cuts)("%s stopped before \"%s\": verdict partly applied with what is missing; baseline, apply, postcheck pass; the rollback keeps the part that was there; applying again passes", async (name, marker, step) => {
    const db = await production(name === EP ? EP : EK);
    const startTables = await tablesOf(db);
    const startRows = await rows(db, startTables, ADDED_TO_EDIT_PATTERNS);
    for (const f of ORDER.slice(name === EP ? 0 : 1, ORDER.indexOf(name))) await run(db, f);
    const text = file(name);
    const at = text.indexOf(marker);
    expect(at).toBeGreaterThan(0);
    await run(db, `${name} (part)`, text.slice(0, at));
    const partial = await snapshot(db);
    const partialTables = await tablesOf(db);
    const partialRows = await rows(db, partialTables, ADDED_TO_EDIT_PATTERNS);

    const pre = await check(db, PRE);
    expect(stops(pre.rows)).toEqual([]);
    expect(verdict(pre.rows).result).toBe("partly applied");
    expect(verdict(pre.rows).found).toContain(`${step}: partly applied`);
    expect(pick(pre.rows, step, "applied?").result).toBe("partly applied");
    const missing = pre.rows.find((r) => r.step === step && r.check.startsWith("partly applied: missing"))!;
    const present = pre.rows.find((r) => r.step === step && r.check.startsWith("partly applied: present"))!;
    expect(missing.found.length).toBeGreaterThan(0);
    expect(present.found.length).toBeGreaterThan(0);
    // "run next" starts at the file that stopped.
    expect(verdict(pre.rows).expected).toContain(name === EP ? "then edit-patterns.sql" : `then ${name}`);

    await apply(db, BASE, ...ORDER.slice(ORDER.indexOf(name)));
    const post = await check(db, POST);
    expect(fails(post.rows)).toEqual([]);
    for (const t of ["edit_patterns", "editing_preferences", "reference_videos", "editing_knowledge_accounts"]) {
      expect(post.rows.find((r) => r.check === `rows in ${t}`)!.result, t).toBe("ok");
    }

    await rollback(db);
    // The catalog is the partial one again, except that on a kept table the row level
    // security and revokes stay on (the rollback never opens access) and a table comment
    // the files added stays (a comment is not data and changes no behaviour).
    const after = await snapshot(db);
    const strip = (list: string[]) => list.filter((s) => !s.startsWith("comment ")).map((s) => s.replace(/ rls=\S+ force=\S+ acl=.*$/, ""));
    expect(strip(after)).toEqual(strip(partial));
    for (const line of after.filter((s) => !partial.includes(s))) {
      expect(line, line).toMatch(/^relation public\.\S+ kind=r rls=true |^comment editing_knowledge_accounts /);
    }
    // Every row that was there is still there, unchanged (rows the seed added to a kept table stay too).
    const now = await rows(db, partialTables, ADDED_TO_EDIT_PATTERNS);
    for (const t of partialTables) {
      const nowSet = new Set(now[t]);
      for (const r of partialRows[t]) expect(nowSet.has(r), `${t} kept ${r.slice(0, 80)}`).toBe(true);
    }
    expect(await rows(db, startTables, ADDED_TO_EDIT_PATTERNS)).toEqual(startRows);

    // Applied again from there, as the precheck says: the postcheck passes, the precheck reads fully applied.
    await reapplyPasses(db);
    // And once more: rollback, apply again.
    await rollback(db);
    await reapplyPasses(db);
  }, 240_000);
});

describe("same-named objects that were there before the pack, with rows", () => {
  it("a table of another shape: the precheck stops on it; the rollback leaves it and its rows", async () => {
    const db = await production(EK);
    await db.exec(`create table public.reference_videos (id uuid primary key, url text);
      insert into public.reference_videos values ('aaaaaaaa-7777-4000-8000-000000000001', 'TEST one'), ('aaaaaaaa-7777-4000-8000-000000000002', 'TEST two');`);
    const start = await snapshot(db);
    const pre = await check(db, PRE);
    expect(verdict(pre.rows).result).toBe("partly applied");
    expect(pre.rows[1].result).toMatch(/^STOP/);
    expect(verdict(pre.rows).expected).toBe("run next: nothing yet: read the STOP rows, and ask");
    expect(stops(pre.rows).map((r) => r.result)).toContain("STOP: reference_videos exists with a different shape; the file would fail");
    expect(pick(pre.rows, S2, "rows in public.reference_videos").found).toBe("2");
    await run(db, BASE);
    expect(await rollback(db)).toEqual(expect.arrayContaining([expect.objectContaining({ action: "kept", object: "table public.reference_videos" })]));
    sameCatalog(await snapshot(db), start);
    expect((await db.query(`select url from public.reference_videos order by url`)).rows).toEqual([{ url: "TEST one" }, { url: "TEST two" }]);
  }, 120_000);

  it("a same-shaped table with a technique an admin made: kept, with its row, while the tables the pack made go", async () => {
    const db = await production(EK);
    const text = file(EK);
    await run(db, "editing-knowledge.sql (sections 1 and 2)", text.slice(0, text.indexOf("-- 3. Library 3: reference_videos")));
    await db.exec(`insert into public.editing_techniques (id, name, category, description, purpose, evidence_class)
      values ('house-style-test', 'TEST house style', 'cutting', 'TEST made by an admin', 'TEST', 'hypothesis')`);
    const made = (await db.query<{ j: string }>(`select to_jsonb(t)::text as j from public.editing_techniques t`)).rows[0].j;
    await apply(db, BASE, ...APPLY_REST);
    const post = await check(db, POST);
    expect(fails(post.rows)).toEqual([]);
    expect(pick(post.rows, S3, "all techniques stored")).toMatchObject({ found: String(SEED_TECHNIQUES.length + 1), result: "note: techniques beyond the seed exist" });
    await rollback(db);
    expect(await has(db, "public.editing_techniques")).toBe(true);
    expect(await has(db, "public.reference_videos")).toBe(false);
    // The admin's row, exactly as it was (the seed's rows and its seed_version column are gone).
    expect((await db.query<{ j: string }>(`select to_jsonb(t)::text as j from public.editing_techniques t`)).rows.map((r) => r.j)).toEqual([made]);
    await reapplyPasses(db);
  }, 180_000);

  it("a column of the same name on edit_patterns, holding values: kept with its values", async () => {
    const db = await production(EK);
    await db.exec(`alter table public.edit_patterns add column explanation text;
      update public.edit_patterns set explanation = 'TEST written before the pack' where key = 'scan:hook-o';`);
    const start = await snapshot(db);
    const startRows = await rows(db, ["public.edit_patterns"]);
    const pre = await check(db, PRE);
    expect(verdict(pre.rows).result).toBe("partly applied");
    expect(pre.rows.find((r) => r.step === S2 && r.check.startsWith("partly applied: present"))!.found).toBe("column edit_patterns.explanation");
    await apply(db, BASE, ...APPLY_REST);
    expect(fails((await check(db, POST)).rows)).toEqual([]);
    const report = await rollback(db);
    expect(report).toEqual(expect.arrayContaining([expect.objectContaining({ action: "kept", object: "column edit_patterns.explanation" })]));
    sameCatalog(await snapshot(db), start);
    expect(await rows(db, ["public.edit_patterns"])).toEqual(startRows);
  }, 180_000);

  it("an index of the same name on edit_patterns (another definition): kept as it was", async () => {
    const db = await production(EK);
    await db.exec(`create index edit_patterns_workspace_idx on public.edit_patterns (scope)`);
    const start = await snapshot(db);
    const pre = await check(db, PRE);
    expect(pick(pre.rows, S2, "index edit_patterns.edit_patterns_workspace_idx").found).toBe("present");
    await apply(db, BASE, ...APPLY_REST);
    await rollback(db);
    sameCatalog(await snapshot(db), start);
    expect((await db.query<{ d: string }>(`select indexdef as d from pg_indexes where indexname = 'edit_patterns_workspace_idx'`)).rows[0].d).toMatch(/\(scope\)$/);
  }, 180_000);

  it("an index name the files use, taken on another table: the precheck stops", async () => {
    const db = await production(EK);
    await db.exec(`create table public.zz_other (x int); create index editing_preferences_brand_idx on public.zz_other (x);`);
    const pre = await check(db, PRE);
    expect(stops(pre.rows).map((r) => r.result)).toContain("STOP: the file would skip creating editing_preferences_brand_idx (the name is taken)");
  }, 120_000);
});

describe("the rollback refuses, changing nothing, while a brand's data is in the way", () => {
  const cases: [string, string, RegExp][] = [
    ["a brand's preference", `insert into public.editing_preferences (user_id, workspace_id, category, name, kind, source) values ('${U.A}', '${W.WA}', 'pacing', 'TEST', 'observed', 'TEST')`, /editing_preferences holds 1 rows/],
    ["a brand's reference video", `insert into public.reference_videos (user_id, workspace_id, platform, content_url, source) values ('${U.A}', '${W.WA}', 'instagram', 'https://example.com/TEST', 'user_selected')`, /reference_videos holds 1 rows/],
    ["an enabled account", `insert into public.editing_knowledge_accounts (user_id, note) values ('${U.A}', 'TEST')`, /editing_knowledge_accounts holds 1 rows/],
    ["a value in a column the pack added to edit_patterns", `update public.edit_patterns set explanation = 'TEST' where key = 'scan:hook-o'`, /edit_patterns\.explanation holds a value in 1 rows/],
    ["a pattern's history (an update of a pattern)", `update public.edit_patterns set confidence = 'high' where key = 'scan:hook-w2'`, /editing_knowledge_history holds 1 rows about brands/],
  ];
  it.each(cases)("%s", async (_label, sql, message) => {
    const db = await production(EK);
    await apply(db, BASE, ...APPLY_REST);
    await db.exec(sql);
    const before = await snapshot(db);
    const beforeRows = await rows(db, await tablesOf(db));
    await expect(rollback(db)).rejects.toThrow(message);
    await expect(rollback(db)).rejects.toThrow(/Nothing was rolled back/);
    sameCatalog(await snapshot(db), before);
    expect(await rows(db, await tablesOf(db))).toEqual(beforeRows);
  }, 120_000);
});

describe("the precheck stops on what would make a file fail", () => {
  const cases: [string, string, RegExp][] = [
    ["a check constraint of the files' name on another table",
      "create table public.zz_other (x int constraint editing_techniques_status_check check (x > 0))", /^STOP: the file would skip adding editing_techniques_status_check/],
    ["edit_patterns with a different shape", "alter table public.edit_patterns drop column results", /^STOP: edit_patterns exists with a different shape/],
    ["an edit_patterns row the file's checks would refuse",
      "alter table public.edit_patterns drop constraint edit_patterns_source_check; update public.edit_patterns set source = 'other' where key = 'study:length'", /^STOP: these rows would make adding the checks fail/],
    ["a socia_ek function the file does not know", "create function public.socia_ek_extra() returns int language sql as 'select 1'", /^STOP: a function with this name/],
    ["no workspace guard function", "drop function public.socia_guard_workspace_fk() cascade", /^STOP: run security-hardening.sql first/],
  ];
  it.each(cases)("%s", async (_label, setup, expected) => {
    const db = await production(EK);
    await db.exec(setup);
    const pre = await check(db, PRE);
    expect(pre.rows[1].result).toMatch(/^STOP/);
    expect(stops(pre.rows).map((r) => r.result).some((r) => expected.test(r)), JSON.stringify(stops(pre.rows))).toBe(true);
  }, 120_000);
});

describe("the precheck's stuck-session row says ok only when it can see every session", () => {
  // The test database has one session, so other sessions are stood in by a temporary view of the
  // same name (a session's temporary schema is searched before pg_catalog). A session of another
  // role, seen without pg_read_all_stats, has no state and "<insufficient privilege>" as its query.
  const OTHER = (state: string | null, query: string, backendType: string | null) =>
    `select 999999 as pid, current_database()::name as datname, ${state === null ? "null::text" : `'${state}'::text`} as state,
       now() - interval '5 minutes' as xact_start, '${query}'::text as query, ${backendType === null ? "null::text" : `'${backendType}'::text`} as backend_type`;
  const cases: [string, string | null, RegExp, string][] = [
    ["only this session", null, /^ok$/, "0"],
    ["another role's session it cannot see", OTHER(null, "<insufficient privilege>", null), /^note: cannot tell/, "0 seen; 1 sessions of other roles in this database whose state this role cannot see"],
    ["a visible session idle in a transaction", OTHER("idle in transaction", "select 1", "client backend"), /^STOP: clear them first/, "1"],
  ];
  it.each(cases)("%s", async (_label, other, result, found) => {
    const db = await production(EK);
    await db.exec(`create temp view pg_stat_activity as
      select pid, datname, state, xact_start, query, backend_type from pg_catalog.pg_stat_activity${other ? ` union all ${other}` : ""}`);
    const pre = await check(db, PRE);
    expect(pick(pre.rows, "0 requirements", "sessions idle in a transaction for over a minute")).toMatchObject({ found, result: expect.stringMatching(result) });
  }, 120_000);
});

describe("locks on existing tables (the guide's lock table)", () => {
  const STRENGTH = ["AccessShareLock", "RowShareLock", "RowExclusiveLock", "ShareUpdateExclusiveLock", "ShareLock", "ShareRowExclusiveLock", "ExclusiveLock", "AccessExclusiveLock"];
  async function strongest(db: Db, sql: string, keep: boolean): Promise<Record<string, string>> {
    await db.exec("begin");
    await db.exec(sql);
    const r = (await db.query<{ rel: string; mode: string }>(`select relation::regclass::text as rel, mode from pg_locks
      where pid = pg_backend_pid() and locktype = 'relation' and relation::regclass::text in ('edit_patterns', 'workspaces', 'auth.users')`)).rows;
    await db.exec(keep ? "commit" : "rollback");
    const out: Record<string, string> = {};
    for (const { rel, mode } of r) if (!out[rel] || STRENGTH.indexOf(mode) > STRENGTH.indexOf(out[rel])) out[rel] = mode;
    return out;
  }
  it("baseline, first apply, re-run, seed, account list, rollback", async () => {
    const db = await production(EK);
    expect(await strongest(db, file(BASE), true)).toEqual({ edit_patterns: "AccessShareLock" });
    expect(await strongest(db, file(EK), true)).toEqual({ edit_patterns: "AccessExclusiveLock", workspaces: "ShareRowExclusiveLock", "auth.users": "ShareRowExclusiveLock" });
    expect(await strongest(db, file(EK), false)).toEqual({ edit_patterns: "AccessExclusiveLock", workspaces: "AccessShareLock" });
    expect(await strongest(db, file(SEED), true)).toEqual({});
    expect(await strongest(db, file(SEED), false)).toEqual({});
    expect(await strongest(db, file(ROLLOUT), true)).toEqual({ "auth.users": "ShareRowExclusiveLock" });
    expect(await strongest(db, file(ROLLOUT), false)).toEqual({});
    expect(await strongest(db, file(ROLLBACK), false)).toEqual({ edit_patterns: "AccessExclusiveLock", workspaces: "AccessExclusiveLock", "auth.users": "AccessExclusiveLock" });
  }, 120_000);
});

describe("the pack covers everything the files create", () => {
  it("every object the four files add is listed in the precheck, baseline and postcheck, which share their lists word for word; the seed list matches the seed", async () => {
    const db = await production(EP);
    const before = new Set(await snapshot(db));
    await apply(db, EP, ...APPLY_REST);
    const after = await snapshot(db);
    const added = after.filter((s) => !before.has(s));
    const tablesAfter = new Set(after.filter((s) => s.startsWith("relation public.") && / kind=r /.test(s)).map((s) => s.split(" ")[1].replace(/^public\./, "")));
    const texts = [file(PRE), file(BASE), file(POST)];
    const names = new Set<string>();
    for (const s of added) {
      const [kind, rest] = [s.split(" ")[0], s.split(" ")[1]];
      if (kind === "column") {
        const [tbl, col] = rest.replace(/^public\./, "").split(".");
        if (tablesAfter.has(tbl)) names.add(`'${tbl}', '${col}'`);
      } else if (kind === "constraint") {
        // Postgres 18 (PGlite) also lists NOT NULL as a constraint; older Postgres does not. The column covers it.
        if (!/^constraint \S+ NOT NULL /.test(s)) names.add(`'${rest.split(".").pop()}'`);
      } else if (kind === "index") names.add(`'${rest.split(".").pop()}'`);
      else if (kind === "relation" && / kind=r /.test(s)) names.add(`'${rest.split(".").pop()}'`);
      else if (kind === "policy") names.add(`'${s.slice("policy ".length).split(" PERMISSIVE")[0].split(".").slice(2).join(".")}'`);
      else if (kind === "trigger" && !rest.includes("internal:")) names.add(`'${rest.split(".").pop()}'`);
      else if (kind === "function") names.add(`'public.${rest.replace(/^public\./, "").replace(/ /g, "")}'`);
    }
    expect(names.size).toBeGreaterThan(150);
    expect(names.has("'editing_knowledge_accounts'")).toBe(true);
    for (const n of names) for (const t of texts) expect(t, `lists ${n}`).toContain(n);
    const seedList = SEED_TECHNIQUES.map((s) => `('${s.technique.id}', ${s.seedVersion})`);
    const lists = (text: string) => text.slice(text.indexOf("expected_tables(step, tbl) as (values"), text.indexOf("-- (end of the lists shared"));
    for (const t of texts) {
      expect(lists(t).length).toBeGreaterThan(1000);
      expect(lists(t)).toBe(lists(texts[0]));
      const listed = t.slice(t.indexOf("seed_ids(id, v) as (values"), t.indexOf("\n),", t.indexOf("seed_ids(id, v) as (values")));
      expect(listed.match(/\('[a-z0-9-]+', \d+\)/g)!.sort()).toEqual(seedList.sort());
    }
  }, 180_000);

  it("editing-knowledge-rollout.sql is PR #447's file", () => {
    // Byte for byte the file on branch ek-account-rollout (30ed1bde); a change there must be copied here.
    expect(createHash("md5").update(readFileSync(join(process.cwd(), "supabase", ROLLOUT))).digest("hex")).toBe("0089162b3bee9a54fb7d608311a34ec0");
  });
});

describe("the guide's stuck-session SQL", () => {
  it("every query in it runs (read only) on Postgres", async () => {
    const db = await production(EK);
    const doc = readFileSync(join(process.cwd(), "docs", "editing-knowledge", "PRODUCTION-ROLLOUT.md"), "utf8");
    const blocks = [...doc.matchAll(/```sql\n([\s\S]*?)```/g)].map((m) => m[1]).filter((b) => /pg_stat_activity|pg_locks|pg_terminate_backend|pg_has_role/.test(b));
    expect(blocks).toHaveLength(5);
    for (const b of blocks) {
      await db.exec("begin read only");
      try {
        await db.exec(b.replace("12345", "pg_backend_pid() + 100000"));
      } finally {
        await db.exec("rollback");
      }
    }
  }, 120_000);
});

describe("optional test preferences (supabase/editing-knowledge-test-preferences.sql)", () => {
  const text = file(PREFS);
  const section = (from: string, to: string | null) => text.slice(text.indexOf(from), to ? text.indexOf(to) : undefined);
  const STORE_A = section("-- SET A, store", "-- SET A, remove");
  const REMOVE_A = section("-- SET A, remove", "-- SET B, store");
  const STORE_B = section("-- SET B, store", "-- SET B, remove");
  const REMOVE_B = section("-- SET B, remove", null);
  const fill = (sql: string, owner: string, brand: string) => sql.replaceAll("OWNER-ID", owner).replaceAll("BRAND-ID", brand);
  const prefsOf = async (db: Db) => (await db.query<{ workspace_id: string; name: string }>(
    `select workspace_id, name from public.editing_preferences order by workspace_id, name`)).rows;

  it("stores one set for one brand only, is safe to re-run, and the removal removes only that set", async () => {
    const db = await production(EK);
    await apply(db, ...APPLY_REST);
    // Another brand's own preference, there before.
    await db.exec(`insert into public.editing_preferences (user_id, workspace_id, category, name, kind, source) values ('${U.A}', '${W.WA}', 'pacing', 'TEST other brand', 'observed', 'TEST')`);
    const other = (await db.query(`select * from public.editing_preferences where workspace_id = '${W.WA}'`)).rows;

    // Placeholders left in place: an error, nothing stored. The whole file run as is: an error, nothing stored.
    await expect(db.exec(STORE_A)).rejects.toThrow();
    await expect(db.exec(text)).rejects.toThrow(/Copy one set/);
    expect(await prefsOf(db)).toHaveLength(1);

    const a = (await db.query<{ workspace_id: string }>(fill(STORE_A, U.O, W.W1))).rows;
    expect(a).toHaveLength(5);
    expect(new Set(a.map((r) => r.workspace_id))).toEqual(new Set([W.W1]));
    // Re-run: nothing stored twice.
    expect((await db.query(fill(STORE_A, U.O, W.W1))).rows).toHaveLength(0);
    // A brand its owner does not own: nothing stored.
    expect((await db.query(fill(STORE_B, U.A, W.W2))).rows).toHaveLength(0);
    const b = (await db.query<{ workspace_id: string }>(fill(STORE_B, U.O, W.W2))).rows;
    expect(b).toHaveLength(3);
    expect(new Set(b.map((r) => r.workspace_id))).toEqual(new Set([W.W2]));
    expect((await prefsOf(db)).filter((r) => r.workspace_id === W.W1)).toHaveLength(5);
    expect((await db.query(`select * from public.editing_preferences where workspace_id = '${W.WA}'`)).rows).toEqual(other);

    // Every stored value is one the store accepts, and every style property it uses is fully supported.
    const stored = (await db.query<Record<string, unknown>>(`select * from public.editing_preferences where is_synthetic order by name`)).rows;
    for (const p of stored) {
      const parsed = preferenceInput.safeParse({
        category: p.category, name: p.name, value: p.value, formats: p.formats, platforms: p.platforms, kind: p.kind, source: p.source,
        confidence: p.confidence, evidence: p.evidence, observations: p.observations, projectId: p.project_id,
        confirmedAt: (p.confirmed_at as Date).toISOString(), isSynthetic: p.is_synthetic,
      });
      expect(parsed.success, `${p.name}: ${JSON.stringify(parsed.error?.issues)}`).toBe(true);
      const caps = styleCapabilities(p.value as StyleSpec);
      expect(caps.size, String(p.name)).toBeGreaterThan(0);
      for (const id of caps.keys()) expect(CAPABILITIES[id as keyof typeof CAPABILITIES]?.status, `${p.name}: ${id}`).toBe("full");
    }
    // Noah's two proposed test brands, still placeholders and never authorization to change their data.
    expect(text.replace(/--\s*/g, " ").replace(/\s+/g, " ")).toContain("These are proposed test brands, not authorization to modify their production data.");
    expect(text).toMatch(/OWNER-ID/);
    expect(text).not.toMatch(/'[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'/i);
    // The two sets differ in substance: music level and the joins.
    const val = (set: string, cat: string) => stored.find((p) => String(p.name).startsWith(`TEST ${set}:`) && p.category === cat)!.value as StyleSpec;
    expect(val("A", "audio").audio!.musicVolume!).toBeLessThan(val("B", "audio").audio!.musicVolume!);
    expect(val("A", "transitions").transitions!.preferred).toEqual(["cut"]);
    expect(val("B", "transitions").transitions!.preferred).toContain("pushin");
    // Food preparation is footage, which a stored preference cannot express, and Noah's description of set B names no
    // pacing: set B stores none, and the file says so.
    expect(stored.some((p) => String(p.name).startsWith("TEST B:") && p.category === "pacing")).toBe(false);
    expect(text.replace(/--\s*/g, " ").replace(/\s+/g, " ")).toContain("Food preparation no: food preparation is what the footage shows, which a stored preference cannot express.");

    // Removal: only set A of W1.
    expect((await db.query(fill(REMOVE_A, U.O, W.W1))).rows).toHaveLength(5);
    expect((await prefsOf(db)).map((r) => r.workspace_id).sort()).toEqual([...Array(3).fill(W.W2), W.WA].sort());
    expect((await db.query(fill(REMOVE_A, U.O, W.W1))).rows).toHaveLength(0);
    expect((await db.query(fill(REMOVE_B, U.O, W.W2))).rows).toHaveLength(3);
    expect((await db.query(`select * from public.editing_preferences`)).rows).toEqual(other);
  }, 120_000);

  it("stored and removed again, the set leaves its history, so the rollback still refuses, as the file and the guide say", async () => {
    const db = await production(EK);
    await apply(db, BASE, ...APPLY_REST);
    expect((await db.query(fill(STORE_A, U.O, W.W1))).rows).toHaveLength(5);
    expect((await db.query(fill(REMOVE_A, U.O, W.W1))).rows).toHaveLength(5);
    expect(await prefsOf(db)).toEqual([]);
    expect((await db.query(`select change, count(*)::int as n from public.editing_knowledge_history where library = 'preferences' group by 1 order by 1`)).rows)
      .toEqual([{ change: "create", n: 5 }, { change: "remove", n: 5 }]);
    await expect(rollback(db)).rejects.toThrow(/editing_knowledge_history holds 10 rows about brands/);
    for (const t of [text, readFileSync(join(process.cwd(), "docs", "editing-knowledge", "PRODUCTION-ROLLOUT.md"), "utf8")]) {
      expect(t).not.toMatch(/remove them first/i);
      expect(t.replace(/\s+/g, " ")).toContain("removing them does not make the rollback run");
    }
  }, 120_000);
});
