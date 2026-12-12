import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));

import { buildMissing, otherWorkspaceCopy, projectMissing } from "./auth";

/** A client whose tables answer with fixed rows, whatever is filtered. */
function client(rows: Record<string, unknown[]>) {
  const q = (table: string) => {
    const b: Record<string, unknown> = {};
    for (const k of ["select", "eq"]) b[k] = () => b;
    b.limit = async () => ({ data: rows[table] ?? [], error: null });
    b.maybeSingle = async () => ({ data: (rows[table] ?? [])[0] ?? null, error: null });
    return b;
  };
  return { from: q };
}
const ctx = (over: Record<string, unknown>, rows: Record<string, unknown[]>) => ({ viewerId: "u", ownerId: "u", isOwner: true, role: "owner", workspace: { id: "ws-salvos", name: "Salvo's Pizza" }, client: client(rows), ...over }) as never;

describe("a project the active workspace can't see (Noah, 2026-11-29)", () => {
  it("tells the owner which workspace the video is in and how to get back", async () => {
    const res = await projectMissing(ctx({}, { studio_projects: [{ workspace_id: "ws-socia" }], workspaces: [{ name: "Socia" }] }), "p1");
    const j = await res.json();
    expect(res.status).toBe(404);
    expect(j.code).toBe("other_workspace");
    expect(j.error).toBe("This video is in your Socia workspace, but your account is now on Salvo's Pizza. The workspace was switched in another tab or on another device. Switch back to Socia in the menu at the top, then try again. Your clips are still there.");
  });
  it("gives the plain answer when the project really is gone, or is in this workspace", async () => {
    for (const rows of [{ studio_projects: [] }, { studio_projects: [{ workspace_id: "ws-salvos" }] }]) {
      const j = await (await projectMissing(ctx({}, rows), "p1")).json();
      expect(j).toEqual({ error: "That project does not exist." });
    }
  });
  it("never names another workspace to someone who isn't the owner", async () => {
    const j = await (await projectMissing(ctx({ isOwner: false, viewerId: "member" }, { studio_projects: [{ workspace_id: "ws-socia" }], workspaces: [{ name: "Socia" }] }), "p1")).json();
    expect(j).toEqual({ error: "That project does not exist." });
  });
  it("does the same for one video", async () => {
    const j = await (await buildMissing(ctx({}, { studio_builds: [{ workspace_id: "ws-socia" }], workspaces: [{ name: "Socia" }] }), "b1")).json();
    expect(j.code).toBe("other_workspace");
    expect((await (await buildMissing(ctx({}, { studio_builds: [] }), "b1")).json()).error).toBe("That build does not exist.");
  });
  it("has words for a workspace whose name can't be read", () => {
    expect(otherWorkspaceCopy(null, "Salvo's Pizza")).toMatch(/^This video is in another of your workspaces, but your account is now on Salvo's Pizza\./);
    expect(otherWorkspaceCopy(null, "Salvo's Pizza")).not.toMatch(/—/);
  });
});
