// supabase/cost-ledger.sql, the reserve-and-settle part (lib/costLedger/guard.ts): ceilings per scope and
// source, shadow and enforce, soft limits for enabled automations, the reservations' own key space, a
// repeated key, a recorder settling its job's reservation, running totals that always equal the rows,
// adjustment rows, naming a reservation's owner afterwards, and the sweep of overdue reservations.
//
// What PGlite can't prove: it is one backend with one connection, so no two transactions ever wait on each
// other here. The tests prove the locks are taken (costLedger.test.ts) and that every write moves the totals
// in its own transaction (the invariant test below); that a second session then waits on those row locks is
// Postgres's documented behaviour, not SOCIA code.

import { beforeAll, describe, expect, it } from "vitest";
import { installLedger } from "./costLedgerInstall";
import { asRequest, freshDatabase, refused, rowsAs, type Db } from "./harness";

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
  await installLedger(db);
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
    // Enforce would not refuse it, so it is not a would-be refusal: a note.
    expect(r).toMatchObject({ created: true, refused: null, would_refuse: null });
    expect(await row(r.entry_id!)).toMatchObject({ would_refuse: null, guard_note: "soft:account_source_ceiling" });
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

describe("review round 3", () => {
  it("leaves no totals row behind for a refused reservation, and none of an account's after it is deleted (S3)", async () => {
    const gone = "00000000-0000-0000-0000-00000000d1a1";
    await db.exec(`insert into auth.users (id) values ('${gone}')`);
    const before = (await q<{ n: number }>(`select count(*)::int n from public.cost_ledger_totals where scope like $1`, [`account:${gone}%`]))[0].n;
    expect(before).toBe(0);
    expect((await guard({ user: gone, micros: 10, limits: [{ scope: "account", period: "month", micros: 1 }] })).refused).toBe("account_ceiling");
    expect(await q(`select scope, bucket from public.cost_ledger_totals where scope like $1`, [`account:${gone}%`])).toEqual([]);
    // A reservation that goes ahead leaves only its pending rows (the period rows it locked were zero and are gone).
    const r = await guard({ user: gone, micros: 10, limits: [{ scope: "account", period: "month", micros: 100 }] });
    expect((await q<{ bucket: string }>(`select bucket from public.cost_ledger_totals where scope like $1`, [`account:${gone}%`])).map((x) => x.bucket)).toEqual(["pending", "pending"]);
    await settle(r.entry_id!, 4);
    await db.query(`delete from auth.users where id = $1`, [gone]);
    expect(await q(`select scope from public.cost_ledger_totals where scope like $1`, [`account:${gone}%`])).toEqual([]);
    await totalsMatchRows();
  });

  it("applies a statement's totals changes once, for every row it touched (statement-level triggers, M3)", async () => {
    const trig = await q<{ tgname: string; level: string }>(`select tgname, case when (tgtype & 1) = 1 then 'row' else 'statement' end level from pg_trigger
      where tgrelid = 'public.cost_ledger'::regclass and tgname like 'cost_ledger_totals%' order by 1`);
    expect(trig).toEqual([
      { tgname: "cost_ledger_totals_delete", level: "statement" }, { tgname: "cost_ledger_totals_insert", level: "statement" }, { tgname: "cost_ledger_totals_update", level: "statement" },
    ]);
    // One statement over many accounts' rows (as the sweep's) keeps every total right.
    for (let i = 0; i < 6; i++) await guard({ user: i % 2 ? A : B, micros: 5 + i, provider: "anthropic", ttl: 1, now: new Date(Date.now() - 60_000).toISOString() });
    await q(`update public.cost_ledger set status = 'uncertain' where status = 'reserved' and expires_at < now()`);
    await totalsMatchRows();
  });

  it("finds a reservation by its operation key through an index, and a record that comes first takes the key (S2, S4)", async () => {
    const idx = await q<{ d: string }>(`select indexdef d from pg_indexes where indexname = 'cost_ledger_reservation_key_idx'`);
    expect(idx[0]?.d).toMatch(/\(reservation_key\)/);
    // The reservation's caller gave up waiting, so the cost is recorded under the reservation's key first...
    const [rec] = await q<{ entry_id: string; created: boolean }>(`select * from public.socia_cost_record($1, null, 'anthropic', 'ask', null, 'user', null, 77, '{}'::jsonb, null, null, null, null, false, 'reserve:op:late-1')`, [A]);
    expect(rec.created).toBe(true);
    // ...and the reservation, committing late, finds that row and adds nothing.
    const late = await guard({ user: A, micros: 500, key: "reserve:op:late-1" });
    expect(late).toMatchObject({ entry_id: rec.entry_id, created: false, entry_status: "settled" });
    expect((await q<{ n: number }>(`select count(*)::int n from public.cost_ledger where reservation_key = 'reserve:op:late-1' or idempotency_key = 'reserve:op:late-1'`))[0].n).toBe(1);
    // The other order: the reservation is there, the record settles it.
    const r = await guard({ user: A, micros: 500, key: "reserve:op:late-2" });
    const [rec2] = await q<{ entry_id: string; created: boolean }>(`select * from public.socia_cost_record($1, null, 'anthropic', 'ask', null, 'user', null, 66, '{}'::jsonb, null, null, null, null, false, 'reserve:op:late-2')`, [A]);
    expect(rec2).toMatchObject({ entry_id: r.entry_id, created: false });
    expect(Number((await row(r.entry_id!)).micro_usd)).toBe(66);
  });

  it("corrects a row the sweep settled as unknown when its real cost arrives, and clears expired on a real settle (S6)", async () => {
    const past = new Date(Date.now() - 3 * 86_400_000).toISOString();
    const swept = await guard({ user: A, micros: 900, ttl: 60, now: past });
    const expired = await guard({ user: A, micros: 900, ttl: 1, now: new Date(Date.now() - 60_000).toISOString() });
    await q(`select * from public.socia_cost_sweep(now(), 500, 172800)`);
    expect(await row(swept.entry_id!)).toMatchObject({ status: "settled", cost_unknown: true });
    expect((await row(expired.entry_id!)).units).toMatchObject({ expired: true });
    // The real cost arrives late: an adjustment row with the difference, the swept row untouched.
    await settle(swept.entry_id!, 120);
    const adj = await q<{ micro_usd: string }>(`select micro_usd from public.cost_ledger where adjusts = $1`, [swept.entry_id]);
    expect(adj.map((a) => Number(a.micro_usd))).toEqual([120 - 900]);
    await settle(swept.entry_id!, 120); // again: nothing more
    expect(await q(`select 1 from public.cost_ledger where adjusts = $1`, [swept.entry_id])).toHaveLength(1);
    await settle(expired.entry_id!, 50);
    expect((await row(expired.entry_id!)).units).not.toHaveProperty("expired");
    await totalsMatchRows();
  });

  it("names an owner and makes the ledger say what ai_spend was told (attribute with micros)", async () => {
    const r = await guard({ user: null, micros: 1000 });
    await q(`select * from public.socia_cost_attribute($1, $2, null, 'caption', null, 333)`, [r.entry_id, A]);
    expect(await row(r.entry_id!)).toMatchObject({ user_id: A, status: "settled" });
    expect(Number((await row(r.entry_id!)).micro_usd)).toBe(333);
    // Already settled at another figure: attribute says so, and the caller's own adjust call brings it to the
    // recorded one (two calls, so each changes the totals in one statement).
    const s = await guard({ user: null, micros: 1000 });
    await settle(s.entry_id!, 300);
    const [said] = await q<{ needs_adjust: boolean }>(`select * from public.socia_cost_attribute($1, $2, null, 'caption', null, 333)`, [s.entry_id, A]);
    expect(said.needs_adjust).toBe(true);
    await q(`select * from public.socia_cost_adjust($1, 333, null, $2)`, [s.entry_id, `adjust:attr:${s.entry_id}`]);
    expect((await q<{ m: string }>(`select micro_usd m from public.cost_ledger where adjusts = $1`, [s.entry_id])).map((x) => Number(x.m))).toEqual([33]);
    await totalsMatchRows();
  });
});

describe("review round 4", () => {
  const reserveAttempt = async (user: string, base: string, mode: "enforce" | "shadow", attempts = 3) => (await q<Guarded>(
    `select * from public.socia_cost_guard_reserve($1, null, 'higgsfield', 'ai_studio', null, 'user', null, 100, '{}'::jsonb, null, null, $2, null, '[]'::jsonb, $3, 900, null, now(), $4, $5)`,
    [user, `${base}#0`, mode, base, attempts]))[0];

  it("finds the next attempt in one call: after a release the next number, an open one answers as a repeat, past the policy refused (S1)", async () => {
    const base = "reserve:generation_job:att-1";
    const one = await reserveAttempt(A, base, "enforce");
    expect((await row(one.entry_id!)).idempotency_key).toBe(`${base}#1`);
    expect(await reserveAttempt(A, base, "enforce")).toMatchObject({ entry_id: one.entry_id, created: false, entry_status: "reserved" });
    await q(`select * from public.socia_cost_release($1)`, [one.entry_id]);
    const two = await reserveAttempt(A, base, "enforce");
    expect((await row(two.entry_id!)).idempotency_key).toBe(`${base}#2`);
    await q(`select * from public.socia_cost_release($1)`, [two.entry_id]);
    expect((await reserveAttempt(A, base, "enforce", 2)).refused).toBe("retries_exhausted");
    const over = await reserveAttempt(A, base, "shadow", 2);
    expect(await row(over.entry_id!)).toMatchObject({ would_refuse: "retries_exhausted", reservation_key: base });
  });

  it("takes the owner's users row before any totals row, and reserves nothing under an owner who is gone (M3)", async () => {
    const ghost = "00000000-0000-0000-0000-00000000dead";
    const r = await guard({ user: ghost, micros: 10, limits: [{ scope: "account", period: "month", micros: 100 }] });
    expect(r).toMatchObject({ entry_id: null, created: false, refused: "owner_gone" });
    expect(await q(`select 1 from public.cost_ledger_totals where scope like $1`, [`account:${ghost}%`])).toEqual([]);
    // In the function, the users row lock and the table lock come before the totals loop.
    const src = (await q<{ s: string }>(`select prosrc s from pg_proc where proname = 'socia_cost_guard_reserve'`))[0].s;
    const users = src.indexOf("from auth.users where id = p_user for key share");
    const table = src.indexOf("lock table public.cost_ledger in row exclusive mode");
    const totals = src.indexOf("insert into public.cost_ledger_totals");
    expect(table).toBeGreaterThan(0);
    expect(users).toBeGreaterThan(table);
    expect(totals).toBeGreaterThan(users);
    // socia_cost_attribute changes the totals in one statement: its correction is not inside it.
    const attr = (await q<{ s: string }>(`select prosrc s from pg_proc where proname = 'socia_cost_attribute'`))[0].s;
    expect(attr).not.toMatch(/socia_cost_adjust|insert into/);
  });

  it("sets a lock timeout in each of its transactions and builds the indexes the code reads on its busy paths (S2)", async () => {
    const { LEDGER_SQL } = await import("./costLedgerInstall");
    expect(LEDGER_SQL.match(/set local lock_timeout = '5s';/g)).toHaveLength(2);
    const idx = (await q<{ i: string }>(`select indexname i from pg_indexes where tablename = 'cost_ledger'`)).map((r) => r.i);
    expect(idx).toEqual(expect.arrayContaining(["cost_ledger_reservation_key_idx", "cost_ledger_adjusts_idx", "cost_ledger_expiry_idx", "cost_ledger_provider_pending_idx"]));
  });
});

describe("review round 5", () => {
  it("takes the owner's users row before any lock on a cost_ledger row, in every function that writes a row with an owner (M3-a)", async () => {
    for (const fn of ["socia_cost_guard_reserve", "socia_cost_record", "socia_cost_adjust", "socia_cost_attribute"]) {
      const src = (await q<{ s: string }>(`select prosrc s from pg_proc where proname = $1`, [fn]))[0].s;
      const table = src.indexOf("lock table public.cost_ledger in row exclusive mode");
      const users = src.indexOf("from auth.users where id = ");
      expect(table, fn).toBeGreaterThan(0);
      expect(users, fn).toBeGreaterThan(table);
      // Every row lock or row write on cost_ledger comes after the users row.
      for (const m of src.matchAll(/for update|insert into public\.cost_ledger |update public\.cost_ledger/g)) expect(m.index!, `${fn}: ${m[0]}`).toBeGreaterThan(users);
    }
  });

  it("writes an adjustment of a deleted owner's row without an owner, as the deletion leaves every row (M3-a)", async () => {
    const gone = "00000000-0000-0000-0000-00000000d5a1";
    await db.exec(`insert into auth.users (id) values ('${gone}')`);
    const r = await guard({ user: gone, micros: 500 });
    await settle(r.entry_id!, 400);
    await db.query(`delete from auth.users where id = $1`, [gone]);
    const [a] = await q<{ entry_id: string; created: boolean }>(`select * from public.socia_cost_adjust($1, 450, null, 'adjust:gone:1')`, [r.entry_id]);
    expect(a.created).toBe(true);
    expect(await row(a.entry_id)).toMatchObject({ user_id: null, workspace_id: null, ref_id: null, idempotency_key: null, owner_deleted: true });
    expect(Number((await row(a.entry_id)).micro_usd)).toBe(50);
    await totalsMatchRows();
  });

  it("releases a placeholder by its key, and the sweep releases one left open after 30 minutes, never settling it (M1-a)", async () => {
    const placeholder = async (key: string, at = "now()") => (await q<{ entry_id: string }>(`select * from public.socia_cost_guard_reserve($1, null, 'vizard', 'clipper', null, 'user', null, 750000, '{}'::jsonb, null, null, $2, null, '[]'::jsonb, 'shadow', 60, null, ${at}, null, null, 'placeholder')`, [A, key]))[0];
    const r = await placeholder("reserve:vizard:placeholder:p1");
    expect((await q<{ changed: boolean; refused: string | null }>(`select * from public.socia_cost_release_key('reserve:vizard:placeholder:p1')`))[0]).toMatchObject({ changed: true, refused: null });
    expect((await row(r.entry_id)).status).toBe("released");
    // A key that never committed: nothing happens.
    // A repeat answers with the row as it stands, not as "no such key".
    expect((await q<{ changed: boolean; entry_status: string; refused: string | null }>(`select * from public.socia_cost_release_key('reserve:vizard:placeholder:p1')`))[0]).toMatchObject({ changed: false, refused: null });
    expect(await q(`select * from public.socia_cost_release_key('reserve:vizard:placeholder:none')`)).toEqual([]);
    // Only placeholders: a real reservation's key is refused and the row stays reserved, whatever its key looks like.
    const real = await guard({ user: A, micros: 500, key: "reserve:vizard:clip_job:real-1", provider: "vizard" });
    expect((await q<{ changed: boolean; refused: string | null }>(`select * from public.socia_cost_release_key('reserve:vizard:clip_job:real-1')`))[0]).toMatchObject({ changed: false, refused: "not_placeholder" });
    const lookalike = await guard({ user: A, micros: 500, key: "reserve:vizard:placeholder:not-really", provider: "vizard" });
    expect((await q<{ refused: string | null }>(`select * from public.socia_cost_release_key('reserve:vizard:placeholder:not-really')`))[0].refused).toBe("not_placeholder");
    expect((await row(real.entry_id!)).status).toBe("reserved");
    expect((await row(lookalike.entry_id!)).status).toBe("reserved");
    // The sweep's placeholder release is its own call; the main sweep never settles a placeholder.
    const old = await placeholder("reserve:vizard:placeholder:p2", "now() - interval '1 hour'");
    await q(`select * from public.socia_cost_sweep(now(), 500, 60)`);
    expect((await row(old.entry_id)).status).not.toBe("settled");
    const [n] = await q<{ n: number }>(`select public.socia_cost_sweep_placeholders(now(), 500) n`);
    expect(n.n).toBeGreaterThanOrEqual(1);
    expect(await row(old.entry_id)).toMatchObject({ status: "released", cost_unknown: false });
    await totalsMatchRows();
  });

  it("has runnable repairs for an interrupted index build (S2)", async () => {
    const { afterStatements, repairStatements } = await import("./costLedgerInstall");
    expect(afterStatements()).toHaveLength(10);
    expect(repairStatements()).toHaveLength(2);
    for (const st of repairStatements()) await db.exec(st);
    for (const st of afterStatements().slice(0, 2)) await db.exec(st);
    const idx = (await q<{ i: string }>(`select indexname i from pg_indexes where tablename = 'cost_ledger'`)).map((x) => x.i);
    expect(idx).toEqual(expect.arrayContaining(["cost_ledger_source_settled_idx", "cost_ledger_shadow_idx"]));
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
      expect((await refused(db, who, `select * from public.socia_cost_release_key('reserve:vizard:placeholder:x')`)).refused).toBe(true);
      expect((await refused(db, who, `select public.socia_cost_sweep_placeholders()`)).refused).toBe(true);
    }
    const [rls] = await rowsAs<{ on: boolean; pols: number }>(db, svc, `select c.relrowsecurity "on", (select count(*)::int from pg_policies where tablename = 'cost_ledger_totals') pols from pg_class c where c.oid = 'public.cost_ledger_totals'::regclass`);
    expect(rls).toEqual({ on: true, pols: 0 });
  });
});
