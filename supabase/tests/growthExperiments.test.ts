// Experiments and their test posts (supabase/growth-experiments.sql): the owner reads their own rows, nobody writes
// from a browser, and the store's own code fills them through a client that speaks to this database. Runs twice.
import { beforeAll, describe, expect, it } from "vitest";
import { dropExperimentPosts, dueReading, pastQuestions, recordExperiments, weekNumbers, type TestPostRead } from "../../lib/growthEngine/store";
import { evaluateExperiment } from "../../lib/experiments";
import type { GrowthStrategy } from "../../lib/strategy";
import { freshDatabase, refused, rowsAs, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U, W } from "./seed";

let db: Db;
const svc = () => pgClient(db, { role: "service_role" });
const as = (uid: string) => ({ role: "authenticated", uid }) as const;
const DAY = 86_400_000, OUT = "2026-12-01T09:00:00.000Z";
const at = (days: number) => new Date(Date.parse(OUT) + days * DAY);
const post = (o: Partial<TestPostRead> = {}): TestPostRead => ({ experimentId: "eabc1", version: "a", scheduledPostId: null, platform: "instagram", externalId: "m1", publishedAt: OUT, trial: false, value: 40, account: "ig-a", readAt: at(1).toISOString(), ...o });
const strategy = (ids: string[]): GrowthStrategy => ({ v: 1, primary_objective: "Grow", secondary_objectives: [], audience: "", pillars: [], frequency: { posts_per_week: 3, why: "" }, priorities: [], milestones: [], based_on: [], generated_at: OUT, edited_at: null,
  experiments: ids.map((id) => ({ id, status: "running", started_at: OUT, hypothesis: `Question ${id}`, test: "t", measure: "m", dimension: "hook", versions: [{ key: "a", label: "One", does: "" }, { key: "b", label: "Two", does: "" }] })) });
const ctx = { ownerId: U.A, workspace: { id: W.WA } } as never;
const record = (ids: string[], posts: TestPostRead[], day: number) => recordExperiments(ctx, strategy(ids), ids.map((id) => ({ id, hypothesis: id, status: "running", result: evaluateExperiment([]) })), posts, at(day), svc());

beforeAll(async () => { ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed }, rerun: ["growth-experiments.sql"] })); }, 180_000);

describe("dueReading", () => {
  it("keeps the reading nearest to each day, and only a real one", () => {
    expect(Object.keys(dueReading(post()))).toEqual(["day1"]);
    expect(dueReading(post({ readAt: at(5).toISOString() }))).toEqual({});
    expect(dueReading(post({ value: null }))).toEqual({});
    expect(dueReading(post({ readAt: null }))).toEqual({});
    const kept = { day7: { number: "interactions" as const, value: 50, at: at(6.2).toISOString() } };
    expect(dueReading(post({ readAt: at(7).toISOString(), value: 60 }), kept)).toMatchObject({ day7: { value: 60 } });
    expect(dueReading(post({ readAt: at(8.2).toISOString(), value: 70 }), kept)).toEqual({});
  });
});

describe("the record", () => {
  it("follows a post through its days and closes an experiment without deleting it", async () => {
    expect(await record(["eabc1"], [post()], 1)).toBe(true);
    await record(["eabc1"], [post({ value: 90, readAt: at(7).toISOString() })], 7);
    const [row] = (await db.query<{ day1: { value: number }; day3: null; day7: { value: number } }>(`select day1, day3, day7 from public.growth_experiment_posts`)).rows;
    expect(row).toMatchObject({ day1: { value: 40 }, day3: null, day7: { value: 90 } });
    expect((await weekNumbers(svc(), U.A, ["m1"])).get("instagram:m1")).toBe(90);
    expect((await weekNumbers(svc(), U.B, ["m1"])).size).toBe(0);

    await record(["eabc2"], [], 8);
    const rows = (await db.query<{ experiment_id: string; status: string }>(`select experiment_id, status from public.growth_experiments order by experiment_id`)).rows;
    expect(rows).toEqual([{ experiment_id: "eabc1", status: "replaced" }, { experiment_id: "eabc2", status: "running" }]);
    expect(await pastQuestions(svc(), U.A, W.WA)).toEqual(["Question eabc1"]); // no post ever tried eabc2
    expect(await recordExperiments(ctx, null, [], [], at(9), svc())).toBe(false);
    expect((await db.query(`select id from public.growth_experiments where status = 'running'`)).rows).toHaveLength(1);
  });

  it("keeps a known result and platform through a day nothing could be read", async () => {
    const e = strategy(["eabc7"]), known = { verdict: "supported", measured: 3 } as never;
    const row = (result: unknown) => [{ id: "eabc7", hypothesis: "h", status: "running", result: result as never }];
    await recordExperiments({ ownerId: U.B, workspace: null } as never, e, row({ ...evaluateExperiment([]), ...(known as object), tests: [{ multiplier: 2, platform: "instagram" }] }), [], at(9), svc());
    await recordExperiments({ ownerId: U.B, workspace: null } as never, e, row(evaluateExperiment([])), [], at(10), svc());
    expect((await db.query(`select platform, result->>'verdict' as verdict from public.growth_experiments where experiment_id = 'eabc7'`)).rows).toEqual([{ platform: "instagram", verdict: "supported" }]);
    expect(await pastQuestions(svc(), U.B, null)).toEqual(["Question eabc7"]);
  });

  it("keeps a YouTube post only under the channel it went out on", async () => {
    await db.query(`insert into public.youtube_connections (user_id, workspace_id, channel_id, access_token) values ($1, $2, 'UC-now', 'x') on conflict do nothing`, [U.A, W.WA]);
    const now = (await db.query<{ channel_id: string }>(`select channel_id from public.youtube_connections where user_id = $1 and workspace_id = $2`, [U.A, W.WA])).rows[0].channel_id;
    const yt = (externalId: string, account: string | null, readAt: string | null = at(1).toISOString()) => post({ experimentId: "eabc2", platform: "youtube", externalId, account, readAt });
    await record(["eabc2"], [yt("v1", now), yt("v2", "UC-before"), yt("v3", null), yt("v4", null, null)], 9);
    expect((await db.query(`select external_post_id, account_id from public.growth_experiment_posts where platform = 'youtube' order by 1`)).rows).toEqual([{ external_post_id: "v1", account_id: now }, { external_post_id: "v3", account_id: now }]);
    await dropExperimentPosts(U.A, "youtube", [now], svc());
  });

  it("says so when the numbers can't be deleted, and is fine before the SQL has run", async () => {
    const failing = (error: object) => { const q: Record<string, unknown> = { then: (r: (v: unknown) => void) => r({ count: null, error }) }; for (const k of ["delete", "eq", "in"]) q[k] = () => q; return { from: () => q }; };
    await expect(dropExperimentPosts(U.A, "youtube", ["x"], failing({ message: "timeout" }))).rejects.toMatchObject({ message: "timeout" });
    expect(await dropExperimentPosts(U.A, "youtube", ["x"], failing({ code: "PGRST205", message: "Could not find the table" }))).toBe(0);
  });

  it("keeps nothing it couldn't delete later, and deletes an account's numbers when it is disconnected", async () => {
    await record(["eabc2"], [post({ experimentId: "eabc2", externalId: "m2", account: null }), post({ experimentId: "eabc2", externalId: "m3" })], 9);
    const ids = async () => (await db.query<{ external_post_id: string }>(`select external_post_id from public.growth_experiment_posts order by 1`)).rows.map((r) => r.external_post_id);
    expect(await ids()).toEqual(["m1", "m3"]);
    await dropExperimentPosts(U.B, "instagram", ["ig-a"], svc());
    expect(await ids()).toEqual(["m1", "m3"]);
    await dropExperimentPosts(U.A, "instagram", ["ig-a"], svc());
    expect(await ids()).toEqual([]);
  });
});

describe("who can reach it", () => {
  it("lets only the owner read, and nobody write from a browser", async () => {
    expect(await rowsAs(db, as(U.A), `select id from public.growth_experiments`)).toHaveLength(2);
    // B has one experiment of their own and sees that one only.
    expect(await rowsAs(db, as(U.B), `select user_id, experiment_id from public.growth_experiments`)).toEqual([{ user_id: U.B, experiment_id: "eabc7" }]);
    for (const t of ["growth_experiments", "growth_experiment_posts"]) {
      expect((await refused(db, { role: "anon" }, `select id from public.${t}`)).refused).toBe(true);
      expect((await refused(db, as(U.A), `update public.${t} set updated_at = now()`)).refused).toBe(true);
      expect((await refused(db, as(U.A), `delete from public.${t}`)).refused).toBe(true);
    }
    expect((await refused(db, as(U.A), `insert into public.growth_experiments (user_id, experiment_id, hypothesis) values ($1, 'eabc9', 'x')`, [U.A])).refused).toBe(true);
  });
});

describe("from the plan to the answer", () => {
  it("reads each version a week after posting, through the plan, the Calendar and the daily readings", async () => {
    const { loadExperiments } = await import("../../lib/experimentsLoad");
    const PLAN = "aaaaaaaa-7777-4000-8000-000000000001";
    const weekly = Array.from({ length: 8 }, (_, i) => ({ day: `Test day ${i + 1}`, concept: `c${i}`, title: `Post ${i}`, hook: "h", format: "Reel", rationale: "", evidence: "", predictedPerformance: "", experiment: "eabc5", version: i % 2 ? "b" : "a" }));
    await db.query(`insert into public.plans (id, user_id, workspace_id, data) values ($1, $2, $3, $4)`, [PLAN, U.A, W.WA, JSON.stringify({ weeklyPlan: weekly })]);
    for (let i = 0; i < 8; i++) {
      const share = `aaaaaaaa-8888-4000-8000-00000000000${i}`, media = `reel-${i}`;
      await db.query(`insert into public.scheduled_posts (id, user_id, workspace_id, plan_id, plan_day, scheduled_at, caption, status, published_media_id) values ($1, $2, $3, $4, $5, $6, 'x', 'published', $7)`, [share, U.A, W.WA, PLAN, `Test day ${i + 1}`, OUT, media]);
      await db.query(`insert into public.post_destinations (post_id, user_id, workspace_id, platform, account_id, status, external_post_id, published_at) values ($1, $2, $3, 'instagram', 'ig-a', 'published', $4, $5)`, [share, U.A, W.WA, media, OUT]);
      // The week-old reading decides; version b's much larger later one must not.
      for (const [day, likes] of [[1, 5], [7, i % 2 ? 20 + i : 60 + i], [20, i % 2 ? 900 : 70]]) {
        await db.query(`insert into public.reel_history (user_id, ig_user_id, media_id, day, posted_at, retrieved_at, views, likes, comments, saved, shares) values ($1, 'ig-a', $2, $3, $4, $5, 1000, $6, 1, 1, 1)`, [U.A, media, at(day).toISOString().slice(0, 10), OUT, at(day).toISOString(), likes]);
      }
    }
    const read = () => loadExperiments(svc(), U.A, W.WA, strategy(["eabc5"]), at(25));
    const { rows: [r], posts } = await read();
    expect(r.result).toMatchObject({ verdict: "ahead", measured: 8, versions: { ahead: "a", platform: "instagram", trial: false } });
    expect(r.result.versions!.results.map((v) => v.typical)).toEqual([66, 27]);
    expect(posts).toHaveLength(8);
    expect(posts[1]).toMatchObject({ version: "b", externalId: "reel-1", trial: false });

    // One post was really a Trial Reel: it no longer stands beside the normal ones.
    await db.query(`update public.post_destinations set settings = '{"format": "reel", "trial": {"share": "manual"}}'::jsonb where external_post_id = 'reel-0'`);
    const t = await read();
    expect(t.posts.find((p) => p.externalId === "reel-0")!.trial).toBe(true);
    expect(t.rows[0].result).toMatchObject({ verdict: "too_early", measured: 7 });

    // A day on which Instagram didn't report every part of the number is no reading.
    await db.query(`update public.reel_history set saved = null where media_id = 'reel-2'`);
    expect((await read()).rows[0].result.measured).toBe(6);
  });

  it("fails when a read fails, instead of saying nothing was posted", async () => {
    const { loadExperiments } = await import("../../lib/experimentsLoad");
    const real = svc();
    const failed = { select: () => ({ eq: () => ({ in: () => ({ limit: async () => ({ data: null, error: { message: "timeout" } }) }) }) }) };
    const broken = { ...real, from: (t: string) => (t === "reel_history" ? failed : real.from(t)) };
    await expect(loadExperiments(broken as never, U.A, W.WA, strategy(["eabc5"]), at(25))).rejects.toMatchObject({ message: "timeout" });
  });
});
