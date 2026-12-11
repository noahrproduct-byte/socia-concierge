// A niche-scan job (or a playbook key) naming a workspace its user does not own runs nothing, and a workspaces read
// that fails decides nothing (ctxLookup). The job's own state, kind, steps and queue are checked by main's signed-state
// rules (lib/nicheScan/run.ts runSlice), tested with them.
import { beforeEach, describe, expect, it, vi } from "vitest";

const ME = "aaaaaaaa-0000-4000-8000-000000000001";
const OTHER = "bbbbbbbb-0000-4000-8000-000000000002";
const state = { wsFails: false };

const svc = { from: () => ({}) };
vi.mock("../supabase/service", () => ({ createServiceClient: () => svc }));
vi.mock("../workspaces", async (orig) => ({
  ...(await orig<typeof import("../workspaces")>()),
  workspacesByIdsRead: async (_s: unknown, ids: string[]) => (state.wsFails ? null : new Map(ids.map((id) => [id, { id, ownerId: id === "ws-mine" || id === "ws-paused" ? ME : OTHER, suspended: id === "ws-paused", name: "x" }]))),
}));

const { ctxFor, ctxLookup } = await import("./run");

beforeEach(() => { state.wsFails = false; });

describe("ctxFor / ctxLookup", () => {
  it("refuses a workspace the user does not own, and logs it", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await ctxFor(svc, ME, "ws-theirs")).toBeNull();
    expect(await ctxLookup(svc, ME, "ws-theirs")).toEqual({ ctx: null, unreadable: false });
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
  it("runs as the owner in the owner's own workspace, and in the default brand; a paused brand gets no context", async () => {
    expect((await ctxFor(svc, ME, "ws-mine"))?.workspace?.id).toBe("ws-mine");
    expect((await ctxFor(svc, ME, null))?.ownerId).toBe(ME);
    expect(await ctxLookup(svc, ME, "ws-paused")).toEqual({ ctx: null, unreadable: false });
  });
  it("a workspaces read that fails is unreadable, not \"not yours\": nothing is decided this run", async () => {
    state.wsFails = true;
    expect(await ctxLookup(svc, ME, "ws-mine")).toEqual({ ctx: null, unreadable: true });
  });
});
