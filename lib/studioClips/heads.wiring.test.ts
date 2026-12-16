// Head readings (heads.ts) are stored and handed out only for accounts SOCIA directs for (STUDIO_DIRECTOR). With it off,
// nothing is stored, the editor is sent nothing new, and the project page is not asked to measure.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { validateEdl } from "./edl";

const OWNER = "aaaaaaaa-0000-4000-8000-000000000001", OTHER = "bbbbbbbb-0000-4000-8000-000000000002";
const heads = [{ t: 1, head: { top: 0.3, bottom: 0.6 } }, { t: 3, head: null }];
const facts = { sharpness: 12, motion: 3 };
const state = { clip: {} as Record<string, unknown>, saved: [] as { v: Record<string, unknown>; where: Record<string, unknown> }[], held: false };

function db() {
  return {
    from(table: string) {
      let upd: Record<string, unknown> | null = null;
      const where: Record<string, unknown> = {}, q: Record<string, unknown> = {};
      for (const op of ["select", "in", "order", "limit", "is", "maybeSingle", "single"]) q[op] = () => q;
      q.eq = (k: string, v: unknown) => { where[k] = v; return q; };
      q.update = (v: Record<string, unknown>) => { upd = v; return q; };
      q.then = (res: (v: unknown) => unknown) => {
        if (upd && table === "studio_clips") state.saved.push({ v: upd, where });
        const mine = where.user_id === undefined || where.user_id === OWNER;
        const build = { id: "b-1", project_id: "proj-1", user_id: OWNER, workspace_id: null, opportunity_idx: -1, edl: { ...validateEdl({ segments: [{ clipId: "clip-a", in: 0, out: 4 }] }, [{ id: "clip-a", position: 0, durationSec: 8, words: null, silences: null }] as never).edl, ...(state.held ? { captionPlaces: { from: "lower", at: {}, held: true } } : {}) }, edl_history: [], guide: {}, caption: null, render_path: null, created_at: "2026-12-01", updated_at: "2026-12-01" };
        const data = !mine ? [] : table === "studio_clips" ? [state.clip] : table === "studio_builds" ? [build] : table === "workspaces" ? [{ id: "ws-1" }] : [];
        return Promise.resolve({ data, error: null }).then(res);
      };
      return q;
    },
    storage: { from: () => ({ createSignedUrls: async (p: string[]) => ({ data: p.map((x) => ({ path: x, signedUrl: `https://signed/${x}` })), error: null }), list: async () => ({ data: [], error: null }) }) },
  };
}
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => db() }));
const { buildPlayerData, saveHeads } = await import("./server");
const save = (given: unknown, owner = OWNER) => saveHeads(db() as never, owner, null, "clip-a", given);

beforeEach(() => {
  state.saved = [];
  state.clip = { id: "clip-a", project_id: "proj-1", user_id: OWNER, position: 0, name: "a", duration_s: 8, width: 1080, height: 1920, frames: [], status: "ready", purged_at: null, card: null, transcript: null, facts, source_path: `${OWNER}/proj-1/clip-a/source.mp4`, created_at: "2026-12-01" };
});
afterEach(() => vi.unstubAllEnvs());

describe("storing where the head is", () => {
  it("is kept beside the clip's other facts, on that owner's clip only", async () => {
    vi.stubEnv("STUDIO_DIRECTOR", "1");
    expect(await save(heads)).toBe(true);
    expect(state.saved).toEqual([{ v: { facts: { ...facts, heads } }, where: { id: "clip-a", user_id: OWNER } }]);
    expect(await save(heads, OTHER)).toBe(false);
    expect(state.saved).toHaveLength(1);
  });
  it("stores nothing with the switch off, for another account, or for readings that are not readings", async () => {
    expect(await save(heads)).toBe(false);
    vi.stubEnv("STUDIO_DIRECTOR", "accounts"); vi.stubEnv("STUDIO_DIRECTOR_ACCOUNTS", OTHER);
    expect(await save(heads)).toBe(false);
    vi.stubEnv("STUDIO_DIRECTOR", "1");
    for (const bad of [[], "x", [{ t: 99, head: null }], [{ t: 1, head: { top: 0.9, bottom: 0.1 } }]]) expect(await save(bad)).toBe(false);
    state.clip.facts = null; expect(await save(heads)).toBe(false);
    state.clip.facts = facts; state.clip.purged_at = "2026-12-02"; expect(await save(heads)).toBe(false);
    expect(state.saved).toEqual([]);
  });
});

describe("what the editor is sent", () => {
  it("the stored readings only where SOCIA directs", async () => {
    state.clip.facts = { ...facts, heads };
    const off = await buildPlayerData(db() as never, OWNER, null, "b-1", true);
    expect(off!.sources).toHaveLength(1);
    expect(off!.sources[0]).not.toHaveProperty("heads");
    expect(off!.sources[0]).not.toHaveProperty("drawHeads");
    expect(off).not.toHaveProperty("measureHeads");
    // A cut placed while SOCIA directed is still drawn right after: its readings come under a name no step reads.
    state.held = true;
    const held = (await buildPlayerData(db() as never, OWNER, null, "b-1", true))!;
    expect([held.sources[0].heads, held.sources[0].drawHeads, held.measureHeads]).toEqual([undefined, heads, undefined]);
    state.held = false;
    vi.stubEnv("STUDIO_DIRECTOR", "1");
    expect((await buildPlayerData(db() as never, OWNER, null, "b-1", true))!.sources[0].heads).toEqual(heads);
  });
});

describe("a still that never loads", () => {
  it("does not hold the video up past its time", async () => {
    vi.doMock("./matte", () => ({ loadSegmenter: () => new Promise(() => undefined), MATTE_WIDTH: 256 }));
    vi.stubGlobal("document", {});
    const { measureHeads } = await import("./measureHeads");
    const t0 = performance.now();
    expect(await measureHeads([{ t: 0, url: "x" }], t0 + 60)).toBeNull();
    expect(performance.now() - t0).toBeLessThan(1000);
    vi.unstubAllGlobals();
  });
});
