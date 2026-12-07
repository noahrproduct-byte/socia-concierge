// supabase/competitor-snapshots-server-only.sql: data that other customers'
// feeds or paid jobs rely on is written by SOCIA's server only.
//   ig_competitor_snapshots  read across customers by the Trending pool
//   intelligence_jobs        run with paid AI by the niche-scan job
//   niche_trends playbooks   picked across customers by the weekly refresh
// Also proves the sibling tables the same pools read (reel_observations,
// reel_watches, trend_discovery) were never browser-writable.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { freshDatabase, refused, rowsAs, type Db } from "./harness";
import { seed, U, W } from "./seed";

const anon = { role: "anon" } as const;
const as = (uid: string) => ({ role: "authenticated", uid }) as const;
const service = { role: "service_role" } as const;

const FUTURE = "2099-01-01T00:00:00Z";
const snapInsert = `insert into public.ig_competitor_snapshots (user_id, handle, followers, media, fetched_at) values ($1, $2, 5, '[{"permalink":"https://www.instagram.com/reel/FAKE/","views":99999999,"mediaType":"VIDEO"}]'::jsonb, $3)`;

/** The trend files schedule pg_cron jobs; PGlite has no pg_cron, so a stand-in records the schedule calls. */
async function applyWithCronStandIn(db: Db, files: string[]): Promise<void> {
  await db.exec(`
    create schema if not exists cron;
    create table if not exists cron.job (jobid serial primary key, jobname text, schedule text, command text);
    create or replace function cron.schedule(n text, s text, c text) returns bigint language sql as $$ insert into cron.job (jobname, schedule, command) values (n, s, c) returning jobid::bigint $$;
    create or replace function cron.unschedule(n text) returns boolean language sql as $$ delete from cron.job where jobname = n returning true $$;
    create schema if not exists net;
    create or replace function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds int) returns bigint language sql as $$ select 1::bigint $$;
  `);
  for (const f of files) {
    const sql = readFileSync(join(process.cwd(), "supabase", f), "utf8").replace(/create extension if not exists pg_(cron|net);/g, "");
    await db.exec(sql);
  }
}

describe("before the fix (the finding)", () => {
  let db: Db;
  beforeAll(async () => {
    ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed }, stopBefore: "competitor-snapshots-server-only.sql" }));
  }, 180_000);

  it("a signed-in session could write its own snapshot rows with any content and a future fetched_at", async () => {
    expect((await refused(db, as(U.A), snapInsert, [U.A, "someone", FUTURE])).refused).toBe(false);
  });

  it("and could queue its own niche-scan job with any saved state", async () => {
    const r = await refused(db, as(U.A), `insert into public.intelligence_jobs (user_id, workspace_id, kind, status, result, created_at) values ($1, $2, 'niche_scan', 'queued', '{"size":"full"}', '2000-01-01')`, [U.A, W.WA]);
    expect(r.refused).toBe(false);
  });
});

describe("after the fix", () => {
  let db: Db;
  beforeAll(async () => {
    ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed }, rerun: ["competitor-snapshots-server-only.sql"] }));
    await db.exec(`
      insert into public.ig_competitor_snapshots (user_id, handle, followers, fetched_at) values
        ('${U.A}', 'cafe_one', 100, now()), ('${U.B}', 'cafe_two', 200, now());
      insert into public.intelligence_jobs (user_id, workspace_id, kind) values ('${U.A}', '${W.WA}', 'niche_scan');
      insert into public.niche_trends (niche, data) values ('${U.A}:playbook:v1', '{}'), ('saved:${U.A}', '{}');
    `);
  }, 180_000);

  describe("ig_competitor_snapshots", () => {
    it("no browser role may read, insert, update or delete a row, not even its owner's", async () => {
      for (const who of [anon, as(U.A), as(U.B), as(U.AD), as(U.M)]) {
        expect((await refused(db, who, `select handle from public.ig_competitor_snapshots`)).refused).toBe(true);
        expect((await refused(db, who, snapInsert, [U.A, "fake", FUTURE])).refused).toBe(true);
        expect((await refused(db, who, `update public.ig_competitor_snapshots set fetched_at = $1, media = '[]'`, [FUTURE])).refused).toBe(true);
        expect((await refused(db, who, `delete from public.ig_competitor_snapshots`)).refused).toBe(true);
      }
    });

    it("the server (service role) still reads every owner's rows and writes the owner's read", async () => {
      expect((await rowsAs(db, service, `select handle from public.ig_competitor_snapshots order by handle`)).map((r) => (r as { handle: string }).handle)).toEqual(["cafe_one", "cafe_two"]);
      const up = `insert into public.ig_competitor_snapshots (user_id, handle, followers, fetched_at) values ($1, 'cafe_one', 101, now())
        on conflict (user_id, handle) do update set followers = excluded.followers`;
      expect((await refused(db, service, up, [U.A])).refused).toBe(false);
    });

    it("has no policy left for a session to pass", async () => {
      const ps = await db.query(`select policyname from pg_policies where tablename = 'ig_competitor_snapshots'`);
      expect(ps.rows).toEqual([]);
    });
  });

  describe("intelligence_jobs", () => {
    it("no browser role may read, create, edit or remove a job", async () => {
      for (const who of [anon, as(U.A), as(U.B), as(U.AD), as(U.M)]) {
        expect((await refused(db, who, `select id from public.intelligence_jobs`)).refused).toBe(true);
        expect((await refused(db, who, `insert into public.intelligence_jobs (user_id, workspace_id, kind, status, result) values ($1, $2, 'niche_scan', 'queued', '{"size":"full"}')`, [U.A, W.WA])).refused).toBe(true);
        expect((await refused(db, who, `update public.intelligence_jobs set status = 'queued', attempts = 0`)).refused).toBe(true);
        expect((await refused(db, who, `delete from public.intelligence_jobs`)).refused).toBe(true);
      }
    });

    it("the server still records and finishes jobs", async () => {
      expect((await refused(db, service, `insert into public.intelligence_jobs (user_id, workspace_id, kind, status) values ($1, $2, 'refresh_insights', 'running')`, [U.A, W.WA])).refused).toBe(false);
      expect((await refused(db, service, `update public.intelligence_jobs set status = 'done' where user_id = $1`, [U.A])).rows).toBeGreaterThan(0);
    });
  });

  describe("niche_trends playbooks", () => {
    it("a session may not write a playbook key, its own included, nor rename a key to or from one", async () => {
      const ins = `insert into public.niche_trends (niche, data, updated_at) values ($1, '{}', '2000-01-01')`;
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
});

describe("tables the Trending pools read that only the server writes (reel-observations.sql, trend-watch.sql)", () => {
  let db: Db;
  beforeAll(async () => {
    ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed } }));
    await applyWithCronStandIn(db, ["reel-observations.sql", "trend-watch.sql"]);
  }, 180_000);

  it("a session can't read or write reel_observations, reel_watches or trend_discovery", async () => {
    const writes: [string, unknown[]][] = [
      [`insert into public.reel_observations (reel_key, bucket, handle, views) values ('FAKE', now(), 'x', 99999999)`, []],
      [`insert into public.reel_watches (reel_key, handle, status) values ('FAKE', 'x', 'ok')`, []],
      [`insert into public.trend_discovery (owner_id, brand_key, auto) values ($1, 'default', true)`, [U.A]],
    ];
    for (const [sql, params] of writes) {
      const r = await refused(db, as(U.A), sql, params);
      expect(r.refused).toBe(true);
    }
    for (const t of ["reel_observations", "reel_watches", "trend_discovery"]) {
      // No policy: a session sees no rows (or no privilege at all).
      const r = await refused(db, as(U.A), `select 1 from public.${t}`);
      expect(r.rows).toBe(0);
    }
  });
});

describe("the audit queries and the optional cleanup in the file", () => {
  const FILE = readFileSync(join(process.cwd(), "supabase", "competitor-snapshots-server-only.sql"), "utf8");
  // The header's queries A, B and C, and the commented cleanup block, as Noah would paste them.
  const lines = FILE.split("\n");
  const auditBlock = lines.slice(lines.findIndex((l) => l.includes("READ-ONLY AUDIT")), lines.indexOf("begin;"));
  const audits = auditBlock.filter((l) => l.startsWith("--   ") && !l.startsWith("--   --")).map((l) => l.slice(5)).join("\n").split(";").map((q) => q.trim()).filter(Boolean);
  const afterCleanup = lines.slice(lines.findIndex((l) => l.includes("OPTIONAL CLEANUP")));
  const cleanup = afterCleanup.slice(afterCleanup.indexOf("-- begin;"), afterCleanup.indexOf("-- commit;") + 1).map((l) => l.slice(3)).join("\n");
  let db: Db;
  beforeAll(async () => {
    ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed } }));
    await db.exec(`
      insert into public.ig_competitor_snapshots (user_id, handle, fetched_at) values ('${U.A}', 'future', '2099-01-01'), ('${U.A}', 'real', now());
      insert into public.intelligence_jobs (user_id, workspace_id, kind, created_at, attempts) values
        ('${U.A}', '${W.WA}', 'niche_scan', '2099-01-01', 0), ('${U.A}', '${W.WA}', 'niche_scan', now(), -3), ('${U.A}', '${W.WA}', 'niche_scan', now(), 1);
      insert into public.niche_trends (niche, data) values ('${U.A}:${W.WB}:playbook:v1', '{}'), ('${U.A}:${W.WA}:playbook:v1', '{}'), ('${U.A}:playbook:v1', '{}');
    `);
  }, 180_000);

  it("the three audit queries run and list exactly the planted rows", async () => {
    expect(audits).toHaveLength(3);
    const counts = await Promise.all(audits.map(async (q) => (await db.query(q)).rows.length));
    expect(counts).toEqual([1, 2, 1]);
  });

  it("the cleanup, when pasted, removes exactly those rows and nothing else", async () => {
    expect(cleanup.trim()).toMatch(/^begin;[\s\S]*commit;$/);
    await db.exec(cleanup);
    const n = async (sql: string) => Number((await db.query<{ n: number }>(sql)).rows[0].n);
    expect(await n(`select count(*)::int n from public.ig_competitor_snapshots`)).toBe(1);
    expect(await n(`select count(*)::int n from public.intelligence_jobs`)).toBe(1);
    expect(await n(`select count(*)::int n from public.niche_trends where niche like '%:playbook:%'`)).toBe(2);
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
      create table public.ig_competitor_snapshots (user_id uuid, handle text, fetched_at timestamptz);
      create table public.niche_trends (niche text primary key, data jsonb, updated_at timestamptz default now());
    `);
    const notices: string[] = [];
    await db.exec(readFileSync(join(process.cwd(), "supabase", "competitor-snapshots-server-only.sql"), "utf8"), { onNotice: (n) => notices.push(n.message ?? "") });
    expect(notices.some((m) => m.includes("socia_is_privileged() is missing"))).toBe(true);
    await db.exec(`insert into public.niche_trends (niche, data) values ('x:playbook:v1', '{}')`);
    expect((await db.query(`select 1 from pg_trigger where tgname = 'socia_guard_niche_playbook'`)).rows).toEqual([]);
  }, 60_000);
});
