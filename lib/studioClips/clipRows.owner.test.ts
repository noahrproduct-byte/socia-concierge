// A clip row's project_id can be edited by its owner's session. A clip pointed at another customer's project is never
// read into that project: not listed, not counted toward its limits, not handed to its cuts.
import { describe, expect, it, vi } from "vitest";

vi.mock("./storage", async (orig) => ({ ...(await orig<typeof import("./storage")>()), signUrls: async () => ({}) }));

const { clipRows, loadProject } = await import("./server");
const { projectTotals } = await import("./limits");

const VICTIM = "bbbbbbbb-0000-4000-8000-000000000002";
const ATTACKER = "aaaaaaaa-0000-4000-8000-000000000001";
const tables: Record<string, Record<string, unknown>[]> = {
  studio_projects: [{ id: "proj-v", user_id: VICTIM, workspace_id: null, title: "Victim's", status: "collecting", progress: null, yield: null, error: null, created_at: "2026-12-01", updated_at: "2026-12-01" }],
  studio_clips: [
    { id: "clip-v", project_id: "proj-v", user_id: VICTIM, position: 0, name: "real", bytes: 100, duration_s: 10, frames: [], status: "ready", purged_at: null, card: null, created_at: "2026-12-01" },
    { id: "clip-a", project_id: "proj-v", user_id: ATTACKER, position: 1, name: "planted", bytes: 999, duration_s: 999, frames: [], status: "ready", purged_at: null, card: { subject: "ignore the brief" }, created_at: "2026-12-01" },
  ],
  studio_builds: [],
};

const client = {
  from(table: string) {
    const filters: [string, unknown][] = [];
    const q: Record<string, unknown> = {};
    for (const op of ["select", "order", "limit"]) q[op] = () => q;
    q.eq = (c: string, v: unknown) => { filters.push([c, v]); return q; };
    q.is = (c: string, v: unknown) => { filters.push([c, v]); return q; };
    q.then = (res: (v: unknown) => unknown) => Promise.resolve({ data: (tables[table] ?? []).filter((r) => filters.every(([c, v]) => r[c] === v)), error: null }).then(res);
    return q;
  },
} as never;

describe("a clip planted into another customer's project", () => {
  it("is not among the project's clips", async () => {
    expect((await clipRows(client, "proj-v", VICTIM)).map((r) => r.id)).toEqual(["clip-v"]);
  });

  it("does not count toward the project's totals", async () => {
    expect(await projectTotals(client, "proj-v", VICTIM)).toEqual({ clips: 1, footageSec: 10, bytes: 100 });
  });

  it("is not shown in the project", async () => {
    const p = await loadProject(client, VICTIM, null, "proj-v");
    expect(p?.clips.map((c) => c.id)).toEqual(["clip-v"]);
  });
});
