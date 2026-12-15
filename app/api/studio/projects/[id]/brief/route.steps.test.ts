// A finishing-only prompt ("add captions") keeps the whole video and asks no model: its cut is in the step record all
// the same, under the video it made (lib/studioTrace/record.ts). Everything else the route calls is a stand-in.
import { expect, it, vi } from "vitest";

const ctx = { client: {}, ownerId: "owner-1", viewerId: "viewer-1", workspace: { id: "ws-1", name: "Brand", isDefault: false }, role: "owner" as const, isOwner: true };
vi.mock("@/lib/studioClips/auth", () => ({ studioRequest: async () => ({ ok: true, ctx }), requireMutate: () => null, isMissingTable: () => false, MIGRATION_HINT: "", projectMissing: () => null }));
vi.mock("@/lib/planGuard", () => ({ requireFeature: async () => ({ denied: null }), requireUsage: async () => ({ denied: null, release: async () => {} }) }));
vi.mock("@/lib/rateLimit", () => ({ perUserLimit: async () => null }));
vi.mock("@/lib/studioClips/cutMeter", () => ({ markCutCounted: async () => {} }));
vi.mock("@/lib/studioClips/styleStore", () => ({ readPresets: async () => null }));
vi.mock("@/lib/context", async (orig) => ({ ...(await orig<typeof import("@/lib/context")>()), brandWorkspace: () => null }));
vi.mock("@/lib/studioClips/server", async () => {
  const { cutAfter } = await import("@/lib/studioTrace/record");
  const edl = { segments: [{ id: "s1", clipId: "c1", in: 0, out: 4 }], text: [], audio: [] };
  return { accountContext: async () => ({}), getProjectRow: async () => ({ id: "p-1" }), listBriefBuilds: async () => [], guideOnly: (b: unknown) => b, buildFromBrief: async () => { throw new Error("not this one"); },
    wholeFromBrief: async () => { cutAfter("Kept the whole video and did only what was asked", edl as never); return { id: "whole-1", edl }; } };
});
const h = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], jobs: [] as (() => Promise<unknown>)[] }));
vi.mock("@/lib/background", () => ({ scheduleBackground: (_l: string, fn: () => Promise<unknown>) => { h.jobs.push(fn); return true; } }));
vi.mock("@/lib/supabase/service", () => ({
  serviceConfigured: () => true,
  createServiceClient: () => ({ from: () => {
    const q: Record<string, unknown> = { insert: async (rows: Record<string, unknown>[]) => { h.rows.push(...rows); return { error: null }; }, limit: async () => ({ data: [], error: null }) };
    for (const k of ["select", "eq", "contains"]) q[k] = () => q;
    return q;
  } }),
}));

const { POST } = await import("./route");

it("a finishing-only prompt is recorded, with the video it made", async () => {
  const res = await POST(new Request("https://sociaos.com/api/studio/projects/p-1/brief", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ prompt: "add captions" }) }), { params: Promise.resolve({ id: "p-1" }) });
  expect([res!.status, (await res!.json()).whole]).toEqual([200, true]);
  for (const j of h.jobs) await j();
  expect(h.rows).toHaveLength(1);
  expect(h.rows[0]).toMatchObject({ stage: "cut", seq: 1, name: "Kept the whole video and did only what was asked", user_id: "owner-1", workspace_id: "ws-1", project_id: "p-1", build_id: "whole-1" });
});
