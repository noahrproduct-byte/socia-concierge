// Which style system governs the personal side of a cut made from a brief, where the route uses it
// (app/api/studio/projects/[id]/brief): the look SOCIA read from the account's Reels by itself is taken under the
// existing behaviour; once the customer's confirmed profile governs it is taken only if the owner or an Admin saved
// it; and the one decision is handed to the build. Everything the route calls is a stand-in; the decision itself is tested on the database
// (supabase/tests/editingDnaCut.test.ts) and the rest of the route by lib/studioClips/cutKnowledge.wiring.test.ts.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";

const ctx = { client: {}, ownerId: "owner-1", viewerId: "viewer-1", workspace: { id: "ws-1", name: "Brand", isDefault: false }, role: "owner", isOwner: true };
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
const presets = { value: null as null | { sheet?: unknown; brand?: unknown } };
vi.mock("@/lib/studioClips/styleStore", () => ({ readPresets: async () => presets.value }));
const savedVideoStyle = vi.fn(async (..._a: unknown[]) => OWN as unknown);
vi.mock("@/lib/videoStyleLoad", () => ({ savedVideoStyle: (...a: unknown[]) => savedVideoStyle(...a) }));
// The two readers of the account's own look are stood in for, so the test says exactly what "the look SOCIA read" is.
vi.mock("@/lib/studioClips/styleTemplates", async (orig) => ({
  ...(await orig<typeof import("@/lib/studioClips/styleTemplates")>()),
  sheetFromVideoStyle: (vs: unknown) => (vs ? SHEET : null), edlStyleFromVideoStyle: (vs: unknown) => (vs ? LOOK : null),
  styleLines: (sheet: unknown) => (sheet ? "TEST the account's own style lines" : ""),
}));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => ({ tag: "service" }) }));
const personalStyleFor = vi.fn(async (..._a: unknown[]) => LEGACY as unknown);
vi.mock("@/lib/editingDna/cutAuthority", async (orig) => ({ ...(await orig<typeof import("@/lib/editingDna/cutAuthority")>()), personalStyleFor: (...a: unknown[]) => personalStyleFor(...a) }));

const OWN = { measured: {}, identity: {}, confirmed_at: null as string | null };
const SAVED = { ...OWN, confirmed_at: "2026-11-20T10:00:00.000Z" };
const SHEET = { name: "TEST own sheet" };
const LOOK = { font: "anton" };
const LEGACY = { governs: "legacy", reason: "The customer has not confirmed this brand's editing profile." };
const DNA = { governs: "dna", reason: "The customer confirmed this brand's editing profile." };

const { POST } = await import("./route");
const post = (body: object = { prompt: "TEST a calm video of the morning bake" }) =>
  POST(new Request("https://sociaos.com/api/studio/projects/p-1/brief", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), { params: Promise.resolve({ id: "p-1" }) });
type Sent = { guide: string | null; chosen: string | null; preset: unknown; knowledge: { personal: unknown; lookChosen: boolean; patternScope: string } };
const sent = () => buildFromBrief.mock.calls[0][1] as Sent;

beforeEach(() => {
  for (const m of [buildFromBrief, savedVideoStyle, personalStyleFor]) m.mockClear();
  personalStyleFor.mockResolvedValue(LEGACY);
  savedVideoStyle.mockResolvedValue(OWN);
  presets.value = null;
});

describe("a cut from a brief, and which style system governs it", () => {
  it("is decided once, for the brand the server resolved, and that one answer is handed to the build", async () => {
    expect((await post()).status).toBe(200);
    expect(personalStyleFor).toHaveBeenCalledTimes(1);
    const [access, brand] = personalStyleFor.mock.calls[0] as [() => unknown, unknown];
    expect([access(), brand]).toEqual([{ tag: "service" }, { ownerId: "owner-1", wsId: "ws-1" }]);
    expect(sent().knowledge).toEqual({ lookChosen: false, patternScope: "scope-1", personal: LEGACY });
  });

  it("the existing behaviour: the look SOCIA read from the account's Reels is taken, as SOCIA's guidance and as the cut's look", async () => {
    await post();
    expect(savedVideoStyle).toHaveBeenCalledTimes(1);
    expect(sent().guide).toContain("TEST the account's own style lines");
    expect(sent().chosen ?? "").not.toContain("TEST the account's own style lines");
    expect(sent().preset).toEqual({ style: LOOK, width: 1080, height: 1920 });
  });

  it("the confirmed profile governs: a look nobody saved is in neither the guidance nor the cut's look", async () => {
    personalStyleFor.mockResolvedValue(DNA);
    await post();
    expect([sent().guide ?? "", sent().chosen ?? ""].join(" ")).not.toContain("TEST the account's own style lines");
    expect(sent().preset).toBeNull();
    expect(sent().knowledge.personal).toEqual(DNA);
  });

  it("a video style the owner or an Admin saved is a person's choice: it is used exactly as before under both", async () => {
    savedVideoStyle.mockResolvedValue(SAVED);
    const seen = [];
    for (const personal of [LEGACY, DNA]) {
      buildFromBrief.mockClear();
      personalStyleFor.mockResolvedValue(personal);
      await post();
      seen.push({ guide: sent().guide, chosen: sent().chosen, preset: sent().preset });
    }
    expect(seen[0].guide).toContain("TEST the account's own style lines");
    expect(seen[0].preset).toEqual({ style: LOOK, width: 1080, height: 1920 });
    expect(seen[1]).toEqual(seen[0]);
  });

  it("what the person chose stays theirs under both: the sheet the owner approved and the brand's saved look", async () => {
    presets.value = { sheet: { name: "TEST approved sheet" }, brand: { style: { font: "inter" }, width: 1080, height: 1920 } };
    for (const personal of [LEGACY, DNA]) {
      buildFromBrief.mockClear();
      savedVideoStyle.mockClear();
      personalStyleFor.mockResolvedValue(personal);
      await post();
      // With an approved sheet the account's own read was never taken, before or after.
      expect(savedVideoStyle, personal.governs).not.toHaveBeenCalled();
      expect(sent().chosen, personal.governs).toContain("TEST the account's own style lines");
      expect(sent().preset, personal.governs).toEqual({ style: { font: "inter" }, width: 1080, height: 1920 });
    }
  });

  it("with only the brand's saved look and a confirmed profile: the saved look stays, the account's own read does not come back", async () => {
    presets.value = { brand: { style: { font: "inter" }, width: 1080, height: 1920 } };
    personalStyleFor.mockResolvedValue(DNA);
    await post();
    expect(sent().preset).toEqual({ style: { font: "inter" }, width: 1080, height: 1920 });
    expect(sent().guide ?? "").not.toContain("TEST the account's own style lines");
  });
});
