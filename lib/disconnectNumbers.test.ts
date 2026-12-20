// Disconnecting deletes a test post's numbers before the connection that finds them. When the account can't be read or
// the delete fails, nothing is removed and the person is told, instead of "done" with numbers nobody can find again.
import { beforeEach, describe, expect, it, vi } from "vitest";

const { drop, state } = vi.hoisted(() => ({ drop: vi.fn(), state: { readError: null as object | null, removed: [] as string[], failing: "", patched: [] as object[] } }));
const db = { from: (table: string) => ({
  select: () => { const q = { eq: () => q, maybeSingle: async () => ({ data: null, error: null }), then: (r: (v: unknown) => void) => r(state.readError ? { data: null, error: state.readError } : { data: [{ ig_user_id: "acc", is_active: true, page_id: "acc", channel_id: "acc", open_id: "acc" }], error: null }) }; return q; },
  delete: () => { state.removed.push(table); const q = { eq: () => q, in: () => q, then: (r: (v: unknown) => void) => Promise.resolve(state.failing === table ? { error: { message: "timeout" }, count: null } : { error: null, count: 1 }).then(r) }; return q; },
  update: (patch: object) => { state.patched.push(patch); const q = { eq: () => q, then: (r: (v: unknown) => void) => Promise.resolve({ error: null }).then(r) }; return q; },
  insert: async (row: object) => { inserted.push(row); return { error: null }; },
}) };
const inserted: object[] = [];
vi.mock("@/lib/growthEngine/store", () => ({ dropExperimentPosts: drop }));
vi.mock("./growthEngine/store", () => ({ dropExperimentPosts: drop }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "u" } } }) } }) }));
vi.mock("@/lib/context", () => ({ resolveContext: async () => ({ client: db, ownerId: "u", workspace: { id: "w" } }), can: () => true, forbiddenCopy: () => "" }));
vi.mock("@/lib/platformSnapshots", () => ({ dropPlatformHistory: async () => 0 }));
vi.mock("@/lib/contacts/server", () => ({ dropCommenters: async () => 0 }));

const ROUTES = { instagram: () => import("@/app/api/auth/instagram/disconnect/route"), facebook: () => import("@/app/api/auth/facebook/disconnect/route"), youtube: () => import("@/app/api/auth/youtube/disconnect/route"), tiktok: () => import("@/app/api/auth/tiktok/disconnect/route") };
const call = async (p: keyof typeof ROUTES) => ((await ROUTES[p]()).POST as (r: Request) => Promise<Response>)(new Request("http://x", { method: "POST" }));

beforeEach(() => { state.readError = null; state.removed = []; state.failing = ""; state.patched = []; inserted.length = 0; drop.mockReset().mockResolvedValue(1); });

describe.each(Object.keys(ROUTES) as (keyof typeof ROUTES)[])("disconnecting %s", (p) => {
  it("deletes the numbers first, then the connection", async () => {
    drop.mockImplementation(async () => { expect(state.removed).toEqual([]); return 1; });
    expect((await call(p)).status).toBe(200);
    expect(drop).toHaveBeenCalledWith("u", p, ["acc"]);
    expect(state.removed).toContain(`${p}_connections`);
  });
  it("stops when the numbers can't be deleted", async () => {
    drop.mockRejectedValue({ message: "timeout" });
    expect((await call(p)).status).toBe(500);
    expect(state.removed).toEqual([]);
  });
  it("stops when it can't read which account it is", async () => {
    state.readError = { message: "timeout" };
    expect((await call(p)).status).toBe(500);
    expect(state.removed).toEqual([]);
  });
});

describe("Meta's deletion request", () => {
  const run = async () => (await import("./metaDeletion")).deleteMetaUserData(db as never, "fb1", "facebook");
  it("is recorded as completed only when everything went", async () => {
    await run();
    expect(inserted[0]).toMatchObject({ status: "completed", removed: { growth_experiment_posts: 2, facebook_connections: 1 } });
  });
  it("is recorded as incomplete, with the Page's connection kept to find the rest", async () => {
    drop.mockRejectedValue({ message: "timeout" });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await run();
    expect(inserted[0]).toMatchObject({ status: "incomplete", completed_at: null });
    expect(state.removed).toContain("instagram_connections");
    expect(state.removed).not.toContain("facebook_connections");
    expect(state.patched).toContainEqual(expect.objectContaining({ access_token: null, profile: null, media: null })); // the token goes either way
  });
  it.each(["instagram_connections", "reel_history", "platform_snapshots", "facebook_connections"])("isn't called completed when %s can't be deleted", async (table) => {
    state.failing = table;
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await run();
    expect(inserted[0]).toMatchObject({ status: "incomplete" });
  });
});
