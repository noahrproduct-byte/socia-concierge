// The account-by-account switch (flag.ts editingKnowledgeFor) and how a cut uses it (cut.ts knowledgeForCut), over an
// in-memory account list (testFixtures.ts rolloutClient). The same rules on the real migrations, with row level
// security: supabase/tests/editingKnowledgeRollout.test.ts. No model is called.

import { afterEach, describe, expect, it, vi } from "vitest";
import { editingKnowledgeFor, editingKnowledgeMasterOn } from "./flag";
import { knowledgeForCut } from "./cut";
import { WS_A, WS_B, brandAPrefs, brandBPrefs, deps, rolloutClient } from "./testFixtures";

// Owner O has two brands (WS_A, WS_B); owner X has one (WS_X). Member M works in O's and X's brands.
const O = "u-owner-o";
const X = "u-owner-x";
const M = "u-member-m";
const WS_X = "cccccccc-9999-4000-8000-000000000009";
const brands = { [WS_A]: O, [WS_B]: O, [WS_X]: X };

afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("editingKnowledgeFor", () => {
  it("is off by default: with EDITING_KNOWLEDGE unset nothing is read, not even the list, whoever is listed", async () => {
    for (const v of [undefined, "", "0", "true"]) {
      vi.stubEnv("EDITING_KNOWLEDGE", v as string);
      const svc = rolloutClient({ listed: [O], brands });
      expect(editingKnowledgeMasterOn()).toBe(false);
      expect(await editingKnowledgeFor(svc, { ownerId: O, wsId: WS_A })).toMatchObject({ on: false, reason: "master_off" });
      expect(svc.reads).toEqual([]);
    }
  });

  it("the master switch alone turns nothing on: an account must be listed", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    expect(await editingKnowledgeFor(rolloutClient({ listed: [], brands }), { ownerId: O, wsId: WS_A })).toMatchObject({ on: false, reason: "not_listed" });
  });

  it("an enabled account: on for each of its brands", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    const svc = rolloutClient({ listed: [O], brands });
    for (const ws of [WS_A, WS_B]) expect(await editingKnowledgeFor(svc, { ownerId: O, wsId: ws })).toMatchObject({ on: true, reason: "listed" });
  });

  it("an account not listed while another is: off", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    expect(await editingKnowledgeFor(rolloutClient({ listed: [O], brands }), { ownerId: X, wsId: WS_X })).toMatchObject({ on: false, reason: "not_listed" });
  });

  it("a team member gets it in a listed owner's brand and not in an unlisted owner's, even when the member is listed", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    // The cut's owner is the workspace owner (lib/context.ts ownerId), never the member.
    expect((await editingKnowledgeFor(rolloutClient({ listed: [O], brands }), { ownerId: O, wsId: WS_A })).on).toBe(true);
    expect((await editingKnowledgeFor(rolloutClient({ listed: [O, M], brands }), { ownerId: X, wsId: WS_X })).on).toBe(false);
    // A caller that put the member's own id as the owner of X's brand is refused: the database says who owns it.
    expect(await editingKnowledgeFor(rolloutClient({ listed: [M], brands }), { ownerId: M, wsId: WS_X })).toMatchObject({ on: false, reason: "owner_mismatch" });
  });

  it("a listed account's id with another account's brand is off (no cross-account reach)", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    expect(await editingKnowledgeFor(rolloutClient({ listed: [O], brands }), { ownerId: O, wsId: WS_X })).toMatchObject({ on: false, reason: "owner_mismatch" });
  });

  it("fails closed: no brand, no service client, an unknown brand, a read error", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect((await editingKnowledgeFor(rolloutClient({ listed: [O], brands }), { ownerId: O, wsId: null })).reason).toBe("no_brand");
    expect((await editingKnowledgeFor(null, { ownerId: O, wsId: WS_A })).reason).toBe("no_server_access");
    expect((await editingKnowledgeFor(rolloutClient({ listed: [O], brands }), { ownerId: O, wsId: "unknown" })).reason).toBe("brand_not_found");
    for (const fail of ["workspaces", "editing_knowledge_accounts"] as const) {
      expect(await editingKnowledgeFor(rolloutClient({ listed: [O], brands, fail }), { ownerId: O, wsId: WS_A })).toMatchObject({ on: false, reason: "read_failed" });
    }
    const throws = { from: () => { throw new Error("TEST down"); } };
    expect((await editingKnowledgeFor(throws, { ownerId: O, wsId: WS_A })).reason).toBe("read_failed");
    expect(log).toHaveBeenCalled();
  });

  it("the kill switches: removing the account, emptying the list, or unsetting EDITING_KNOWLEDGE turns an enabled account off at the next check", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    const listed = [O];
    const svc = rolloutClient({ listed, brands });
    expect((await editingKnowledgeFor(svc, { ownerId: O, wsId: WS_A })).on).toBe(true);
    listed.length = 0; // delete from public.editing_knowledge_accounts (where user_id = ...)
    expect((await editingKnowledgeFor(svc, { ownerId: O, wsId: WS_A })).on).toBe(false);
    listed.push(O);
    expect((await editingKnowledgeFor(svc, { ownerId: O, wsId: WS_A })).on).toBe(true);
    vi.stubEnv("EDITING_KNOWLEDGE", "");
    expect(await editingKnowledgeFor(svc, { ownerId: O, wsId: WS_A })).toMatchObject({ on: false, reason: "master_off" });
  });
});

describe("knowledgeForCut follows the account list", () => {
  const args = (ownerId: string, wsId: string) => ({ client: null, ownerId, wsId, brief: { prompt: "TEST clean cut" }, industry: "TEST cafe", brandDetail: null });
  const both = () => deps({ prefs: [...brandAPrefs(), ...brandBPrefs()] });

  it("an enabled account's two brands each get only their own knowledge", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    const svc = rolloutClient({ listed: [O], brands });
    const a = (await knowledgeForCut(args(O, WS_A), both(), { svc }))!;
    const b = (await knowledgeForCut(args(O, WS_B), both(), { svc }))!;
    expect(a.block).toContain("TEST Brand A");
    expect(a.block).not.toContain("TEST Brand B");
    expect(b.block).toContain("TEST Brand B");
    expect(b.block).not.toContain("TEST Brand A");
  });

  it("a disabled account reads no library at all", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    const d = both();
    const spy = vi.spyOn(d, "loadPreferences");
    expect(await knowledgeForCut(args(X, WS_X), d, { svc: rolloutClient({ listed: [O], brands }) })).toBeNull();
    expect(await knowledgeForCut(args(O, WS_A), d, { svc: null })).toBeNull();
    expect(spy).not.toHaveBeenCalled();
  });

  it("master switch off: the list is not read", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "0");
    const svc = rolloutClient({ listed: [O], brands });
    expect(await knowledgeForCut(args(O, WS_A), both(), { svc })).toBeNull();
    expect(svc.reads).toEqual([]);
  });
});
