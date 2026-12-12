// Saving brand details merges into the row as saved now, and never into {} when that row can't be read: such a
// save would wipe what else is stored there, the "Automatic AI analysis" switch included.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb, type Q } from "@/lib/backgroundAi/fakeDb.test-util";

let db: ReturnType<typeof fakeDb>;
let readFails = false;
let stored: Record<string, unknown> = { voice: "Bold", backgroundAi: { off: true, at: "2026-12-06T10:00:00Z" } };
let brandWs: { id: string; brand_detail: Record<string, unknown> } | null = null;

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => Object.assign(db, { auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) } }) }));
vi.mock("@/lib/context", () => ({
  resolveContext: async () => ({ ownerId: "u1", viewerId: "u1", workspace: brandWs, role: "owner", client: db }),
  brandWorkspace: () => brandWs,
  can: () => true,
  forbiddenCopy: () => "",
}));
vi.mock("@/lib/postingStreakLoad", () => ({ syncPostingTarget: async () => undefined }));

const { POST } = await import("./route");
const save = (body: unknown) => POST(new Request("https://sociaos.com/api/profile", { method: "POST", body: JSON.stringify(body) }));

beforeEach(() => {
  readFails = false;
  brandWs = null;
  stored = { voice: "Bold", backgroundAi: { off: true, at: "2026-12-06T10:00:00Z" } };
  db = fakeDb((q: Q) => {
    if ((q.table === "profiles" || q.table === "workspaces") && q.op === "select") return readFails ? { data: null, error: { message: "down" } } : { data: { brand_detail: stored }, error: null };
    return undefined;
  });
});

const writes = () => db.log.filter((q) => (q.table === "profiles" && q.op === "upsert") || (q.table === "workspaces" && q.op === "update"));

describe("saving brand details", () => {
  it("refuses, and writes nothing, when the default brand's details can't be read", async () => {
    readFails = true;
    const r = await save({ brand_detail: { voice: "Casual" } });
    expect(r.status).toBe(500);
    expect(writes()).toEqual([]);
  });

  it("refuses, and writes nothing, when a workspace brand's details can't be read", async () => {
    brandWs = { id: "w1", brand_detail: {} };
    readFails = true;
    const r = await save({ brand_detail: { voice: "Casual" } });
    expect(r.status).toBe(500);
    expect(writes()).toEqual([]);
  });

  it("keeps the switch and everything else it didn't send", async () => {
    await save({ brand_detail: { voice: "Casual" } });
    const w = writes()[0];
    expect((w.payload as { brand_detail: unknown }).brand_detail).toMatchObject({ voice: "Casual", backgroundAi: { off: true } });
  });
});
