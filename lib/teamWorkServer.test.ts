// Filming tasks on the server (lib/teamWorkServer.ts): handing out a video or one shot, the stages each role may set,
// footage recording when it came in, and every read and write held to the viewer's own workspace.

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 30_000 });

// ------------------------------------------------------------ a small in-memory database

type Row = Record<string, unknown>;
const tables: Record<string, Row[]> = {};
let nextId = 1;

function query(table: string) {
  const filters: ((r: Row) => boolean)[] = [];
  let op: { kind: "select" } | { kind: "update"; patch: Row } | { kind: "insert"; rows: Row[] } | { kind: "delete" } = { kind: "select" };
  let lim = Infinity;
  const rows = () => (tables[table] ??= []);
  const run = (): { data: unknown; error: unknown } => {
    if (op.kind === "insert") {
      const made = op.rows.map((r) => ({ id: `t${nextId++}`, shot: -1, stage: "assigned", ...r }));
      rows().push(...made);
      return { data: made, error: null };
    }
    const hit = rows().filter((r) => filters.every((f) => f(r)));
    if (op.kind === "update") { const p = op.patch; hit.forEach((r) => Object.assign(r, p)); return { data: hit, error: null }; }
    if (op.kind === "delete") { tables[table] = rows().filter((r) => !hit.includes(r)); return { data: hit, error: null }; }
    return { data: hit.slice(0, lim), error: null };
  };
  const b: Record<string, unknown> = {
    select: () => b,
    eq: (k: string, v: unknown) => { filters.push((r) => r[k] === v); return b; },
    in: (k: string, vs: unknown[]) => { filters.push((r) => vs.includes(r[k])); return b; },
    is: (k: string, v: unknown) => { filters.push((r) => (r[k] ?? null) === v); return b; },
    not: () => b, gte: () => b, order: () => b,
    limit: (n: number) => { lim = n; return b; },
    update: (patch: Row) => { op = { kind: "update", patch }; return b; },
    insert: (r: Row | Row[]) => { op = { kind: "insert", rows: Array.isArray(r) ? r : [r] }; return b; },
    upsert: (r: Row) => { op = { kind: "insert", rows: [r] }; return b; },
    delete: () => { op = { kind: "delete" }; return b; },
    maybeSingle: async () => { const r = run(); return { data: Array.isArray(r.data) ? r.data[0] ?? null : r.data, error: r.error }; },
    single: async () => { const r = run(); const d = Array.isArray(r.data) ? r.data[0] ?? null : r.data; return { data: d, error: r.error ?? (d ? null : { message: "no row" }) }; },
    then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(run()).then(res, rej),
  };
  return b;
}
const svc = { from: (t: string) => query(t), auth: { admin: { getUserById: async () => ({ data: { user: { email: "owner@example.com" } } }) } } };

const bells: { recipientId?: string; title: string }[] = [];
vi.mock("./supabase/service", () => ({ createServiceClient: () => svc }));
vi.mock("./entitlements", async (orig) => ({ ...(await orig<typeof import("./entitlements")>()), getEntitlements: async () => ({ plan: "growth" }), canUseFeature: () => true }));
vi.mock("./team", async (orig) => ({ ...(await orig<typeof import("./team")>()), listMembers: async () => [
  { userId: "admin-1", role: "admin", email: "admin@example.com" },
  { userId: "member-1", role: "member", email: "umar@example.com" },
  { userId: "member-2", role: "member", email: "sara@example.com" },
] }));
vi.mock("./alerts", () => ({ recordAlerts: async (_c: unknown, _o: unknown, a: { recipientId?: string; title: string }[]) => { bells.push(...a); } }));
vi.mock("./approvals", () => ({ approveOnSchedule: async () => undefined, postTitle: async () => "A post" }));

const { assignTask, setTaskStage, setTaskStatus, footageAdded, listTasks, myTasks, } = await import("./teamWorkServer");

const WS = { id: "ws-1", name: "Brand", isDefault: false, ownerId: "owner-1" };
const ctxAs = (viewerId: string, role: "owner" | "admin" | "member") => ({ viewerId, ownerId: "owner-1", workspace: WS, role, client: svc, isOwner: role === "owner" }) as never;
const OWNER = ctxAs("owner-1", "owner");
const ADMIN = ctxAs("admin-1", "admin");
const UMAR = ctxAs("member-1", "member");
const SARA = ctxAs("member-2", "member");
const PLAN = "plan-1";
const ITEM = "item-aaaaaaaa";

beforeEach(() => {
  for (const k of Object.keys(tables)) delete tables[k];
  bells.length = 0;
  tables.plans = [
    { id: PLAN, user_id: "owner-1", workspace_id: "ws-1", data: { weeklyPlan: [{ id: ITEM, day: "Thursday", title: "Walk in through the door", beats: [{ label: "Open", show: "The door" }, { label: "Demo", show: "The product in hand", say: "This is it" }] }] } },
    { id: "plan-other", user_id: "owner-2", workspace_id: "ws-2", data: { weeklyPlan: [{ id: ITEM, day: "Monday", title: "Not yours" }] } },
  ];
});

const give = (ctx = OWNER, over: Record<string, unknown> = {}) => assignTask(svc as never, ctx, { planId: PLAN, itemId: ITEM, assigneeId: "member-1", ...over });

describe("handing out work", () => {
  it("gives a whole video or one shot, and names the shot", async () => {
    const v = await give();
    const s = await give(OWNER, { shot: 1, assigneeId: "member-2" });
    expect(v.ok && v.task).toMatchObject({ shot: -1, stage: "assigned", assigneeId: "member-1" });
    expect(s.ok && s.task).toMatchObject({ shot: 1, shotLabel: "Demo", stage: "assigned", assigneeId: "member-2" });
    expect(bells.map((b) => b.recipientId)).toEqual(["member-1", "member-2"]);
  });

  it("refuses members, shots that aren't in the post, and plans of another workspace", async () => {
    expect(await give(UMAR)).toMatchObject({ ok: false, status: 403 });
    expect(await give(OWNER, { shot: 5 })).toMatchObject({ ok: false, status: 404 });
    expect(await assignTask(svc as never, OWNER, { planId: "plan-other", itemId: ITEM, assigneeId: "member-1" })).toMatchObject({ ok: false, status: 404 });
    expect(await give(OWNER, { assigneeId: "stranger" })).toMatchObject({ ok: false, status: 400 });
  });

  it("starts again for a new person and keeps the stage for the same one", async () => {
    const v = await give();
    if (!v.ok) throw new Error("not given");
    await setTaskStage(svc as never, UMAR, v.task.id, "in_progress");
    const same = await give(OWNER, { note: "Film it before noon" });
    expect(same.ok && same.task.stage).toBe("in_progress");
    const other = await give(OWNER, { assigneeId: "member-2" });
    expect(other.ok && other.task).toMatchObject({ stage: "assigned", assigneeId: "member-2" });
  });
});

describe("the stages", () => {
  const given = async () => { const v = await give(); if (!v.ok) throw new Error("not given"); return v.task.id; };

  it("lets the person send footage for review, which tells the owner, never approving it themselves", async () => {
    const id = await given();
    bells.length = 0;
    expect(await setTaskStage(svc as never, UMAR, id, "footage_uploaded")).toMatchObject({ ok: true, task: { stage: "footage_uploaded", status: "open" } });
    expect(bells.map((b) => b.recipientId)).toEqual(["owner-1"]);
    expect(bells[0].title).toMatch(/^Footage to review/);
    expect(await setTaskStage(svc as never, UMAR, id, "approved")).toMatchObject({ ok: false, status: 403 });
  });

  it("lets the owner or an admin ask for changes with a note, which the person sees", async () => {
    const id = await given();
    await setTaskStage(svc as never, UMAR, id, "footage_uploaded");
    expect(await setTaskStage(svc as never, ADMIN, id, "needs_changes", "")).toMatchObject({ ok: false, status: 409 });
    bells.length = 0;
    const r = await setTaskStage(svc as never, ADMIN, id, "needs_changes", "Film it closer to the counter");
    expect(r).toMatchObject({ ok: true, task: { stage: "needs_changes", reviewNote: "Film it closer to the counter", reviewedBy: "admin-1" } });
    expect(bells.map((b) => b.recipientId)).toEqual(["member-1"]);
    const mine = await myTasks(UMAR);
    expect(mine.tasks[0]).toMatchObject({ stage: "needs_changes", reviewNote: "Film it closer to the counter" });
  });

  it("keeps approval of the footage apart from the post: status is done, nothing else is written", async () => {
    const id = await given();
    await setTaskStage(svc as never, UMAR, id, "footage_uploaded");
    const r = await setTaskStage(svc as never, OWNER, id, "approved");
    expect(r).toMatchObject({ ok: true, task: { stage: "approved", status: "done" } });
    expect(tables.scheduled_posts ?? []).toEqual([]);
    expect(tables.post_approvals ?? []).toEqual([]);
  });

  it("lets nobody else move someone's task", async () => {
    const id = await given();
    expect(await setTaskStage(svc as never, SARA, id, "in_progress")).toMatchObject({ ok: false, status: 403 });
  });

  it("keeps the old done and open working", async () => {
    const id = await given();
    expect(await setTaskStatus(svc as never, UMAR, id, "done", "Sent on WhatsApp")).toMatchObject({ ok: true, task: { stage: "completed", status: "done", doneNote: "Sent on WhatsApp" } });
    expect(await setTaskStatus(svc as never, UMAR, id, "open")).toMatchObject({ ok: false, status: 403 });
    expect(await setTaskStatus(svc as never, OWNER, id, "open")).toMatchObject({ ok: true, task: { stage: "assigned", status: "open" } });
  });
});

describe("footage coming in", () => {
  it("records when, and starts the viewer's own task for that shot, or for the whole video", async () => {
    await give(OWNER, { shot: 1 });
    await give(OWNER, { assigneeId: "member-2" });
    await footageAdded(UMAR, PLAN, [{ itemId: ITEM, shot: 1 }]);
    const tasks = await listTasks(svc as never, OWNER, { planId: PLAN });
    const shot = tasks.find((t) => t.shot === 1)!;
    const whole = tasks.find((t) => t.shot === -1)!;
    expect(shot).toMatchObject({ stage: "in_progress", assigneeId: "member-1" });
    expect(shot.footageAt).toBeTruthy();
    expect(whole).toMatchObject({ stage: "assigned", footageAt: null });
    // Sara has the whole video: footage on shot 0 counts for her.
    await footageAdded(SARA, PLAN, [{ itemId: ITEM, shot: 0 }]);
    expect((await listTasks(svc as never, OWNER, { planId: PLAN })).find((t) => t.shot === -1)).toMatchObject({ stage: "in_progress" });
  });
});

describe("Home", () => {
  it("lists only the viewer's own tasks in this workspace, with what to film for a shot", async () => {
    await give(OWNER, { shot: 1 });
    await give(OWNER, { assigneeId: "member-2" });
    tables.plan_tasks.push({ id: "elsewhere", user_id: "owner-2", workspace_id: "ws-2", plan_id: "plan-other", plan_item_id: ITEM, title: "Not yours", assignee_id: "member-1", status: "open", stage: "assigned", shot: -1, created_at: "2026-12-01T00:00:00Z" });
    const { tasks } = await myTasks(UMAR);
    expect(tasks.map((t) => t.title)).toEqual(["Walk in through the door"]);
    expect(tasks[0]).toMatchObject({ shot: 1, shotShow: "The product in hand", shotSay: "This is it" });
    expect(tasks[0].planHref).toBe(`/plan?plan=${PLAN}&post=${ITEM}&shot=1`);
  });

  it("keeps approved footage on the list until it is completed, and gives no directions for a shot rewritten since", async () => {
    await give(OWNER, { shot: 1 });
    Object.assign(tables.plan_tasks[0], { stage: "approved", status: "done" });
    expect((await myTasks(UMAR)).tasks[0]).toMatchObject({ stage: "approved", shotShow: "The product in hand" });
    const post = (tables.plans[0].data as { weeklyPlan: { beats: unknown[] }[] }).weeklyPlan[0];
    post.beats[1] = { label: "Price", show: "The price tag" };
    expect((await myTasks(UMAR)).tasks[0]).toMatchObject({ shotShow: null, shotSay: null });
  });
});

describe("footage after a review", () => {
  it("never moves a task back that was sent for review in the meantime", async () => {
    await give(OWNER, { shot: 1 });
    const row = tables.plan_tasks[0];
    // footageAdded read the task as assigned; by the time it writes, it was sent for review.
    const realFrom = svc.from;
    let sent = false;
    svc.from = (t: string) => {
      const q = realFrom(t) as Record<string, unknown>;
      if (t === "plan_tasks" && !sent) {
        const update = q.update as (p: unknown) => unknown;
        q.update = (p: unknown) => { sent = true; Object.assign(row, { stage: "footage_uploaded" }); return update(p); };
      }
      return q as never;
    };
    try {
      await footageAdded(UMAR, PLAN, [{ itemId: ITEM, shot: 1 }]);
    } finally {
      svc.from = realFrom;
    }
    expect(row.stage).toBe("footage_uploaded");
  });
});
