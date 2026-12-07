// The cached read of another Instagram account is written by SOCIA's server
// (service role) from what Meta returned, for the signed-in owner only, never
// through the person's session (supabase/competitor-snapshots-server-only.sql).
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/igResearch", () => ({ researchConnection: vi.fn(async () => ({ igUserId: "socia-research", pageToken: "t" })) }));
vi.mock("@/lib/reelObservations", () => ({ recordObservations: vi.fn(async () => 0) }));
vi.mock("@/lib/workspaces", () => ({ workspacesEnabled: vi.fn(async () => false), activeWorkspaceId: vi.fn(async () => null) }));
vi.mock("@/lib/igBusinessDiscovery", async (orig) => ({
  ...(await orig<typeof import("@/lib/igBusinessDiscovery")>()),
  businessDiscovery: vi.fn(async (_ig: string, _tok: string, handle: string) => ({
    ok: true,
    account: {
      username: handle, name: "Cafe One", biography: null, profilePicture: "https://cdn/pic.jpg", followers: 1200, mediaCount: 40,
      media: [{ permalink: "https://www.instagram.com/reel/ABC/", caption: "hi", thumbnailUrl: "https://cdn/t.jpg", mediaUrl: "https://cdn/v.mp4", likes: 10, comments: 2, timestamp: "2026-12-01T10:00:00Z", mediaType: "VIDEO", views: 5000 }],
    },
  })),
}));

import { igCompetitorRows } from "./igCompetitorData";
import { withPrivateTables } from "./supabase/privateTables";

type Call = { via: "session" | "service"; table: string; op: string; args: unknown[] };

function fakeClient(via: Call["via"], calls: Call[]) {
  return {
    from(table: string) {
      const q: Record<string, unknown> = {};
      for (const op of ["select", "eq", "in", "limit", "order", "upsert", "insert", "update", "delete", "maybeSingle", "single"]) {
        q[op] = (...args: unknown[]) => { calls.push({ via, table, op, args }); return q; };
      }
      q.then = (res: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(res);
      return q;
    },
    auth: {},
    storage: {},
  };
}

describe("igCompetitorRows writes the cache with the service role, for the owner", () => {
  let calls: Call[];
  let client: ReturnType<typeof fakeClient>;
  beforeEach(() => {
    calls = [];
    client = withPrivateTables(fakeClient("session", calls) as never, () => fakeClient("service", calls) as never) as unknown as ReturnType<typeof fakeClient>;
  });

  it("stores Meta's answer under the signed-in owner's id through the service role", async () => {
    const res = await igCompetitorRows(client as never, "owner-a", ["@Cafe_One"], true);
    expect(res.enabled).toBe(true);
    const up = calls.filter((c) => c.op === "upsert");
    expect(up).toHaveLength(1);
    expect(up[0].via).toBe("service");
    expect(up[0].table).toBe("ig_competitor_snapshots");
    const row = up[0].args[0] as Record<string, unknown>;
    expect(row.user_id).toBe("owner-a");
    expect(row.handle).toBe("cafe_one");
    expect(row.followers).toBe(1200);
    expect((row.media as { views: number }[])[0].views).toBe(5000);
  });

  it("never touches the snapshot table through the person's session", async () => {
    await igCompetitorRows(client as never, "owner-a", ["cafe_one"], false);
    expect(calls.filter((c) => c.table === "ig_competitor_snapshots" && c.via === "session")).toEqual([]);
    // The cache read is filtered to the owner.
    const read = calls.filter((c) => c.table === "ig_competitor_snapshots" && c.op === "eq");
    expect(read.some((c) => c.args[0] === "user_id" && c.args[1] === "owner-a")).toBe(true);
  });
});

describe("a team member's read (lib/context.ts gives a member's request the service client, the owner's id)", () => {
  it("reads and writes the brand owner's rows with the service role, never under the member's own id", async () => {
    const calls: Call[] = [];
    // A member's ctx.client is the service client itself.
    const memberCtx = { client: fakeClient("service", calls), ownerId: "owner-a", viewerId: "member-m" };
    await igCompetitorRows(memberCtx.client as never, memberCtx.ownerId, ["cafe_one"], false);
    const up = calls.filter((c) => c.op === "upsert");
    expect(up).toHaveLength(1);
    expect(up[0]).toMatchObject({ via: "service", table: "ig_competitor_snapshots" });
    expect((up[0].args[0] as { user_id: string }).user_id).toBe("owner-a");
    const filters = calls.filter((c) => c.table === "ig_competitor_snapshots" && c.op === "eq").map((c) => c.args);
    expect(filters).toContainEqual(["user_id", "owner-a"]);
    expect(JSON.stringify(calls)).not.toContain("member-m");
  });
});
