// Whether the editor offers "Remember this" (./rememberGate.ts): the gate Settings uses for My editing style
// (lib/editingDna/page.ts editingStyleLinked), then whether the brand's editing style is confirmed. Off, nothing of
// the profile is read; anything that cannot be read in time is off. Everything it calls is a stand-in.

import { beforeEach, describe, expect, it, vi } from "vitest";

const linked = vi.fn(async (..._a: unknown[]) => true);
vi.mock("@/lib/editingDna/page", () => ({ editingStyleLinked: (...a: unknown[]) => linked(...a) }));
const getProfile = vi.fn(async (..._a: unknown[]): Promise<unknown> => ({ ok: true, data: { confirmedAt: null } }));
vi.mock("@/lib/editingDna/store", () => ({ getProfile: (...a: unknown[]) => getProfile(...a) }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => ({ tag: "service" }) }));

const { rememberGate } = await import("./rememberGate");
const CTX = { ownerId: "owner-1", viewerId: "viewer-1", workspace: { id: "ws-1", name: "Brand", isDefault: true }, role: "owner" } as never;

beforeEach(() => { linked.mockReset(); linked.mockResolvedValue(true); getProfile.mockReset(); getProfile.mockResolvedValue({ ok: true, data: { confirmedAt: null } }); });

describe("Remember this: the gate", () => {
  it("is the gate Settings uses for My editing style, handed the same person and brand", async () => {
    expect(await rememberGate(CTX)).toEqual({ on: true, confirmed: false });
    expect(linked).toHaveBeenCalledWith(CTX, { timeoutMs: 1500 });
    expect(getProfile).toHaveBeenCalledWith({ client: { tag: "service" }, ownerId: "owner-1", workspace: { id: "ws-1" }, viewerId: "viewer-1" });
  });

  it("off (a Member, the feature off for the account, the server's setting off): off, and the profile is not read", async () => {
    linked.mockResolvedValue(false);
    expect(await rememberGate(CTX)).toEqual({ on: false });
    expect(getProfile).not.toHaveBeenCalled();
  });

  it("says whether the editing style is confirmed", async () => {
    getProfile.mockResolvedValue({ ok: true, data: { confirmedAt: "2026-12-01T10:00:00Z" } });
    expect(await rememberGate(CTX)).toEqual({ on: true, confirmed: true });
    getProfile.mockResolvedValue({ ok: true, data: null });
    expect(await rememberGate(CTX)).toEqual({ on: true, confirmed: false });
  });

  it("a profile that cannot be read, or not in time, is off: nothing is said on a guess", async () => {
    getProfile.mockResolvedValue({ ok: false, code: "db", error: "down" });
    expect(await rememberGate(CTX)).toEqual({ on: false });
    getProfile.mockRejectedValue(new Error("down"));
    expect(await rememberGate(CTX)).toEqual({ on: false });
    getProfile.mockImplementation(() => new Promise(() => {}));
    expect(await rememberGate(CTX, { timeoutMs: 5 })).toEqual({ on: false });
    linked.mockRejectedValue(new Error("down"));
    expect(await rememberGate(CTX)).toEqual({ on: false });
    // One limit for the whole answer, not one for each step.
    linked.mockImplementation(() => new Promise((r) => setTimeout(() => r(true), 30)));
    getProfile.mockImplementation(() => new Promise((r) => setTimeout(() => r({ ok: true, data: null }), 30)));
    expect(await rememberGate(CTX, { timeoutMs: 45 })).toEqual({ on: false });
  });
});
