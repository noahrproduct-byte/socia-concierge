// The weekly niche research asks the active-brand rule (lib/backgroundAi) before it starts a scan for a brand,
// so a brand nobody uses gets no paid research; every playbook it looks at is stamped so skipped brands can't
// keep brands in use from being reached. Scans a person starts never come through here.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb, filterOf, type Q } from "../backgroundAi/fakeDb.test-util";
import { RECHECK_MS, type Decision } from "../backgroundAi/rule";
import type { CheckOpts, Gate, JobBrand } from "../backgroundAi/load";

let db: ReturnType<typeof fakeDb>;
vi.mock("../supabase/service", () => ({ createServiceClient: () => db }));
const alarms: { fingerprint: string; title: string }[] = [];
vi.mock("../providerAlarm", async (orig) => ({ ...(await orig<typeof import("../providerAlarm")>()), raiseAdminAlarm: async (a: { fingerprint: string; title: string }) => { alarms.push(a); } }));
let dueFails = false;
let wsFails = false;
const OTHER = "22222222-2222-2222-2222-222222222222";
vi.mock("../entitlements", () => ({ getEntitlements: async () => ({ plan: "growth" }), canUseFeature: () => true }));
// The day's scan starts are counted in the server's counters (lib/nicheScan/run.ts SCAN_CAPS); none is near its cap here.
vi.mock("../oauth/runtime", () => ({ rateHit: async () => "ok" }));

const { refreshDue } = await import("./run");

const NOW = new Date("2026-12-06T12:00:00Z");
const U = "11111111-1111-1111-1111-111111111111";
type Row = { niche: string; updated_at: string; data: Record<string, unknown> };
let rows: Row[];
const playbook = (ws: string, day: number): Row => ({ niche: `${U}:${ws}:playbook:v1`, updated_at: new Date(Date.UTC(2026, 10, 1, 0, day)).toISOString(), data: { v: 1, formats: [], texts: [] } });

function fakeGate(decide: (b: JobBrand) => Decision) {
  const asked: { b: JobBrand; opts?: CheckOpts }[] = [];
  const gate: Gate = {
    counts: { considered: 0, ran: 0, skippedInactive: 0, skippedUnchanged: 0, skippedSwitchedOff: 0, skippedPaused: 0, skippedUnreadable: 0 },
    prime: async () => undefined,
    check: async (b, opts) => { asked.push({ b, opts }); return decide(b); },
    finish: vi.fn(async () => gate.counts),
  };
  return { gate, asked };
}

/** The due list as the database answers it: over a week old, not checked within RECHECK_MS, oldest first. */
function dueRows(q: Q): Row[] {
  const or = q.filters.find(([f]) => f === "or")?.[1] as string;
  const recheck = /checkedAt\.lt\.(.+)$/.exec(or)![1];
  const weekCut = filterOf(q, "updated_at", "lt") as string;
  return rows
    .filter((r) => r.updated_at < weekCut && (r.data.checkedAt == null || (r.data.checkedAt as string) < recheck))
    .sort((a, b) => a.updated_at.localeCompare(b.updated_at));
}

const scansStarted = () => db.log.filter((q) => q.table === "intelligence_jobs" && q.op === "insert").map((q) => (q.payload as { workspace_id: string }).workspace_id);

beforeEach(() => {
  alarms.length = 0;
  dueFails = false;
  wsFails = false;
  rows = ["wA", "wB", "wC"].map((w, i) => playbook(w, i));
  db = fakeDb((q: Q) => {
    if (q.table === "niche_trends" && q.op === "select" && filterOf(q, "niche", "like") && dueFails) return { data: null, error: { message: "column data->>checkedAt does not exist" } };
    if (q.table === "niche_trends" && q.op === "select" && filterOf(q, "niche", "like")) return { data: dueRows(q).slice(0, q.limit).map(({ niche, updated_at }) => ({ niche, updated_at })), error: null };
    if (q.table === "niche_trends" && q.op === "select") return { data: rows.find((r) => r.niche === filterOf(q, "niche")) ?? null, error: null };
    if (q.table === "niche_trends" && q.op === "update") {
      const r = rows.find((x) => x.niche === filterOf(q, "niche") && x.updated_at === filterOf(q, "updated_at"));
      if (r) r.data = (q.payload as { data: Record<string, unknown> }).data;
      return { data: null, error: null };
    }
    if (q.table === "workspaces" && wsFails) return { data: null, error: { message: "timeout" } };
    if (q.table === "workspaces") return { data: ((filterOf(q, "id", "in") as string[] | undefined) ?? []).map((id) => ({ id, owner_id: id === "wForeign" ? OTHER : U, name: id, is_default: false, plan_suspended_at: null, created_at: "2026-01-01" })), error: null };
    if (q.table === "intelligence_jobs" && q.op === "insert") return { data: { id: `job-${(q.payload as { workspace_id: string }).workspace_id}` }, error: null };
    return undefined;
  });
});

describe("the weekly niche research", () => {
  it("asks the rule for every due brand, with the playbook's age and a way to tell whether anything is new", async () => {
    const { gate, asked } = fakeGate(() => ({ run: false, reason: "inactive" }));
    const out = await refreshDue(db, NOW, 2, gate);
    expect(asked.map((a) => a.b.workspaceId)).toEqual(["wA", "wB", "wC"]);
    expect(asked[0].opts?.resultAt).toBe(rows[0].updated_at);
    expect(typeof asked[0].opts?.changed).toBe("function");
    expect(out.started).toBe(0);
    expect(gate.finish).toHaveBeenCalled();
  });

  it("starts paid research only for brands the rule lets through, up to the run's limit", async () => {
    const { gate } = fakeGate((b) => (b.workspaceId === "wB" ? { run: false, reason: "inactive" } : { run: true, why: "in_use" }));
    const out = await refreshDue(db, NOW, 2, gate);
    expect(scansStarted()).toEqual(["wA", "wC"]);
    expect(out.started).toBe(2);
  });

  it("never starts anything for a brand that was skipped", async () => {
    const { gate } = fakeGate(() => ({ run: false, reason: "switched_off" }));
    await refreshDue(db, NOW, 2, gate);
    expect(scansStarted()).toEqual([]);
  });

  it("stops at once when it can't see which brands are in use, and stamps nothing", async () => {
    const { gate, asked } = fakeGate(() => ({ run: false, reason: "unreadable" }));
    await refreshDue(db, NOW, 2, gate);
    expect(asked).toHaveLength(1);
    expect(scansStarted()).toEqual([]);
    expect(rows.every((r) => r.data.checkedAt == null)).toBe(true);
  });

  it("stamps what it looked at without moving the playbook's date, and leaves it alone for the recheck time", async () => {
    const before = rows.map((r) => r.updated_at);
    await refreshDue(db, NOW, 2, fakeGate(() => ({ run: false, reason: "inactive" })).gate);
    expect(rows.map((r) => r.updated_at)).toEqual(before);
    expect(rows.every((r) => r.data.checkedAt === NOW.toISOString() && r.data.v === 1)).toBe(true);
    const updates = db.log.filter((q) => q.table === "niche_trends" && q.op === "update");
    expect(updates.every((q) => !("updated_at" in (q.payload as object)) && filterOf(q, "updated_at") != null)).toBe(true);
    // Two minutes on: nothing to look at. After the recheck time: looked at again.
    const soon = fakeGate(() => ({ run: false, reason: "inactive" }));
    await refreshDue(db, new Date(NOW.getTime() + 120_000), 2, soon.gate);
    expect(soon.asked).toEqual([]);
    const later = fakeGate(() => ({ run: false, reason: "inactive" }));
    await refreshDue(db, new Date(NOW.getTime() + RECHECK_MS + 60_000), 2, later.gate);
    expect(later.asked).toHaveLength(3);
  });

  it("reaches a brand in use behind more skipped playbooks than one run looks at", async () => {
    rows = [...Array.from({ length: 7 }, (_, i) => playbook(`idle${i}`, i)), playbook("busy", 30)];
    const decideFor = (b: JobBrand): Decision => (b.workspaceId === "busy" ? { run: true, why: "in_use" } : { run: false, reason: "inactive" });
    // A run looks at 2 pages of 2: four idle playbooks the first time, then the next ones, then the busy brand.
    const runs: string[][] = [];
    for (let k = 0; k < 3 && !scansStarted().length; k++) {
      const { gate, asked } = fakeGate(decideFor);
      await refreshDue(db, new Date(NOW.getTime() + k * 120_000), 2, gate, { pageSize: 2, pages: 2 });
      runs.push(asked.map((a) => a.b.workspaceId!));
    }
    expect(runs[0]).toEqual(["idle0", "idle1", "idle2", "idle3"]);
    expect(runs[1]).toEqual(["idle4", "idle5", "idle6", "busy"]);
    expect(scansStarted()).toEqual(["busy"]);
  });

  it("says loudly when the due list can't be read: a log line and the admins' alarm, once a day", async () => {
    dueFails = true;
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { gate, asked } = fakeGate(() => ({ run: true, why: "in_use" }));
    const out = await refreshDue(db, NOW, 2, gate);
    expect(out.started).toBe(0);
    expect(asked).toEqual([]);
    expect(alarms.map((a) => a.fingerprint)).toEqual(["niche-scan-due:2026-12-06"]);
    expect(err.mock.calls.some((c) => String(c[0]).includes("due playbooks unreadable"))).toBe(true);
    err.mockRestore();
  });
});

describe("brands the weekly research can't run for (paused, gone, or not the key's user's)", () => {
  it("a key naming another customer's workspace is stamped checked, its Read date untouched, and nothing runs", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    rows = [playbook("wForeign", 0)];
    const before = rows[0].updated_at;
    const { gate } = fakeGate(() => ({ run: true, why: "in_use" }));
    const out = await refreshDue(db, NOW, 2, gate);
    expect(out.started).toBe(0);
    expect(scansStarted()).toEqual([]);
    expect(rows[0].updated_at).toBe(before);
    expect(rows[0].data.checkedAt).toBe(NOW.toISOString());
    log.mockRestore();
  });

  it("a workspaces read that fails changes nothing on the row and starts nothing; the next run tries again", async () => {
    rows = [playbook("wA", 0)];
    const before = JSON.stringify(rows[0]);
    wsFails = true;
    const { gate } = fakeGate(() => ({ run: true, why: "in_use" }));
    expect((await refreshDue(db, NOW, 2, gate)).started).toBe(0);
    expect(JSON.stringify(rows[0])).toBe(before);
    expect(db.log.some((q) => q.table === "niche_trends" && q.op === "update")).toBe(false);
    wsFails = false;
    expect((await refreshDue(db, NOW, 2, fakeGate(() => ({ run: true, why: "in_use" })).gate)).started).toBe(1);
  });
});
