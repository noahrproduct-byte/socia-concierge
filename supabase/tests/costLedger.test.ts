// supabase/cost-ledger.sql: one row per paid provider operation. A repeated
// key records once; reservations never pass a ceiling, whatever order they
// arrive in; settle, release and uncertain move only the way they should; and
// nobody but SOCIA's server can read or write any of it.
//
// PGlite has one connection, so calls fired together here run one after the
// other (the pgClient-style queue below). That proves the ceiling counts every
// pending reservation; in real Postgres the per-owner advisory lock is what
// keeps two truly simultaneous calls in that same order.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { asRequest, freshDatabase, refused, rowsAs, type Db } from "./harness";

const SQL = readFileSync(join(__dirname, "..", "cost-ledger.sql"), "utf8");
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

type Recorded = { entry_id: string; entry_status: string; created: boolean };
type Reserved = { entry_id: string | null; entry_status: string | null; created: boolean; refused: string | null; period_micros: string | null };
type Moved = { entry_id: string; entry_status: string; changed: boolean };

const record = (user: string | null, micros: number, key: string | null, feature = "ask") =>
  serial(() => asRequest(db, svc, async (tx) => (await tx.query<Recorded>(
    `select * from public.socia_cost_record($1, null, 'anthropic', $2, 'claude-sonnet-5-5', 'user', null, $3, $4::jsonb, null, null, $5, null)`,
    [user, feature, micros, JSON.stringify({ tokens_in: 100, tokens_out: 50 }), key],
  )).rows[0], true));

const reserve = (user: string | null, micros: number, key: string | null, ceilings: { account?: number; system?: number; period?: "month" | "day"; now?: string } = {}) =>
  serial(() => asRequest(db, svc, async (tx) => (await tx.query<Reserved>(
    `select * from public.socia_cost_reserve(p_user => $1, p_workspace => null, p_provider => 'vizard', p_feature => 'clipper', p_model => null,
       p_source => 'user', p_job => null, p_reserve_micros => $2, p_units => '{"clip_minutes": 10}'::jsonb, p_ref_kind => 'clip_job', p_ref_id => null,
       p_key => $3, p_credits => null, p_account_ceiling => $4, p_system_ceiling => $5, p_period => $6, p_now => $7)`,
    [user, micros, key, ceilings.account ?? null, ceilings.system ?? null, ceilings.period ?? "month", ceilings.now ?? NOW],
  )).rows[0], true));

const move = (fn: "settle" | "release" | "mark_uncertain", id: string, micros?: number) =>
  serial(() => asRequest(db, svc, async (tx) => (await tx.query<Moved>(
    fn === "settle" ? `select * from public.socia_cost_settle($1, $2, '{"estimated": false}'::jsonb, 12)` : `select * from public.socia_cost_${fn}($1, '{"note": 1}'::jsonb)`,
    fn === "settle" ? [id, micros ?? 0] : [id],
  )).rows[0], true));

const row = async (id: string) => (await rowsAs<{ status: string; micro_usd: string | null; reserved_micro_usd: string; units: Record<string, unknown>; credits: number | null; settled_at: string | null }>(
  db, svc, `select status, micro_usd, reserved_micro_usd, units, credits, settled_at from public.cost_ledger where id = $1`, [id]))[0];

beforeAll(async () => {
  ({ db } = await freshDatabase());
  await db.exec(`insert into auth.users (id, email) values ('${A}', 'a@example.com'), ('${B}', 'b@example.com')`);
  await db.exec(SQL);
  await db.exec(SQL); // safe to re-run
}, 180_000);

describe("cost-ledger.sql", () => {
  it("records a settled row once per key, and every row without a key", async () => {
    const first = await record(A, 4200, "ask:req-1");
    expect(first).toMatchObject({ entry_status: "settled", created: true });
    const again = await record(A, 9999, "ask:req-1");
    expect(again).toEqual({ entry_id: first.entry_id, entry_status: "settled", created: false });
    const r = await row(first.entry_id);
    expect(Number(r.micro_usd)).toBe(4200);
    expect(r.units).toEqual({ tokens_in: 100, tokens_out: 50 });
    expect(r.settled_at).not.toBeNull();

    const n1 = await record(null, 10, null, "niche_scan");
    const n2 = await record(null, 10, null, "niche_scan");
    expect(n1.created && n2.created).toBe(true);
    expect(n1.entry_id).not.toBe(n2.entry_id);
    // A negative cost is recorded as nothing, never as money back.
    expect(Number((await row((await record(A, -500, null)).entry_id)).micro_usd)).toBe(0);
  });

  it("never reserves past the account ceiling, however many arrive together", async () => {
    // Twenty reservations of 100,000 against a 1,000,000 ceiling, all at once: ten fit.
    const all = await Promise.all(Array.from({ length: 20 }, (_, i) => reserve(B, 100_000, `burst:${i}`, { account: 1_000_000 })));
    expect(all.filter((r) => r.created)).toHaveLength(10);
    expect(all.filter((r) => r.refused === "account_ceiling")).toHaveLength(10);
    const [sum] = await rowsAs<{ s: string }>(db, svc, `select sum(reserved_micro_usd) s from public.cost_ledger where user_id = $1 and status = 'reserved'`, [B]);
    expect(Number(sum.s)).toBe(1_000_000);
    // A repeat of an accepted key is the same row, even when the ceiling is full.
    const accepted = all.findIndex((r) => r.created);
    const again = await reserve(B, 100_000, `burst:${accepted}`, { account: 1_000_000 });
    expect(again).toMatchObject({ entry_id: all[accepted].entry_id, created: false, refused: null });
    // Another account is not affected by B's ceiling.
    expect((await reserve(A, 100_000, "other-owner", { account: 1_000_000 })).created).toBe(true);
  });

  it("counts settled costs and uncertain reservations, not released ones", async () => {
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
    const fits = await reserve(owner, 650, "count:f", { account: 1000 });
    expect(fits).toMatchObject({ created: true, refused: null });
    expect(Number(fits.period_micros)).toBe(1000);
  });

  it("applies a system ceiling across every account, by day or month", async () => {
    const [today] = await rowsAs<{ s: string }>(db, svc, `select coalesce(sum(public.socia_cost_counted(status, reserved_micro_usd, micro_usd)), 0) s from public.cost_ledger where created_at >= public.socia_cost_period_start('day', $1)`, [NOW]);
    const room = 5000;
    const ceiling = Number(today.s) + room;
    expect((await reserve(A, room, "sys:1", { system: ceiling, period: "day" })).created).toBe(true);
    expect((await reserve(B, 1, "sys:2", { system: ceiling, period: "day" })).refused).toBe("system_ceiling");
    // Tomorrow starts a new day: today's reservations no longer count.
    const [tomorrow] = await rowsAs<{ s: string }>(db, svc, `select coalesce(sum(public.socia_cost_counted(status, reserved_micro_usd, micro_usd)), 0) s from public.cost_ledger where created_at >= public.socia_cost_period_start('day', $1)`, ["2026-12-07T00:00:01Z"]);
    expect(Number(tomorrow.s)).toBeLessThan(Number(today.s));
    expect((await reserve(B, 1, "sys:3", { system: Number(tomorrow.s) + 1, period: "day", now: "2026-12-07T00:00:01Z" })).created).toBe(true);
    await expect(reserve(B, 1, "sys:4", { period: "week" as never })).rejects.toThrow(/month or day/);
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

    const u = await reserve(A, 1000, "move:uncertain");
    expect(await move("mark_uncertain", u.entry_id!)).toMatchObject({ entry_status: "uncertain", changed: true });
    expect(await move("mark_uncertain", u.entry_id!)).toMatchObject({ entry_status: "uncertain", changed: false });
    expect((await row(u.entry_id!)).micro_usd).toBeNull();
    // An uncertain row can still be settled once the bill is known.
    expect(await move("settle", u.entry_id!, 1200)).toMatchObject({ entry_status: "settled", changed: true });
  });

  it("refuses a row whose cost and status disagree, or an unknown provider", async () => {
    expect((await refused(db, svc, `insert into public.cost_ledger (provider, feature, source, status, micro_usd) values ('anthropic', 'x', 'user', 'reserved', 5)`)).refused).toBe(true);
    expect((await refused(db, svc, `insert into public.cost_ledger (provider, feature, source, status) values ('anthropic', 'x', 'user', 'settled')`)).refused).toBe(true);
    expect((await refused(db, svc, `insert into public.cost_ledger (provider, feature, source, status, micro_usd) values ('openai', 'x', 'user', 'settled', 1)`)).refused).toBe(true);
    expect((await refused(db, svc, `insert into public.cost_ledger (provider, feature, source, status, micro_usd) values ('anthropic', 'x', 'someone', 'settled', 1)`)).refused).toBe(true);
  });

  it("is SOCIA's server's only: the browser can't read, write or call anything", async () => {
    const [s] = await rowsAs<{ n: number }>(db, svc, `select count(*)::int n from public.cost_ledger`);
    expect(s.n).toBeGreaterThan(0);
    for (const who of [{ role: "anon" as const }, { role: "authenticated" as const, uid: A }]) {
      expect((await refused(db, who, `select * from public.cost_ledger`)).refused).toBe(true);
      expect((await refused(db, who, `insert into public.cost_ledger (provider, feature, source, status, micro_usd) values ('anthropic', 'x', 'user', 'settled', 1)`)).refused).toBe(true);
      expect((await refused(db, who, `delete from public.cost_ledger`)).refused).toBe(true);
      expect((await refused(db, who, `select * from public.socia_cost_record($1, null, 'anthropic', 'ask', null, 'user', null, 1, '{}'::jsonb, null, null, null, null)`, [A])).refused).toBe(true);
      expect((await refused(db, who, `select * from public.socia_cost_reserve($1, null, 'anthropic', 'ask', null, 'user', null, 1, '{}'::jsonb, null, null, null, null)`, [A])).refused).toBe(true);
      const [anyRow] = await rowsAs<{ id: string }>(db, svc, `select id from public.cost_ledger where status = 'reserved' limit 1`);
      for (const fn of ["socia_cost_settle($1, 0)", "socia_cost_release($1)", "socia_cost_mark_uncertain($1)"]) {
        expect((await refused(db, who, `select * from public.${fn}`, [anyRow.id])).refused).toBe(true);
      }
      expect((await refused(db, who, `select public.socia_cost_counted('settled', 0, 1)`)).refused).toBe(true);
    }
    // And no definer function here keeps a loose search_path or is callable by the browser roles.
    const loose = await rowsAs<{ f: string }>(db, svc, `select p.proname f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname like 'socia\\_cost\\_%'
        and (not coalesce(p.proconfig::text, '') ~ 'search_path=public, pg_temp' or has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))`);
    expect(loose).toEqual([]);
    const [rls] = await rowsAs<{ on: boolean; pols: number }>(db, svc, `select c.relrowsecurity "on", (select count(*)::int from pg_policies where tablename = 'cost_ledger') pols from pg_class c where c.oid = 'public.cost_ledger'::regclass`);
    expect(rls).toEqual({ on: true, pols: 0 });
  });
});
