// supabase/waitlist-launch.sql: permanent numbers in joining order, codes for
// the first 100 only, one row per address, rows that were already there keep
// their original order, and only SOCIA's server can join someone.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { asRequest, freshDatabase, refused, type Db } from "./harness";

const BASE = readFileSync(join(__dirname, "..", "waitlist.sql"), "utf8");
const LAUNCH = readFileSync(join(__dirname, "..", "waitlist-launch.sql"), "utf8");
let db: Db;

type Joined = { row_id: string; row_position: number; row_promo_code: string | null; created: boolean; total: number };
const joinAs = async (email: string, source: string | null = null) =>
  asRequest(db, { role: "service_role" }, async (tx) => (await tx.query<Joined>("select * from public.waitlist_join($1, $2)", [email, source])).rows[0], true);

beforeAll(async () => {
  ({ db } = await freshDatabase());
  await db.exec(BASE);
  // Three people who joined before numbers existed, inserted out of order.
  await db.exec(`
    insert into public.waitlist_signups (email, created_at) values
      ('second@example.com', '2026-12-05 10:00:00+00'),
      ('first@example.com',  '2026-12-05 09:00:00+00'),
      ('third@example.com',  '2026-12-05 11:00:00+00');
  `);
  await db.exec(LAUNCH);
  await db.exec(LAUNCH); // safe to re-run
}, 180_000);

describe("waitlist-launch.sql", () => {
  it("numbers the existing rows by when they joined, with codes", async () => {
    const rows = await db.query<{ email: string; position: number; promo_code: string }>("select email, position, promo_code from public.waitlist_signups order by position");
    expect(rows.rows.map((r) => [r.email, r.position])).toEqual([["first@example.com", 1], ["second@example.com", 2], ["third@example.com", 3]]);
    expect(rows.rows[0].promo_code).toMatch(/^SOCIA-001-[0-9A-F]{6}$/);
    expect(new Set(rows.rows.map((r) => r.promo_code)).size).toBe(3);
  });

  it("gives the next number, and the same row again for the same address", async () => {
    const a = await joinAs("New@Example.com ", "instagram");
    expect(a).toMatchObject({ row_position: 4, created: true, total: 4 });
    expect(a.row_promo_code).toMatch(/^SOCIA-004-/);
    const again = await joinAs("new@example.com");
    expect(again).toMatchObject({ row_id: a.row_id, row_position: 4, row_promo_code: a.row_promo_code, created: false, total: 4 });
  });

  it("stops codes after 100 and keeps numbers unique", async () => {
    for (let i = 5; i <= 101; i++) await joinAs(`p${i}@example.com`);
    const r100 = await db.query<{ position: number; promo_code: string | null }>("select position, promo_code from public.waitlist_signups where email = 'p100@example.com'");
    const r101 = await db.query<{ position: number; promo_code: string | null }>("select position, promo_code from public.waitlist_signups where email = 'p101@example.com'");
    expect(r100.rows[0]).toMatchObject({ position: 100 });
    expect(r100.rows[0].promo_code).toMatch(/^SOCIA-100-/);
    expect(r101.rows[0]).toEqual({ position: 101, promo_code: null });
    const n = await db.query<{ n: number; d: number; c: number }>("select count(*)::int n, count(distinct position)::int d, count(promo_code)::int c from public.waitlist_signups");
    expect(n.rows[0]).toEqual({ n: 101, d: 101, c: 100 });
  });

  it("numbers rows added the old way too, and a plain duplicate insert adds nothing", async () => {
    await db.exec("insert into public.waitlist_signups (email) values ('old-path@example.com') on conflict (email) do nothing");
    await db.exec("insert into public.waitlist_signups (email, position, promo_code) values ('old-path@example.com', 5, 'SOCIA-FAKE') on conflict (email) do nothing");
    const r = await db.query<{ position: number; promo_code: string | null }>("select position, promo_code from public.waitlist_signups where email = 'old-path@example.com'");
    expect(r.rows).toEqual([{ position: 102, promo_code: null }]);
    expect((await joinAs("after@example.com")).row_position).toBe(103);
  });

  it("never gives a number twice, even after the newest row is removed", async () => {
    const a = await joinAs("newest@example.com");
    await db.exec(`delete from public.waitlist_signups where email = 'newest@example.com'`);
    const b = await joinAs("next@example.com");
    expect(b.row_position).toBe(a.row_position + 1);
    expect(b.total).toBe(b.row_position);
  });

  it("can't be given a code past 100 or a reused number", async () => {
    expect((await refused(db, { role: "service_role" }, "update public.waitlist_signups set promo_code = 'X' where position = 101")).refused).toBe(true);
    expect((await refused(db, { role: "service_role" }, "update public.waitlist_signups set position = 1 where position = 2")).refused).toBe(true);
  });

  it("only SOCIA's server may join someone", async () => {
    for (const who of [{ role: "anon" as const }, { role: "authenticated" as const, uid: "00000000-0000-0000-0000-0000000000a1" }]) {
      expect((await refused(db, who, "select * from public.waitlist_join('x@example.com', null)")).refused).toBe(true);
      expect((await refused(db, who, "select public.waitlist_promo_code(1)")).refused).toBe(true);
    }
  });
});
