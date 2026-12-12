// supabase/niche-playbook-guard.sql: a brand's niche playbook in niche_trends
// is written by SOCIA's server only, because the weekly refresh picks the oldest
// playbooks across every customer (lib/nicheScan/run.ts duePlaybooks).

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { freshDatabase, refused, type Db } from "./harness";
import { seed, U, W } from "./seed";

const as = (uid: string) => ({ role: "authenticated", uid }) as const;
const service = { role: "service_role" } as const;
const FILE_NAME = "niche-playbook-guard.sql";
const ins = `insert into public.niche_trends (niche, data, updated_at) values ($1, '{}', '2000-01-01')`;

describe("before the fix (the finding)", () => {
  let db: Db;
  beforeAll(async () => {
    ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed }, stopBefore: FILE_NAME }));
  }, 180_000);

  it("a signed-in session could write its own playbook key with an old updated_at", async () => {
    expect((await refused(db, as(U.A), ins, [`${U.A}:playbook:v1`])).refused).toBe(false);
  });
});

describe("after the fix", () => {
  let db: Db;
  beforeAll(async () => {
    ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed }, rerun: [FILE_NAME] }));
    await db.exec(`insert into public.niche_trends (niche, data) values ('${U.A}:playbook:v1', '{}'), ('saved:${U.A}', '{}');`);
  }, 180_000);

  it("a session may not write a playbook key, its own included, nor rename a key to or from one", async () => {
    expect((await refused(db, as(U.A), ins, [`${U.A}:playbook:v1`])).refused).toBe(true);
    expect((await refused(db, as(U.A), ins, [`${U.A}:${W.WA}:playbook:v1`])).refused).toBe(true);
    expect((await refused(db, as(U.A), `update public.niche_trends set updated_at = '2000-01-01' where niche = $1`, [`${U.A}:playbook:v1`])).refused).toBe(true);
    expect((await refused(db, as(U.A), `update public.niche_trends set niche = $1 where niche = $2`, [`${U.A}:x:playbook:v1`, `saved:${U.A}`])).refused).toBe(true);
  });

  it("the session keeps its other keys, and the server writes playbooks", async () => {
    expect((await refused(db, as(U.A), `insert into public.niche_trends (niche, data) values ($1, '{}') on conflict (niche) do update set data = excluded.data`, [`saved:${U.A}`])).refused).toBe(false);
    expect((await refused(db, as(U.A), `insert into public.niche_trends (niche, data) values ($1, '{}')`, [`opp:${U.A}:${W.WA}:hooks`])).refused).toBe(false);
    expect((await refused(db, service, `update public.niche_trends set data = '{"v":2}', updated_at = now() where niche = $1`, [`${U.A}:playbook:v1`])).rows).toBe(1);
  });

  it("someone else's keys stay out of reach as before", async () => {
    expect((await refused(db, as(U.B), `insert into public.niche_trends (niche, data) values ($1, '{}')`, [`saved:${U.A}`])).refused).toBe(true);
  });
});

describe("the audit query and the optional cleanup in the file", () => {
  const FILE = readFileSync(join(process.cwd(), "supabase", FILE_NAME), "utf8");
  // The header's query and the commented cleanup block, as Noah would paste them.
  const lines = FILE.split("\n");
  const auditBlock = lines.slice(lines.findIndex((l) => l.includes("READ-ONLY AUDIT")), lines.indexOf("begin;"));
  const audits = auditBlock.filter((l) => l.startsWith("--   ") && !l.startsWith("--   --")).map((l) => l.slice(5)).join("\n").split(";").map((q) => q.trim()).filter(Boolean);
  const afterCleanup = lines.slice(lines.findIndex((l) => l.includes("OPTIONAL CLEANUP")));
  const cleanup = afterCleanup.slice(afterCleanup.indexOf("-- begin;"), afterCleanup.indexOf("-- commit;") + 1).map((l) => l.slice(3)).join("\n");
  let db: Db;
  beforeAll(async () => {
    ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed } }));
    // WB is not U.A's workspace: that key is the planted one.
    await db.exec(`insert into public.niche_trends (niche, data) values ('${U.A}:${W.WB}:playbook:v1', '{}'), ('${U.A}:${W.WA}:playbook:v1', '{}'), ('${U.A}:playbook:v1', '{}');`);
  }, 180_000);

  it("the audit query runs and lists exactly the planted key", async () => {
    expect(audits).toHaveLength(1);
    expect((await db.query<{ niche: string }>(audits[0])).rows.map((r) => r.niche)).toEqual([`${U.A}:${W.WB}:playbook:v1`]);
  });

  it("the cleanup, when pasted, removes exactly that row and nothing else", async () => {
    expect(cleanup.trim()).toMatch(/^begin;[\s\S]*commit;$/);
    await db.exec(cleanup);
    const left = (await db.query<{ niche: string }>(`select niche from public.niche_trends where niche like '%:playbook:%' order by niche`)).rows.map((r) => r.niche);
    expect(left.sort()).toEqual([`${U.A}:${W.WA}:playbook:v1`, `${U.A}:playbook:v1`].sort());
  });

  it("the file itself runs none of the cleanup", () => {
    expect(afterCleanup.every((l) => l.trim() === "" || l.startsWith("--"))).toBe(true);
  });
});

describe("on a database without socia_is_privileged()", () => {
  it("the playbook guard is not made, with a notice, and niche_trends writes keep working", async () => {
    const db = new PGlite();
    await db.exec(`
      create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
      create table public.niche_trends (niche text primary key, data jsonb, updated_at timestamptz default now());
    `);
    const notices: string[] = [];
    await db.exec(readFileSync(join(process.cwd(), "supabase", FILE_NAME), "utf8"), { onNotice: (n) => notices.push(n.message ?? "") });
    expect(notices.some((m) => m.includes("socia_is_privileged() is missing"))).toBe(true);
    await db.exec(`insert into public.niche_trends (niche, data) values ('x:playbook:v1', '{}')`);
    expect((await db.query(`select 1 from pg_trigger where tgname = 'socia_guard_niche_playbook'`)).rows).toEqual([]);
  }, 60_000);
});
