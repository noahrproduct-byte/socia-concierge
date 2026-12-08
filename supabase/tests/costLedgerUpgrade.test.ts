// supabase/cost-ledger.sql is safe to run over any earlier version of itself:
// each earlier version (kept as fixtures: f0571c0c the first, c394c110 and
// 86b7621b the review rounds, 7234ac9c the one on origin/cost-ledger in PR
// #512) is installed and used, then the current file runs over it twice.
// Every function works, no old overload is left behind, the rows already
// there survive, the running totals are rebuilt to match them, and the
// browser still can't reach anything.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { installLedger } from "./costLedgerInstall";
import { asRequest, freshDatabase, refused, type Db } from "./harness";

const VERSIONS = ["f0571c0c", "c394c110", "86b7621b", "7234ac9c"] as const;
const A = "00000000-0000-0000-0000-00000000e0a1";
// An account whose earlier-version Higgsfield row names its workspace, job and key, and which is then deleted.
const B = "00000000-0000-0000-0000-00000000e0b2";
const B_WS = "00000000-0000-4000-8000-00000000e0f1";
const B_JOB = "00000000-0000-4000-8000-00000000e0f2";
const svc = { role: "service_role" } as const;

const FUNCTIONS = [
  "socia_cost_adjust", "socia_cost_attribute", "socia_cost_bucket", "socia_cost_contrib", "socia_cost_counted", "socia_cost_forget_owner",
  "socia_cost_guard_reserve", "socia_cost_mark_uncertain", "socia_cost_period_start", "socia_cost_period_total", "socia_cost_record",
  "socia_cost_release", "socia_cost_release_key", "socia_cost_scope_name", "socia_cost_scope_strict", "socia_cost_scope_total", "socia_cost_settle",
  "socia_cost_sweep", "socia_cost_sweep_placeholders", "socia_cost_totals_bump", "socia_cost_totals_on_delete", "socia_cost_totals_on_insert", "socia_cost_totals_on_update",
];
// An account deleted before the upgrade: its rows are already without an owner.
const C = "00000000-0000-0000-0000-00000000e0c3";

/** Every running total recomputed from the rows must equal the table the triggers keep. */
async function totalsMatchRows(q: <T>(sql: string, params?: unknown[]) => Promise<T[]>): Promise<number> {
  const diff = await q<{ scope: string }>(`
    with fresh as (
      select c.scope, c.bucket, c.stripe, sum(c.micros)::bigint m from public.cost_ledger l
      cross join lateral public.socia_cost_contrib(l.id, l.user_id, l.source, l.status, l.reserved_micro_usd, l.micro_usd, l.cost_unknown, l.settled_at) c
      group by 1, 2, 3),
    kept as (select scope, bucket, stripe, micros m from public.cost_ledger_totals)
    select coalesce(f.scope, k.scope) scope from fresh f full join kept k on f.scope = k.scope and f.bucket = k.bucket and f.stripe = k.stripe
     where coalesce(f.m, 0) <> coalesce(k.m, 0)`);
  expect(diff).toEqual([]);
  return (await q<{ n: number }>(`select count(*)::int n from public.cost_ledger_totals`))[0].n;
}

describe.each(VERSIONS)("cost-ledger.sql over version %s", (version) => {
  let db: Db;
  // Each call commits, so what one call writes the next can read.
  const q = <T>(sql: string, params: unknown[] = []) => asRequest(db, svc, async (tx) => (await tx.query<T>(sql, params)).rows, true);

  beforeAll(async () => {
    ({ db } = await freshDatabase());
    await db.exec(`insert into auth.users (id) values ('${A}'), ('${B}'), ('${C}')`);
    await db.exec(readFileSync(join(__dirname, "fixtures", `cost-ledger-${version}.sql`), "utf8"));
    // Rows written by that version's functions.
    await db.query(`select * from public.socia_cost_record($1, null, 'anthropic', 'ask', 'claude-sonnet-5-5', 'user', null, 4200, '{}'::jsonb, null, null, 'old:1', null)`, [A]);
    await db.query(`select * from public.socia_cost_reserve($1, null, 'vizard', 'clipper', null, 'user', null, 300, '{}'::jsonb, null, null, 'old:2', null)`, [A]);
    await db.query(`select * from public.socia_cost_record($1, $2, 'higgsfield', 'ai_studio', 'kling-3', 'user', null, 357000, '{}'::jsonb, 'generation_job', $3, 'generation_job:' || $3, 54)`, [B, B_WS, B_JOB]);
    // Rows of every other status: released, uncertain, and an owner deleted before the upgrade.
    const id = async (sql: string, p: unknown[]) => ((await db.query<{ entry_id: string }>(sql, p)).rows[0]).entry_id;
    const rel = await id(`select * from public.socia_cost_reserve($1, null, 'vizard', 'clipper', null, 'user', null, 800, '{}'::jsonb, null, null, 'old:3', null)`, [A]);
    await db.query(`select * from public.socia_cost_release($1)`, [rel]);
    const unc = await id(`select * from public.socia_cost_reserve($1, null, 'anthropic', 'ask', null, 'background', null, 900, '{}'::jsonb, null, null, 'old:4', null)`, [A]);
    await db.query(`select * from public.socia_cost_mark_uncertain($1)`, [unc]);
    const set = await id(`select * from public.socia_cost_reserve($1, null, 'anthropic', 'ask', null, 'free', null, 700, '{}'::jsonb, null, null, 'old:5', null)`, [C]);
    await db.query(`select * from public.socia_cost_settle($1, 650)`, [set]);
    await db.query(`delete from auth.users where id = $1`, [C]);
    await installLedger(db);
    await installLedger(db);
  }, 180_000);

  it("leaves exactly one version of every function, and none of the old signatures", async () => {
    const dupes = await q<{ f: string; n: number }>(`select p.proname f, count(*)::int n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname like 'socia\\_cost\\_%' group by p.proname having count(*) > 1`);
    expect(dupes).toEqual([]);
    const [old] = await q<{ counted3: string | null; record13: string | null; record14: string | null }>(`select
      to_regprocedure('public.socia_cost_counted(text, bigint, bigint)')::text counted3,
      to_regprocedure('public.socia_cost_record(uuid, uuid, text, text, text, text, text, bigint, jsonb, text, text, text, integer)')::text record13,
      to_regprocedure('public.socia_cost_record(uuid, uuid, text, text, text, text, text, bigint, jsonb, text, text, text, integer, boolean)')::text record14`);
    expect(old).toEqual({ counted3: null, record13: null, record14: null });
    const names = (await q<{ f: string }>(`select p.proname f from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'socia\\_cost\\_%' order by 1`)).map((r) => r.f);
    expect(names).toEqual(FUNCTIONS);
  });

  it("brings the table to the current shape and keeps the rows already there", async () => {
    const cols = (await q<{ c: string }>(`select column_name c from information_schema.columns where table_name = 'cost_ledger'`)).map((r) => r.c);
    expect(cols).toEqual(expect.arrayContaining(["cost_unknown", "owner_deleted", "expires_at", "adjusts", "guard_mode", "would_refuse", "guard"]));
    const [check] = await q<{ def: string }>(`select pg_get_constraintdef(oid) def from pg_constraint where conname = 'cost_ledger_cost_known'`);
    expect(check.def).toContain("cost_unknown");
    // The column's own "never negative" check is replaced by one that lets an adjustment be negative.
    expect((await q(`select 1 from pg_constraint where conname = 'cost_ledger_micro_usd_check'`))).toEqual([]);
    expect((await q(`select 1 from pg_constraint where conname = 'cost_ledger_micro_usd_sign'`))).toHaveLength(1);
    const indexes = (await q<{ i: string }>(`select indexname i from pg_indexes where tablename = 'cost_ledger' order by 1`)).map((r) => r.i);
    expect(indexes).not.toContain("cost_ledger_pending_idx");
    expect(indexes).toEqual(expect.arrayContaining(["cost_ledger_all_pending_idx", "cost_ledger_owner_pending_idx", "cost_ledger_settled_idx", "cost_ledger_owner_settled_idx", "cost_ledger_expiry_idx", "cost_ledger_source_settled_idx"]));
    const old = await q<{ idempotency_key: string; status: string; cost_unknown: boolean }>(`select idempotency_key, status, cost_unknown from public.cost_ledger where user_id = $1 and idempotency_key in ('old:1', 'old:2') order by idempotency_key`, [A]);
    expect(old).toEqual([{ idempotency_key: "old:1", status: "settled", cost_unknown: false }, { idempotency_key: "old:2", status: "reserved", cost_unknown: false }]);
  });

  it("rebuilds every running total from rows of every status, and keeps them equal through later writes", async () => {
    expect(await totalsMatchRows(q)).toBeGreaterThan(0);
  });

  it("rebuilds the running totals from the rows already there", async () => {
    const [t] = await q<{ pending: string; settled: string }>(`select
      (select coalesce(sum(micros), 0) from public.cost_ledger_totals where scope = 'account:' || $1::text and bucket = 'pending')::text pending,
      (select coalesce(sum(micros), 0) from public.cost_ledger_totals where scope = 'account:' || $1::text and bucket like 'month:%')::text settled`, [A]);
    // 300 reserved and 900 uncertain; 4200 settled (the released 800 counts nothing).
    expect([Number(t.pending), Number(t.settled)]).toEqual([1200, 4200]);
  });

  it("works: record (with its new result and unknown cost), reserve, settle and the ceiling over old rows", async () => {
    const [again] = await q<{ entry_id: string; created: boolean; refused: string | null }>(`select * from public.socia_cost_record($1, null, 'anthropic', 'ask', null, 'user', null, 1, '{}'::jsonb, null, null, 'old:1', null)`, [A]);
    expect(again).toMatchObject({ created: false, refused: null });
    const [unknown] = await q<{ entry_id: string }>(`select * from public.socia_cost_record($1, null, 'higgsfield', 'ai_studio', null, 'user', null, null, '{}'::jsonb, null, null, 'new:1', null)`, [A]);
    expect((await q<{ cost_unknown: boolean }>(`select cost_unknown from public.cost_ledger where id = $1`, [unknown.entry_id]))[0].cost_unknown).toBe(true);
    // Counted for A: 4200 settled + 300 still reserved (old rows) = 4500, so 500 fits a 5000 ceiling and 501 doesn't.
    // (Plus 900 still uncertain from an old row: 5,400.)
    const limit = `'[{"scope":"account","period":"month","micros":5900}]'::jsonb`;
    const [no] = await q<{ refused: string | null }>(`select * from public.socia_cost_guard_reserve($1, null, 'vizard', 'clipper', null, 'user', null, 501, '{}'::jsonb, null, null, 'reserve:new:2', null, ${limit}, 'enforce')`, [A]);
    expect(no.refused).toBe("account_ceiling");
    const [yes] = await q<{ entry_id: string; created: boolean }>(`select * from public.socia_cost_guard_reserve($1, null, 'vizard', 'clipper', null, 'user', null, 500, '{}'::jsonb, null, null, 'reserve:new:3', null, ${limit}, 'enforce')`, [A]);
    expect(yes.created).toBe(true);
    const [moved] = await q<{ entry_status: string; changed: boolean }>(`select * from public.socia_cost_settle($1, 450)`, [yes.entry_id]);
    expect(moved).toMatchObject({ entry_status: "settled", changed: true });
    // The guard's reservation works over the old rows too.
    const [g] = await q<{ created: boolean; refused: string | null }>(`select * from public.socia_cost_guard_reserve($1, null, 'anthropic', 'ask', null, 'user', null, 10, '{}'::jsonb, null, null, 'reserve:test:1', null,
      '[{"scope":"account","period":"month","micros":100000}]'::jsonb, 'enforce')`, [A]);
    expect(g).toMatchObject({ created: true, refused: null });
  });

  it("still keeps every function and row from the browser", async () => {
    const open = await q<{ f: string }>(`select p.proname f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname like 'socia\\_cost\\_%'
        and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))`);
    expect(open).toEqual([]);
    expect((await refused(db, { role: "authenticated", uid: A }, `select * from public.cost_ledger`)).refused).toBe(true);
    expect((await refused(db, { role: "authenticated", uid: A }, `select * from public.cost_ledger_totals`)).refused).toBe(true);
  });

  it("makes rows written by the earlier version anonymous when their account is deleted, totals included", async () => {
    // (As Supabase Auth deletes a user: by its own role, not the API's.)
    await db.query(`delete from auth.users where id = $1`, [B]);
    const rows = await q<Record<string, unknown>>(`select * from public.cost_ledger where owner_deleted and feature = 'ai_studio'`);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ user_id: null, workspace_id: null, ref_id: null, idempotency_key: null, feature: "ai_studio" });
    expect(Number(rows[0].micro_usd)).toBe(357000);
    const text = JSON.stringify(await q(`select * from public.cost_ledger`)) + JSON.stringify(await q(`select * from public.cost_ledger_totals`));
    for (const id of [B, B_WS, B_JOB, C]) expect(text, id).not.toContain(id);
    await totalsMatchRows(q);
    // A's rows are untouched.
    expect((await q<{ n: number }>(`select count(*)::int n from public.cost_ledger where user_id = $1`, [A]))[0].n).toBeGreaterThan(0);
  });
});
