// lib/discoveryRun.ts runFreshDiscovery: the research run's accounts and content are saved through
// lib/competitorCaches.ts, with the service role, for the context's owner and workspace, from the run's own results,
// and only when the person asking may have them saved. The intel route lets any role in the workspace start a run
// (a forced refresh is owner and Admin only, checked in the route), so the owner, an Admin and a Member get their
// run saved; another workspace's user gets nothing saved. The context's own client never writes these tables.
// Stand-ins for YouTube and the niche check; no model is called (no key).

import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb, filterOf, type FakeDb, type Q } from "./backgroundAi/fakeDb.test-util";

const SERVICE = Symbol.for("socia.service-role-client");
let svc: FakeDb;
vi.mock("./supabase/service", () => ({ createServiceClient: () => svc }));
vi.mock("./youtube", () => ({
  ytConfigured: () => true,
  ytFormat: () => "Short",
  searchChannels: async () => [{ found: true, channelId: "UCpizza", handle: "pizzatube", title: "Pizza Tube", avatar: null, url: "https://www.youtube.com/@pizzatube", subscribers: 5000, description: "Neapolitan pizza at home" }],
  searchVideos: async () => [{ url: "https://www.youtube.com/shorts/dough01", channelId: "UCpizza", channelTitle: "Pizza Tube", title: "Dough in one take", thumb: null, publishedAt: "2026-12-01T00:00:00Z", durationSec: 30, views: 20000, likes: 900, comments: 20 }],
  resolveChannel: async () => null,
  channelMedianViews: async () => null,
}));
vi.mock("./nicheCheck", () => ({ checkNiche: async (_o: string, _f: string, items: { id: string }[]) => new Set(items.map((i) => i.id)) }));
vi.mock("./competitorAutoPick", () => ({ verifySuggestions: async () => [] }));
vi.mock("./discoverStyleLoad", () => ({ readStyleMemory: async () => null }));
vi.mock("./aiUsage", () => ({ recordAiUsage: () => undefined }));

const { runFreshDiscovery } = await import("./discoveryRun");
const { discoveryProfileFrom } = await import("./discovery");

const O = "cccccccc-0000-4000-8000-000000000003";
const B = "bbbbbbbb-0000-4000-8000-000000000002";
const AD = "dddddddd-0000-4000-8000-000000000004";
const M = "eeeeeeee-0000-4000-8000-000000000005";
const W1 = "cccccccc-1111-4000-8000-000000000003";

const svcAnswer = (q: Q) => {
  if (q.table === "workspaces") return { data: filterOf(q, "id") === W1 && filterOf(q, "owner_id") === O ? { id: W1 } : null, error: null };
  if (q.table === "workspace_members") {
    const role = filterOf(q, "workspace_id") === W1 ? ({ [AD]: "admin", [M]: "member" } as Record<string, string>)[String(filterOf(q, "user_id"))] : undefined;
    return { data: role ? { role } : null, error: null };
  }
  return { data: null, error: null };
};
const inputs = () => ({
  profile: discoveryProfileFrom({ niche: "Pizza restaurant", brandName: "Salvo's", goals: null, nicheDetail: null, brandDetail: null, ownHandle: null, ownFollowers: null, ownFormats: [] }),
  own: { keys: new Set<string>(), ids: new Set<string>(), handles: [] }, ownHandle: null, profileGaps: [], wsId: W1, main: null, seeds: [], ownStyle: null,
});

beforeEach(() => {
  vi.stubEnv("ANTHROPIC_API_KEY", "");
  svc = fakeDb(svcAnswer);
  Object.defineProperty(svc, SERVICE, { value: true });
});

const writes = () => svc.log.filter((q) => q.op !== "select" && (q.table === "discovered_accounts" || q.table === "discovered_content"));

describe("a research run's rows are saved through the one writer", () => {
  it("for the owner, an Admin and a Member: by the service role, for the owner and its workspace", async () => {
    for (const viewer of [O, AD, M]) {
      svc.log.length = 0;
      const client = fakeDb(() => undefined);
      const doc = await runFreshDiscovery({ viewerId: viewer, ownerId: O, workspace: { id: W1 } as never, role: viewer === O ? "owner" : "member", client, isOwner: viewer === O }, inputs() as never);
      expect(doc.accounts.length + doc.content.length, viewer).toBeGreaterThan(0);
      expect(writes().map((q) => `${q.op} ${q.table}`), viewer).toEqual(["upsert discovered_accounts", "upsert discovered_content", "delete discovered_accounts", "delete discovered_content"]);
      for (const q of writes().filter((x) => x.op === "upsert")) {
        for (const r of q.payload as Record<string, unknown>[]) {
          expect([r.user_id, r.workspace_id]).toEqual([O, W1]);
          expect(["youtube_api", "web_research"]).toContain(r.data_source);
        }
      }
      // The channel YouTube returned, and its likely Instagram twin (same handle), both from this run.
      expect((writes()[0].payload as { platform: string; handle: string }[]).map((r) => `${r.platform}:${r.handle}`).sort()).toEqual(["instagram:pizzatube", "youtube:pizzatube"]);
      // The context's own client writes neither table.
      expect(client.log.filter((q) => q.op !== "select" && q.table.startsWith("discovered_"))).toEqual([]);
    }
  });

  it("nothing for another workspace's user", async () => {
    await runFreshDiscovery({ viewerId: B, ownerId: O, workspace: { id: W1 } as never, role: "member", client: fakeDb(() => undefined), isOwner: false }, inputs() as never);
    expect(writes()).toEqual([]);
  });
});
