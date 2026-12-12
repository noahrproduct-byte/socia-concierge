// A clip row's source_path and stabilized[*].path can be edited by its owner's session; this route lists, signs and
// (through stabilizeClip) downloads and writes next to them with the service role. Only a path inside the clip's own
// folder (<uploader>/<project>/<clip>/...) is ever used.
import { beforeEach, describe, expect, it, vi } from "vitest";

const OWN = "aaaaaaaa-0000-4000-8000-000000000001/proj-1/clip-1/source.mp4";
const VICTIM = "bbbbbbbb-0000-4000-8000-000000000002/proj-v/clip-v/source.mp4";
const VICTIM_COPY = "bbbbbbbb-0000-4000-8000-000000000002/proj-v/clip-v/stable-low.mp4";
const state = { row: null as Record<string, unknown> | null, signed: [] as string[], listed: [] as string[], jobs: 0 };

const query = () => {
  const q: Record<string, unknown> = {};
  for (const op of ["select", "eq", "limit", "update"]) q[op] = () => q;
  q.then = (res: (v: unknown) => unknown) => Promise.resolve({ data: state.row ? [state.row] : [], error: null }).then(res);
  return q;
};
const ctx = { client: { from: () => query() }, ownerId: "aaaaaaaa-0000-4000-8000-000000000001", viewerId: "aaaaaaaa-0000-4000-8000-000000000001", workspace: null, role: "owner", isOwner: true };
vi.mock("@/lib/studioClips/auth", () => ({ studioRequest: async () => ({ ok: true, ctx }), requireMutate: () => null, isMissingTable: () => false, MIGRATION_HINT: "" }));
vi.mock("@/lib/workspaces", () => ({ scopeToWorkspace: (q: unknown) => q }));
vi.mock("@/lib/rateLimit", () => ({ perUserLimit: async () => null }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => { state.jobs++; } }));
vi.mock("@/lib/studioClips/storage", async (orig) => ({
  ...(await orig<typeof import("@/lib/studioClips/storage")>()),
  signUrls: async (_c: unknown, paths: string[]) => { state.signed.push(...paths); return Object.fromEntries(paths.map((p) => [p, `https://signed/${p}`])); },
}));
vi.mock("@/lib/studioClips/stabilize", async (orig) => ({
  ...(await orig<typeof import("@/lib/studioClips/stabilize")>()),
  listStable: async (_c: unknown, folder: string) => { state.listed.push(folder); return {}; },
}));

const { GET, POST } = await import("./route");
const get = () => GET(new Request("https://sociaos.com/api/studio/clips/clip-1/stabilize?strength=low"), { params: Promise.resolve({ id: "clip-1" }) });
const post = () => POST(new Request("https://sociaos.com/api/studio/clips/clip-1/stabilize", { method: "POST", body: JSON.stringify({ strength: "low" }) }), { params: Promise.resolve({ id: "clip-1" }) });
const row = (source_path: string, stabilized: unknown = null) => ({ id: "clip-1", project_id: "proj-1", user_id: ctx.ownerId, source_path, duration_s: 10, stabilized });

beforeEach(() => { state.signed = []; state.listed = []; state.jobs = 0; });

describe("stabilize: paths planted on the clip row", () => {
  it("a foreign stabilized copy is never signed, and a foreign source folder is never listed", async () => {
    state.row = row(VICTIM, { low: { status: "done", path: VICTIM_COPY, at: "2026-12-07T00:00:00Z" } });
    const res = await get();
    const body = await res.json();
    expect(body.urls ?? {}).toEqual({});
    expect(state.signed).toEqual([]);
    expect(state.listed).toEqual([]);
  });

  it("a stabilized path outside the clip's own folder is ignored even when the source is the clip's", async () => {
    state.row = row(OWN, { low: { status: "done", path: VICTIM_COPY, at: "2026-12-07T00:00:00Z" } });
    await get();
    expect(state.signed).not.toContain(VICTIM_COPY);
    expect(state.listed).toEqual(["aaaaaaaa-0000-4000-8000-000000000001/proj-1/clip-1/"]);
  });

  it("no job starts on a foreign source", async () => {
    state.row = row(VICTIM);
    const res = await post();
    expect(res.status).toBe(409);
    expect(state.jobs).toBe(0);
  });

  it("the clip's own copy is signed and its own job starts as before", async () => {
    const own = "aaaaaaaa-0000-4000-8000-000000000001/proj-1/clip-1/stable-low.mp4";
    state.row = row(OWN, { low: { status: "done", path: own, at: "2026-12-07T00:00:00Z" } });
    const body = await (await get()).json();
    expect(body.urls.low).toBe(`https://signed/${own}`);
    state.row = row(OWN);
    expect((await post()).status).toBe(200);
    expect(state.jobs).toBe(1);
  });
});
