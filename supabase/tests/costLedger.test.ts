// supabase/cost-ledger.sql: one row per paid provider operation. A repeated
// key records once; a key can't be taken over by another owner; reservations
// never pass a ceiling; pending rows keep counting across a period boundary;
// an unknown cost is stored as unknown, never as 0; settle, release and
// uncertain move only the way they should; and nobody but SOCIA's server can
// read or write any of it.
//
// What these tests can and can't prove about concurrency. PGlite is one
// Postgres backend with one connection, and the repository has no real
// Postgres test path, so two reservations can never run at the same instant
// here. Reservations fired together run one after the other (the queue below),
// which proves the ceiling counts every pending reservation. That the locks
// are taken is proven separately: inside a reservation's transaction, the
// owner's running-total rows carry that transaction's id (locked FOR UPDATE or
// written), no advisory lock is held, and the shared system scope is never
// read under a lock. What remains unproven here is Postgres itself making a
// second session wait on those row locks, and the optimistic system scope's
// overshoot bound under real concurrency; the first is Postgres's documented
// row-lock behaviour, the second follows from it, neither is SOCIA code.

import { beforeAll, describe, expect, it } from "vitest";
import { installLedger } from "./costLedgerInstall";
import { asRequest, freshDatabase, refused, rowsAs, type Db } from "./harness";

const A = "00000000-0000-0000-0000-00000000c0a1";
const B = "00000000-0000-0000-0000-00000000c0b2";
const svc = { role: "service_role" } as const;
const NOW = "2026-12-06T12:00:00Z";
let db: Db;

// One request at a time on PGlite's single connection.
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const next = queue.then(fn, fn);
  queue = next.catch(() => undefined);
  return next;
}

type Recorded = { entry_id: string | null; entry_status: string | null; created: boolean; refused: string | null };
type Reserved = { entry_id: string | null; entry_status: string | null; created: boolean; refused: string | null; period_micros: string | null };
type Moved = { entry_id: string; entry_status: string; changed: boolean };

const record = (user: string | null, micros: number | null, key: string | null, feature = "ask") =>
  serial(() => asRequest(db, svc, async (tx) => (await tx.query<Recorded>(
    `select * from public.socia_cost_record($1, null, 'anthropic', $2, 'claude-sonnet-5-5', 'user', null, $3, $4::jsonb, null, null, $5, null)`,
    [user, feature, micros, JSON.stringify({ tokens_in: 100, tokens_out: 50 }), key],
  )).rows[0], true));

// The guard's reservation (socia_cost_guard_reserve) in enforce mode, with an account and a system ceiling for one
// period, as the first version's socia_cost_reserve took them. Keys are put in the reservations' key space.
const RESERVE = `select * from public.socia_cost_guard_reserve(p_user => $1, p_workspace => null, p_provider => 'vizard', p_feature => 'clipper', p_model => null,
   p_source => 'user', p_job => null, p_reserve_micros => $2, p_units => '{"clip_minutes": 10}'::jsonb, p_ref_kind => 'clip_job', p_ref_id => null,
   p_key => $3, p_credits => null, p_limits => $4::jsonb, p_mode => 'enforce', p_ttl_seconds => 86400, p_flag => null, p_now => $5)`;
type Ceilings = { account?: number; system?: number; period?: "month" | "day"; now?: string };
const reserveArgs = (user: string | null, micros: number, key: string | null, c: Ceilings) => [user, micros, key == null ? null : `reserve:${key}`, JSON.stringify([
  ...(c.account != null ? [{ scope: "account", period: c.period ?? "month", micros: c.account }] : []),
  ...(c.system != null ? [{ scope: "system", period: c.period ?? "month", micros: c.system }] : []),
]), c.now ?? NOW];
const reserve = (user: string | null, micros: number, key: string | null, c: Ceilings = {}) =>
  serial(() => asRequest(db, svc, async (tx) => (await tx.query<Reserved>(RESERVE, reserveArgs(user, micros, key, c))).rows[0], true));

const move = (fn: "settle" | "release" | "mark_uncertain", id: string, micros?: number | null) =>
  serial(() => asRequest(db, svc, async (tx) => (await tx.query<Moved>(
    fn === "settle" ? `select * from public.socia_cost_settle($1, $2, '{"estimated": false}'::jsonb, 12)` : `select * from public.socia_cost_${fn}($1, '{"note": 1}'::jsonb)`,
    fn === "settle" ? [id, micros === undefined ? 0 : micros] : [id],
  )).rows[0], true));

type Row = { status: string; micro_usd: string | null; cost_unknown: boolean; reserved_micro_usd: string; units: Record<string, unknown>; credits: number | null; settled_at: string | null };
const row = async (id: string) => (await rowsAs<Row>(db, svc, `select status, micro_usd, cost_unknown, reserved_micro_usd, units, credits, settled_at from public.cost_ledger where id = $1`, [id]))[0];
const total = async (user: string | null, all: boolean, period: "month" | "day", at: string) =>
  Number((await rowsAs<{ t: string }>(db, svc, `select public.socia_cost_period_total($1, $2, public.socia_cost_period_start($3, $4)) t`, [user, all, period, at]))[0].t);

beforeAll(async () => {
  ({ db } = await freshDatabase());
  await db.exec(`insert into auth.users (id, email) values ('${A}', 'a@example.com'), ('${B}', 'b@example.com')`);
  await installLedger(db);
  await installLedger(db); // safe to re-run
}, 180_000);

describe("cost-ledger.sql", () => {
  it("records a settled row once per key, and every row without a key", async () => {
    const first = await record(A, 4200, "ask:req-1");
    expect(first).toMatchObject({ entry_status: "settled", created: true, refused: null });
    const again = await record(A, 9999, "ask:req-1");
    expect(again).toEqual({ entry_id: first.entry_id, entry_status: "settled", created: false, refused: null });
    const r = await row(first.entry_id!);
    expect(Number(r.micro_usd)).toBe(4200);
    expect(r.units).toEqual({ tokens_in: 100, tokens_out: 50 });
    expect(r.settled_at).not.toBeNull();

    const n1 = await record(null, 10, null, "niche_scan");
    const n2 = await record(null, 10, null, "niche_scan");
    expect(n1.created && n2.created).toBe(true);
    expect(n1.entry_id).not.toBe(n2.entry_id);
    // A negative cost is recorded as nothing, never as money back.
    expect(Number((await row((await record(A, -500, null)).entry_id!)).micro_usd)).toBe(0);
  });

  it("refuses a key that already belongs to another owner, in record and reserve, without raising", async () => {
    await record(A, 100, "shared-key");
    expect(await record(B, 100, "shared-key")).toEqual({ entry_id: null, entry_status: null, created: false, refused: "key_conflict" });
    // A reservation's key, reserved again by another owner, is refused the same way.
    const mine = await reserve(A, 100, "reserved-key");
    expect(await reserve(B, 100, "reserved-key")).toMatchObject({ entry_id: null, created: false, refused: "key_conflict" });
    // A recorder can't take a reservation's key at all.
    expect((await record(B, 1, "reserve:reserved-key")).refused).toBe("key_space");
    // The same owner gets the existing row back.
    expect(await reserve(A, 100, "reserved-key")).toMatchObject({ entry_id: mine.entry_id, created: false, refused: null, entry_status: "reserved" });
  });

  it("stores an unknown cost as unknown, never as a confident 0", async () => {
    const r = await record(A, null, "unknown-1");
    expect(await row(r.entry_id!)).toMatchObject({ status: "settled", micro_usd: null, cost_unknown: true });
    const s = await reserve(A, 700, "unknown-2");
    await move("settle", s.entry_id!, null);
    expect(await row(s.entry_id!)).toMatchObject({ status: "settled", micro_usd: null, cost_unknown: true });
    // Counted: a recorded unknown is 0 (no figure exists), a settled-unknown reservation counts what was set aside.
    const [c] = await rowsAs<{ rec: string; res: string }>(db, svc, `select public.socia_cost_counted('settled', 0, null, true) rec, public.socia_cost_counted('settled', 700, null, true) res`);
    expect([Number(c.rec), Number(c.res)]).toEqual([0, 700]);
    // The table refuses the contradictions.
    for (const bad of [
      `insert into public.cost_ledger (provider, feature, source, status, micro_usd, cost_unknown) values ('anthropic', 'x', 'user', 'settled', 5, true)`,
      `insert into public.cost_ledger (provider, feature, source, status) values ('anthropic', 'x', 'user', 'settled')`,
      `insert into public.cost_ledger (provider, feature, source, status, cost_unknown) values ('anthropic', 'x', 'user', 'reserved', true)`,
      `insert into public.cost_ledger (provider, feature, source, status, cost_unknown) values ('anthropic', 'x', 'user', 'released', true)`,
    ]) expect((await refused(db, svc, bad)).refused, bad).toBe(true);
  });

  it("never reserves past the account ceiling, however many arrive together", async () => {
    // Twenty reservations of 100,000 against a 1,000,000 ceiling, all at once: ten fit.
    const all = await Promise.all(Array.from({ length: 20 }, (_, i) => reserve(B, 100_000, `burst:${i}`, { account: 1_000_000 })));
    expect(all.filter((r) => r.created)).toHaveLength(10);
    expect(all.filter((r) => r.refused === "account_ceiling")).toHaveLength(10);
    expect(await total(B, false, "month", NOW)).toBe(1_000_000);
    // A repeat of an accepted key is the same row, even when the ceiling is full.
    const accepted = all.findIndex((r) => r.created);
    const again = await reserve(B, 100_000, `burst:${accepted}`, { account: 1_000_000 });
    expect(again).toMatchObject({ entry_id: all[accepted].entry_id, created: false, refused: null });
    // Another account is not affected by B's ceiling.
    expect((await reserve(A, 100_000, "other-owner", { account: 2_000_000 })).created).toBe(true);
  });

  it("locks the owner's totals rows for the whole reservation, with no global lock", async () => {
    // A row this transaction locked (FOR UPDATE) or wrote carries its id in xmax or xmin.
    const held = await serial(() => asRequest(db, svc, async (tx) => {
      await tx.query(RESERVE, reserveArgs(A, 1, "lock-probe", { account: 1e12, system: 1e12, now: "2026-12-06T12:00:00Z" }));
      const rows = (await tx.query<{ scope: string; bucket: string }>(`select scope, bucket from public.cost_ledger_totals
        where xmax::text = (pg_current_xact_id()::xid)::text or xmin::text = (pg_current_xact_id()::xid)::text order by 1, 2`)).rows;
      const advisory = (await tx.query<{ n: number }>(`select count(*)::int n from pg_locks where locktype = 'advisory' and pid = pg_backend_pid()`)).rows[0].n;
      return { rows, advisory };
    })); // rolled back
    expect(held.advisory).toBe(0);
    const scopes = held.rows.map((r) => `${r.scope}|${r.bucket}`);
    expect(scopes).toEqual(expect.arrayContaining([`account:${A}|pending`, `account:${A}|month:2026-12`, `account:${A}:user|pending`]));
    // The shared system scope is read without a lock: only the pending stripe its own row goes to is written.
    expect(held.rows.filter((r) => r.scope === "system" && r.bucket !== "pending")).toEqual([]);
  });

  it("has an index for each sum a ceiling takes, none led by user_id for the system total", async () => {
    // Checked on the index definitions, not on query plans: on a table this small the planner's choice
    // varies, so a plan says nothing reliable. Each sum in socia_cost_period_total has a partial index
    // whose predicate matches its WHERE and whose leading column matches its filter.
    const defs = Object.fromEntries((await rowsAs<{ i: string; d: string }>(db, svc,
      `select indexname i, indexdef d from pg_indexes where schemaname = 'public' and tablename = 'cost_ledger'`)).map((r) => [r.i, r.d.replace(/\s+/g, " ")]));
    const expected: [string, string, RegExp][] = [
      // Everyone's pending rows (system total): led by created_at, not user_id.
      ["cost_ledger_all_pending_idx", "(created_at)", /WHERE \(status = ANY \(ARRAY\['reserved'::text, 'uncertain'::text\]\)\)/],
      // Everyone's rows settled in the period (system total): led by settled_at.
      ["cost_ledger_settled_idx", "(settled_at)", /WHERE \(status = 'settled'::text\)/],
      // One owner's pending rows and settled rows.
      ["cost_ledger_owner_pending_idx", "(user_id, created_at)", /WHERE \(status = ANY \(ARRAY\['reserved'::text, 'uncertain'::text\]\)\)/],
      ["cost_ledger_owner_settled_idx", "(user_id, settled_at)", /WHERE \(status = 'settled'::text\)/],
    ];
    for (const [name, columns, predicate] of expected) {
      const def = defs[name];
      expect(def, name).toBeDefined();
      expect(def, name).toContain(`USING btree ${columns}`);
      expect(def, name).toMatch(predicate);
    }
    // The first version's single pending index is gone.
    expect(defs.cost_ledger_pending_idx).toBeUndefined();
    // The function's sums have those shapes (no "is not distinct from", which no index serves).
    const body = (await rowsAs<{ src: string }>(db, svc, `select prosrc src from pg_proc where proname = 'socia_cost_period_total'`))[0].src;
    expect(body).not.toMatch(/is not distinct from/);
    expect(body).toMatch(/where status in \('reserved', 'uncertain'\);/);
    expect(body).toMatch(/where status = 'settled' and settled_at >= p_from;/);
  });

  it("counts settled costs and pending reservations, not released ones", async () => {
    const owner = "00000000-0000-0000-0000-00000000c0c3";
    await db.exec(`insert into auth.users (id) values ('${owner}')`);
    const a = await reserve(owner, 300, "count:a", { account: 1000 });
    const b = await reserve(owner, 300, "count:b", { account: 1000 });
    const c = await reserve(owner, 300, "count:c", { account: 1000 });
    expect([a, b, c].every((r) => r.created)).toBe(true);
    expect((await reserve(owner, 200, "count:d", { account: 1000 })).refused).toBe("account_ceiling");
    await move("release", a.entry_id!); // 300 back
    await move("settle", b.entry_id!, 50); // 300 reserved became 50 spent
    await move("mark_uncertain", c.entry_id!); // still counts 300
    // Counted now: 0 + 50 + 300 = 350, so 650 fits and 651 doesn't.
    expect((await reserve(owner, 651, "count:e", { account: 1000 })).refused).toBe("account_ceiling");
    const fits = await reserve(owner, 650, "count:f", { account: 1000, now: new Date().toISOString() });
    expect(fits).toMatchObject({ created: true, refused: null });
    expect(Number(fits.period_micros)).toBe(1000);
  });

  it("keeps a pending row counting across the period boundary; a settled one counts where it settled", async () => {
    const owner = "00000000-0000-0000-0000-00000000c0d4";
    await db.exec(`insert into auth.users (id) values ('${owner}')`);
    // Made on the last day of November, still pending in December: it counts in December.
    const old = await reserve(owner, 400, "boundary:pending", { now: "2026-11-30T23:00:00Z" });
    const dec = "2026-12-01T00:30:00Z";
    expect(await total(owner, false, "month", dec)).toBe(400);
    expect((await reserve(owner, 601, "boundary:x", { account: 1000, now: dec })).refused).toBe("account_ceiling");
    // Settled (now, in December or later) it counts its cost, in the period it settled.
    await move("settle", old.entry_id!, 250);
    await db.query(`update public.cost_ledger set settled_at = '2026-11-30T23:30:00Z' where id = $1`, [old.entry_id]);
    expect(await total(owner, false, "month", dec)).toBe(0); // settled in November: not December's
    expect(await total(owner, false, "month", "2026-11-15T00:00:00Z")).toBe(250);
    // Released, it counts nowhere.
    const gone = await reserve(owner, 900, "boundary:released", { now: "2026-11-30T23:00:00Z" });
    await move("release", gone.entry_id!);
    expect(await total(owner, false, "month", dec)).toBe(0);
  });

  it("applies a system ceiling across every account, by day or month", async () => {
    // Today: the running totals count a settled row in the day it settled, so the check is made at the real now.
    const today = new Date().toISOString();
    const before = await total(null, true, "day", today);
    const room = 5000;
    expect((await reserve(A, room, "sys:1", { system: before + room, period: "day", now: today })).created).toBe(true);
    expect((await reserve(B, 1, "sys:2", { system: before + room, period: "day", now: today })).refused).toBe("system_ceiling");
    // The next day the same reservation is still pending, so it still counts.
    expect(await total(null, true, "day", new Date(Date.now() + 86_400_000).toISOString())).toBeGreaterThanOrEqual(room);
    await expect(reserve(B, 1, "sys:4", { system: 1, period: "week" as never })).rejects.toThrow(/month or day/);
  });

  it("moves reserved to settled, released or uncertain, and never back", async () => {
    const s = await reserve(A, 1000, "move:settle");
    const settled = await move("settle", s.entry_id!, 750);
    expect(settled).toMatchObject({ entry_status: "settled", changed: true });
    const r = await row(s.entry_id!);
    expect(Number(r.micro_usd)).toBe(750);
    expect(Number(r.reserved_micro_usd)).toBe(1000);
    expect(r.units).toEqual({ clip_minutes: 10, estimated: false });
    expect(r.credits).toBe(12);
    // Settling again, or releasing a settled row, changes nothing.
    expect(await move("settle", s.entry_id!, 99)).toMatchObject({ entry_status: "settled", changed: false });
    expect(await move("release", s.entry_id!)).toMatchObject({ entry_status: "settled", changed: false });
    expect(Number((await row(s.entry_id!)).micro_usd)).toBe(750);

    const rel = await reserve(A, 1000, "move:release");
    expect(await move("release", rel.entry_id!)).toMatchObject({ entry_status: "released", changed: true });
    expect(Number((await row(rel.entry_id!)).micro_usd)).toBe(0);
    expect(await move("settle", rel.entry_id!, 500)).toMatchObject({ entry_status: "released", changed: false });
    expect(await move("mark_uncertain", rel.entry_id!)).toMatchObject({ entry_status: "released", changed: false });
    // Reserving the same key again says the row is released, not live.
    expect(await reserve(A, 1000, "move:release")).toMatchObject({ entry_id: rel.entry_id, created: false, entry_status: "released", refused: null });

    const u = await reserve(A, 1000, "move:uncertain");
    expect(await move("mark_uncertain", u.entry_id!)).toMatchObject({ entry_status: "uncertain", changed: true });
    expect(await move("mark_uncertain", u.entry_id!)).toMatchObject({ entry_status: "uncertain", changed: false });
    expect((await row(u.entry_id!)).micro_usd).toBeNull();
    // An uncertain row can still be settled once the bill is known.
    expect(await move("settle", u.entry_id!, 1200)).toMatchObject({ entry_status: "settled", changed: true });
  });

  it("refuses an unknown provider or source", async () => {
    expect((await refused(db, svc, `insert into public.cost_ledger (provider, feature, source, status, micro_usd) values ('openai', 'x', 'user', 'settled', 1)`)).refused).toBe(true);
    expect((await refused(db, svc, `insert into public.cost_ledger (provider, feature, source, status, micro_usd) values ('anthropic', 'x', 'someone', 'settled', 1)`)).refused).toBe(true);
  });

  it("is SOCIA's server's only: the browser can't read, write or call anything", async () => {
    const [s] = await rowsAs<{ n: number }>(db, svc, `select count(*)::int n from public.cost_ledger`);
    expect(s.n).toBeGreaterThan(0);
    const [anyRow] = await rowsAs<{ id: string }>(db, svc, `select id from public.cost_ledger where status = 'reserved' limit 1`);
    for (const who of [{ role: "anon" as const }, { role: "authenticated" as const, uid: A }]) {
      expect((await refused(db, who, `select * from public.cost_ledger`)).refused).toBe(true);
      expect((await refused(db, who, `insert into public.cost_ledger (provider, feature, source, status, micro_usd) values ('anthropic', 'x', 'user', 'settled', 1)`)).refused).toBe(true);
      expect((await refused(db, who, `delete from public.cost_ledger`)).refused).toBe(true);
      expect((await refused(db, who, `select * from public.socia_cost_record($1, null, 'anthropic', 'ask', null, 'user', null, 1, '{}'::jsonb, null, null, null, null)`, [A])).refused).toBe(true);
      expect((await refused(db, who, `select * from public.socia_cost_guard_reserve($1, null, 'anthropic', 'ask', null, 'user', null, 1, '{}'::jsonb, null, null, null, null)`, [A])).refused).toBe(true);
      for (const fn of ["socia_cost_settle($1, 0)", "socia_cost_release($1)", "socia_cost_mark_uncertain($1)"]) {
        expect((await refused(db, who, `select * from public.${fn}`, [anyRow.id])).refused).toBe(true);
      }
      expect((await refused(db, who, `select public.socia_cost_counted('settled', 0, 1, false)`)).refused).toBe(true);
      expect((await refused(db, who, `select public.socia_cost_period_total(null, true, now())`)).refused).toBe(true);
    }
    // No function here keeps a loose search_path or is callable by the browser roles.
    const loose = await rowsAs<{ f: string }>(db, svc, `select p.proname f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname like 'socia\\_cost\\_%'
        and (not coalesce(p.proconfig::text, '') ~ 'search_path=public, pg_temp' or has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))`);
    expect(loose).toEqual([]);
    const [rls] = await rowsAs<{ on: boolean; pols: number }>(db, svc, `select c.relrowsecurity "on", (select count(*)::int from pg_policies where tablename = 'cost_ledger') pols from pg_class c where c.oid = 'public.cost_ledger'::regclass`);
    expect(rls).toEqual({ on: true, pols: 0 });
  });
});
