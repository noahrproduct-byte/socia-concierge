// The export and draft routes check a cut's stored music themselves (soundtrackOwned) and refuse, before anything is
// counted, signed or saved, when it can't be served now. A cut without music is never refused for it.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";

const ctx = { client: {}, ownerId: "owner-1", viewerId: "owner-1", workspace: null, role: "owner", isOwner: true };
const state = { soundtrack: null as unknown, owned: "yes" as "yes" | "no" | "unknown", handed: 0, drafted: 0 };
vi.mock("@/lib/studioClips/auth", () => ({ studioRequest: async () => ({ ok: true, ctx, viewerId: "owner-1" }), requireMutate: () => null, isMissingTable: () => false, MIGRATION_HINT: "", buildMissing: () => NextResponse.json({ error: "missing" }, { status: 404 }) }));
vi.mock("@/lib/studioClips/server", () => ({
  loadBuildRow: async () => ({ id: "b-1", project_id: "p-1", opportunity_idx: -1, edl: state.soundtrack ? { soundtrack: state.soundtrack } : {}, post_id: null, caption: null }),
  isOwnCutIdx: () => true, buildFeature: () => "build_from_clips",
  markRendered: async () => { state.drafted++; },
}));
vi.mock("@/lib/music/tracks", () => ({ soundtrackOwned: async () => state.owned }));
vi.mock("@/lib/planGuard", () => ({ requireFeature: async () => ({ denied: null }), requireUsage: async () => ({ denied: null, usage: null }) }));
vi.mock("@/lib/studioClips/exportToken", () => ({ signedExportPath: () => "owner-1/studio/b-1/1-sig.mp4", verifyExportPath: () => true }));
vi.mock("@/lib/studioClips/cutMeter", () => ({ handOverCut: async () => { state.handed++; return { ok: true, tracked: true, usage: null }; }, cutCounted: async () => false, isAutopilotBuild: async () => false }));
vi.mock("@/lib/instagramSync", () => ({ getActiveConnection: async () => null }));
vi.mock("@/lib/teamWorkServer", () => ({ stampPostAuthor: async () => undefined }));

const exportRoute = await import("./route");
const draftRoute = await import("../draft/route");
const params = { params: Promise.resolve({ id: "b-1" }) };
const post = () => exportRoute.POST(new Request("https://sociaos.com/api/studio/builds/b-1/export", { method: "POST" }), params);
const draft = () => draftRoute.POST(new Request("https://sociaos.com/api/studio/builds/b-1/draft", { method: "POST", body: JSON.stringify({ path: "owner-1/studio/b-1/1-sig.mp4", durationSec: 10 }) }), params);

beforeEach(() => { state.soundtrack = { trackId: "t", path: "x" }; state.owned = "yes"; state.handed = 0; state.drafted = 0; });

describe("export and draft with the cut's music not servable", () => {
  for (const [owned, msg] of [
    ["unknown", "This video's music couldn't be loaded just now, so it can't be exported yet. Try again in a moment."],
    ["no", "This video's music isn't available to this account any more. Pick another sound or take the music out, then export."],
  ] as const) {
    it(`${owned}: both refuse with 409 and the message, nothing signed or saved`, async () => {
      state.owned = owned;
      const e = await post();
      expect(e.status).toBe(409);
      expect((await e.json()).error).toBe(msg);
      const d = await draft();
      expect(d.status).toBe(409);
      expect((await d.json()).error).toBe(msg);
      expect(state.drafted).toBe(0);
    });
  }

  it("a cut without music, or with music the server verified, exports as before", async () => {
    state.soundtrack = null;
    state.owned = "unknown";
    expect((await post()).status).toBe(200);
    state.soundtrack = { trackId: "t", path: "x" };
    state.owned = "yes";
    const e = await post();
    expect(e.status).toBe(200);
    expect((await e.json()).path).toBe("owner-1/studio/b-1/1-sig.mp4");
  });
});
