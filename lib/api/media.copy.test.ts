// copyWorkspaceMedia copies a file named in a post's media list with the service role. That list can be edited by the
// owner's session, so only a file under the owner's or the caller's own folder is copied.
import { describe, expect, it } from "vitest";
import { copyWorkspaceMedia } from "./media";

const OWNER = "aaaaaaaa-0000-4000-8000-000000000001";
const VICTIM = "bbbbbbbb-0000-4000-8000-000000000002";
const media = [
  { id: "m-own", kind: "image", name: "own.jpg", path: `${OWNER}/posts/own.jpg` },
  { id: "m-planted", kind: "image", name: "x.jpg", path: `${VICTIM}/posts/secret.jpg` },
  { id: "m-trick", kind: "image", name: "y.jpg", path: `${OWNER}/../${VICTIM}/posts/secret.jpg` },
];
const q: Record<string, unknown> = {};
for (const op of ["select", "eq", "neq", "order", "limit"]) q[op] = () => q;
q.then = (res: (v: unknown) => unknown) => Promise.resolve({ data: [{ id: "p1", media }], error: null }).then(res);
const ctx = { client: { from: () => q }, ownerId: OWNER, viewerId: OWNER, workspace: null } as never;
const copied: string[] = [];
const svc = { storage: { from: () => ({ copy: async (from: string) => { copied.push(from); return { error: null }; }, getPublicUrl: (p: string) => ({ data: { publicUrl: `https://pub/${p}` } }) }) } } as never;

describe("copyWorkspaceMedia", () => {
  it("copies the owner's own file", async () => {
    expect((await copyWorkspaceMedia(ctx, svc, "m-own")).path).toMatch(new RegExp(`^${OWNER}/assistant/`));
    expect(copied).toEqual([`${OWNER}/posts/own.jpg`]);
  });
  it("refuses a file planted from someone else's folder, or a path with ..", async () => {
    await expect(copyWorkspaceMedia(ctx, svc, "m-planted")).rejects.toThrow("isn't in this Brand Workspace");
    await expect(copyWorkspaceMedia(ctx, svc, "m-trick")).rejects.toThrow("isn't in this Brand Workspace");
    expect(copied).toEqual([`${OWNER}/posts/own.jpg`]);
  });
});
