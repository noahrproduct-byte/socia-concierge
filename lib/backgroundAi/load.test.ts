import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb, filterOf, type Answer, type Q } from "./fakeDb.test-util";
import type { RunCounts } from "./rule";

let db: ReturnType<typeof fakeDb>;
vi.mock("../supabase/service", () => ({ createServiceClient: () => db }));

const { openGate, noteBrandOpened, notesKey, setAutomaticAi, automaticAiOn, resetCoveredCache, worthRecording } = await import("./load");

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
  profileError?: boolean;
  notes?: Record<string, unknown>;
};

function world(w: World) {
  const notes = new Map(Object.entries(w.notes ?? {}));
  db = fakeDb((q: Q): Answer | undefined => {
    if (q.table === "product_events" && q.op === "select") {
      if (w.opens === "error") return { data: null, error: { message: "down" } };
      if (q.range) {
        const owners = filterOf(q, "user_id", "in") as string[];
        return { data: (w.opens ?? []).filter((r) => owners.includes(r.user_id)), error: null };
      }
      return { data: w.firstOpen ? [{ created_at: w.firstOpen }] : [], error: null };
    }
    if (q.table === "workspaces" && q.op === "select") {
      const ids = filterOf(q, "id", "in") as string[] | undefined;
      return { data: (w.workspaces ?? []).filter((r) => !ids || ids.includes(r.id)), error: null };
    }
    if (q.table === "profiles" && q.op === "select") return w.profileError ? { data: null, error: { message: "down" } } : { data: { brand_detail: w.profileDetail ?? null }, error: null };
    if (q.table === "niche_trends" && q.op === "select") {
      const keys = (filterOf(q, "niche", "in") as string[] | undefined) ?? [filterOf(q, "niche") as string];
      const rows = keys.filter((k) => notes.has(k)).map((k) => ({ niche: k, data: notes.get(k) }));
      return q.single ? { data: rows[0] ?? null, error: null } : { data: rows, error: null };
    }
    if (q.table === "niche_trends" && q.op === "upsert") {
      const p = q.payload as { niche: string; data: unknown };
      notes.set(p.niche, p.data);
    }
    return undefined;
  });
  return notes;
}

const opened = (brand: string, daysAgo: number, user = "u1") => ({ user_id: user, created_at: iso(daysAgo), props: { brand } });

beforeEach(() => { resetCoveredCache(); world({}); });

describe("the gate a job asks before paid AI", () => {
  it("runs for a brand opened lately and notes 'not in use' once for one nobody opened", async () => {
    world({ opens: [opened("w1", 2)], firstOpen: iso(60), workspaces: [ws("w1"), ws("w2")] });
    const gate = openGate(db, "niche_scan", NOW);
    expect(await gate.check({ ownerId: "u1", workspaceId: "w1" })).toEqual({ run: true, why: "in_use" });
    expect(await gate.check({ ownerId: "u1", workspaceId: "w2" }, { resultAt: iso(20) })).toEqual({ run: false, reason: "inactive" });
    const writes = db.log.filter((q) => q.table === "niche_trends" && q.op === "upsert");
    expect(writes).toHaveLength(1);
    expect(writes[0].payload).toMatchObject({ niche: notesKey("u1", "w2"), data: { niche_scan: { since: NOW.toISOString() } } });
    expect(await gate.finish()).toMatchObject({ considered: 2, ran: 1, skippedInactive: 1 });
  });

  it("reads only the asked-about owners' opens and their notes by exact key, in batched reads", async () => {
    world({ opens: [opened("w1", 2), opened("default", 1, "u9")], firstOpen: iso(60), workspaces: [ws("w1"), ws("w2")] });
    const gate = openGate(db, "niche_scan", NOW);
    await gate.prime([{ ownerId: "u1", workspaceId: "w1" }, { ownerId: "u1", workspaceId: "w2" }]);
    const opens = db.log.filter((q) => q.table === "product_events" && q.range);
    expect(opens).toHaveLength(1);
    expect(filterOf(opens[0], "user_id", "in")).toEqual(["u1"]);
    const noteReads = db.log.filter((q) => q.table === "niche_trends" && q.op === "select");
    expect(noteReads).toHaveLength(1);
    expect(filterOf(noteReads[0], "niche", "in")).toEqual([notesKey("u1", "w1"), notesKey("u1", "w2")]);
    expect(db.log.some((q) => q.filters.some(([f]) => f === "like"))).toBe(false);
    // Checking those brands afterwards reads nothing more about them.
    const before = db.log.length;
    await gate.check({ ownerId: "u1", workspaceId: "w1" });
    await gate.check({ ownerId: "u1", workspaceId: "w2" });
    expect(db.log.slice(before).filter((q) => q.op === "select")).toEqual([]);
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

  it("doesn't spend when the brand's switch can't be read", async () => {
    world({ opens: [opened("default", 1)], firstOpen: iso(60), profileError: true });
    const gate = openGate(db, "inbox_drafts", NOW);
    expect(await gate.check({ ownerId: "u1", workspaceId: null })).toEqual({ run: false, reason: "unreadable" });
  });

  it("never runs for a paused workspace or one that isn't the owner's", async () => {
    world({ opens: [opened("w1", 1), opened("w3", 1)], firstOpen: iso(60), workspaces: [ws("w1", { plan_suspended_at: "2026-11-01" }), ws("w3", { owner_id: "someone-else" })] });
    const gate = openGate(db, "trend_watch", NOW);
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

  it("clears a 'not in use' note once a decision finds the brand in use", async () => {
    const notes = world({ opens: [opened("w1", 0)], firstOpen: iso(60), workspaces: [ws("w1")], notes: { [notesKey("u1", "w1")]: { niche_scan: { since: iso(3) } } } });
    const gate = openGate(db, "niche_scan", NOW);
    expect((await gate.check({ ownerId: "u1", workspaceId: "w1" })).run).toBe(true);
    expect(notes.get(notesKey("u1", "w1"))).toEqual({});
  });

  it("writes nothing for a run that asked about no brand", async () => {
    const gate = openGate(db, "niche_scan", NOW);
    await gate.finish();
    expect(db.log).toEqual([]);
  });
});

describe("recording a run's counts", () => {
  const c = (over: Partial<RunCounts> = {}): RunCounts => ({ considered: 3, ran: 0, skippedInactive: 3, skippedUnchanged: 0, skippedSwitchedOff: 0, skippedPaused: 0, skippedUnreadable: 0, ...over });
  it("records when something ran, when the counts changed, and once a day; not identical runs", () => {
    const last = new Map<string, { day: string; sig: string }>();
    expect(worthRecording("niche_scan", c(), NOW, last)).toBe(true);
    expect(worthRecording("niche_scan", c(), new Date(NOW.getTime() + 120_000), last)).toBe(false);
    expect(worthRecording("niche_scan", c({ skippedInactive: 4, considered: 4 }), NOW, last)).toBe(true);
    expect(worthRecording("niche_scan", c({ ran: 1, considered: 4 }), NOW, last)).toBe(true);
    expect(worthRecording("niche_scan", c({ ran: 1, considered: 4 }), NOW, last)).toBe(true);
    expect(worthRecording("niche_scan", c({ skippedInactive: 4, considered: 4 }), new Date(NOW.getTime() + DAY), last)).toBe(true);
    expect(worthRecording("niche_scan", c({ considered: 0, skippedInactive: 0 }), NOW, last)).toBe(false);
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

  it("clears the brand's 'not in use' notes: the open is what makes it in use again", async () => {
    const notes = world({ notes: { [notesKey("owner-d", "w7")]: { niche_scan: { since: iso(2) }, trend_watch: { since: iso(2) } } } });
    await noteBrandOpened({ ownerId: "owner-d", viewerId: "owner-d", workspace: { id: "w7", isDefault: false } as never }, NOW);
    expect(notes.get(notesKey("owner-d", "w7"))).toEqual({});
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

  it("says when it can't be read instead of answering 'on', and never saves over details it couldn't read", async () => {
    world({ profileError: true });
    const ctx = { client: db, ownerId: "u1", workspace: null };
    await expect(automaticAiOn(ctx)).rejects.toThrow(/unreadable/);
    expect(await setAutomaticAi(ctx, true, NOW)).toBe(false);
    expect(db.log.some((q) => q.op === "upsert" && q.table === "profiles")).toBe(false);
  });

  it("clears any switched-off state a note still carries when it is saved", async () => {
    const notes = world({ profileDetail: {}, notes: { [notesKey("u1", "default")]: { niche_scan: { reason: "switched_off", since: iso(1) }, trend_watch: { since: iso(1) } } } });
    expect(await setAutomaticAi({ client: db, ownerId: "u1", workspace: null }, true, NOW)).toBe(true);
    expect(notes.get(notesKey("u1", "default"))).toEqual({ trend_watch: { since: iso(1) } });
  });

  it("saves a non-default brand's switch on its workspace, scoped to the owner", async () => {
    db = fakeDb((q) => (q.table === "workspaces" && q.op === "select" ? { data: { brand_detail: { look: "warm" } }, error: null } : undefined));
    const ctx = { client: db, ownerId: "u1", workspace: { id: "w1", isDefault: false, brand_detail: { look: "warm" } } as never };
    expect(await setAutomaticAi(ctx, false, NOW)).toBe(true);
    const save = db.log.find((q) => q.table === "workspaces" && q.op === "update");
    expect(save?.payload).toMatchObject({ brand_detail: { look: "warm", backgroundAi: { off: true } } });
    expect(filterOf(save!, "owner_id")).toBe("u1");
    expect(filterOf(save!, "id")).toBe("w1");
  });
});
