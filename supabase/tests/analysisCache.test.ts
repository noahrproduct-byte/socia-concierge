// The analyses kept to avoid paying twice (lib/analysisCache.ts) live in niche_trends under keys that start with
// their prefix ("cover-style:", "ref-breakdown:"), not with a user id. niche_trends' row policy
// (supabase/plans-security-fix.sql, socia_niche_key_is_mine) lets a signed-in session reach only keys that START
// with its own id, so no browser can read, write, change or delete one of these rows, even one with its own id later
// in the key: only the service role can. Tested against real Postgres with every migration applied.

import { beforeAll, describe, expect, it } from "vitest";
import { freshDatabase, refused, rowsAs, type Db } from "./harness";

const A = "aaaaaaaa-0000-4000-8000-000000000001";
const B = "bbbbbbbb-0000-4000-8000-000000000002";
const as = (uid: string) => ({ role: "authenticated", uid }) as const;
const anon = { role: "anon" } as const;
const service = { role: "service_role" } as const;

const KEYS = [
  `cover-style:v1-abc:${A}:ig:AAAAA1`,
  `ref-breakdown:v1-abc:${A}:default:0123456789abcdef:ig:AAAAA1`,
  `ref-breakdown:v1-abc:${A}:default:0123456789abcdef:file:${"a".repeat(64)}`,
  `cover-style:v1-abc:${B}:ig:AAAAA1`,
];

let db: Db;
beforeAll(async () => {
  ({ db } = await freshDatabase());
  for (const k of KEYS) await db.query(`insert into public.niche_trends (niche, data, updated_at) values ($1, '{"style":"animated"}'::jsonb, now())`, [k]);
  await db.query(`insert into public.niche_trends (niche, data) values ($1, '{}'::jsonb)`, [`saved:${A}`]);
}, 180_000);

describe("kept analyses in niche_trends are service-role only", () => {
  it("a signed-in session sees none of them, not even those with its own id inside the key (it still sees its own rows)", async () => {
    const seen = await rowsAs<{ niche: string }>(db, as(A), `select niche from public.niche_trends`);
    expect(seen.map((r) => r.niche)).toEqual([`saved:${A}`]);
    expect(await rowsAs(db, as(B), `select niche from public.niche_trends where niche like 'cover-style:%' or niche like 'ref-breakdown:%'`)).toEqual([]);
    // Signed out: no access to the table at all.
    const out = await refused(db, anon, `select niche from public.niche_trends`);
    expect(out.refused || out.rows === 0).toBe(true);
  });

  it.each(KEYS)("a signed-in session cannot insert, change or delete %s", async (key) => {
    for (const uid of [A, B]) {
      const fresh = key.replace("AAAAA1", "ZZZZZ9");
      expect((await refused(db, as(uid), `insert into public.niche_trends (niche, data) values ($1, '{}'::jsonb)`, [fresh])).refused).toBe(true);
      expect((await refused(db, as(uid), `insert into public.niche_trends (niche, data) values ($1, '{}'::jsonb) on conflict (niche) do update set data = excluded.data`, [key])).refused).toBe(true);
      const upd = await refused(db, as(uid), `update public.niche_trends set data = '{"style":"talking"}'::jsonb where niche = $1`, [key]);
      expect(upd.refused || upd.rows === 0).toBe(true);
      const del = await refused(db, as(uid), `delete from public.niche_trends where niche = $1`, [key]);
      expect(del.refused || del.rows === 0).toBe(true);
    }
    const still = await db.query<{ data: { style: string } }>(`select data from public.niche_trends where niche = $1`, [key]);
    expect(still.rows[0].data).toEqual({ style: "animated" });
  });

  it("the service role reads and writes them", async () => {
    expect((await rowsAs(db, service, `select niche from public.niche_trends where niche like 'cover-style:%' or niche like 'ref-breakdown:%'`)).length).toBe(KEYS.length);
    expect((await refused(db, service, `update public.niche_trends set data = '{}'::jsonb where niche = $1`, [KEYS[0]])).refused).toBe(false);
  });
});
