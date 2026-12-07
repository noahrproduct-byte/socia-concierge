import { afterEach, describe, expect, it, vi } from "vitest";
import { markUncertain, pendingReservations, recordCost, releaseCost, reserveCost, resetLedgerWarning, settleCost } from "./store";

const OWNER = "11111111-2222-4333-8444-555555555555";
const entry = { ownerId: OWNER, provider: "vizard" as const, feature: "clipper", source: "user" as const, micros: 600_000, units: { clip_minutes: 12 }, key: "vizard:1" };

/** A service client whose rpc answers like PostgREST does for a set-returning function (an array). */
function fake(answer: { data?: unknown; error?: { message: string; code?: string } | null; throws?: boolean }) {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  return {
    calls,
    rpc: async (fn: string, args: Record<string, unknown>) => {
      calls.push({ fn, args });
      if (answer.throws) throw new Error("network down");
      return { data: answer.data ?? null, error: answer.error ?? null };
    },
  };
}

afterEach(() => { resetLedgerWarning(); vi.restoreAllMocks(); });

describe("cost ledger store", () => {
  it("records a settled row with clean arguments", async () => {
    const svc = fake({ data: [{ entry_id: "e1", entry_status: "settled", created: true }] });
    expect(await recordCost(entry, svc)).toEqual({ id: "e1", created: true });
    expect(svc.calls[0]).toEqual({ fn: "socia_cost_record", args: expect.objectContaining({ p_user: OWNER, p_provider: "vizard", p_micros: 600_000, p_key: "vizard:1", p_units: { clip_minutes: 12 } }) });
    expect(svc.calls[0].args).not.toHaveProperty("micros");
  });

  it("does nothing and lets the caller go on before cost-ledger.sql has run, saying so once", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const svc = fake({ error: { message: "Could not find the function public.socia_cost_record", code: "PGRST202" } });
    expect(await recordCost(entry, svc)).toBeNull();
    expect(await recordCost(entry, svc)).toBeNull();
    expect(await reserveCost(entry, { accountMicros: 1 }, svc)).toEqual({ allowed: true, id: null, created: false, unrecorded: true });
    expect(await settleCost("e1", 5, undefined, null, svc)).toBeNull();
    expect(log).toHaveBeenCalledTimes(1);
    expect(String(log.mock.calls[0][0])).toMatch(/cost-ledger\.sql/);
  });

  it("never throws into the request, even when the database or network fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const down = fake({ throws: true });
    await expect(recordCost(entry, down)).resolves.toBeNull();
    await expect(reserveCost(entry, {}, down)).resolves.toMatchObject({ allowed: true, id: null });
    await expect(releaseCost("e1", undefined, down)).resolves.toBeNull();
    await expect(markUncertain("e1", undefined, down)).resolves.toBeNull();
    // A client without rpc at all (a test double elsewhere) is the same.
    await expect(recordCost(entry, {})).resolves.toBeNull();
  });

  it("reports a reservation, a repeat, and a refusal past a ceiling", async () => {
    const ok = fake({ data: [{ entry_id: "r1", entry_status: "reserved", created: true, refused: null, period_micros: "600000" }] });
    expect(await reserveCost(entry, { accountMicros: 1_000_000.4, period: "day" }, ok)).toEqual({ allowed: true, id: "r1", created: true });
    expect(ok.calls[0].args).toMatchObject({ p_reserve_micros: 600_000, p_account_ceiling: 1_000_000, p_system_ceiling: null, p_period: "day" });
    const again = fake({ data: [{ entry_id: "r1", entry_status: "reserved", created: false, refused: null, period_micros: null }] });
    expect(await reserveCost(entry, {}, again)).toEqual({ allowed: true, id: "r1", created: false });
    const full = fake({ data: [{ entry_id: null, entry_status: null, created: false, refused: "system_ceiling", period_micros: "14900000" }] });
    expect(await reserveCost(entry, { systemMicros: 15_000_000 }, full)).toEqual({ allowed: false, refused: "system_ceiling", periodMicros: 14_900_000 });
  });

  it("settles, releases and marks uncertain by id, and skips a missing id", async () => {
    const svc = fake({ data: { entry_id: "r1", entry_status: "settled", changed: true } });
    expect(await settleCost("r1", 512.7, { estimated: false }, 9, svc)).toEqual({ id: "r1", status: "settled", changed: true });
    expect(svc.calls[0]).toEqual({ fn: "socia_cost_settle", args: { p_id: "r1", p_micros: 513, p_units: { estimated: false }, p_credits: 9 } });
    await releaseCost("r1", undefined, svc);
    await markUncertain("r1", { retried: true }, svc);
    expect(svc.calls.map((c) => c.fn)).toEqual(["socia_cost_settle", "socia_cost_release", "socia_cost_mark_uncertain"]);
    expect(svc.calls[2].args).toEqual({ p_id: "r1", p_units: { retried: true } });
    expect(await settleCost(null, 1, undefined, null, svc)).toBeNull();
    expect(svc.calls).toHaveLength(3);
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
