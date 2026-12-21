// A clip job's brand: the workspace is read, and only a second, non-default brand overrides the account's profile.
// The Clipper used to pass the bare workspace id, which blanked the brand for every job (lib/clipper/brand.ts).
import { beforeEach, describe, expect, it, vi } from "vitest";

const account = { niche: "Pizza", brand_name: "Salvo's", goals: null, brand_detail: { voice: "Warm" }, platforms: null, account_connected: true };
let ws: { id: string; isDefault: boolean; niche: string | null; brand_name: string | null; goals: string | null; brand_detail: unknown } | null = null;
const asked: unknown[] = [];

vi.mock("@/lib/workspaces", () => ({ getWorkspace: async () => ws }));
vi.mock("@/lib/profile", () => ({
  getProfile: async (_svc: unknown, _user: string, brandWs: typeof ws) => {
    asked.push(brandWs);
    return brandWs ? { ...account, niche: brandWs.niche, brand_name: brandWs.brand_name, goals: brandWs.goals, brand_detail: brandWs.brand_detail } : account;
  },
}));

const { jobProfile } = await import("./brand");

beforeEach(() => { ws = null; asked.length = 0; });

describe("the brand a clip job is for", () => {
  it("is the second brand's own, for a job in a non-default workspace", async () => {
    ws = { id: "w2", isDefault: false, niche: "Social media software", brand_name: "Socia", goals: null, brand_detail: { voice: "Professional" } };
    const p = await jobProfile({}, { user_id: "u1", workspace_id: "w2" });
    expect(p?.brand_name).toBe("Socia");
    expect(p?.niche).toBe("Social media software");
  });

  it("is the account's profile for a job in the default workspace, never a blank brand", async () => {
    ws = { id: "w1", isDefault: true, niche: null, brand_name: null, goals: null, brand_detail: null };
    const p = await jobProfile({}, { user_id: "u1", workspace_id: "w1" });
    expect(asked).toEqual([null]);
    expect(p?.brand_name).toBe("Salvo's");
  });

  it("is the account's profile when the job has no workspace or the workspace is gone", async () => {
    expect((await jobProfile({}, { user_id: "u1", workspace_id: null }))?.brand_name).toBe("Salvo's");
    expect((await jobProfile({}, { user_id: "u1", workspace_id: "gone" }))?.brand_name).toBe("Salvo's");
    expect(asked).toEqual([null, null]);
  });
});
