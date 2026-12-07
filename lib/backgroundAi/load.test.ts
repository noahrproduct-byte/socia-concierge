import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb, filterOf, type Answer, type Q } from "./fakeDb.test-util";

let db: ReturnType<typeof fakeDb>;
vi.mock("../supabase/service", () => ({ createServiceClient: () => db }));
// next/server's after() is not used here; scheduleBackground is not imported by the loader.

const { openGate, noteBrandOpened, notesKey, setAutomaticAi, automaticAiOn } = await import("./load");

const NOW = new Date("2026-12-06T12:00:00Z");
const DAY = 86_400_000;
const iso = (daysAgo: number) => new Date(NOW.getTime() - daysAgo * DAY).toISOString();
const ws = (id: string, over: Record<string, unknown> = {}) => ({
  id, owner_id: "u1", name: id, is_default: false, plan_suspended_at: null, niche: null, brand_name: null, goals: null,
  brand_detail: null, niche_detail: null, niche_analyzed_at: null, created_at: "2026-01-01", ...over,
});

type World = {
  opens?: { user_id: string; created_at: string; props: unknown }[] | "error";
  firstOpen?: string | null;
  workspaces?: ReturnType<typeof ws>[];
  profileDetail?: unknown;
  notes?: { niche: string; data: unknown }[];
};

function world(w: World) {
  db = fakeDb((q: Q): Answer | undefined => {
    if (q.table === "product_events" && q.op === "select") {
      if (w.opens === "error") return { data: null, error: { message: "down" } };
      if (filterOf(q, "created_at", "gte") !== undefined && q.range) return { data: w.opens ?? [], error: null };
      return { data: w.firstOpen ? [{ created_at: w.firstOpen }] : [], error: null };
    }
    if (q.table === "workspaces" && q.op === "select") {
      const ids = filterOf(q, "id", "in") as string[] | undefined;
      return { data: (w.workspaces ?? []).filter((r) => !ids || ids.includes(r.id)), error: null };
    }
    if (q.table === "profiles" && q.op === "select") return { data: { brand_detail: w.profileDetail ?? null }, error: null };
    if (q.table === "niche_trends" && q.op === "select") return { data: w.notes ?? [], error: null };
    return undefined;
  });
}

const opened = (brand: string, daysAgo: number, user = "u1") => ({ user_id: user, created_at: iso(daysAgo), props: { brand } });

beforeEach(() => world({}));

describe("the gate a job asks before paid AI", () => {
  it("runs for a brand opened lately and pauses one nobody opened, noting the pause once for the screen", async () => {
    world({ opens: [opened("w1", 2)], firstOpen: iso(60), workspaces: [ws("w1"), ws("w2")] });
    const gate = openGate(db, "niche_scan", NOW);
    expect(await gate.check({ ownerId: "u1", workspaceId: "w1" })).toEqual({ run: true, why: "in_use" });
    expect(await gate.check({ ownerId: "u1", workspaceId: "w2" }, { resultAt: iso(20) })).toEqual({ run: false, reason: "inactive" });
    const writes = db.log.filter((q) => q.table === "niche_trends" && q.op === "upsert");
    expect(writes).toHaveLength(1);
    expect(writes[0].payload).toMatchObject({ niche: notesKey("u1", "w2"), data: { niche_scan: { reason: "inactive", resultAt: iso(20) } } });
    expect(await gate.finish()).toMatchObject({ considered: 2, ran: 1, skippedInactive: 1 });
    const event = db.log.find((q) => q.table === "product_events" && q.op === "insert");
    expect(event?.payload).toMatchObject({ user_id: null, name: "background_ai_run", props: { job: "niche_scan", considered: 2, ran: 1, skippedInactive: 1 } });
  });

  it("treats the default workspace as the default brand, active when the account was used anywhere", async () => {
    world({ opens: [opened("w2", 1)], firstOpen: iso(60), workspaces: [ws("w0", { is_default: true }), ws("w2")] });
    const gate = openGate(db, "inbox_drafts", NOW);
    expect(await gate.check({ ownerId: "u1", workspaceId: "w0" })).toEqual({ run: true, why: "default_brand" });
    expect(await gate.check({ ownerId: "u1", workspaceId: null })).toEqual({ run: true, why: "default_brand" });
  });

  it("doesn't spend when the opens can't be read", async () => {
    world({ opens: "error", workspaces: [ws("w1")] });
    const gate = openGate(db, "trend_watch", NOW);
    expect(await gate.check({ ownerId: "u1", workspaceId: "w1" }, { promised: true })).toEqual({ run: false, reason: "unreadable" });
    expect((await gate.finish()).skippedUnreadable).toBe(1);
  });

  it("never runs for a paused workspace or one that isn't the owner's", async () => {
    world({ opens: [opened("w1", 1), opened("w3", 1)], firstOpen: iso(60), workspaces: [ws("w1", { plan_suspended_at: "2026-11-01" }), ws("w3", { owner_id: "someone-else" })] });
    const gate = openGate(db, "auto_replies", NOW);
    expect(await gate.check({ ownerId: "u1", workspaceId: "w1" }, { promised: true })).toEqual({ run: false, reason: "paused" });
    expect(await gate.check({ ownerId: "u1", workspaceId: "w3" }, { promised: true })).toEqual({ run: false, reason: "paused" });
    expect(await gate.check({ ownerId: "u1", workspaceId: "gone" }, { promised: true })).toEqual({ run: false, reason: "paused" });
  });

  it("reads the switch only for brands in use, and honours it unless the customer turned the job on", async () => {
    world({ opens: [opened("w1", 1), opened("default", 1)], firstOpen: iso(60), workspaces: [ws("w1", { brand_detail: { backgroundAi: { off: true } } }), ws("w9")], profileDetail: { backgroundAi: { off: true } } });
    const gate = openGate(db, "inbox_drafts", NOW);
    expect(await gate.check({ ownerId: "u1", workspaceId: "w1" })).toEqual({ run: false, reason: "switched_off" });
    expect(await gate.check({ ownerId: "u1", workspaceId: null })).toEqual({ run: false, reason: "switched_off" });
    expect(await gate.check({ ownerId: "u1", workspaceId: "w1" }, { promised: true })).toEqual({ run: true, why: "in_use" });
    const profileReads = db.log.filter((q) => q.table === "profiles").length;
    // An unused brand is decided without reading its switch.
    expect(await gate.check({ ownerId: "u2", workspaceId: null })).toEqual({ run: false, reason: "inactive" });
    expect(db.log.filter((q) => q.table === "profiles").length).toBe(profileReads);
  });

  it("asks whether anything is new only for a brand in use, and skips it when nothing is", async () => {
    world({ opens: [opened("w1", 1)], firstOpen: iso(60), workspaces: [ws("w1"), ws("w2")] });
    const gate = openGate(db, "niche_scan", NOW);
    const changed = vi.fn(async () => false);
    expect(await gate.check({ ownerId: "u1", workspaceId: "w2" }, { changed, resultAt: iso(8) })).toEqual({ run: false, reason: "inactive" });
    expect(changed).not.toHaveBeenCalled();
    expect(await gate.check({ ownerId: "u1", workspaceId: "w1" }, { changed, resultAt: iso(8) })).toEqual({ run: false, reason: "unchanged" });
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it("clears a pause note once the job runs for the brand again", async () => {
    world({ opens: [opened("w1", 0)], firstOpen: iso(60), workspaces: [ws("w1")], notes: [{ niche: notesKey("u1", "w1"), data: { niche_scan: { reason: "inactive", since: iso(3), resultAt: null } } }] });
    const gate = openGate(db, "niche_scan", NOW);
    expect((await gate.check({ ownerId: "u1", workspaceId: "w1" })).run).toBe(true);
    const w = db.log.find((q) => q.table === "niche_trends" && q.op === "upsert");
    expect(w?.payload).toMatchObject({ niche: notesKey("u1", "w1"), data: {} });
  });

  it("writes nothing for a run that asked about no brand", async () => {
    const gate = openGate(db, "niche_scan", NOW);
    await gate.finish();
    expect(db.log).toEqual([]);
  });
});

describe("noting that a brand was opened", () => {
  it("writes one row per brand per day, under the owner, for a team member too", async () => {
    const ctx = { ownerId: "owner-a", viewerId: "member-b", workspace: { id: "w5", isDefault: false } as never };
    await noteBrandOpened(ctx, NOW);
    await noteBrandOpened(ctx, NOW);
    const inserts = db.log.filter((q) => q.table === "product_events" && q.op === "insert");
    expect(inserts).toHaveLength(1);
    expect(inserts[0].payload).toEqual({ user_id: "owner-a", name: "brand_opened", props: { brand: "w5", by: "team" } });
  });

  it("names the default workspace as the default brand", async () => {
    await noteBrandOpened({ ownerId: "owner-c", viewerId: "owner-c", workspace: { id: "w0", isDefault: true } as never }, NOW);
    expect(db.log.find((q) => q.op === "insert")?.payload).toMatchObject({ props: { brand: "default", by: "owner" } });
  });
});

describe("the Automatic AI analysis switch", () => {
  it("is on unless the brand turned it off, and saving merges into the brand's details", async () => {
    world({ profileDetail: { voice: "Casual" } });
    const ctx = { client: db, ownerId: "u1", workspace: null };
    expect(await automaticAiOn(ctx)).toBe(true);
    expect(await setAutomaticAi(ctx, false, NOW)).toBe(true);
    const save = db.log.find((q) => q.table === "profiles" && q.op === "upsert");
    expect(save?.payload).toMatchObject({ user_id: "u1", brand_detail: { voice: "Casual", backgroundAi: { off: true, at: NOW.toISOString() } } });
  });

  it("saves a non-default brand's switch on its workspace, scoped to the owner", async () => {
    world({ workspaces: [ws("w1", { brand_detail: { look: "warm" } })] });
    db = fakeDb((q) => (q.table === "workspaces" && q.op === "select" ? { data: { brand_detail: { look: "warm" } }, error: null } : undefined));
    const ctx = { client: db, ownerId: "u1", workspace: { id: "w1", isDefault: false, brand_detail: { look: "warm" } } as never };
    expect(await setAutomaticAi(ctx, false, NOW)).toBe(true);
    const save = db.log.find((q) => q.table === "workspaces" && q.op === "update");
    expect(save?.payload).toMatchObject({ brand_detail: { look: "warm", backgroundAi: { off: true } } });
    expect(filterOf(save!, "owner_id")).toBe("u1");
    expect(filterOf(save!, "id")).toBe("w1");
  });
});
