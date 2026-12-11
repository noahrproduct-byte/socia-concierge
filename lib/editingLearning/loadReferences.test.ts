// Proposals from the Reels a person chose (./fromReferences.ts), as "From your own edits" loads and answers them
// (./load.ts). The stores are stand-ins; what is tested is which rows count (this brand's chosen references only),
// that the section is unchanged with none, and that a yes goes through addPreference and a no is kept so it is not
// offered again. The route's gate (owner and Admins; a Member refused) is tested in app/api/editing-dna/learned.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { LOOK_SAID } from "@/lib/editingKnowledge/references/lookMap";

type Ref = Record<string, unknown>;
const state = { refs: [] as Ref[], prefs: [] as Record<string, unknown>[], dismissed: [] as { kind: string; value_key: string }[], confirmedAt: null as string | null };
const listReferences = vi.fn(async (..._a: unknown[]) => ({ ok: true, data: state.refs }));
vi.mock("@/lib/editingKnowledge/store", () => ({ listReferences: (...a: unknown[]) => listReferences(...a), listPreferences: async () => ({ ok: true, data: state.prefs }) }));
vi.mock("@/lib/editingDna/store", () => ({ getProfile: async () => ({ ok: true, data: { confirmedAt: state.confirmedAt } }), listSetAside: async () => ({ ok: true, data: [] }) }));
vi.mock("@/lib/editingDna/feedbackStore", () => ({ listFeedback: async () => ({ ok: true, data: [] }) }));
const addPreference = vi.fn(async (..._a: unknown[]): Promise<unknown> => ({ ok: true, data: { id: "p-1" } }));
vi.mock("@/lib/editingDna/decisions", () => ({ addPreference: (...a: unknown[]) => addPreference(...a) }));

const upserts: Record<string, unknown>[] = [];
const reads: string[][] = [];
const client = {
  from: (table: string) => {
    const eqs: string[] = [];
    const q = {
      select: () => q,
      eq: (c: string, v: string) => { eqs.push(`${c}=${v}`); if (eqs.length === 2) { reads.push([table, ...eqs]); return Promise.resolve({ data: state.dismissed, error: null }); } return q; },
      upsert: async (row: Record<string, unknown>) => { upserts.push(row); return { error: null }; },
    };
    return q;
  },
};
const ctx = { client, ownerId: "owner-1", workspace: { id: "ws-1" }, viewerId: "viewer-1" } as never;
const noPosts = { posts: async () => [] as never };

const { loadLearned, confirmProposal, dismissProposal, REFERENCE_DISMISS_KIND } = await import("./load");
const { REFERENCE_WORDS } = await import("./words");

const ref = (id: string, position: string, over: Ref = {}): Ref => ({
  id, userId: "owner-1", workspaceId: "ws-1", source: "user_selected", availability: { metadata: true, thumbnail: true, footage: true, audio: false, transcript: false },
  characteristics: { captions: { seen: { position } } },
  observations: [{ kind: "caption", basis: "described", text: LOOK_SAID.text("captions", 4, "high") }],
  ...over,
});
const KEY = 'reference:captions.placement:{"slot":"top"}';

beforeEach(() => {
  Object.assign(state, { refs: [ref("r1", "top"), ref("r2", "top"), ref("r3", "top"), ref("r4", "bottom")], prefs: [], dismissed: [], confirmedAt: null });
  upserts.length = 0; reads.length = 0;
  addPreference.mockClear(); listReferences.mockClear();
});

describe("proposals from the Reels the person chose", () => {
  it("3 of the 4 chosen Reels agree: offered as its own group, with its counts and that it is a model's reading", async () => {
    const r = await loadLearned(ctx, noPosts);
    expect(r.ok && r.data?.proposals).toEqual([]);
    const [p] = r.ok && r.data ? r.data.fromReferences : [];
    expect(p).toMatchObject({ key: KEY, references: 3, of: 4, own: null });
    expect(p.says).toContain("in 3 of the 4 Reels you chose that SOCIA could look at");
    expect(p.from).toContain("not measured");
    expect(p.from).toContain("high");
    expect(listReferences).toHaveBeenCalledWith(ctx);
  });

  it("only this brand's chosen references count: discover, competitor, another workspace or owner, or no footage do not", async () => {
    state.refs = [ref("r1", "top"), ref("r2", "top"), ref("x1", "top", { source: "discover" }), ref("x2", "top", { source: "competitor" }), ref("x3", "top", { workspaceId: "ws-2" }), ref("x4", "top", { userId: "owner-2" }), ref("x5", "top", { availability: { metadata: true, thumbnail: true, footage: false, audio: false, transcript: false } })];
    expect(await loadLearned(ctx, noPosts)).toEqual({ ok: true, data: null });
  });

  it("with no proposals the section is unchanged: null", async () => {
    state.refs = [ref("r1", "top"), ref("r2", "middle"), ref("r3", "bottom")];
    expect(await loadLearned(ctx, noPosts)).toEqual({ ok: true, data: null });
  });

  it("a place a preference of theirs already holds is not offered", async () => {
    state.prefs = [{ id: "p-0", category: "captions", name: "Mine", kind: "explicit", status: "active", value: { captions: { placement: { slot: "bottom" } } } }];
    expect(await loadLearned(ctx, noPosts)).toEqual({ ok: true, data: null });
  });

  it("yes: saved through addPreference with the value worked out again and a name with its counts", async () => {
    const r = await confirmProposal(ctx, KEY);
    expect(r.ok).toBe(true);
    expect(addPreference).toHaveBeenCalledTimes(1);
    expect(addPreference.mock.calls[0][1]).toMatchObject({ category: "captions", value: { captions: { placement: { slot: "top" } } } });
    expect((addPreference.mock.calls[0][1] as { name: string }).name).toMatch(/\(3 of 4 Reels you chose\)$/);
  });

  it("yes to a key no longer offered, or one the request made up: refused, nothing saved", async () => {
    for (const key of ['reference:captions.placement:{"slot":"bottom"}', 'reference:captions.font:"anton"']) {
      expect(await confirmProposal(ctx, key)).toMatchObject({ ok: false, code: "invalid" });
    }
    expect(addPreference).not.toHaveBeenCalled();
  });

  it("a refusal from addPreference (a preference of their own it contradicts) is passed on as it is", async () => {
    addPreference.mockResolvedValueOnce({ ok: false, code: "invalid", error: 'You already have a preference of your own about this ("Mine").' });
    expect(await confirmProposal(ctx, KEY)).toEqual({ ok: false, code: "invalid", error: 'You already have a preference of your own about this ("Mine").' });
  });

  it("no: kept for this brand under the place's thing, and not offered again", async () => {
    const r = await dismissProposal(ctx, KEY);
    expect(r).toEqual({ ok: true, data: { key: KEY } });
    expect(upserts).toEqual([{ workspace_id: "ws-1", user_id: "owner-1", kind: REFERENCE_DISMISS_KIND["captions.placement"], value_key: KEY, dismissed_by: "viewer-1" }]);
    state.dismissed = [{ kind: "caption_position", value_key: KEY }];
    expect(await loadLearned(ctx, noPosts)).toEqual({ ok: true, data: null });
    expect(reads.every(([, o, w]) => o === "user_id=owner-1" && w === "workspace_id=ws-1")).toBe(true);
  });

  it("a dismissal of an edit's proposal does not hide a reference proposal", async () => {
    state.dismissed = [{ kind: "caption_position", value_key: '"top"' }];
    const r = await loadLearned(ctx, noPosts);
    expect(r.ok && r.data?.fromReferences.map((p) => p.key)).toEqual([KEY]);
  });

  it("the copy: sentence case, no dashes", () => {
    for (const w of Object.values(REFERENCE_WORDS)) { expect(w).not.toMatch(/[—–]/); expect(w.charAt(0)).toBe(w.charAt(0).toUpperCase()); }
  });
});
