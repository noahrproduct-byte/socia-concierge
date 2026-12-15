// The step record (supabase/studio-build-steps.sql) holds customers' prompts and words: no browser role reads or
// writes it, and it goes with the video, the project or the account.
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { freshDatabase, refused, type Db } from "./harness";

const A = "aaaaaaaa-0000-4000-8000-000000000001";
const P = "cccccccc-0000-4000-8000-000000000001", B1 = "dddddddd-0000-4000-8000-000000000001", B2 = "dddddddd-0000-4000-8000-000000000002", RUN = "eeeeeeee-0000-4000-8000-000000000001";
let db: Db;
const count = async () => Number((await db.query<{ n: string }>(`select count(*) n from public.studio_build_steps`)).rows[0].n);
const add = (build: string | null) => db.query(`insert into public.studio_build_steps (run_id, stage, seq, kind, name, user_id, project_id, build_id, input) values ($1, 'cut', 1, 'ai', 'studio_edl', $2, $3, $4, 'private words')`, [RUN, A, P, build]);

beforeAll(async () => {
  ({ db } = await freshDatabase({ rerun: ["studio-build-steps.sql"] }));
  await db.query(`insert into auth.users (id, email) values ($1, 'a@example.com') on conflict do nothing`, [A]);
  await db.query(`insert into public.studio_projects (id, user_id, title) values ($1, $2, 'P')`, [P, A]);
  for (const [i, b] of [B1, B2].entries()) await db.query(`insert into public.studio_builds (id, project_id, user_id, opportunity_idx, edl, guide) values ($1, $2, $3, $4, '{}', '{}')`, [b, P, A, i]);
  await add(B1); await add(B2); await add(null);
}, 180_000);

describe("studio_build_steps", () => {
  it.each([["a signed-in customer, even the owner", { role: "authenticated", uid: A } as const], ["a signed-out visitor", { role: "anon" } as const]])("%s can't read, add, change or delete a step", async (_who, as) => {
    for (const sql of [`select * from public.studio_build_steps`, `insert into public.studio_build_steps (run_id, stage, seq, kind, name, user_id) values ('${RUN}', 'cut', 1, 'ai', 'x', '${A}')`, `update public.studio_build_steps set input = 'x'`, `delete from public.studio_build_steps`]) {
      expect((await refused(db, as, sql)).refused, sql).toBe(true);
    }
    expect(await count()).toBe(3);
  });
  it("goes with its video, then with the project, steps from before the video included", async () => {
    await db.query(`delete from public.studio_builds where id = $1`, [B1]);
    expect(await count()).toBe(2);
    await db.query(`delete from public.studio_projects where id = $1`, [P]);
    expect(await count()).toBe(0);
  });
});

describe("youtube_accounts: who ever connected a YouTube channel", () => {
  const [NOW, POSTED, PLANNED, INSTA] = [1, 2, 3, 4].map((n) => `ffffffff-0000-4000-8000-00000000000${n}`);
  const marked = async () => (await db.query<{ user_id: string }>(`select user_id from public.youtube_accounts where user_id = any($1) order by 1`, [[NOW, POSTED, PLANNED, INSTA]])).rows.map((r) => r.user_id);
  it("is marked as a channel is connected, and stays after it is disconnected, until the account goes", async () => {
    for (const u of [NOW, POSTED, PLANNED, INSTA]) await db.query(`insert into auth.users (id, email) values ($1, $2)`, [u, `${u}@example.com`]);
    await db.query(`insert into public.youtube_connections (user_id, channel_id, access_token) values ($1, 'c', 't')`, [NOW]);
    await db.query(`delete from public.youtube_connections where user_id = $1`, [NOW]);
    expect(await marked()).toEqual([NOW]);
  });
  it("running the file marks those from before it, and nobody else", async () => {
    const plan = (platform: string) => JSON.stringify({ weeklyPlan: [{}, { posted: { platform } }] });
    for (const [u, p] of [[PLANNED, "youtube"], [INSTA, "instagram"]]) await db.query(`insert into public.plans (user_id, data) values ($1, $2)`, [u, plan(p)]);
    for (const [u, p] of [[POSTED, "youtube"], [INSTA, "instagram"]]) {
      const post = (await db.query<{ id: string }>(`insert into public.scheduled_posts (user_id, scheduled_at) values ($1, now()) returning id`, [u])).rows[0].id;
      await db.query(`insert into public.post_destinations (post_id, user_id, platform, account_id) values ($1, $2, $3, 'a')`, [post, u, p]);
    }
    await db.exec(readFileSync(`${process.cwd()}/supabase/studio-build-steps.sql`, "utf8"));
    expect(await marked()).toEqual([NOW, POSTED, PLANNED]);
    await db.query(`delete from auth.users where id = $1`, [NOW]);
    expect(await marked()).toEqual([POSTED, PLANNED]);
  });
  it.each([["a signed-in customer", { role: "authenticated", uid: NOW } as const], ["a signed-out visitor", { role: "anon" } as const]])("%s can't read or change it", async (_who, as) => {
    for (const sql of [`select * from public.youtube_accounts`, `delete from public.youtube_accounts`, `insert into public.youtube_accounts (user_id) values ('${INSTA}')`]) expect((await refused(db, as, sql)).refused, sql).toBe(true);
  });
});
