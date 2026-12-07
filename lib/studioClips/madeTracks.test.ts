// A cut's stored soundtrack path is signed only when the file is this library's own (lib/music/tracks.ts
// soundtrackOwned); a soundtrack that fails, such as one stored before these checks, is no soundtrack.
import { beforeEach, describe, expect, it, vi } from "vitest";

const OWNER = "aaaaaaaa-0000-4000-8000-000000000001";
const VICTIM = "bbbbbbbb-0000-4000-8000-000000000002";
const MEMBER = "dddddddd-0000-4000-8000-000000000004";
const T = "11111111-1111-4111-8111-111111111111";
const signed: string[] = [];
const failSign = { on: false as boolean | "empty" };

const members = { list: [] as string[] };
const db = {
  from: (table: string) => {
    const q: Record<string, unknown> = {};
    for (const op of ["select", "eq", "in"]) q[op] = () => q;
    q.then = (res: (v: unknown) => unknown) => Promise.resolve({ data: table === "workspaces" ? [{ id: "ws" }] : members.list.map((user_id) => ({ user_id })), error: null }).then(res);
    return q;
  },
  // Storage as Supabase answers: an error for a failed call; a row with no link for an object that isn't there.
  storage: {
    from: () => ({
      createSignedUrls: async (paths: string[]) => {
        if (failSign.on === true) return { data: null, error: { message: "storage down" } };
        if (failSign.on === "empty") return { data: paths.map((p) => ({ path: p, signedUrl: null, error: "Object not found" })), error: null };
        signed.push(...paths);
        return { data: paths.map((p) => ({ path: p, signedUrl: `https://signed/${p}`, error: null })), error: null };
      },
    }),
  },
};
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => db }));

const { madeTracks } = await import("./server");
const cut = (path: string, trackId = T) => ({ edl: { soundtrack: { trackId, path } } });

beforeEach(() => { signed.length = 0; members.list = []; failSign.on = false; vi.spyOn(console, "error").mockImplementation(() => undefined); });

describe("madeTracks", () => {
  it("a planted soundtrack is not signed and plays nothing", async () => {
    for (const path of [`${VICTIM}/proj-v/clip-v/source.mp4`, `${VICTIM}/library/music/${T}.m4a`, `${OWNER}/library/music/${T}.m4a/../../x`, `${OWNER}/proj-1/music/../../${VICTIM}/a.mp3`]) {
      expect(await madeTracks(db as never, cut(path), OWNER, "proj-1")).toEqual({ music: {}, unserved: { trackId: T, reason: "not_available" } });
    }
    // The right folder, someone else's track id: not this track's file.
    expect((await madeTracks(db as never, cut(`${OWNER}/library/music/22222222-2222-4222-8222-222222222222.m4a`), OWNER, "proj-1")).music).toEqual({});
    expect(signed).toEqual([]);
  });

  it("the library's own track, a current member's, and SOCIA's project music are signed as before", async () => {
    members.list = [MEMBER];
    expect(await madeTracks(db as never, cut(`${OWNER}/library/music/${T}.m4a`), OWNER, "proj-1")).toEqual({ music: { [T]: `https://signed/${OWNER}/library/music/${T}.m4a` }, unserved: null });
    expect(Object.keys((await madeTracks(db as never, cut(`${MEMBER}/library/music/${T}.mp3`), OWNER, "proj-1")).music)).toEqual([T]);
    expect(Object.keys((await madeTracks(db as never, cut(`${OWNER}/proj-1/music/build-${T}.mp3`), OWNER, "proj-1")).music)).toEqual([T]);
  });

  it("a former member's track in a cut is no soundtrack", async () => {
    expect(await madeTracks(db as never, cut(`${MEMBER}/library/music/${T}.mp3`), OWNER, "proj-1")).toEqual({ music: {}, unserved: { trackId: T, reason: "not_available" } });
  });
});

describe("madeTracks when signing fails", () => {
  it("a signing call that fails is cannot_verify; a deleted file is not_available; never no link and no reason", async () => {
    failSign.on = true;
    expect(await madeTracks(db as never, cut(`${OWNER}/library/music/${T}.m4a`), OWNER, "proj-1")).toEqual({ music: {}, unserved: { trackId: T, reason: "cannot_verify" } });
    // The call answered with no link for it: the file is gone, not a passing failure.
    failSign.on = "empty";
    expect(await madeTracks(db as never, cut(`${OWNER}/library/music/${T}.m4a`), OWNER, "proj-1")).toEqual({ music: {}, unserved: { trackId: T, reason: "not_available" } });
    failSign.on = false;
  });
});
