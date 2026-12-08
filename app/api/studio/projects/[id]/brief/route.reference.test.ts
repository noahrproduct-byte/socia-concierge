// "Make a video like this" from a public Reel leaves the brand's reference (Phase 5, item 5a): POST
// /api/studio/projects/[id]/brief schedules lib/editingKnowledge/references/save.ts saveStartedReference after the
// cut, for the request's own brand, only with EDITING_KNOWLEDGE=1 and only for a Reel (a code). Off, nothing is
// scheduled; and whatever the write does, the cut's answer is the same. Everything else the route calls is a
// stand-in, as in ./route.authority.test.ts. Every record is synthetic ("TEST").

import { afterEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";

const ctx = { client: { tag: "session" }, ownerId: "owner-1", viewerId: "viewer-1", workspace: { id: "ws-1", name: "Brand", isDefault: false }, role: "owner" as const, isOwner: true };
vi.mock("@/lib/studioClips/auth", () => ({ studioRequest: async () => ({ ok: true, ctx }), requireMutate: () => null, isMissingTable: () => false, MIGRATION_HINT: "", projectMissing: () => NextResponse.json({ error: "missing" }, { status: 404 }) }));
vi.mock("@/lib/planGuard", () => ({ requireFeature: async () => ({ denied: null }), requireUsage: async () => ({ denied: null, release: async () => {} }) }));
vi.mock("@/lib/rateLimit", () => ({ perUserLimit: async () => null }));
vi.mock("@/lib/studioClips/cutMeter", () => ({ markCutCounted: async () => {} }));
vi.mock("@/lib/context", async (orig) => ({ ...(await orig<typeof import("@/lib/context")>()), brandWorkspace: () => null, nicheScopeId: () => "scope-1" }));
const buildFromBrief = vi.fn(async (..._a: unknown[]) => ({ id: "build-1", edl: {}, title: "TEST" }));
vi.mock("@/lib/studioClips/server", () => ({
  accountContext: async () => ({ niche: "TEST", brand: null }), buildFromBrief: (...a: unknown[]) => buildFromBrief(...a), getProjectRow: async () => ({ id: "p-1" }),
  listBriefBuilds: async () => [], guideOnly: (b: unknown) => b, wholeFromBrief: async () => ({}),
}));
vi.mock("@/lib/studioClips/styleStore", () => ({ readPresets: async () => null }));
vi.mock("@/lib/videoStyleLoad", () => ({ savedVideoStyle: async () => null }));
const service = { tag: "service" };
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => service }));
vi.mock("@/lib/editingDna/cutAuthority", async (orig) => ({ ...(await orig<typeof import("@/lib/editingDna/cutAuthority")>()), personalStyleFor: async () => ({ governs: "legacy", reason: "TEST" }) }));
// The reference's breakdown: a stand-in answer, no model.
vi.mock("@/lib/studioClips/referenceStore", () => ({ breakDownOnce: async () => ({ raw: {}, model: "TEST", reused: true }) }));
vi.mock("@/lib/studioClips/reference", async (orig) => ({ ...(await orig<typeof import("@/lib/studioClips/reference")>()), cleanBreakdown: () => ({ beats: [] }), referenceBrief: () => "TEST brief" }));
const scheduled: { label: string; fn: () => Promise<unknown> }[] = [];
vi.mock("@/lib/background", () => ({ scheduleBackground: (label: string, fn: () => Promise<unknown>) => { scheduled.push({ label, fn }); return true; } }));
const saveStartedReference = vi.fn(async (..._a: unknown[]) => ({ on: true, created: 1 }));
vi.mock("@/lib/editingKnowledge/references/save", () => ({ saveStartedReference: (...a: unknown[]) => saveStartedReference(...a) }));

const { POST } = await import("./route");
const reference = (code: string | null) => ({ name: "TEST.mp4", durationSec: 12, width: 1080, height: 1920, cuts: [3, 7], frames: [{ t: 1, jpeg: "VEVTVA==" }], words: null, audio: null, ...(code ? { code } : {}) });
const post = async (body: object) => {
  const res = await POST(new Request("https://sociaos.com/api/studio/projects/p-1/brief", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), { params: Promise.resolve({ id: "p-1" }) });
  return { status: res.status, answer: await res.json() };
};

afterEach(() => { vi.unstubAllEnvs(); scheduled.length = 0; saveStartedReference.mockClear(); buildFromBrief.mockClear(); });

describe("a cut started from a public Reel and the brand's references", () => {
  it("off on the server (every server today): nothing is scheduled, and the cut is as before", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "");
    const out = await post({ reference: reference("TESTref001") });
    expect(out.status).toBe(200);
    expect(scheduled).toEqual([]);
    expect(saveStartedReference).not.toHaveBeenCalled();
  });

  it("on: scheduled after the cut for the request's own brand and person, with the Reel's code and nothing from the body's brand", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    const out = await post({ reference: reference("TESTref001"), workspace: "ws-evil", ownerId: "owner-evil" });
    expect(out.status).toBe(200);
    expect(scheduled.map((s) => s.label)).toEqual(["studio brief reference"]);
    await scheduled[0].fn();
    const [refCtx, code, , opts] = saveStartedReference.mock.calls[0] as [Record<string, unknown>, string, Date, { svc: unknown }];
    expect(refCtx).toEqual({ client: ctx.client, ownerId: "owner-1", workspace: { id: "ws-1" }, viewerId: "viewer-1" });
    expect(code).toBe("TESTref001");
    // The switch is read with the service role, as a cut reads it.
    expect(opts.svc).toBe(service);
  });

  it("a reference that is a file (no Reel code), or no reference: nothing is scheduled", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    expect((await post({ reference: reference(null) })).status).toBe(200);
    expect((await post({ prompt: "TEST a calm video of the morning bake" })).status).toBe(200);
    expect(scheduled).toEqual([]);
  });

  it("the write failing never changes the cut's answer", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    saveStartedReference.mockRejectedValueOnce(new Error("TEST outage"));
    const out = await post({ reference: reference("TESTref001") });
    expect([out.status, out.answer.build.id]).toEqual([200, "build-1"]);
    // The work runs after the answer; its failure is the background runner's to log.
    await expect(scheduled[0].fn()).rejects.toThrow("TEST outage");
  });

  it("the Reel's code is handed to the cut as the Reel the person started from, whatever the switch; a file or no reference hands none", async () => {
    // The cut reads it only with the decision step on (lib/editingKnowledge/cutInputs.ts); with it off it is never read.
    const knowledgeOf = () => (buildFromBrief.mock.calls.at(-1)?.[1] as { knowledge: Record<string, unknown> }).knowledge;
    vi.stubEnv("EDITING_KNOWLEDGE", "");
    await post({ reference: reference("TESTref001") });
    expect(knowledgeOf().startedReel).toBe("TESTref001");
    await post({ reference: reference(null) });
    expect("startedReel" in knowledgeOf()).toBe(false);
    await post({ prompt: "TEST a calm video of the morning bake" });
    expect("startedReel" in knowledgeOf()).toBe(false);
  });
});
