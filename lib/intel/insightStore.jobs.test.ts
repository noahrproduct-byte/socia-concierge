// Analysis job records are written by SOCIA's server (service role) for the
// signed-in owner, never through the person's session
// (supabase/competitor-snapshots-server-only.sql).
import { describe, expect, it } from "vitest";
import { finishJob, startJob } from "./insightStore";
import { withPrivateTables } from "../supabase/privateTables";
import type { Ctx } from "../context";

type Call = { via: "session" | "service"; table: string; op: string; args: unknown[] };

function fakeClient(via: Call["via"], calls: Call[]) {
  return {
    from(table: string) {
      const q: Record<string, unknown> = {};
      for (const op of ["select", "eq", "is", "insert", "update", "single", "limit"]) {
        q[op] = (...args: unknown[]) => { calls.push({ via, table, op, args }); return q; };
      }
      q.then = (res: (v: unknown) => unknown) => Promise.resolve({ data: { id: "job-1" }, error: null }).then(res);
      return q;
    },
  };
}

describe("job records", () => {
  const calls: Call[] = [];
  const client = withPrivateTables(fakeClient("session", calls) as never, () => fakeClient("service", calls) as never);
  const ctx = { viewerId: "owner-a", ownerId: "owner-a", workspace: { id: "ws-a" }, role: "owner", client, isOwner: true } as unknown as Ctx;

  it("are started and finished through the service role, for the owner and brand only", async () => {
    expect(await startJob(ctx, "refresh_insights", "manual")).toBe("job-1");
    await finishJob(ctx, "job-1", { ok: true, result: { n: 1 } });
    expect(calls.filter((c) => c.via === "session")).toEqual([]);
    const ins = calls.find((c) => c.op === "insert")!;
    expect(ins.table).toBe("intelligence_jobs");
    expect(ins.args[0]).toMatchObject({ user_id: "owner-a", workspace_id: "ws-a", kind: "refresh_insights" });
    const filters = calls.filter((c) => c.op === "eq").map((c) => c.args);
    expect(filters).toContainEqual(["user_id", "owner-a"]);
    expect(filters).toContainEqual(["workspace_id", "ws-a"]);
    expect(filters).toContainEqual(["id", "job-1"]);
  });
});
