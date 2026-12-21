// Team assignments and protected plans (supabase/team-assignments.sql): who made a plan, tasks for one shot as well
// as a whole video, and the task's stage. Existing tasks keep their meaning, row rules don't widen, and the file runs
// twice without harm.

import { beforeAll, describe, expect, it } from "vitest";
import { freshDatabase, refused, rowsAs, type Db } from "./harness";
import { seed, U, W } from "./seed";

let db: Db;
const as = (uid: string) => ({ role: "authenticated", uid }) as const;
const svc = { role: "service_role" } as const;
const PLAN = "cccccccc-6666-4000-8000-000000000006";
const PLAN_B = "bbbbbbbb-6666-4000-8000-000000000006";
const POST = "cccccccc-7777-4000-8000-000000000007";

// Tasks as team-work.sql left them, before this file runs: one open, one done, one open with a linked post.
async function before(d: Db) {
  await d.exec(`
    insert into public.plans (id, user_id, workspace_id, data) values ('${PLAN}', '${U.O}', '${W.W1}', '{}'::jsonb), ('${PLAN_B}', '${U.B}', '${W.WB}', '{}'::jsonb);
    insert into public.scheduled_posts (id, user_id, workspace_id, scheduled_at, caption, status) values ('${POST}', '${U.O}', '${W.W1}', now(), 'made from the plan', 'draft');
    insert into public.plan_tasks (user_id, workspace_id, plan_id, plan_item_id, day, title, assignee_id, assigned_by, status) values
      ('${U.O}', '${W.W1}', '${PLAN}', 'item-open', 'Monday', 'Open one', '${U.M}', '${U.O}', 'open'),
      ('${U.O}', '${W.W1}', '${PLAN}', 'item-done', 'Tuesday', 'Done one', '${U.M}', '${U.O}', 'done');
    insert into public.plan_tasks (user_id, workspace_id, plan_id, plan_item_id, day, title, assignee_id, assigned_by, status, post_id) values
      ('${U.O}', '${W.W1}', '${PLAN}', 'item-post', 'Wednesday', 'With a post', '${U.M}', '${U.O}', 'open', '${POST}');
    insert into public.plan_tasks (user_id, workspace_id, plan_id, plan_item_id, title, assignee_id, assigned_by) values
      ('${U.B}', '${W.WB}', '${PLAN_B}', 'item-b', 'Someone else''s', '${U.B}', '${U.B}');
  `);
}

beforeAll(async () => {
  ({ db } = await freshDatabase({
    before: { "security-hardening.sql": seed, "team-assignments.sql": before },
    rerun: ["team-work.sql", "team-assignments.sql"],
  }));
}, 180_000);

const stageOf = async (item: string) => (await db.query<{ stage: string; status: string; shot: number }>(`select stage, status, shot from public.plan_tasks where plan_id = $1 and plan_item_id = $2 and shot = -1`, [PLAN, item])).rows[0];

describe("existing tasks", () => {
  it("keep their meaning: open is assigned, done is completed, open with a post is footage uploaded", async () => {
    expect(await stageOf("item-open")).toEqual({ stage: "assigned", status: "open", shot: -1 });
    expect(await stageOf("item-done")).toEqual({ stage: "completed", status: "done", shot: -1 });
    expect(await stageOf("item-post")).toEqual({ stage: "footage_uploaded", status: "open", shot: -1 });
  });

  it("are not moved back when the file runs again", async () => {
    await db.query(`update public.plan_tasks set stage = 'approved' where plan_id = $1 and plan_item_id = 'item-open'`, [PLAN]);
    await db.exec((await import("node:fs")).readFileSync("supabase/team-assignments.sql", "utf8"));
    expect(await stageOf("item-open")).toEqual({ stage: "approved", status: "done", shot: -1 });
    await db.query(`update public.plan_tasks set stage = 'assigned' where plan_id = $1 and plan_item_id = 'item-open'`, [PLAN]);
  });
});

describe("plans.created_by", () => {
  it("is empty on plans made before it, and for a server save until the server stamps it", async () => {
    expect((await db.query<{ created_by: string | null }>(`select created_by from public.plans where id = $1`, [PLAN])).rows[0].created_by).toBeNull();
    const rows = await rowsAs<{ created_by: string | null }>(db, svc, `insert into public.plans (user_id, workspace_id, data) values ($1, $2, '{}'::jsonb) returning created_by`, [U.O, W.W1]);
    expect(rows[0].created_by).toBeNull();
  });

  it("can't be set on someone else's plan from a session", async () => {
    expect((await refused(db, as(U.M), `update public.plans set created_by = $2 where id = $1`, [PLAN, U.M])).rows).toBe(0);
    expect((await db.query<{ created_by: string | null }>(`select created_by from public.plans where id = $1`, [PLAN])).rows[0].created_by).toBeNull();
  });
});

describe("shots and stages", () => {
  it("hold one person per video and one per shot", async () => {
    // Written for real (a request is rolled back), so the next insert meets it.
    const add = async (shot: number, who: string) => {
      try {
        await db.query(`insert into public.plan_tasks (user_id, workspace_id, plan_id, plan_item_id, title, assignee_id, shot) values ($1, $2, $3, 'item-open', 'Shot', $4, $5)`, [U.O, W.W1, PLAN, who, shot]);
        return { refused: false };
      } catch {
        return { refused: true };
      }
    };
    expect((await add(2, U.AD)).refused).toBe(false);
    expect((await add(3, U.M)).refused).toBe(false);
    expect((await add(2, U.M)).refused).toBe(true);
    expect((await add(-1, U.AD)).refused).toBe(true);
    expect((await add(-2, U.AD)).refused).toBe(true);
  });

  it("only take the six stages", async () => {
    expect((await refused(db, svc, `update public.plan_tasks set stage = 'filmed' where plan_id = $1 and plan_item_id = 'item-open' and shot = -1`, [PLAN])).refused).toBe(true);
    for (const stage of ["in_progress", "footage_uploaded", "needs_changes", "approved", "completed", "assigned"]) {
      expect((await refused(db, svc, `update public.plan_tasks set stage = $2 where plan_id = $1 and plan_item_id = 'item-open' and shot = -1`, [PLAN, stage])).refused).toBe(false);
    }
  });

  it("keep status in step with the stage, whichever one a write sets", async () => {
    await db.query(`update public.plan_tasks set stage = 'approved' where plan_id = $1 and plan_item_id = 'item-open' and shot = -1`, [PLAN]);
    expect((await stageOf("item-open")).status).toBe("done");
    await db.query(`update public.plan_tasks set stage = 'needs_changes' where plan_id = $1 and plan_item_id = 'item-open' and shot = -1`, [PLAN]);
    expect((await stageOf("item-open")).status).toBe("open");
    // Code from before this file sets only status.
    await db.query(`update public.plan_tasks set status = 'done' where plan_id = $1 and plan_item_id = 'item-open' and shot = -1`, [PLAN]);
    expect(await stageOf("item-open")).toEqual({ stage: "completed", status: "done", shot: -1 });
    await db.query(`update public.plan_tasks set status = 'open' where plan_id = $1 and plan_item_id = 'item-open' and shot = -1`, [PLAN]);
    expect((await stageOf("item-open")).stage).toBe("assigned");
  });
});

describe("row rules", () => {
  it("still let only the workspace's people read tasks", async () => {
    for (const who of [U.O, U.AD, U.M]) {
      const rows = await rowsAs<{ plan_id: string }>(db, as(who), `select plan_id from public.plan_tasks`);
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((r) => r.plan_id === PLAN)).toBe(true);
    }
    for (const who of [U.A, U.N]) expect(await rowsAs(db, as(who), `select id from public.plan_tasks`)).toEqual([]);
    expect((await rowsAs<{ plan_id: string }>(db, as(U.B), `select plan_id from public.plan_tasks`)).map((r) => r.plan_id)).toEqual([PLAN_B]);
  });

  it("still let nobody write tasks from a session", async () => {
    for (const who of [U.O, U.AD, U.M]) {
      expect((await refused(db, as(who), `update public.plan_tasks set stage = 'approved' where plan_id = $1`, [PLAN])).refused).toBe(true);
      expect((await refused(db, as(who), `insert into public.plan_tasks (user_id, workspace_id, plan_id, plan_item_id, title, assignee_id, shot) values ($1, $2, $3, 'x', 'x', $4, 5)`, [U.O, W.W1, PLAN, who])).refused).toBe(true);
    }
  });

  it("keep the stage function out of reach of sessions", async () => {
    expect((await refused(db, as(U.M), `select public.plan_tasks_keep_status()`)).refused).toBe(true);
  });
});
