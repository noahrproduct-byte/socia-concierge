// supabase/cost-ledger.sql, the reserve-and-settle part (lib/costLedger/guard.ts): ceilings per scope and
// source, shadow and enforce, soft limits for enabled automations, the reservations' own key space, a
// repeated key, a recorder settling its job's reservation, running totals that always equal the rows,
// adjustment rows, naming a reservation's owner afterwards, and the sweep of overdue reservations.
//
// What PGlite can't prove: it is one backend with one connection, so no two transactions ever wait on each
// other here. The tests prove the locks are taken (costLedger.test.ts) and that every write moves the totals
// in its own transaction (the invariant test below); that a second session then waits on those row locks is
// Postgres's documented behaviour, not SOCIA code.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { asRequest, freshDatabase, refused, rowsAs, type Db } from "./harness";

const SQL = readFileSync(join(__dirname, "..", "cost-ledger.sql"), "utf8");
const A = "00000000-0000-0000-0000-00000000d0a1";
const B = "00000000-0000-0000-0000-00000000d0b2";
const C = "00000000-0000-0000-0000-00000000d0c3";
const svc = { role: "service_role" } as const;
let db: Db;

const q = <T>(sql: string, params: unknown[] = []) => asRequest(db, svc, async (tx) => (await tx.query<T>(sql, params)).rows, true);

type Guarded = { entry_id: string | null; entry_status: string | null; created: boolean; refused: string | null; would_refuse: string | null; period_micros: string | null; ceiling_micros: string | null };
type Limit = { scope: "account" | "account_source" | "system" | "system_source"; period: "month" | "day"; micros: number; soft?: boolean };
const guard = async (o: { user: string | null; micros: number; key?: string | null; source?: string; provider?: string; limits?: Limit[]; mode?: "enforce" | "shadow"; ttl?: number; flag?: string; now?: string }) =>
  (await q<Guarded>(`select * from public.socia_cost_guard_reserve($1, null, $2, 'test', null, $3, null, $4, '{}'::jsonb, null, null, $5, null, $6::jsonb, $7, $8, $9, $10)`, [
    o.user, o.provider ?? "anthropic", o.source ?? "user", o.micros, o.key ?? null, JSON.stringify(o.limits ?? []), o.mode ?? "enforce", o.ttl ?? 900, o.flag ?? null, o.now ?? new Date().toISOString(),
  ]))[0];
const row = async (id: string) => (await q<Record<string, unknown>>(`select * from public.cost_ledger where id = $1`, [id]))[0];
const settle = (id: string, micros: number | null) => q(`select * from public.socia_cost_settle($1, $2)`, [id, micros]);
const scopeTotal = async (scope: string, period: "month" | "day" = "month") =>
  Number((await q<{ t: string }>(`select public.socia_cost_scope_total($1, public.socia_cost_bucket($2, now())) t`, [scope, period]))[0].t);

/** The totals recomputed from the rows: they must always equal the trigger-kept table. */
async function totalsMatchRows(): Promise<void> {
  const diff = await q<{ scope: string; bucket: string }>(`
    with fresh as (
      select c.scope, c.bucket, sum(c.micros)::bigint m from public.cost_ledger l
      cross join lateral public.socia_cost_contrib(l.id, l.user_id, l.source, l.status, l.reserved_micro_usd, l.micro_usd, l.cost_unknown, l.settled_at) c
      group by 1, 2),
    kept as (select scope, bucket, sum(micros)::bigint m from public.cost_ledger_totals group by 1, 2)
    select coalesce(f.scope, k.scope) scope, coalesce(f.bucket, k.bucket) bucket from fresh f full join kept k on f.scope = k.scope and f.bucket = k.bucket
     where coalesce(f.m, 0) <> coalesce(k.m, 0)`);
  expect(diff).toEqual([]);
}

beforeAll(async () => {
  ({ db } = await freshDatabase());
  await db.exec(`insert into auth.users (id) values ('${A}'), ('${B}'), ('${C}')`);
  await db.exec(SQL);
}, 180_000);

describe("socia_cost_guard_reserve", () => {
  it("holds an account's user work and its background work to their own allowances", async () => {
    const limits: Limit[] = [{ scope: "account_source", period: "month", micros: 1000 }];
    expect((await guard({ user: A, micros: 800, source: "user", limits })).created).toBe(true);
    // Background work has its own room: the user's 800 doesn't count against it.
    expect((await guard({ user: A, micros: 900, source: "background", limits })).created).toBe(true);
    const over = await guard({ user: A, micros: 300, source: "user", limits });
    expect(over).toMatchObject({ created: false, refused: "account_source_ceiling", would_refuse: "account_source_ceiling" });
    expect(Number(over.period_micros)).toBe(800);
    expect(Number(over.ceiling_micros)).toBe(1000);
    // The whole account's ceiling sums both sources.
    expect((await guard({ user: A, micros: 200, source: "user", limits: [{ scope: "account", period: "month", micros: 1800 }] })).refused).toBe("account_ceiling");
    await totalsMatchRows();
  });

  it("holds a source to a system-wide ceiling per day, across accounts", async () => {
    const limits: Limit[] = [{ scope: "system_source", period: "day", micros: (await scopeTotal("system:free", "day")) + 500 }];
    expect((await guard({ user: A, micros: 400, source: "free", limits })).created).toBe(true);
    expect((await guard({ user: B, micros: 200, source: "free", limits })).refused).toBe("system_source_ceiling");
    // Another source is not held by the free ceiling.
    expect((await guard({ user: B, micros: 200, source: "user", limits: [{ scope: "system_source", period: "day", micros: (await scopeTotal("system:user", "day")) + 500 }] })).created).toBe(true);
  });

  it("in shadow writes the reservation anyway and says what enforce would have refused, with the numbers", async () => {
    const limits: Limit[] = [{ scope: "account", period: "month", micros: 10 }];
    const r = await guard({ user: C, micros: 50, limits, mode: "shadow" });
    expect(r).toMatchObject({ created: true, refused: null, would_refuse: "account_ceiling", entry_status: "reserved" });
    const stored = await row(r.entry_id!);
    expect(stored).toMatchObject({ guard_mode: "shadow", would_refuse: "account_ceiling", status: "reserved" });
    expect(stored.guard).toMatchObject({ scope: "account", period: "month", total: 0, ceiling: 10, amount: 50, soft: false });
    // A reason with no ceiling passed is noted too (an operation with no estimate).
    expect((await guard({ user: C, micros: 1, mode: "shadow", flag: "no_estimate" })).would_refuse).toBe("no_estimate");
  });

  it("lets a soft limit (an enabled automation) pass in enforce, noting it; a hard system limit still refuses", async () => {
    const soft: Limit = { scope: "account_source", period: "month", micros: 1, soft: true };
    const r = await guard({ user: B, micros: 100, source: "background", limits: [soft] });
    expect(r).toMatchObject({ created: true, refused: null, would_refuse: "account_source_ceiling" });
    const hard: Limit = { scope: "system_source", period: "day", micros: 1 };
    expect((await guard({ user: B, micros: 100, source: "background", limits: [soft, hard] })).refused).toBe("system_source_ceiling");
  });

  it("keeps reservations in their own key space, and a repeated key returns the first outcome, never a new reservation", async () => {
    await expect(guard({ user: A, micros: 1, key: "generation_job:x" })).rejects.toThrow(/reserve:/);
    const first = await guard({ user: A, micros: 100, key: "reserve:test:repeat" });
    await settle(first.entry_id!, 60);
    // Even with a ceiling that is full now, the repeat answers with the settled row and writes nothing.
    const again = await guard({ user: A, micros: 100, key: "reserve:test:repeat", limits: [{ scope: "account", period: "month", micros: 1 }] });
    expect(again).toMatchObject({ entry_id: first.entry_id, created: false, entry_status: "settled", refused: null });
    expect((await q<{ n: number }>(`select count(*)::int n from public.cost_ledger where idempotency_key = 'reserve:test:repeat'`))[0].n).toBe(1);
    // Another owner's key is refused.
    expect((await guard({ user: B, micros: 1, key: "reserve:test:repeat" })).refused).toBe("key_conflict");
    // A recorder can't write into the reservations' key space.
    const [rec] = await q<{ refused: string | null }>(`select * from public.socia_cost_record($1, null, 'anthropic', 'ask', null, 'user', null, 1, '{}'::jsonb, null, null, 'reserve:test:other', null)`, [A]);
    expect(rec.refused).toBe("key_space");
  });

  it("settles a job's reservation when its recorder is told the key, so the job counts once", async () => {
    const r = await guard({ user: A, micros: 500_000, key: "reserve:higgsfield:job-1", provider: "higgsfield" });
    const rec = async () => (await q<{ entry_id: string; entry_status: string; created: boolean; refused: string | null }>(
      `select * from public.socia_cost_record($1, null, 'higgsfield', 'ai_studio', 'kling', 'user', null, 357000, '{"estimated":true}'::jsonb, 'generation_job', 'job-1', 'generation_job:job-1', 54, false, 'reserve:higgsfield:job-1')`, [A]))[0];
    expect(await rec()).toMatchObject({ entry_id: r.entry_id, entry_status: "settled", created: false, refused: null });
    // The webhook and the poller both finishing: still one row, settled once.
    expect(await rec()).toMatchObject({ entry_id: r.entry_id, created: false });
    expect(Number((await row(r.entry_id!)).micro_usd)).toBe(357000);
    expect((await q<{ n: number }>(`select count(*)::int n from public.cost_ledger where ref_id = 'job-1' or idempotency_key like '%job-1'`))[0].n).toBe(1);
    // With no reservation (enforcement was off), the recorder writes its own row as before.
    const [plain] = await q<{ created: boolean }>(`select * from public.socia_cost_record($1, null, 'higgsfield', 'ai_studio', 'kling', 'user', null, 1, '{}'::jsonb, 'generation_job', 'job-2', 'generation_job:job-2', 1, false, 'reserve:higgsfield:job-2')`, [A]);
    expect(plain.created).toBe(true);
    await totalsMatchRows();
  });

  it("finds the open numbered attempt of a job's reservation, and records anew when every attempt was released", async () => {
    const first = await guard({ user: A, micros: 100, key: "reserve:higgsfield:job-3#1", provider: "higgsfield" });
    await q(`select * from public.socia_cost_release($1)`, [first.entry_id]);
    const second = await guard({ user: A, micros: 100, key: "reserve:higgsfield:job-3#2", provider: "higgsfield" });
    const rec = async (job: string) => (await q<{ entry_id: string; created: boolean }>(
      `select * from public.socia_cost_record($1, null, 'higgsfield', 'ai_studio', 'kling', 'user', null, 90, '{}'::jsonb, 'generation_job', $2, 'generation_job:' || $2, 1, false, 'reserve:higgsfield:' || $2)`, [A, job]))[0];
    expect(await rec("job-3")).toMatchObject({ entry_id: second.entry_id, created: false });
    expect((await row(first.entry_id!)).status).toBe("released");
    // A key that only starts the same way is not an attempt of it.
    await guard({ user: A, micros: 100, key: "reserve:higgsfield:job-30#1", provider: "higgsfield" });
    const only = await guard({ user: A, micros: 100, key: "reserve:higgsfield:job-4#1", provider: "higgsfield" });
    await q(`select * from public.socia_cost_release($1)`, [only.entry_id]);
    expect((await rec("job-4")).created).toBe(true);
    await totalsMatchRows();
  });

  it("counts a cost recorded meanwhile in the next reservation's check (record moves the totals at once)", async () => {
    const owner = "00000000-0000-0000-0000-00000000d0e5";
    await db.exec(`insert into auth.users (id) values ('${owner}')`);
    await q(`select * from public.socia_cost_record($1, null, 'anthropic', 'ask', null, 'user', null, 900, '{}'::jsonb, null, null, null, null)`, [owner]);
    expect((await guard({ user: owner, micros: 101, limits: [{ scope: "account", period: "month", micros: 1000 }] })).refused).toBe("account_ceiling");
    expect((await guard({ user: owner, micros: 100, limits: [{ scope: "account", period: "month", micros: 1000 }] })).created).toBe(true);
  });

  it("refuses bad arguments", async () => {
    await expect(guard({ user: A, micros: 1, mode: "loud" as never })).rejects.toThrow(/enforce or shadow/);
    await expect(guard({ user: A, micros: 1, limits: [{ scope: "galaxy" as never, period: "month", micros: 1 }] })).rejects.toThrow(/scope/);
    await expect(guard({ user: A, micros: 1, limits: [{ scope: "account", period: "week" as never, micros: 1 }] })).rejects.toThrow(/month or day/);
  });
});

describe("running totals", () => {
  it("always equal the rows: reserve, settle, release, uncertain, unknown cost, a moved settled_at and an owner's deletion", async () => {
    const gone = "00000000-0000-0000-0000-00000000d0f6";
    await db.exec(`insert into auth.users (id) values ('${gone}')`);
    const a = await guard({ user: gone, micros: 300 });
    const b = await guard({ user: gone, micros: 400, source: "background" });
    const c = await guard({ user: gone, micros: 500, source: "free" });
    await settle(a.entry_id!, 120);
    await q(`select * from public.socia_cost_release($1)`, [b.entry_id]);
    await q(`select * from public.socia_cost_mark_uncertain($1)`, [c.entry_id]);
    const d = await guard({ user: gone, micros: 50 });
    await settle(d.entry_id!, null);
    await q(`update public.cost_ledger set settled_at = '2026-10-15T00:00:00Z' where id = $1`, [a.entry_id]);
    await totalsMatchRows();
    expect(await scopeTotal(`account:${gone}`)).toBe(500 + 50); // c pending (uncertain) + d settled unknown (its reservation); a moved to October
    await db.query(`delete from auth.users where id = $1`, [gone]);
    await totalsMatchRows();
    expect((await q(`select 1 from public.cost_ledger_totals where scope like $1`, [`account:${gone}%`]))).toEqual([]);
  });

  it("split the shared system scope in stripes and keep the background source in one row", async () => {
    const stripes = await q<{ scope: string; n: number }>(`select scope, count(distinct stripe)::int n from public.cost_ledger_totals where scope in ('system', 'system:background') group by 1 order by 1`);
    expect(stripes.find((s) => s.scope === "system:background")?.n).toBe(1);
    expect(stripes.find((s) => s.scope === "system")!.n).toBeGreaterThan(1);
  });
});

describe("socia_cost_adjust", () => {
  it("adds a row with the difference, never edits the settled one, and is idempotent", async () => {
    const r = await guard({ user: B, micros: 1000, provider: "vizard" });
    await settle(r.entry_id!, 800);
    const adj = async (actual: number, key: string) => (await q<{ entry_id: string | null; created: boolean; delta_micros: string | null; refused: string | null }>(
      `select * from public.socia_cost_adjust($1, $2, '{"price_basis":"provider_bill"}'::jsonb, $3)`, [r.entry_id, actual, key]))[0];
    const up = await adj(950, "adjust:vizard:1");
    expect(up).toMatchObject({ created: true, refused: null });
    expect(Number(up.delta_micros)).toBe(150);
    expect(Number((await row(r.entry_id!)).micro_usd)).toBe(800);
    // The same key again: the first adjustment.
    expect(await adj(950, "adjust:vizard:1")).toMatchObject({ entry_id: up.entry_id, created: false });
    // The same figure under a new key: nothing left to move.
    expect(await adj(950, "adjust:vizard:2")).toMatchObject({ entry_id: null, created: false });
    // Cheaper after all: a negative difference.
    const down = await adj(700, "adjust:vizard:3");
    expect(Number(down.delta_micros)).toBe(-250);
    expect(await row(down.entry_id!)).toMatchObject({ status: "settled", adjusts: r.entry_id });
    await totalsMatchRows();
    // Only a settled row can be adjusted, and only with an adjust: key.
    const pending = await guard({ user: B, micros: 10 });
    expect((await q<{ refused: string | null }>(`select * from public.socia_cost_adjust($1, 5, null, 'adjust:pending')`, [pending.entry_id]))[0].refused).toBe("not_settled");
    await expect(q(`select * from public.socia_cost_adjust($1, 5, null, 'bill:1')`, [r.entry_id])).rejects.toThrow(/adjust:/);
    // A negative cost on a row that adjusts nothing is refused by the table.
    expect((await refused(db, svc, `insert into public.cost_ledger (provider, feature, source, status, micro_usd) values ('anthropic', 'x', 'user', 'settled', -1)`)).refused).toBe(true);
  });
});

describe("socia_cost_attribute", () => {
  it("names the owner and feature of a reservation made without them, once, and never an owned row", async () => {
    const r = await guard({ user: null, micros: 70 });
    const [named] = await q<{ changed: boolean }>(`select * from public.socia_cost_attribute($1, $2, null, 'caption', '{"task":"caption"}'::jsonb)`, [r.entry_id, A]);
    expect(named.changed).toBe(true);
    expect(await row(r.entry_id!)).toMatchObject({ user_id: A, feature: "caption" });
    const [stolen] = await q<{ changed: boolean }>(`select * from public.socia_cost_attribute($1, $2, null, 'ask', null)`, [r.entry_id, B]);
    expect(stolen.changed).toBe(false);
    expect((await row(r.entry_id!)).user_id).toBe(A);
    await totalsMatchRows();
  });
});

describe("socia_cost_sweep", () => {
  it("turns overdue reservations uncertain, settles old unreadable ones as unknown, and leaves Higgsfield and Vizard for the reconciler", async () => {
    const past = new Date(Date.now() - 3 * 86_400_000).toISOString();
    const claude = await guard({ user: A, micros: 40, ttl: 60, now: past });
    const higgs = await guard({ user: A, micros: 40, ttl: 60, now: past, provider: "higgsfield" });
    const fresh = await guard({ user: A, micros: 40, ttl: 3600 });
    const [first] = await q<{ to_uncertain: number; settled_unknown: number }>(`select * from public.socia_cost_sweep(now(), 500, 172800)`);
    expect(first.to_uncertain).toBeGreaterThanOrEqual(2);
    expect((await row(fresh.entry_id!)).status).toBe("reserved");
    expect((await row(higgs.entry_id!)).status).toBe("uncertain");
    // The Claude row was made three days ago: overdue and old, so the same sweep settles it as unknown.
    const c = await row(claude.entry_id!);
    expect(c).toMatchObject({ status: "settled", cost_unknown: true, micro_usd: null });
    expect((c.units as Record<string, unknown>).swept).toBe(true);
    // Running it again changes nothing more for these rows.
    await q(`select * from public.socia_cost_sweep()`);
    expect((await row(higgs.entry_id!)).status).toBe("uncertain");
    await totalsMatchRows();
  });
});

describe("privileges", () => {
  it("keeps the new functions and the totals from the browser", async () => {
    for (const who of [{ role: "anon" as const }, { role: "authenticated" as const, uid: A }]) {
      expect((await refused(db, who, `select * from public.cost_ledger_totals`)).refused).toBe(true);
      expect((await refused(db, who, `select * from public.socia_cost_guard_reserve($1, null, 'anthropic', 'x', null, 'user', null, 1, '{}'::jsonb, null, null, null, null)`, [A])).refused).toBe(true);
      expect((await refused(db, who, `select * from public.socia_cost_sweep()`)).refused).toBe(true);
      expect((await refused(db, who, `select * from public.socia_cost_attribute(gen_random_uuid(), $1, null, 'x')`, [A])).refused).toBe(true);
      expect((await refused(db, who, `select * from public.socia_cost_adjust(gen_random_uuid(), 1, null, 'adjust:x')`)).refused).toBe(true);
    }
    const [rls] = await rowsAs<{ on: boolean; pols: number }>(db, svc, `select c.relrowsecurity "on", (select count(*)::int from pg_policies where tablename = 'cost_ledger_totals') pols from pg_class c where c.oid = 'public.cost_ledger_totals'::regclass`);
    expect(rls).toEqual({ on: true, pols: 0 });
  });
});
