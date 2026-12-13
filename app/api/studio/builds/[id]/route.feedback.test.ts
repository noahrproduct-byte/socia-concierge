// A save that names things the person changed by hand (the video editor's own) tells the feedback recorder what changed
// (app/api/studio/builds/[id] PATCH, with lib/editingDna/feedbackStore.ts noteEdit): for the brand the server
// resolved, with the server's own access, and only after the save. Any other save never reaches the recorder. Everything the route calls is a stand-in; what is recorded and when is tested on
// the database (supabase/tests/editingDnaFeedback.test.ts).

import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";

const ctx = { client: { tag: "session" }, ownerId: "owner-1", viewerId: "viewer-1", workspace: { id: "ws-1" } as { id: string } | null, role: "member", isOwner: false };
vi.mock("@/lib/studioClips/auth", () => ({ studioRequest: async () => ({ ok: true, ctx }), requireMutate: () => null, isMissingTable: () => false, MIGRATION_HINT: "", buildMissing: () => NextResponse.json({ error: "missing" }, { status: 404 }) }));
vi.mock("@/lib/planGuard", () => ({ requireFeature: async () => ({ denied: null }) }));
vi.mock("@/lib/entitlements", () => ({ getEntitlements: async () => ({}), checkFeature: () => ({ ok: true }) }));
vi.mock("@/lib/studioClips/cutMeter", () => ({ handOverCut: async () => ({ ok: true }), isAutopilotBuild: async () => false }));
vi.mock("@/lib/studioClips/styleStore", () => ({ readPresets: async () => null }));
const SAVED = { before: { segments: [] }, after: { segments: [] }, savedAt: "2026-12-03T10:00:00.000Z", cutRound: 2, cutBy: "socia" };
const saveBuildEdl = vi.fn(async (...a: unknown[]) => { const onSaved = a[5] as ((s: unknown) => unknown) | undefined; await onSaved?.(SAVED); return { id: "b-1", edl: {} }; });
vi.mock("@/lib/studioClips/server", () => ({ saveBuildEdl: (...a: unknown[]) => saveBuildEdl(...a), isManualBuild: async () => false, buildFeature: () => "auto_build", buildPlayerData: async () => null }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => ({ tag: "service" }) }));
const noteEdit = vi.fn(async (..._a: unknown[]) => ({ outcome: "recorded", steps: 1 }));
vi.mock("@/lib/editingDna/feedbackStore", () => ({ noteEdit: (...a: unknown[]) => noteEdit(...a) }));

const { PATCH } = await import("./route");
const HAND = { edl: { segments: [{}] }, byHand: ["font", "caption_size"] };
const patch = (body: unknown = HAND) =>
  PATCH(new Request("https://sociaos.com/api/studio/builds/b-1", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), { params: Promise.resolve({ id: "b-1" }) });

beforeEach(() => { saveBuildEdl.mockClear(); noteEdit.mockClear(); ctx.workspace = { id: "ws-1" }; });

describe("a save of a cut and the feedback recorder", () => {
  it("a save that names things changed by hand tells the recorder what it changed and which things, for the brand the server resolved, with the server's own access", async () => {
    const res = await patch();
    expect(res.status).toBe(200);
    expect(noteEdit).toHaveBeenCalledTimes(1);
    // A way to make the server's own access (made only if it is needed), and what the save changed. Nobody is named:
    // who on the team saved is not kept.
    const [access, args, ...rest] = noteEdit.mock.calls[0] as [() => unknown, unknown, ...unknown[]];
    expect([access(), args]).toEqual([{ tag: "service" }, { ownerId: "owner-1", wsId: "ws-1", buildId: "b-1", kinds: ["font", "caption_size"], ...SAVED }]);
    // No time limit of the route's own: the recorder's default (1.5 seconds) is the one in force.
    expect(rest).toEqual([]);
    // The save itself is made as before: the session's client, the same brand, the same cut.
    expect(saveBuildEdl.mock.calls[0].slice(0, 5)).toEqual([{ tag: "session" }, "owner-1", "ws-1", "b-1", { segments: [{}] }]);
  });

  it("any other save is saved the same and never reaches the recorder: SOCIA's own steps save through this route and name nothing", async () => {
    const E = { segments: [{}] };
    for (const body of [{ edl: E }, { edl: E, byHand: true }, { edl: E, byHand: "font" }, { edl: E, byHand: [] }, { edl: E, byHand: ["mood", 1, null] }, { edl: E, byHand: { 0: "font", length: 1 } }, { edl: { ...E, byHand: ["font"] } }, { edl: E, byhand: ["font"] }]) {
      saveBuildEdl.mockClear();
      expect((await patch(body)).status, JSON.stringify(body)).toBe(200);
      expect(saveBuildEdl).toHaveBeenCalledTimes(1);
      // The save is given nothing to tell afterwards.
      expect(saveBuildEdl.mock.calls[0][5], JSON.stringify(body)).toBeUndefined();
    }
    expect(noteEdit).not.toHaveBeenCalled();
  });

  it("only listed things reach the recorder, each once, whatever else the list holds", async () => {
    await patch({ edl: { segments: [{}] }, byHand: ["length", "mood", "font", "font", 3] });
    expect(noteEdit.mock.calls[0][1]).toMatchObject({ kinds: ["font", "length"] });
  });

  it("nothing in the request reaches the recorder but the cut: a brand, an owner or a time named in the body is ignored", async () => {
    await patch({ ...HAND, ownerId: "owner-2", wsId: "ws-2", viewerId: "viewer-2", cutBy: "person", savedAt: "1999-01-01T00:00:00.000Z", cutRound: 9, kinds: ["length"] });
    expect(noteEdit.mock.calls[0][1]).toEqual({ ownerId: "owner-1", wsId: "ws-1", buildId: "b-1", kinds: ["font", "caption_size"], ...SAVED });
  });

  it("an account with no brand workspace passes that on as it is, for the recorder to refuse", async () => {
    ctx.workspace = null;
    await patch();
    expect(noteEdit.mock.calls[0][1]).toMatchObject({ wsId: null });
  });

  it("a request that is not a save never reaches the save or the recorder, and a save that fails records nothing", async () => {
    expect((await patch({ nothing: 1, byHand: ["font"] })).status).toBe(400);
    expect(saveBuildEdl).not.toHaveBeenCalled();
    saveBuildEdl.mockRejectedValueOnce(new Error("TEST the save failed"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try { expect((await patch()).status).toBeGreaterThanOrEqual(400); } finally { spy.mockRestore(); }
    expect(noteEdit).not.toHaveBeenCalled();
  });
});
