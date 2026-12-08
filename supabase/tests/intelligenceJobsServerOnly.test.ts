// supabase/intelligence-jobs-server-only.sql: after it, the brand owner's own
// session still reads its intelligence_jobs rows but can no longer insert,
// update or delete them (the niche scan's working state, its status, attempts
// and created_at); another workspace's people still read nothing; and the
// server's own writes (the service role, as lib/nicheScan/run.ts and
// lib/intel/insightStore.ts make them) still work. Applied twice: re-run safe.

import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { asRequest, freshDatabase, refused, rowsAs, type Db } from "./harness";
import { seed, U, W } from "./seed";

let db: Db;
const as = (uid: string) => ({ role: "authenticated", uid }) as const;
const anon = { role: "anon" } as const;
const service = { role: "service_role" } as const;
const JOB = "aaaaaaaa-9999-4000-8000-000000000001";
const O_JOB = "cccccccc-9999-4000-8000-000000000003";

beforeAll(async () => {
  ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed } }));
  await db.exec(`
    insert into public.intelligence_jobs (id, user_id, workspace_id, kind, status, result) values
      ('${JOB}', '${U.A}', '${W.WA}', 'niche_scan', 'running', '{"v":1}'::jsonb),
      ('${O_JOB}', '${U.O}', '${W.W1}', 'refresh_insights', 'done', null);
  `);
  // Before the file: the owner's session can rewrite its job (the weakness).
  expect((await refused(db, as(U.A), `update public.intelligence_jobs set attempts = 0 where id = $1`, [JOB])).rows).toBe(1);
  const sql = readFileSync(join(process.cwd(), "supabase", "intelligence-jobs-server-only.sql"), "utf8");
  await db.exec(sql);
  await db.exec(sql);
}, 180_000);

describe("intelligence_jobs after intelligence-jobs-server-only.sql", () => {
  it("the owner still reads its own jobs", async () => {
    expect((await rowsAs(db, as(U.A), `select id from public.intelligence_jobs`)).map((r) => r.id)).toEqual([JOB]);
    expect((await rowsAs(db, as(U.O), `select id from public.intelligence_jobs`)).map((r) => r.id)).toEqual([O_JOB]);
  });

  it("the owner's session can no longer insert, update or delete them", async () => {
    const ins = await refused(db, as(U.A), `insert into public.intelligence_jobs (user_id, workspace_id, kind, status, result) values ($1, $2, 'niche_scan', 'queued', '{"v":1}'::jsonb)`, [U.A, W.WA]);
    expect(ins.refused).toBe(true);
    for (const set of [`result = '{"v":1,"size":"full"}'::jsonb`, `attempts = 0`, `created_at = now()`, `status = 'queued'`]) {
      const up = await refused(db, as(U.A), `update public.intelligence_jobs set ${set} where id = $1`, [JOB]);
      expect(up.refused || up.rows === 0, set).toBe(true);
    }
    const del = await refused(db, as(U.A), `delete from public.intelligence_jobs where id = $1`, [JOB]);
    expect(del.refused || del.rows === 0).toBe(true);
    const row = (await rowsAs<{ attempts: number; status: string }>(db, service, `select attempts, status from public.intelligence_jobs where id = $1`, [JOB]))[0];
    expect(row.status).toBe("running");
  });

  it("another workspace's people and signed-out visitors read nothing; an Admin and a Member of W1 don't read the owner's rows directly", async () => {
    expect(await rowsAs(db, as(U.B), `select id from public.intelligence_jobs`)).toEqual([]);
    for (const who of [U.AD, U.M]) expect(await rowsAs(db, as(who), `select id from public.intelligence_jobs`)).toEqual([]);
    expect((await refused(db, anon, `select id from public.intelligence_jobs`)).refused).toBe(true);
    expect((await refused(db, as(U.B), `update public.intelligence_jobs set status = 'queued' where id = $1`, [JOB])).rows).toBe(0);
  });

  it("the server's own paths still work: start a scan, claim it, save a step, finish it; record and finish an insight run", async () => {
    // Committed, to follow one job through the server's writes.
    const made = await asRequest(db, service, (tx) => tx.query<{ id: string }>(`insert into public.intelligence_jobs (user_id, workspace_id, kind, trigger, status, attempts, result) values ($1, $2, 'niche_scan', 'manual', 'queued', 0, '{"v":1}'::jsonb) returning id`, [U.A, W.WA]), true);
    const jid = made.rows[0].id;
    for (const sql of [
      `update public.intelligence_jobs set status = 'running', started_at = now(), attempts = attempts + 1 where id = $1`,
      `update public.intelligence_jobs set result = '{"v":1,"phase":"read"}'::jsonb where id = $1`,
      `update public.intelligence_jobs set status = 'done', finished_at = now(), started_at = null where id = $1`,
    ]) expect((await refused(db, service, sql, [jid])).rows).toBe(1);
    const run = await refused(db, service, `insert into public.intelligence_jobs (user_id, workspace_id, kind, trigger, status, attempts, started_at) values ($1, $2, 'refresh_insights', 'manual', 'running', 1, now())`, [U.O, W.W1]);
    expect(run.refused).toBe(false);
    // The owner reads the job the server wrote for it.
    expect((await rowsAs(db, as(U.A), `select id from public.intelligence_jobs where id = $1`, [jid])).length).toBe(1);
  });

  it("the owner's read-only check (supabase/intelligence-jobs-check.sql) flags a tampered job and not an honest one", async () => {
    const honest = "aaaaaaaa-9999-4000-8000-0000000000a1";
    const forged = "aaaaaaaa-9999-4000-8000-0000000000a2";
    const at = new Date(Date.now() - 60_000).toISOString();
    await db.query(`insert into public.intelligence_jobs (id, user_id, workspace_id, kind, status, attempts, created_at, result) values
      ($1, $3, $4, 'niche_scan', 'running', 2, $5::timestamptz, jsonb_build_object('v', 1, 'size', 'lite', 'startedAt', $6::text, 'accounts', '[]'::jsonb)),
      ($2, $3, $4, 'niche_scan', 'queued', 0, now(), jsonb_build_object('v', 1, 'size', 'full', 'startedAt', '2026-01-01T00:00:00.000Z', 'igRead', 0, 'accounts', (select jsonb_agg(jsonb_build_object('platform', 'instagram', 'handle', 'h' || g)) from generate_series(1, 40) g)))`,
      [honest, forged, U.A, W.WA, at, at]);
    const before = (await db.query<{ n: number }>(`select count(*)::int as n from public.intelligence_jobs`)).rows[0].n;
    const check = readFileSync(join(process.cwd(), "supabase", "intelligence-jobs-check.sql"), "utf8");
    const flagged = (await db.query<{ id: string; reasons: string[] }>(check)).rows;
    expect(flagged.find((r) => r.id === forged)?.reasons).toEqual(expect.arrayContaining(["more accounts than any plan reads", "created_at moved from the start the state records"]));
    expect(flagged.some((r) => r.id === honest)).toBe(false);
    // Read only: nothing changed.
    expect((await db.query<{ n: number }>(`select count(*)::int as n from public.intelligence_jobs`)).rows[0].n).toBe(before);
  });
});
