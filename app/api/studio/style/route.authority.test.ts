// Which style the editor's style panel is told is in force when there is no approved sheet (GET /api/studio/style):
// the same rule the cut itself is made by (lib/editingDna/cutAuthority.ts ownLookFor). Everything the route calls is a
// stand-in; the rule's own decision is tested on the database (supabase/tests/editingDnaCut.test.ts).

import { beforeEach, describe, expect, it, vi } from "vitest";

const ctx = { client: {}, ownerId: "owner-1", viewerId: "viewer-1", workspace: { id: "ws-1" } as { id: string } | null, role: "owner", isOwner: true };
vi.mock("@/lib/studioClips/auth", () => ({ studioRequest: async () => ({ ok: true, ctx }), requireMutate: () => null }));
const presets = { value: { brand: null, templates: [] } as { sheet?: unknown; brand: unknown; templates: unknown[] } };
vi.mock("@/lib/studioClips/styleStore", () => ({ readPresets: async () => presets.value, changePresets: async () => presets.value }));
const savedVideoStyle = vi.fn(async (..._a: unknown[]) => UNSAVED as unknown);
vi.mock("@/lib/videoStyleLoad", () => ({ savedVideoStyle: (...a: unknown[]) => savedVideoStyle(...a) }));
vi.mock("@/lib/studioClips/styleTemplates", async (orig) => ({ ...(await orig<typeof import("@/lib/studioClips/styleTemplates")>()), sheetFromVideoStyle: (vs: unknown) => (vs ? { name: "TEST the account's own sheet", from: vs } : null) }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => ({ tag: "service" }) }));
const personalStyleFor = vi.fn(async (..._a: unknown[]) => LEGACY as unknown);
vi.mock("@/lib/editingDna/cutAuthority", async (orig) => ({ ...(await orig<typeof import("@/lib/editingDna/cutAuthority")>()), personalStyleFor: (...a: unknown[]) => personalStyleFor(...a) }));

const UNSAVED = { measured: {}, identity: {}, confirmed_at: null as string | null };
const SAVED = { ...UNSAVED, confirmed_at: "2026-11-20T10:00:00.000Z" };
const LEGACY = { governs: "legacy", reason: "TEST" };
const DNA = { governs: "dna", reason: "TEST" };
const { GET } = await import("./route");
const answer = async () => (await (await GET()).json()) as { auto: unknown; profileGoverns?: boolean };
const auto = async () => (await answer()).auto;

beforeEach(() => { savedVideoStyle.mockClear(); personalStyleFor.mockClear(); personalStyleFor.mockResolvedValue(LEGACY); savedVideoStyle.mockResolvedValue(UNSAVED); presets.value = { brand: null, templates: [] }; });

describe("the style the editor is told is in force", () => {
  it("the existing behaviour: the account's own look, saved or not, as before", async () => {
    expect(await auto()).toEqual({ name: "TEST the account's own sheet", from: UNSAVED });
    savedVideoStyle.mockResolvedValue(SAVED);
    expect(await auto()).toEqual({ name: "TEST the account's own sheet", from: SAVED });
    // Asked for the brand the server resolved, with a way to make the server's own access (made only if it is needed).
    const [access, brand] = personalStyleFor.mock.calls[0] as [() => unknown, unknown];
    expect([access(), brand]).toEqual([{ tag: "service" }, { ownerId: "owner-1", wsId: "ws-1" }]);
  });

  it("once the confirmed profile governs: a look nobody saved is not in force, one a person saved still is", async () => {
    personalStyleFor.mockResolvedValue(DNA);
    expect(await auto()).toBeNull();
    savedVideoStyle.mockResolvedValue(SAVED);
    expect(await auto()).toEqual({ name: "TEST the account's own sheet", from: SAVED });
  });

  it("the panel is told when the confirmed profile governs, so it does not say SOCIA is still learning the style", async () => {
    expect("profileGoverns" in (await answer())).toBe(false);
    personalStyleFor.mockResolvedValue(DNA);
    expect(await answer()).toMatchObject({ auto: null, profileGoverns: true });
    savedVideoStyle.mockResolvedValue(null);
    expect(await answer()).toMatchObject({ auto: null, profileGoverns: true });
    savedVideoStyle.mockResolvedValue(SAVED);
    expect((await answer()).profileGoverns).toBe(true);
  });

  it("with an approved sheet there is no automatic style and the account's own look is not read; which system governs is still said, so the panel is right the moment the sheet is removed", async () => {
    presets.value = { sheet: { name: "TEST approved" }, brand: null, templates: [] };
    expect(await answer()).toEqual({ sheet: { name: "TEST approved" }, brand: null, templates: [], auto: null });
    personalStyleFor.mockResolvedValue(DNA);
    expect(await answer()).toEqual({ sheet: { name: "TEST approved" }, brand: null, templates: [], auto: null, profileGoverns: true });
    expect(savedVideoStyle).not.toHaveBeenCalled();
    expect(personalStyleFor).toHaveBeenCalledTimes(2);
  });
});
