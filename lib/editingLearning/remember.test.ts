// "Remember this" and a cut saved again around the choice (./remember.ts): the request carries the value the person
// was shown, and what is saved is read from the cut as stored. Both orders of the race:
//   1. the cut is saved with another value before the choice arrives: refused in a plain sentence, nothing written;
//   2. the cut is saved with another value after the choice has read it: what is saved is the value shown.
// The writers are stand-ins; what they do is tested on the database (supabase/tests/editingLearning.test.ts).

import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_STYLE } from "@/lib/studioClips/style";

const addPreference = vi.fn(async (..._a: unknown[]): Promise<unknown> => ({ ok: true, data: { id: "p-1", name: "N", value: {} } }));
vi.mock("@/lib/editingDna/decisions", () => ({ addPreference: (...a: unknown[]) => addPreference(...a) }));
const takeDecisionLock = vi.fn(async () => ({ ok: true, data: { token: "t" } }));
vi.mock("@/lib/editingDna/store", () => ({ getProfile: async () => ({ ok: true, data: { confirmedAt: null } }), takeDecisionLock: () => takeDecisionLock(), releaseDecisionLock: async () => ({ ok: true }) }));
const createPreference = vi.fn(async (..._a: unknown[]): Promise<unknown> => ({ ok: true, data: { id: "p-2" } }));
vi.mock("@/lib/editingKnowledge/store", () => ({ createPreference: (...a: unknown[]) => createPreference(...a), listPreferences: async () => ({ ok: true, data: [] }) }));

const { rememberEdit } = await import("./remember");
const { REMEMBER_NOTES } = await import("./words");

const CUT = "11111111-2222-4333-8444-555555555555";
const seg = { id: "s1", clipId: "c", in: 0, out: 3, role: "opener", note: "" };
const edlAt = (position: string) => ({ segments: [seg], style: { ...DEFAULT_STYLE, captions: { ...DEFAULT_STYLE.captions, position } } });
// The stored cut, as the one read of it finds it; `after` runs once it has been read (a save landing just then).
const stored = { edl: edlAt("top") as unknown, after: () => {} };
const client = {
  from: () => {
    const q = { select: () => q, eq: () => q, maybeSingle: async () => { const data = { id: CUT, project_id: "proj-1", edl: stored.edl }; stored.after(); return { data, error: null }; } };
    return q;
  },
};
const ctx = { client, ownerId: "owner-1", workspace: { id: "ws-1" }, viewerId: "viewer-1" } as never;

beforeEach(() => { stored.edl = edlAt("top"); stored.after = () => {}; for (const m of [addPreference, createPreference, takeDecisionLock]) m.mockClear(); });

describe("Remember this, when the cut is saved again around the choice", () => {
  it("saved with another value before the choice arrives: refused in a plain sentence, for either scope, and nothing is written", async () => {
    stored.edl = edlAt("middle");
    for (const scope of ["brand", "project"] as const) {
      const r = await rememberEdit(ctx, { kind: "caption_position", buildId: CUT, scope, value: "top" });
      expect(r).toEqual({ ok: false, code: "invalid", error: "Where the captions sit changed after you were asked, so nothing was saved. Save and choose again." });
      expect(r.ok ? "" : r.error).toBe(REMEMBER_NOTES.changed("where the captions sit"));
    }
    expect(addPreference).not.toHaveBeenCalled();
    expect(createPreference).not.toHaveBeenCalled();
    expect(takeDecisionLock).not.toHaveBeenCalled();
  });

  it("saved with another value after the choice has read the cut: the value saved is the one shown", async () => {
    stored.after = () => { stored.edl = edlAt("middle"); };
    const r = await rememberEdit(ctx, { kind: "caption_position", buildId: CUT, scope: "brand", value: "top" });
    expect(r.ok).toBe(true);
    expect(addPreference).toHaveBeenCalledTimes(1);
    expect(addPreference.mock.calls[0][1]).toMatchObject({ name: "Where the captions sit: the top", value: { captions: { placement: { slot: "top" } } } });
    stored.edl = edlAt("top");
    const p = await rememberEdit(ctx, { kind: "caption_position", buildId: CUT, scope: "project", value: "top" });
    expect(p.ok).toBe(true);
    expect(createPreference.mock.calls[0][1]).toMatchObject({ value: { captions: { placement: { slot: "top" } } }, projectId: "proj-1" });
  });

  it("the value shown and the stored value the same: saved as before", async () => {
    const r = await rememberEdit(ctx, { kind: "caption_position", buildId: CUT, scope: "brand", value: "top" });
    expect(r.ok).toBe(true);
  });
});
