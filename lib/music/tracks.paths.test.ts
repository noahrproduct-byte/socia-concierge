// A track record's path can be edited by its owner's session, and the server signs, lists and deletes the file with
// the service role. A record whose file isn't its own (<uploader>/library/music/<record id>.<ext>, the uploader the
// owner or one of the owner's team) is treated as not there: never signed, confirmed or deleted.
import { beforeEach, describe, expect, it, vi } from "vitest";

const OWNER = "aaaaaaaa-0000-4000-8000-000000000001";
const MEMBER = "dddddddd-0000-4000-8000-000000000004";
const VICTIM = "bbbbbbbb-0000-4000-8000-000000000002";
const T_OWN = "11111111-1111-4111-8111-111111111111";
const T_MEMBER = "22222222-2222-4222-8222-222222222222";
const T_PLANT = "33333333-3333-4333-8333-333333333333";
const VICTIM_FILE = `${VICTIM}/proj-v/clip-v/source.mp4`;

type Row = Record<string, unknown>;
const state = { tracks: [] as Row[], members: [] as Row[], signed: [] as string[], listed: [] as string[], removed: [] as string[], dropped: [] as unknown[], teamFails: false };

function db() {
  return {
    from(table: string) {
      const filters: [string, unknown][] = [];
      const q: Record<string, unknown> = {};
      let deleting = false;
      for (const op of ["select", "order", "limit", "update", "insert", "upsert", "maybeSingle"]) q[op] = () => q;
      q.delete = () => { deleting = true; return q; };
      q.eq = (c: string, v: unknown) => { filters.push([c, v]); if (deleting && c === "id") state.dropped.push(v); return q; };
      q.in = (c: string, v: unknown[]) => { filters.push([c, v]); return q; };
      const rows = () => {
        const src = table === "studio_tracks" ? state.tracks : table === "workspaces" ? [{ id: "ws-1", owner_id: OWNER }] : table === "workspace_members" ? state.members : [];
        return src.filter((r) => filters.every(([c, v]) => (Array.isArray(v) ? v.includes(r[c]) : r[c] === v)));
      };
      q.then = (res: (v: unknown) => unknown) =>
        Promise.resolve(state.teamFails && table === "workspace_members" ? { data: null, error: { message: "timeout" } } : { data: rows(), error: null }).then(res);
      return q;
    },
    storage: {
      from: () => ({
        createSignedUrls: async (paths: string[]) => { state.signed.push(...paths); return { data: paths.map((p) => ({ path: p, signedUrl: `https://signed/${p}` })), error: null }; },
        list: async (folder: string, o: { search: string }) => { state.listed.push(`${folder}/${o.search}`); return { data: [{ name: o.search, metadata: { size: 1000 } }], error: null }; },
        remove: async (paths: string[]) => { state.removed.push(...paths); return { error: null }; },
      }),
    },
  };
}
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => db() }));

const { confirmTrack, deleteTrack, listTracks, loadTrack, trackOwnsPath, TrackCheckUnavailable } = await import("./tracks");

const track = (id: string, path: string, ready = true): Row => ({
  id, user_id: OWNER, workspace_id: null, name: id.slice(0, 4), source_name: null, path, duration_s: 10, bytes: 1000, ready, created_at: "2026-12-01T00:00:00Z", last_used_at: null,
});

beforeEach(() => {
  state.tracks = [
    track(T_OWN, `${OWNER}/library/music/${T_OWN}.m4a`),
    track(T_MEMBER, `${MEMBER}/library/music/${T_MEMBER}.mp3`),
    track(T_PLANT, VICTIM_FILE),
  ];
  state.members = [{ workspace_id: "ws-1", user_id: MEMBER }];
  state.signed = []; state.listed = []; state.removed = []; state.dropped = []; state.teamFails = false;
});

const client = () => db() as never;

describe("trackOwnsPath", () => {
  const who = new Set([OWNER]);
  it("accepts only <uploader>/library/music/<record id>.<ext> of an allowed uploader", () => {
    expect(trackOwnsPath({ id: T_OWN, path: `${OWNER}/library/music/${T_OWN}.m4a` }, who)).toBe(true);
    expect(trackOwnsPath({ id: T_OWN, path: `${OWNER}/library/music/${T_OWN}.M4A` }, who)).toBe(true);
    expect(trackOwnsPath({ id: T_OWN, path: VICTIM_FILE }, who)).toBe(false);
    expect(trackOwnsPath({ id: T_OWN, path: `${VICTIM}/library/music/${T_OWN}.m4a` }, who)).toBe(false);
    expect(trackOwnsPath({ id: T_OWN, path: `${OWNER}/library/music/${T_PLANT}.m4a` }, who)).toBe(false);
    expect(trackOwnsPath({ id: T_OWN, path: `${OWNER}/library/music/../../${VICTIM}/x/${T_OWN}.m4a` }, who)).toBe(false);
    expect(trackOwnsPath({ id: T_OWN, path: `${OWNER}/library/music/${T_OWN}.html` }, who)).toBe(false);
    expect(trackOwnsPath({ id: T_OWN, path: null }, who)).toBe(false);
  });
});

describe("a planted track", () => {
  it("is not listed and its file is not signed; the owner's and a team member's tracks still are", async () => {
    const list = await listTracks(client(), OWNER, null);
    expect(list.map((t) => t.id).sort()).toEqual([T_OWN, T_MEMBER].sort());
    expect(list.every((t) => t.url)).toBe(true);
    expect(state.signed).not.toContain(VICTIM_FILE);
  });

  it("is not found, so it is not confirmed (its folder is never listed) and not deleted", async () => {
    expect(await loadTrack(client(), OWNER, null, T_PLANT)).toBeNull();
    expect(await confirmTrack(client(), OWNER, null, T_PLANT)).toBeNull();
    expect(await deleteTrack(client(), OWNER, null, T_PLANT)).toBe(false);
    expect(state.listed).toEqual([]);
    expect(state.signed).toEqual([]);
    expect(state.removed).toEqual([]);
  });

  it("a former member's folder is not trusted", async () => {
    state.members = [];
    expect(await loadTrack(client(), OWNER, null, T_MEMBER)).toBeNull();
  });
});

describe("a track a former team member left", () => {
  beforeEach(() => { state.members = []; });

  it("the owner sees it, unplayable and marked unavailable; a member doesn't see it; its file is never signed", async () => {
    const owner = await listTracks(client(), OWNER, null, { isOwner: true });
    expect(owner.find((t) => t.id === T_MEMBER)).toMatchObject({ unavailable: true, url: null });
    expect((await listTracks(client(), OWNER, null)).map((t) => t.id)).toEqual([T_OWN]);
    expect(state.signed).not.toContain(`${MEMBER}/library/music/${T_MEMBER}.mp3`);
    // The planted path that isn't shaped like a track stays hidden, from the owner too.
    expect(owner.map((t) => t.id)).not.toContain(T_PLANT);
  });

  it("the owner can remove its record, never its file; a member can't remove it; a planted path still can't be removed", async () => {
    expect(await deleteTrack(client(), OWNER, null, T_MEMBER)).toBe(false);
    expect(await deleteTrack(client(), OWNER, null, T_MEMBER, { isOwner: true })).toBe(true);
    expect(state.dropped).toEqual([T_MEMBER]);
    expect(state.removed).toEqual([]);
    expect(await deleteTrack(client(), OWNER, null, T_PLANT, { isOwner: true })).toBe(false);
    expect(state.removed).toEqual([]);
  });

  it("can't be confirmed or used in a cut", async () => {
    expect(await confirmTrack(client(), OWNER, null, T_MEMBER)).toBeNull();
    expect(await loadTrack(client(), OWNER, null, T_MEMBER)).toBeNull();
    expect(state.signed).toEqual([]);
  });

  it("the owner's own track is confirmed and deleted as before", async () => {
    state.tracks[0].ready = false;
    const t = await confirmTrack(client(), OWNER, null, T_OWN);
    expect(t?.url).toBe(`https://signed/${OWNER}/library/music/${T_OWN}.m4a`);
    expect(await deleteTrack(client(), OWNER, null, T_OWN)).toBe(true);
    expect(state.removed).toEqual([`${OWNER}/library/music/${T_OWN}.m4a`]);
  });
});

describe("when the team can't be read", () => {
  it("a current member's track is left out this time (not shown as a former member's, not removable); the owner's own still lists", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    state.teamFails = true;
    const list = await listTracks(client(), OWNER, null, { isOwner: true });
    expect(list.map((t) => t.id)).toEqual([T_OWN]);
    expect(list.some((t) => t.unavailable)).toBe(false);
    // Removing it, or confirming it, is an error to retry, not "not found"; nothing is changed.
    await expect(deleteTrack(client(), OWNER, null, T_MEMBER, { isOwner: true })).rejects.toBeInstanceOf(TrackCheckUnavailable);
    await expect(confirmTrack(client(), OWNER, null, T_MEMBER)).rejects.toBeInstanceOf(TrackCheckUnavailable);
    expect(state.dropped).toEqual([]);
    expect(state.removed).toEqual([]);
    state.teamFails = false;
    expect((await listTracks(client(), OWNER, null, { isOwner: true })).find((t) => t.id === T_MEMBER)?.url).toBeTruthy();
    log.mockRestore();
  });

  it("a member confirming their own upload is not stopped by it: the same record is confirmed, nothing else is made", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    state.teamFails = true;
    state.tracks[1].ready = false;
    const t = await confirmTrack(client(), OWNER, null, T_MEMBER, { viewerId: MEMBER });
    expect(t?.id).toBe(T_MEMBER);
    expect(t?.url).toBe(`https://signed/${MEMBER}/library/music/${T_MEMBER}.mp3`);
    expect(state.tracks).toHaveLength(3);
    expect(state.removed).toEqual([]);
    log.mockRestore();
  });

  it("says plainly that it couldn't be checked, without claiming nothing changed", () => {
    expect(new TrackCheckUnavailable().message).toBe("This sound couldn't be checked just now. Try again.");
  });
});
