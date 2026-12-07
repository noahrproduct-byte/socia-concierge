// "Remember this" on a cut's own route (app/api/studio/builds/[id]): opening a cut says whether the editor offers it
// (lib/editingLearning/rememberGate.ts), and a save that names hand changes answers with what of them could be
// remembered (lib/editingLearning/rememberOffer.ts), only for the owner and Admins on a server with the setting on.
// No save answers differently otherwise. Everything the route calls is a stand-in except the offers themselves.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";
import { DEFAULT_STYLE } from "@/lib/studioClips/style";

const ctx = { client: { tag: "session" }, ownerId: "owner-1", viewerId: "viewer-1", workspace: { id: "ws-1" }, role: "owner" as "owner" | "admin" | "member", isOwner: true };
vi.mock("@/lib/studioClips/auth", () => ({ studioRequest: async () => ({ ok: true, ctx }), requireMutate: () => null, isMissingTable: () => false, MIGRATION_HINT: "", buildMissing: () => NextResponse.json({ error: "missing" }, { status: 404 }) }));
vi.mock("@/lib/planGuard", () => ({ requireFeature: async () => ({ denied: null }) }));
vi.mock("@/lib/entitlements", () => ({ getEntitlements: async () => ({}), checkFeature: () => ({ ok: true }) }));
vi.mock("@/lib/studioClips/cutMeter", () => ({ handOverCut: async () => ({ ok: true }) }));
vi.mock("@/lib/studioClips/styleStore", () => ({ readPresets: async () => ({ brand: null, templates: [] }) }));
const seg = { id: "s1", clipId: "c", in: 0, out: 3, role: "opener", note: "" };
const BEFORE = { segments: [seg], style: DEFAULT_STYLE };
const AFTER = { segments: [seg], style: { ...DEFAULT_STYLE, captions: { ...DEFAULT_STYLE.captions, position: "top" } } };
const saveBuildEdl = vi.fn(async (...a: unknown[]) => {
  const onSaved = a[5] as ((s: unknown) => unknown) | undefined;
  await onSaved?.({ before: BEFORE, after: AFTER, savedAt: "2026-12-07T10:00:00.000Z", cutRound: 0, cutBy: "socia" });
  return { id: "b-1", edl: AFTER };
});
vi.mock("@/lib/studioClips/server", () => ({ saveBuildEdl: (...a: unknown[]) => saveBuildEdl(...a), isManualBuild: async () => false, buildFeature: () => "auto_build", buildPlayerData: async () => ({ build: { id: "b-1" }, sources: [], canEdit: true, manual: false }) }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => ({ tag: "service" }) }));
vi.mock("@/lib/editingDna/feedbackStore", () => ({ noteEdit: async () => ({ outcome: "recorded", steps: 1 }) }));
const master = { on: true };
vi.mock("@/lib/editingKnowledge/flag", async (orig) => ({ ...(await orig<typeof import("@/lib/editingKnowledge/flag")>()), editingKnowledgeMasterOn: () => master.on }));
const gate = vi.fn(async (..._a: unknown[]) => ({ on: true, confirmed: false }) as unknown);
vi.mock("@/lib/editingLearning/rememberGate", () => ({ rememberGate: (...a: unknown[]) => gate(...a) }));

const { GET, PATCH } = await import("./route");
const params = { params: Promise.resolve({ id: "b-1" }) };
const patch = (body: unknown) => PATCH(new Request("https://sociaos.com/api/studio/builds/b-1", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), params);

beforeEach(() => { ctx.role = "owner"; master.on = true; gate.mockClear(); saveBuildEdl.mockClear(); });

describe("Remember this on a cut's route", () => {
  it("opening a cut carries the gate's answer for the person and brand the server resolved", async () => {
    const j = await (await GET(new Request("https://sociaos.com/api/studio/builds/b-1"), params)).json();
    expect(j.remember).toEqual({ on: true, confirmed: false });
    expect(gate).toHaveBeenCalledWith(ctx);
    gate.mockResolvedValueOnce({ on: false });
    expect((await (await GET(new Request("https://sociaos.com/api/studio/builds/b-1"), params)).json()).remember).toEqual({ on: false });
  });

  it("a save that names a hand change the route can keep answers with the offer, beside the cut as saved", async () => {
    const j = await (await patch({ edl: AFTER, byHand: ["caption_position"] })).json();
    expect(j.id).toBe("b-1");
    expect(j.rememberOffers.map((o: { name: string }) => o.name)).toEqual(["Where the captions sit: the top"]);
    ctx.role = "admin";
    expect((await (await patch({ edl: AFTER, byHand: ["caption_position"] })).json()).rememberOffers).toHaveLength(1);
  });

  it("no offer for a Member, with the server's setting off, or for a save that named nothing by hand: the answer is the cut as before", async () => {
    ctx.role = "member";
    expect(await (await patch({ edl: AFTER, byHand: ["caption_position"] })).json()).toEqual({ id: "b-1", edl: AFTER });
    ctx.role = "owner"; master.on = false;
    expect(await (await patch({ edl: AFTER, byHand: ["caption_position"] })).json()).toEqual({ id: "b-1", edl: AFTER });
    master.on = true;
    expect(await (await patch({ edl: AFTER })).json()).toEqual({ id: "b-1", edl: AFTER });
    expect(await (await patch({ edl: AFTER, byHand: ["font"] })).json()).toEqual({ id: "b-1", edl: AFTER });
  });
});
