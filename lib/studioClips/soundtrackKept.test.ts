// The ownership check on a cut's soundtrack decides only whether this response carries a signed link. The stored
// soundtrack is never removed or changed by it: not on a failed team read, not for a path that fails the check. A NEW
// soundtrack still comes only from the playlist (loadTrack).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { validateEdl } from "./edl";

const OWNER = "aaaaaaaa-0000-4000-8000-000000000001";
const MEMBER = "dddddddd-0000-4000-8000-000000000004";
const VICTIM = "bbbbbbbb-0000-4000-8000-000000000002";
const T = "11111111-1111-4111-8111-111111111111";
const MEMBER_TRACK = { trackId: T, name: "Song", path: `${MEMBER}/library/music/${T}.mp3`, musicVolume: 0.6, originalVolume: 1 };
const PLANTED = { trackId: "planted", name: "x", path: `${VICTIM}/proj-v/clip-v/source.mp4`, musicVolume: 0.6, originalVolume: 1 };

const state = { teamFails: false, build: null as Record<string, unknown> | null, saved: [] as Record<string, unknown>[], signed: [] as string[] };
const clip = { id: "clip-a", project_id: "proj-1", user_id: OWNER, position: 0, name: "a", duration_s: 8, frames: [], status: "ready", purged_at: null, card: null, transcript: null, facts: null, created_at: "2026-12-01" };

function db() {
  return {
    from(table: string) {
      let upd: Record<string, unknown> | null = null;
      const q: Record<string, unknown> = {};
      for (const op of ["select", "eq", "in", "order", "limit", "is", "maybeSingle", "single"]) q[op] = () => q;
      q.update = (v: Record<string, unknown>) => { upd = v; return q; };
      q.then = (res: (v: unknown) => unknown) => {
        if (upd && table === "studio_builds") { state.saved.push(upd); state.build = { ...state.build!, ...upd }; }
        if ((table === "workspaces" || table === "workspace_members") && state.teamFails) return Promise.resolve({ data: null, error: { message: "timeout" } }).then(res);
        const data = table === "studio_builds" ? [state.build] : table === "studio_clips" ? [clip] : table === "workspaces" ? [{ id: "ws-1" }] : table === "workspace_members" ? [{ user_id: MEMBER }] : [];
        return Promise.resolve({ data, error: null }).then(res);
      };
      return q;
    },
    storage: { from: () => ({ createSignedUrls: async (p: string[]) => { state.signed.push(...p); return { data: p.map((x) => ({ path: x, signedUrl: `https://signed/${x}` })), error: null }; } }) },
  };
}
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => db() }));

const { buildPlayerData, saveBuildEdl } = await import("./server");

const edlWith = (soundtrack: unknown) => ({ ...validateEdl({ segments: [{ clipId: "clip-a", in: 0, out: 4 }] }, [{ id: "clip-a", position: 0, durationSec: 8, words: null, silences: null }] as never).edl, soundtrack });
const setBuild = (soundtrack: unknown) => {
  state.build = { id: "b-1", project_id: "proj-1", user_id: OWNER, workspace_id: null, opportunity_idx: -1, edl: edlWith(soundtrack), edl_history: [], guide: {}, caption: null, render_path: null, created_at: "2026-12-01", updated_at: "2026-12-01" };
};

beforeEach(() => { state.teamFails = false; state.saved = []; state.signed = []; vi.spyOn(console, "error").mockImplementation(() => undefined); });

describe("a cut's stored soundtrack", () => {
  it("a failed team read: not signed this time, the save keeps it exactly, and it plays again on the next good load", async () => {
    setBuild(MEMBER_TRACK);
    state.teamFails = true;
    const first = await buildPlayerData(db() as never, OWNER, null, "b-1", true);
    expect(first?.music).toEqual({});
    expect(state.signed).toEqual([]);
    // The editor saves the cut it was given, soundtrack included.
    await saveBuildEdl(db() as never, OWNER, null, "b-1", first!.build.edl as never);
    expect((state.saved.at(-1)!.edl as { soundtrack: unknown }).soundtrack).toMatchObject({ trackId: T, path: MEMBER_TRACK.path });
    state.teamFails = false;
    const next = await buildPlayerData(db() as never, OWNER, null, "b-1", true);
    expect(next?.music).toEqual({ [T]: `https://signed/${MEMBER_TRACK.path}` });
  });

  it("a planted soundtrack is never signed, and the server writes no new soundtrack that didn't come from the playlist", async () => {
    setBuild(PLANTED);
    const view = await buildPlayerData(db() as never, OWNER, null, "b-1", true);
    expect(view?.music).toEqual({});
    expect(state.signed).not.toContain(PLANTED.path);
    // Asking for a different track that isn't in the playlist adds nothing.
    await saveBuildEdl(db() as never, OWNER, null, "b-1", { ...(view!.build.edl as object), soundtrack: { ...PLANTED, trackId: "another", path: `${VICTIM}/x.mp3` } } as never);
    expect(JSON.stringify(state.saved.at(-1))).not.toContain(`${VICTIM}/x.mp3`);
  });
});
