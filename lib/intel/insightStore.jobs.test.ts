// The insight runs' job records (lib/intel/insightStore.ts startJob, finishJob) are written by the service role, never
// the person's session (supabase/intelligence-jobs-server-only.sql takes those writes away), and only after the
// check the table's owner policy made, done in code: the brand's owner, or an Admin the owner invited into that very
// workspace. A Member, and anyone from another workspace, get no record written. Stand-ins only.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb, filterOf, type Q } from "../backgroundAi/fakeDb.test-util";

let svc: ReturnType<typeof fakeDb>;
vi.mock("../supabase/service", () => ({ createServiceClient: () => svc }));

const { startJob, finishJob, mayRecordRun } = await import("./insightStore");

const A = "aaaaaaaa-0000-4000-8000-000000000001";
const B = "bbbbbbbb-0000-4000-8000-000000000002";
const O = "cccccccc-0000-4000-8000-000000000003";
const AD = "dddddddd-0000-4000-8000-000000000004";
const M = "eeeeeeee-0000-4000-8000-000000000005";
const WA = "aaaaaaaa-1111-4000-8000-000000000001";
const WB = "bbbbbbbb-1111-4000-8000-000000000002";
const W1 = "cccccccc-1111-4000-8000-000000000003";
const WORKSPACES: Record<string, string> = { [WA]: A, [WB]: B, [W1]: O };
const MEMBERS = [{ workspace_id: W1, user_id: AD, role: "admin" }, { workspace_id: W1, user_id: M, role: "member" }];

/** The person's own session: it must never be used to write a job record. */
const session = { from: () => { throw new Error("the person's session wrote a job record"); } };
const ctx = (viewerId: string, ownerId: string, ws: string | null) =>
  ({ viewerId, ownerId, workspace: ws ? { id: ws } : null, role: viewerId === ownerId ? "owner" : "admin", client: session, isOwner: viewerId === ownerId }) as never;

const writes = () => svc.log.filter((q) => q.table === "intelligence_jobs" && (q.op === "insert" || q.op === "update"));

beforeEach(() => {
  svc = fakeDb((q: Q) => {
    if (q.table === "workspaces") {
      const id = filterOf(q, "id") as string;
      return { data: WORKSPACES[id] === filterOf(q, "owner_id") ? { id } : null, error: null };
    }
    if (q.table === "workspace_members") {
      const m = MEMBERS.find((x) => x.workspace_id === filterOf(q, "workspace_id") && x.user_id === filterOf(q, "user_id"));
      return { data: m ? { role: m.role } : null, error: null };
    }
    if (q.table === "intelligence_jobs" && q.op === "insert") return { data: { id: "job-1" }, error: null };
    return undefined;
  });
});

describe("who may record an insight run", () => {
  it("the owner, in their own workspace or before workspaces: recorded through the service role", async () => {
    expect(await startJob(ctx(A, A, WA), "refresh_insights", "manual")).toBe("job-1");
    await finishJob(ctx(A, A, WA), "job-1", { ok: true, result: { found: 1 } });
    expect(writes().map((q) => q.op)).toEqual(["insert", "update"]);
    expect(writes()[0].payload).toMatchObject({ user_id: A, workspace_id: WA, kind: "refresh_insights", status: "running" });
    expect(filterOf(writes()[1], "user_id")).toBe(A);
    expect(filterOf(writes()[1], "workspace_id")).toBe(WA);
    expect(await startJob(ctx(A, A, null), "refresh_insights", "cron")).toBe("job-1");
  });

  it("an Admin the owner invited into that workspace: recorded for the owner's brand", async () => {
    expect(await mayRecordRun(svc, ctx(AD, O, W1))).toBe(true);
    expect(await startJob(ctx(AD, O, W1), "refresh_insights", "manual")).toBe("job-1");
    expect(writes()[0].payload).toMatchObject({ user_id: O, workspace_id: W1 });
  });

  it("a Member: no record written", async () => {
    expect(await mayRecordRun(svc, ctx(M, O, W1))).toBe(false);
    expect(await startJob(ctx(M, O, W1), "refresh_insights", "manual")).toBeNull();
    await finishJob(ctx(M, O, W1), "job-1", { ok: false, error: "x" });
    expect(writes()).toEqual([]);
  });

  it("another workspace's person: nothing written, as the owner of a workspace that isn't theirs or as a guest of one they aren't in", async () => {
    for (const c of [ctx(B, A, WA), ctx(B, B, WA), ctx(AD, O, WB), ctx(B, O, W1), ctx(B, A, null)]) {
      expect(await mayRecordRun(svc, c)).toBe(false);
      expect(await startJob(c, "refresh_insights", "manual")).toBeNull();
      await finishJob(c, "job-1", { ok: true, result: {} });
    }
    expect(writes()).toEqual([]);
  });

  it("a database that can't answer: refused", async () => {
    svc = fakeDb(() => ({ data: null, error: { message: "down" } }));
    expect(await mayRecordRun(svc, ctx(A, A, WA))).toBe(false);
    expect(await mayRecordRun(svc, ctx(AD, O, W1))).toBe(false);
  });
});
