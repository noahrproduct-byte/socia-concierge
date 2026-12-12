import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ inRequest: false, queued: [] as (() => unknown)[], service: null as unknown }));
vi.mock("next/server", () => ({
  after: (fn: () => unknown) => {
    if (!h.inRequest) throw new Error("after() was called outside a request scope");
    h.queued.push(fn);
  },
}));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => h.service }));

import { COOL_DOWN_MS, LOG_EVERY_MS, MISSING_RETRY_MS, RESERVE_TIMEOUT_MS, adjustCost, attributeCost, guardReserve, markUncertain, pendingReservations, recordCost, recordCostLater, releaseCost, resetLedgerState, settleCost, sweepLedger } from "./store";

const OWNER = "11111111-2222-4333-8444-555555555555";
const entry = { ownerId: OWNER, provider: "vizard" as const, feature: "clipper", source: "user" as const, micros: 600_000, units: { clip_minutes: 12 }, key: "vizard:1" };
const MISSING = { message: "Could not find the function public.socia_cost_record", code: "PGRST202" };

/** A service client whose rpc answers like PostgREST does for a set-returning function (an array). */
function fake(answer: { data?: unknown; error?: { message: string; code?: string } | null; throws?: boolean }) {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  return {
    calls,
    answer,
    rpc: async (fn: string, args: Record<string, unknown>) => {
      calls.push({ fn, args });
      if (answer.throws) throw new Error("network down");
      return { data: answer.data ?? null, error: answer.error ?? null };
    },
  };
}

beforeEach(() => { resetLedgerState(); h.inRequest = false; h.queued = []; h.service = null; });
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe("cost ledger store", () => {
  it("records a settled row with clean arguments, and an unknown cost as null", async () => {
    const svc = fake({ data: [{ entry_id: "e1", entry_status: "settled", created: true, refused: null }] });
    expect(await recordCost(entry, svc)).toEqual({ id: "e1", created: true });
    expect(svc.calls[0]).toEqual({ fn: "socia_cost_record", args: expect.objectContaining({ p_user: OWNER, p_provider: "vizard", p_micros: 600_000, p_key: "vizard:1", p_units: { clip_minutes: 12 } }) });
    expect(svc.calls[0].args).not.toHaveProperty("micros");
    await recordCost({ ...entry, micros: null }, svc);
    expect(svc.calls[1].args.p_micros).toBeNull();
  });

  it("before cost-ledger.sql: says so once per function, skips that function for 10 minutes, then checks again", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-06T12:00:00Z") });
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const svc = fake({ error: MISSING });
    expect(await recordCost(entry, svc)).toBeNull();
    expect(svc.calls).toHaveLength(1);
    // No round trips for that function (and signature) while it is known to be missing...
    expect(await recordCost(entry, svc)).toBeNull();
    expect(svc.calls).toHaveLength(1);
    // ...but another function is still asked: one missing function never switches the others off.
    expect(await settleCost("e1", 5, undefined, null, svc)).toBeNull();
    expect(svc.calls).toHaveLength(2);
    expect(String(log.mock.calls[0][0])).toMatch(/cost-ledger\.sql/);
    // Noah runs the SQL; within 10 minutes the ledger works, with no redeploy.
    vi.setSystemTime(Date.now() + MISSING_RETRY_MS + 1);
    svc.answer.error = null;
    svc.answer.data = [{ entry_id: "e2", entry_status: "settled", created: true, refused: null }];
    expect(await recordCost(entry, svc)).toEqual({ id: "e2", created: true });
    expect(svc.calls).toHaveLength(3);
  });

  it("over main's cost-ledger.sql: a record naming a reservation is written again without it, exactly as main writes it (M1)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    // Main's socia_cost_record has no p_reservation_key; its guard functions don't exist.
    const calls: Record<string, unknown>[] = [];
    const svc = {
      rpc: async (fn: string, args: Record<string, unknown>) => {
        calls.push({ fn, ...args });
        if (fn !== "socia_cost_record" || "p_reservation_key" in args) return { data: null, error: { message: "Could not find the function", code: "PGRST202" } };
        return { data: [{ entry_id: "m1", entry_status: "settled", created: true, refused: null }], error: null };
      },
    };
    expect(await guardReserve(entry, { limits: [], mode: "shadow", ttlSeconds: 60 }, svc)).toEqual({ ok: null, failure: "not_installed" });
    expect(await recordCost(entry, svc, { reservationKey: "reserve:op:1" })).toEqual({ id: "m1", created: true });
    expect(calls.map((c) => [c.fn, "p_reservation_key" in c])).toEqual([["socia_cost_guard_reserve", true], ["socia_cost_record", true], ["socia_cost_record", false]]);
    // From then on the new signature isn't tried again, and the plain record goes straight through.
    expect(await recordCost(entry, svc, { reservationKey: "reserve:op:2" })).toEqual({ id: "m1", created: true });
    expect(await recordCost(entry, svc)).toEqual({ id: "m1", created: true });
    expect(calls).toHaveLength(5);
    const { p_reservation_key: _k, fn: _f, ...plain } = calls[1];
    const { fn: _g, ...main } = calls[2];
    expect(main).toEqual(plain);
  });

  it("tells the guard's failures apart: not installed, no service key, and installed but failing", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const opts = { limits: [], mode: "shadow" as const, ttlSeconds: 60 };
    expect(await guardReserve(entry, opts, fake({ error: MISSING }))).toEqual({ ok: null, failure: "not_installed" });
    resetLedgerState();
    expect(await guardReserve(entry, opts)).toEqual({ ok: null, failure: "no_service" });
    expect(await guardReserve(entry, opts, fake({ error: { message: "deadlock detected", code: "40P01" } }))).toEqual({ ok: null, failure: "error" });
    expect(await guardReserve(entry, opts, fake({ throws: true }))).toEqual({ ok: null, failure: "error" });
    // An installed ledger that failed is not cached as missing: the next call tries again.
    const svc = fake({ error: { message: "timeout", code: "57014" } });
    await guardReserve(entry, opts, svc);
    await guardReserve(entry, opts, svc);
    expect(svc.calls).toHaveLength(2);
  });

  it("treats only the missing-table and missing-function codes as not installed, never a row error", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    // A check constraint whose message names cost_ledger and its function: an error, not "not installed".
    const check = fake({ error: { message: 'new row for relation "cost_ledger" violates check constraint "cost_ledger_cost_known" (socia_cost_record)', code: "23514" } });
    expect(await recordCost(entry, check)).toBeNull();
    // Recording carries on: every call still reaches the database.
    check.answer.error = null;
    check.answer.data = [{ entry_id: "e9", entry_status: "settled", created: true, refused: null }];
    expect(await recordCost(entry, check)).toEqual({ id: "e9", created: true });
    expect(check.calls).toHaveLength(2);
    expect(log.mock.calls.some((c) => /cost-ledger\.sql/.test(String(c[0])))).toBe(false);
    for (const code of ["42P01", "42883", "PGRST202", "PGRST205"]) {
      resetLedgerState();
      expect(await guardReserve(entry, { limits: [], mode: "shadow", ttlSeconds: 60 }, fake({ error: { message: "x", code } })), code).toEqual({ ok: null, failure: "not_installed" });
    }
  });

  it("keeps the cost of an owner deleted mid-flight, with no id of the deleted account anywhere in the row", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const calls: Record<string, unknown>[] = [];
    const svc = {
      rpc: async (_fn: string, args: Record<string, unknown>) => {
        calls.push(args);
        if (args.p_user) return { data: null, error: { message: 'insert or update on table "cost_ledger" violates foreign key constraint "cost_ledger_user_id_fkey"', code: "23503" } };
        return { data: [{ entry_id: "e3", entry_status: "settled", created: true, refused: null }], error: null };
      },
    };
    const WS = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
    expect(await recordCost({ ...entry, workspaceId: WS }, svc)).toEqual({ id: "e3", created: true });
    expect(calls).toHaveLength(2);
    // An in-flight call without a job (here a usage-style row): written once more, anonymous, marked in the column.
    expect(calls[1]).toMatchObject({ p_user: null, p_workspace: null, p_ref_id: null, p_key: null, p_owner_deleted: true, p_units: { clip_minutes: 12 }, p_micros: 600_000 });
    expect(calls[1].p_units).not.toHaveProperty("owner_deleted");
    // Neither the owner's id nor their workspace's appears anywhere in what is written.
    expect(JSON.stringify(calls[1])).not.toContain(OWNER);
    expect(JSON.stringify(calls[1])).not.toContain(WS);
    expect(log).not.toHaveBeenCalled(); // handled, not a failure
    // And the next call goes to the database as usual (nothing was cached as missing).
    await recordCost(entry, svc);
    expect(calls).toHaveLength(4);
  });

  it("skips a job's late second record for a deleted owner quietly: its cost was recorded when the job finished", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const calls: Record<string, unknown>[] = [];
    const svc = {
      rpc: async (_fn: string, args: Record<string, unknown>) => {
        calls.push(args);
        return args.p_user
          ? { data: null, error: { message: "violates foreign key constraint", code: "23503" } }
          : { data: [{ entry_id: "x", entry_status: "settled", created: true, refused: null }], error: null };
      },
    };
    expect(await recordCost({ ...entry, ref: { kind: "generation_job", id: "job-1" }, key: "generation_job:job-1" }, svc)).toBeNull();
    expect(calls).toHaveLength(1); // no anonymous second row
    // A Vizard project is recorded once, when Vizard accepts it: a late one is kept, anonymously.
    calls.length = 0;
    await recordCost({ ...entry, ref: { kind: "clip_job", id: "job-1" }, key: "vizard:p1" }, svc);
    expect(calls).toHaveLength(2);
    expect(calls[1]).toMatchObject({ p_user: null, p_workspace: null, p_ref_id: null, p_key: null, p_owner_deleted: true });
    expect(log).not.toHaveBeenCalled();
  });

  it("logs a lasting failure again every 10 minutes per error code, not once per process", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-06T12:00:00Z") });
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const busy = fake({ error: { message: "timeout", code: "57014" } });
    const other = fake({ error: { message: "deadlock", code: "40P01" } });
    await recordCost(entry, busy);
    await recordCost(entry, busy);
    await recordCost(entry, other); // a different code is its own line
    expect(log).toHaveBeenCalledTimes(2);
    vi.setSystemTime(Date.now() + LOG_EVERY_MS + 1);
    await recordCost(entry, busy);
    expect(log).toHaveBeenCalledTimes(3);
    expect(String(log.mock.calls[2][0])).toContain("57014");
  });

  it("never throws into the request, even when the database or network fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const down = fake({ throws: true });
    await expect(recordCost(entry, down)).resolves.toBeNull();
    await expect(releaseCost("e1", undefined, down)).resolves.toBeNull();
    await expect(markUncertain("e1", undefined, down)).resolves.toBeNull();
    // A client without rpc at all (a test double elsewhere) is the same.
    await expect(recordCost(entry, {})).resolves.toBeNull();
    expect(() => recordCostLater(entry, down)).not.toThrow();
  });

  it("settles, releases and marks uncertain by id, and skips a missing id", async () => {
    const svc = fake({ data: { entry_id: "r1", entry_status: "settled", changed: true } });
    expect(await settleCost("r1", 512.7, { estimated: false }, 9, svc)).toEqual({ id: "r1", status: "settled", changed: true });
    expect(svc.calls[0]).toEqual({ fn: "socia_cost_settle", args: { p_id: "r1", p_micros: 513, p_units: { estimated: false }, p_credits: 9 } });
    await settleCost("r1", null, undefined, null, svc);
    expect(svc.calls[1].args.p_micros).toBeNull();
    await releaseCost("r1", undefined, svc);
    await markUncertain("r1", { retried: true }, svc);
    expect(svc.calls.map((c) => c.fn)).toEqual(["socia_cost_settle", "socia_cost_settle", "socia_cost_release", "socia_cost_mark_uncertain"]);
    expect(svc.calls[3].args).toEqual({ p_id: "r1", p_units: { retried: true } });
    expect(await settleCost(null, 1, undefined, null, svc)).toBeNull();
    expect(svc.calls).toHaveLength(4);
  });

  it("records later: after the response inside a request, straight away outside one", async () => {
    const svc = fake({ data: [{ entry_id: "e1", entry_status: "settled", created: true, refused: null }] });
    h.inRequest = true;
    recordCostLater(entry, svc);
    expect(svc.calls).toHaveLength(0); // nothing until the response is out
    expect(h.queued).toHaveLength(1);
    await h.queued[0]();
    expect(svc.calls).toHaveLength(1);
    h.inRequest = false;
    recordCostLater(entry, svc);
    await vi.waitFor(() => expect(svc.calls).toHaveLength(2));
  });

  it("lists pending reservations oldest first, and nothing when unreadable", async () => {
    const seen: string[] = [];
    const q = {
      select: () => q, in: (_c: string, v: string[]) => { seen.push(`in:${v.join(",")}`); return q; },
      lt: (_c: string, v: string) => { seen.push(`lt:${v}`); return q; },
      order: () => q, limit: async (n: number) => { seen.push(`limit:${n}`); return { data: [{ id: "p1", reserved_micro_usd: "250" }], error: null }; },
    };
    const rows = await pendingReservations({ olderThan: new Date("2026-12-06T00:00:00Z"), limit: 9999 }, { from: () => q });
    expect(rows).toEqual([{ id: "p1", reserved_micro_usd: 250 }]);
    expect(seen).toEqual(["in:reserved,uncertain", "lt:2026-12-06T00:00:00.000Z", "limit:500"]);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await pendingReservations({}, { from: () => { throw new Error("x"); } })).toEqual([]);
  });
});

describe("the guard's store calls", () => {
  it("reserves with limits, mode and expiry, and reads a would-be refusal, a refusal and a repeat", async () => {
    const svc = fake({ data: [{ entry_id: "g1", entry_status: "reserved", created: true, refused: null, would_refuse: "account_ceiling", period_micros: "900", ceiling_micros: "1000" }] });
    const r = await guardReserve({ ...entry, key: "reserve:vizard:1" }, { limits: [{ scope: "account", period: "month", micros: 1000.4 }, { scope: "system", period: "day", micros: NaN }], mode: "shadow", ttlSeconds: 60 }, svc);
    expect(r).toEqual({ ok: true, id: "g1", created: true, status: "reserved", wouldRefuse: "account_ceiling", periodMicros: 900, ceilingMicros: 1000 });
    expect(svc.calls[0]).toEqual({ fn: "socia_cost_guard_reserve", args: expect.objectContaining({ p_reserve_micros: 600_000, p_mode: "shadow", p_ttl_seconds: 60, p_key: "reserve:vizard:1", p_limits: [{ scope: "account", period: "month", micros: 1000 }] }) });
    svc.answer.data = [{ entry_id: null, entry_status: null, created: false, refused: "system_ceiling", would_refuse: "system_ceiling", period_micros: 5, ceiling_micros: 6 }];
    expect(await guardReserve(entry, { limits: [], mode: "enforce", ttlSeconds: 60 }, svc)).toEqual({ ok: false, refused: "system_ceiling", periodMicros: 5, ceilingMicros: 6 });
    svc.answer.data = [{ entry_id: "g0", entry_status: "settled", created: false, refused: null, would_refuse: null, period_micros: null, ceiling_micros: null }];
    expect(await guardReserve(entry, { limits: [], mode: "enforce", ttlSeconds: 60 }, svc)).toMatchObject({ ok: true, created: false, status: "settled" });
  });

  it("says which failure it was, and gives up on a database that doesn't answer in time", async () => {
    expect(await guardReserve(entry, { limits: [], mode: "enforce", ttlSeconds: 60 }, fake({ error: MISSING }))).toEqual({ ok: null, failure: "not_installed" });
    resetLedgerState();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await guardReserve(entry, { limits: [], mode: "enforce", ttlSeconds: 60 }, fake({ throws: true }))).toEqual({ ok: null, failure: "error" });
    vi.useFakeTimers();
    const hung = { rpc: () => new Promise(() => {}) };
    const p = guardReserve(entry, { limits: [], mode: "enforce", ttlSeconds: 60 }, hung);
    await vi.advanceTimersByTimeAsync(RESERVE_TIMEOUT_MS + 1);
    expect(await p).toEqual({ ok: null, failure: "error" });
  });

  it("tries a deadlocked call once more, and corrects an attribution with its own adjust call (M3)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    let n = 0;
    const svc = { rpc: async (fn: string) => {
      n++;
      if (fn === "socia_cost_record" && n === 1) return { data: null, error: { message: "deadlock detected", code: "40P01" } };
      if (fn === "socia_cost_attribute") return { data: [{ entry_id: "a1", changed: true, needs_adjust: true }], error: null };
      if (fn === "socia_cost_adjust") return { data: [{ entry_id: "j", created: true, delta_micros: 3, refused: null }], error: null };
      return { data: [{ entry_id: "r9", entry_status: "settled", created: true, refused: null }], error: null };
    } };
    expect(await recordCost(entry, svc)).toEqual({ id: "r9", created: true });
    expect(n).toBe(2);
    const calls: string[] = [];
    const spy = { rpc: async (fn: string, args: Record<string, unknown>) => { calls.push(`${fn}:${args.p_key ?? ""}`); return svc.rpc(fn); } };
    expect(await attributeCost("a1", OWNER, "caption", undefined, null, spy, 333)).toBe(true);
    expect(calls).toEqual(["socia_cost_attribute:", "socia_cost_adjust:adjust:attr:a1"]);
  });

  it("after a reservation times out, tries none for the cool-down: a slow database costs one wait, not one per call (S3)", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const hung = { calls: 0, rpc() { this.calls++; return new Promise(() => {}); } };
    const opts = { limits: [], mode: "shadow" as const, ttlSeconds: 60 };
    const p = guardReserve(entry, opts, hung);
    await vi.advanceTimersByTimeAsync(RESERVE_TIMEOUT_MS + 1);
    expect(await p).toEqual({ ok: null, failure: "error" });
    expect(await guardReserve(entry, opts, hung)).toEqual({ ok: null, failure: "error" });
    expect(hung.calls).toBe(1);
    vi.setSystemTime(Date.now() + COOL_DOWN_MS + 1);
    void guardReserve(entry, opts, hung);
    expect(hung.calls).toBe(2);
  });

  it("names an owner, adjusts, sweeps, and settles a named reservation through the recorder", async () => {
    const svc = fake({ data: [{ entry_id: "a1", changed: true }] });
    expect(await attributeCost("a1", OWNER, "caption", { task: "caption" }, null, svc)).toBe(true);
    expect(svc.calls[0]).toEqual({ fn: "socia_cost_attribute", args: { p_id: "a1", p_user: OWNER, p_workspace: null, p_feature: "caption", p_units: { task: "caption" } } });
    expect(await attributeCost("a1", "not-a-uuid", "caption", undefined, null, svc)).toBe(false);
    const adj = fake({ data: [{ entry_id: "j1", created: true, delta_micros: "-250", refused: null }] });
    expect(await adjustCost("s1", 700, "adjust:vizard:1", undefined, adj)).toEqual({ id: "j1", created: true, deltaMicros: -250, refused: null });
    expect(await adjustCost("s1", 700, "bill:1", undefined, adj)).toBeNull();
    const sw = fake({ data: [{ to_uncertain: 3, settled_unknown: 1 }] });
    expect(await sweepLedger({}, sw)).toEqual({ toUncertain: 3, settledUnknown: 1 });
    const rec = fake({ data: [{ entry_id: "r1", entry_status: "settled", created: false, refused: null }] });
    await recordCost(entry, rec, { reservationKey: "reserve:generation_job:j" });
    expect(rec.calls[0].args.p_reservation_key).toBe("reserve:generation_job:j");
    await recordCost(entry, rec);
    expect(rec.calls[1].args).not.toHaveProperty("p_reservation_key");
  });
});
