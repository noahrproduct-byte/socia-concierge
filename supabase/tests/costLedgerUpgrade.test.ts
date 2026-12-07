// supabase/cost-ledger.sql is safe to run over any earlier version of itself:
// the first version (f0571c0c, kept as a fixture) is installed and used, then
// the current file runs over it twice. Every function works, no old overload
// is left behind, the rows already there survive, and the browser still can't
// reach anything.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { asRequest, freshDatabase, refused, type Db } from "./harness";

const FIRST = readFileSync(join(__dirname, "fixtures", "cost-ledger-f0571c0c.sql"), "utf8");
const CURRENT = readFileSync(join(__dirname, "..", "cost-ledger.sql"), "utf8");
const A = "00000000-0000-0000-0000-00000000e0a1";
// An account whose first-version Higgsfield row names its workspace, job and key, and which is then deleted.
const B = "00000000-0000-0000-0000-00000000e0b2";
const B_WS = "00000000-0000-4000-8000-00000000e0f1";
const B_JOB = "00000000-0000-4000-8000-00000000e0f2";
const svc = { role: "service_role" } as const;
let db: Db;
// Each call commits, so what one call writes the next can read.
const q = <T>(sql: string, params: unknown[] = []) => asRequest(db, svc, async (tx) => (await tx.query<T>(sql, params)).rows, true);

beforeAll(async () => {
  ({ db } = await freshDatabase());
  await db.exec(`insert into auth.users (id) values ('${A}'), ('${B}')`);
  await db.exec(FIRST);
  // Rows written by the first version's functions.
  await db.query(`select * from public.socia_cost_record($1, null, 'anthropic', 'ask', 'claude-sonnet-5-5', 'user', null, 4200, '{}'::jsonb, null, null, 'old:1', null)`, [A]);
  await db.query(`select * from public.socia_cost_reserve($1, null, 'vizard', 'clipper', null, 'user', null, 300, '{}'::jsonb, null, null, 'old:2', null)`, [A]);
  await db.query(`select * from public.socia_cost_record($1, $2, 'higgsfield', 'ai_studio', 'kling-3', 'user', null, 357000, '{}'::jsonb, 'generation_job', $3, 'generation_job:' || $3, 54)`, [B, B_WS, B_JOB]);
  await db.exec(CURRENT);
  await db.exec(CURRENT);
}, 180_000);

describe("cost-ledger.sql over its first version", () => {
  it("leaves exactly one version of every function, and none of the old signatures", async () => {
    const dupes = await q<{ f: string; n: number }>(`select p.proname f, count(*)::int n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname like 'socia\\_cost\\_%' group by p.proname having count(*) > 1`);
    expect(dupes).toEqual([]);
    const [old] = await q<{ counted3: string | null }>(`select to_regprocedure('public.socia_cost_counted(text, bigint, bigint)')::text counted3`);
    expect(old.counted3).toBeNull();
    const names = (await q<{ f: string }>(`select p.proname f from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'socia\\_cost\\_%' order by 1`)).map((r) => r.f);
    expect(names).toEqual(["socia_cost_counted", "socia_cost_forget_owner", "socia_cost_mark_uncertain", "socia_cost_period_start", "socia_cost_period_total", "socia_cost_record", "socia_cost_release", "socia_cost_reserve", "socia_cost_settle"]);
  });

  it("brings the table to the current shape and keeps the rows already there", async () => {
    const [col] = await q<{ n: number }>(`select count(*)::int n from information_schema.columns where table_name = 'cost_ledger' and column_name = 'cost_unknown'`);
    expect(col.n).toBe(1);
    const [check] = await q<{ def: string }>(`select pg_get_constraintdef(oid) def from pg_constraint where conname = 'cost_ledger_cost_known'`);
    expect(check.def).toContain("cost_unknown");
    const indexes = (await q<{ i: string }>(`select indexname i from pg_indexes where tablename = 'cost_ledger' order by 1`)).map((r) => r.i);
    expect(indexes).not.toContain("cost_ledger_pending_idx");
    expect(indexes).toEqual(expect.arrayContaining(["cost_ledger_all_pending_idx", "cost_ledger_owner_pending_idx", "cost_ledger_settled_idx", "cost_ledger_owner_settled_idx"]));
    const old = await q<{ idempotency_key: string; status: string; cost_unknown: boolean }>(`select idempotency_key, status, cost_unknown from public.cost_ledger where user_id = $1 order by idempotency_key`, [A]);
    expect(old).toEqual([{ idempotency_key: "old:1", status: "settled", cost_unknown: false }, { idempotency_key: "old:2", status: "reserved", cost_unknown: false }]);
  });

  it("works: record (with its new result and unknown cost), reserve, settle and the ceiling over old rows", async () => {
    const [again] = await q<{ entry_id: string; created: boolean; refused: string | null }>(`select * from public.socia_cost_record($1, null, 'anthropic', 'ask', null, 'user', null, 1, '{}'::jsonb, null, null, 'old:1', null)`, [A]);
    expect(again).toMatchObject({ created: false, refused: null });
    const [unknown] = await q<{ entry_id: string }>(`select * from public.socia_cost_record($1, null, 'higgsfield', 'ai_studio', null, 'user', null, null, '{}'::jsonb, null, null, 'new:1', null)`, [A]);
    expect((await q<{ cost_unknown: boolean }>(`select cost_unknown from public.cost_ledger where id = $1`, [unknown.entry_id]))[0].cost_unknown).toBe(true);
    // Counted for A: 4200 settled + 300 still reserved (old rows) = 4500, so 500 fits a 5000 ceiling and 501 doesn't.
    const [no] = await q<{ refused: string | null }>(`select * from public.socia_cost_reserve($1, null, 'vizard', 'clipper', null, 'user', null, 501, '{}'::jsonb, null, null, 'new:2', null, 5000)`, [A]);
    expect(no.refused).toBe("account_ceiling");
    const [yes] = await q<{ entry_id: string; created: boolean }>(`select * from public.socia_cost_reserve($1, null, 'vizard', 'clipper', null, 'user', null, 500, '{}'::jsonb, null, null, 'new:3', null, 5000)`, [A]);
    expect(yes.created).toBe(true);
    const [moved] = await q<{ entry_status: string; changed: boolean }>(`select * from public.socia_cost_settle($1, 450)`, [yes.entry_id]);
    expect(moved).toMatchObject({ entry_status: "settled", changed: true });
  });

  it("still keeps every function and row from the browser", async () => {
    const open = await q<{ f: string }>(`select p.proname f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname like 'socia\\_cost\\_%'
        and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))`);
    expect(open).toEqual([]);
    expect((await refused(db, { role: "authenticated", uid: A }, `select * from public.cost_ledger`)).refused).toBe(true);
  });

  it("makes rows written by the first version anonymous when their account is deleted", async () => {
    // (As Supabase Auth deletes a user: by its own role, not the API's.)
    await db.query(`delete from auth.users where id = $1`, [B]);
    const rows = await q<Record<string, unknown>>(`select * from public.cost_ledger where owner_deleted`);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ user_id: null, workspace_id: null, ref_id: null, idempotency_key: null, feature: "ai_studio" });
    expect(Number(rows[0].micro_usd)).toBe(357000);
    const text = JSON.stringify(await q(`select * from public.cost_ledger`));
    for (const id of [B, B_WS, B_JOB]) expect(text, id).not.toContain(id);
    // A's rows are untouched.
    expect((await q<{ n: number }>(`select count(*)::int n from public.cost_ledger where user_id = $1`, [A]))[0].n).toBeGreaterThan(0);
  });
});
