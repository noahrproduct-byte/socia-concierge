// The step record (supabase/studio-build-steps.sql) holds customers' prompts and words: no browser role reads or
// writes it, and it goes with the video, the project or the account.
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
