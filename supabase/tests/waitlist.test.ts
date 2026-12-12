// supabase/waitlist.sql: one row per address, only the stored form accepted,
// nobody reaches it through Supabase REST except the service role, and the
// file can run twice.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { asRequest, freshDatabase, refused, type Db } from "./harness";

const SQL = readFileSync(join(__dirname, "..", "waitlist.sql"), "utf8");
const USER = "00000000-0000-0000-0000-0000000000a1";
let db: Db;

beforeAll(async () => {
  ({ db } = await freshDatabase());
  await db.exec(SQL);
  await db.exec(SQL);
}, 180_000);

describe("waitlist.sql", () => {
  it("keeps one row per address, as the server upserts it", async () => {
    const out = await asRequest(db, { role: "service_role" }, async (tx) => {
      const first = await tx.query("insert into public.waitlist_signups (email, source) values ('noah@example.com', 'instagram') on conflict (email) do nothing returning id");
      const again = await tx.query("insert into public.waitlist_signups (email) values ('noah@example.com') on conflict (email) do nothing returning id");
      const n = await tx.query<{ n: number }>("select count(*)::int as n from public.waitlist_signups where email = 'noah@example.com'");
      return { first: first.rows.length, again: again.rows.length, n: n.rows[0].n };
    });
    expect(out).toEqual({ first: 1, again: 0, n: 1 });
  });

  it("accepts only the trimmed, lower-case form", async () => {
    for (const bad of ["Noah@Example.com", " noah2@example.com", "a@b"]) {
      const r = await refused(db, { role: "service_role" }, "insert into public.waitlist_signups (email) values ($1)", [bad]);
      expect(r.refused, bad).toBe(true);
    }
  });

  it("is closed to the anon key and to signed-in people", async () => {
    for (const who of [{ role: "anon" } as const, { role: "authenticated", uid: USER } as const]) {
      expect((await refused(db, who, "select * from public.waitlist_signups")).refused).toBe(true);
      expect((await refused(db, who, "insert into public.waitlist_signups (email) values ('x@example.com')")).refused).toBe(true);
      expect((await refused(db, who, "delete from public.waitlist_signups")).refused).toBe(true);
    }
  });
});
