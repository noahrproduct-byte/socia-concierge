import { describe, expect, it, vi } from "vitest";

vi.mock("next/server", () => ({ after: () => { throw new Error("outside a request"); }, NextResponse: { json: () => null } }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => null }));
vi.mock("@/lib/providerAlarm", () => ({ raiseAdminAlarm: vi.fn(async () => {}) }));

import { budgets, classifyFailure, CostRefused, defaultDeps, FALLBACK_ESTIMATE_MICROS, guardMode, limitsFor, reserveFor, reserveKey, withCost, withCostContext, type GuardMode } from "./guard";
import { runAsJob } from "@/lib/jobBudget";
import type { GuardReserved } from "./store";

const OWNER = "11111111-2222-4333-8444-555555555555";
const B = budgets({});

function deps(mode: GuardMode, answers: GuardReserved[] = [{ ok: true, id: "r1", created: true, status: "reserved", wouldRefuse: null, periodMicros: 0, ceilingMicros: null }]) {
  const log: string[] = [];
  const reserved: { entry: Record<string, unknown>; opts: Record<string, unknown> }[] = [];
  let i = 0;
  const d = {
    ...defaultDeps,
    mode: () => mode,
    budgets: () => B,
    cachedCap: vi.fn((): number | null | undefined => 15_000_000),
    fetchCap: vi.fn(async () => 15_000_000),
    alarm: vi.fn(async () => {}),
    sleep: async () => {},
    reserve: vi.fn(async (entry: Record<string, unknown>, opts: Record<string, unknown>) => {
      log.push("reserve");
      reserved.push({ entry, opts });
      return answers[Math.min(i++, answers.length - 1)];
    }),
    settle: vi.fn(async (id: string, micros: number | null) => { log.push(`settle:${id}:${micros}`); return { id, status: "settled" as const, changed: true }; }),
    release: vi.fn(async (id: string) => { log.push(`release:${id}`); return { id, status: "released" as const, changed: true }; }),
    uncertain: vi.fn(async (id: string) => { log.push(`uncertain:${id}`); return { id, status: "uncertain" as const, changed: true }; }),
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { d: d as any, log, reserved };
}
const spec = { provider: "higgsfield" as const, feature: "ai_studio", ownerId: OWNER, estimateMicros: 400_000, key: "generation_job:j1" };
const provider = (log: string[], result: unknown = { ok: 1 }) => async () => { log.push("provider"); return result; };

describe("guardMode", () => {
  it("is shadow unless set to off or enforce exactly", () => {
    expect(guardMode(undefined)).toBe("shadow");
    expect(guardMode("")).toBe("shadow");
    expect(guardMode("ENFORCE")).toBe("enforce");
    expect(guardMode("off")).toBe("off");
    expect(guardMode("on")).toBe("shadow");
  });
});

describe("limitsFor", () => {
  it("holds uncredited user work to the account's month and credit-paid work only to the system ceilings", () => {
    expect(limitsFor({ source: "user", ownerId: OWNER }, 15_000_000, B)).toEqual([
      { scope: "account_source", period: "month", micros: 15_000_000 },
      { scope: "system", period: "day", micros: B.systemDayMicros },
      { scope: "system", period: "month", micros: B.systemMonthMicros },
    ]);
    expect(limitsFor({ source: "user", ownerId: OWNER, creditsPaid: true }, 15_000_000, B).map((l) => l.scope)).toEqual(["system", "system"]);
  });

  it("gives background work its own room, soft for an enabled automation, and a hard background ceiling across SOCIA", () => {
    const bg = limitsFor({ source: "background", ownerId: OWNER }, 15_000_000, B);
    expect(bg[0]).toEqual({ scope: "account_source", period: "month", micros: 7_500_000 });
    expect(bg[1]).toEqual({ scope: "system_source", period: "day", micros: 15_000_000 });
    const auto = limitsFor({ source: "background", ownerId: OWNER, automation: true }, 1_000_000, B);
    expect(auto[0]).toEqual({ scope: "account_source", period: "month", micros: B.backgroundAccountFloorMicros, soft: true });
    expect(auto[1].soft).toBeUndefined();
  });

  it("holds free work to a small room per account and a free ceiling across SOCIA; system work has no account", () => {
    expect(limitsFor({ source: "free", ownerId: OWNER }, null, B).slice(0, 2)).toEqual([
      { scope: "account_source", period: "month", micros: 2_000_000 }, { scope: "system_source", period: "day", micros: 25_000_000 },
    ]);
    expect(limitsFor({ source: "user", ownerId: null }, null, B).map((l) => l.scope)).toEqual(["system", "system"]);
  });
});

describe("reserveFor and withCost in shadow (the default)", () => {
  it("reserves before the provider call and settles after it, in its own key space", async () => {
    const { d, log, reserved } = deps("shadow");
    const out = await withCost(spec, provider(log), () => ({ micros: 357_000 }), { deps: d });
    expect(out).toEqual({ ok: 1 });
    expect(log).toEqual(["reserve", "provider", "settle:r1:357000"]);
    expect(reserved[0].entry).toMatchObject({ key: "reserve:generation_job:j1", micros: 400_000, ownerId: OWNER, source: "user" });
    expect(reserved[0].opts).toMatchObject({ mode: "shadow" });
  });

  it("never blocks: a would-be refusal, an unreadable ledger, no estimate and a repeated key all still run the call", async () => {
    const would = deps("shadow", [{ ok: true, id: "r2", created: true, status: "reserved", wouldRefuse: "account_source_ceiling", periodMicros: 9, ceilingMicros: 10 }]);
    expect(await withCost(spec, provider(would.log, "a"), () => ({ micros: 1 }), { deps: would.d })).toBe("a");

    const down = deps("shadow", [{ ok: null, failure: "error" }]);
    expect(await withCost({ ...spec, source: "background" }, provider(down.log, "b"), () => ({ micros: 1 }), { deps: down.d })).toBe("b");
    expect(down.log).toEqual(["reserve", "provider"]);

    const unknown = deps("shadow");
    await withCost({ ...spec, estimateMicros: null }, provider(unknown.log), () => ({ micros: 1 }), { deps: unknown.d });
    expect(unknown.reserved[0].entry.micros).toBe(FALLBACK_ESTIMATE_MICROS.higgsfield);
    expect(unknown.reserved[0].opts.flag).toBe("no_estimate");

    const again = deps("shadow", [
      { ok: true, id: "first", created: false, status: "settled", wouldRefuse: null, periodMicros: null, ceilingMicros: null },
      { ok: true, id: "dup", created: true, status: "reserved", wouldRefuse: "duplicate", periodMicros: 0, ceilingMicros: null },
    ]);
    await withCost(spec, provider(again.log), () => ({ micros: 5 }), { deps: again.d });
    expect(again.reserved[1].entry.key).toMatch(/^reserve:generation_job:j1#dup:/);
    expect(again.reserved[1].opts.flag).toBe("duplicate");
    // The repeat's own row is settled; the first one is never touched again.
    expect(again.log).toEqual(["reserve", "reserve", "provider", "settle:dup:5"]);
  });

  it("does not change the result or the error the caller sees", async () => {
    const { d } = deps("shadow");
    const boom = Object.assign(new Error("provider said no"), { status: 400 });
    await expect(withCost(spec, async () => { throw boom; }, () => ({ micros: 1 }), { deps: d })).rejects.toBe(boom);
  });

  it("releases on a failure the provider can't have billed and marks uncertain when nobody can know", async () => {
    const a = deps("shadow");
    await expect(withCost(spec, async () => { throw Object.assign(new Error("bad"), { status: 422 }); }, () => ({ micros: 1 }), { deps: a.d })).rejects.toThrow();
    expect(a.log).toEqual(["reserve", "release:r1"]);
    const b = deps("shadow");
    await expect(withCost(spec, async () => { throw new Error("socket hang up"); }, () => ({ micros: 1 }), { deps: b.d })).rejects.toThrow();
    expect(b.log).toEqual(["reserve", "uncertain:r1"]);
    // A result that says nothing was done releases.
    const c = deps("shadow");
    await withCost(spec, async () => null, () => null, { deps: c.d });
    expect(c.log).toEqual(["reserve", "release:r1"]);
  });

  it("tries a failed settle again before leaving it to the sweep", async () => {
    const { d } = deps("shadow");
    let n = 0;
    d.settle = vi.fn(async () => (++n < 3 ? null : { id: "r1", status: "settled", changed: true }));
    await withCost(spec, async () => 1, () => ({ micros: 1 }), { deps: d });
    // After the call, never in its path: retried in the background.
    await vi.waitFor(() => expect(d.settle).toHaveBeenCalledTimes(3));
  });

  it("takes owner, source and credits from the context, and background from a running job", async () => {
    const a = deps("shadow");
    await withCostContext({ ownerId: OWNER, creditsPaid: true, feature: "caption" }, () => reserveFor({ provider: "anthropic", feature: "", estimateMicros: 10 }, a.d));
    expect(a.reserved[0].entry).toMatchObject({ ownerId: OWNER, feature: "caption", source: "user" });
    expect((a.reserved[0].opts.limits as { scope: string }[]).map((l) => l.scope)).toEqual(["system", "system"]);
    const b = deps("shadow");
    await runAsJob("comment-replies", () => withCostContext({ ownerId: OWNER, automation: true }, () => reserveFor({ provider: "anthropic", feature: "comment_reply", estimateMicros: 10 }, b.d)));
    expect(b.reserved[0].entry).toMatchObject({ source: "background", job: "comment-replies" });
    expect((b.reserved[0].opts.limits as { soft?: boolean }[])[0].soft).toBe(true);
  });
});

describe("enforce", () => {
  it("refuses past a ceiling with the reason, and the provider is never called", async () => {
    const { d, log } = deps("enforce", [{ ok: false, refused: "account_source_ceiling", periodMicros: 900, ceilingMicros: 1000 }]);
    const err = (await withCost(spec, provider(log), () => ({ micros: 1 }), { deps: d }).catch((e) => e)) as CostRefused;
    expect(err).toBeInstanceOf(CostRefused);
    expect(err.reason).toBe("account_source_ceiling");
    expect(err.detail).toEqual({ periodMicros: 900, ceilingMicros: 1000 });
    expect(log).toEqual(["reserve"]);
    expect(d.alarm).not.toHaveBeenCalled();
  });

  it("raises the admin alarm when a system ceiling stops work, an automation included", async () => {
    const { d } = deps("enforce", [{ ok: false, refused: "system_source_ceiling", periodMicros: 1, ceilingMicros: 1 }]);
    await expect(withCostContext({ automation: true, ownerId: OWNER }, () => reserveFor({ ...spec, source: "background" }, d))).rejects.toThrow(CostRefused);
    expect(d.alarm).toHaveBeenCalledWith(expect.objectContaining({ title: expect.stringMatching(/automation/) }));
  });

  it("does not hold credit-paid work to the account's ceiling", async () => {
    const { d, reserved } = deps("enforce");
    await reserveFor({ ...spec, creditsPaid: true }, d);
    expect((reserved[0].opts.limits as { scope: string }[]).some((l) => l.scope.startsWith("account"))).toBe(false);
    expect(reserved[0].opts.mode).toBe("enforce");
  });

  it("raises the admin alarm at once when it refuses work for an unreachable ledger, not only when a call goes ahead (S3)", async () => {
    const { d } = deps("enforce", [{ ok: null, failure: "error" }]);
    await expect(reserveFor({ ...spec, source: "background" }, d)).rejects.toMatchObject({ reason: "ledger_unavailable" });
    expect(d.alarm).toHaveBeenCalledWith(expect.objectContaining({ fingerprint: expect.stringMatching(/^cost-guard:ledger-down:/) }));
  });

  it("fails closed on an erroring ledger for background and free work, and lets user work through with an alarm", async () => {
    for (const source of ["background", "free"] as const) {
      const { d, log } = deps("enforce", [{ ok: null, failure: "error" }]);
      await expect(withCost({ ...spec, source }, provider(log), () => ({ micros: 1 }), { deps: d })).rejects.toMatchObject({ reason: "ledger_unavailable" });
      expect(log).not.toContain("provider");
    }
    const user = deps("enforce", [{ ok: null, failure: "no_service" }]);
    expect(await withCost(spec, provider(user.log, "ran"), () => ({ micros: 1 }), { deps: user.d })).toBe("ran");
    expect(user.d.alarm).toHaveBeenCalled();
    // Not installed is a no-op in every mode.
    const absent = deps("enforce", [{ ok: null, failure: "not_installed" }]);
    expect(await withCost({ ...spec, source: "background" }, provider(absent.log, "ran"), () => ({ micros: 1 }), { deps: absent.d })).toBe("ran");
  });

  it("refuses an operation with no estimate, and a repeated key, instead of reserving nothing or spending twice", async () => {
    const a = deps("enforce");
    await expect(reserveFor({ ...spec, estimateMicros: null }, a.d)).rejects.toMatchObject({ reason: "no_estimate" });
    expect(a.d.reserve).not.toHaveBeenCalled();
    const b = deps("enforce", [{ ok: true, id: "first", created: false, status: "released", wouldRefuse: null, periodMicros: null, ceilingMicros: null }]);
    await expect(withCost(spec, provider(b.log), () => ({ micros: 1 }), { deps: b.d })).rejects.toMatchObject({ reason: "duplicate", detail: { status: "released" } });
    expect(b.log).toEqual(["reserve"]);
  });
});

describe("review round 3: enforce and the allowances", () => {
  it("never treats an unreadable plan as Free: the account ceiling is skipped and the admins are told (S8)", async () => {
    const { d, reserved } = deps("enforce");
    d.cachedCap = vi.fn(() => undefined);
    d.fetchCap = vi.fn(async () => null);
    await reserveFor({ ...spec, creditsPaid: false }, d);
    expect((reserved[0].opts.limits as { scope: string }[]).some((l) => l.scope.startsWith("account"))).toBe(false);
    expect(d.alarm).toHaveBeenCalledWith(expect.objectContaining({ title: expect.stringMatching(/plan/) }));
  });

  it("in shadow never looks the plan up in the caller's path: the cached figure, or no account ceiling this time (M2)", async () => {
    const { d, reserved } = deps("shadow");
    d.cachedCap = vi.fn(() => undefined);
    d.fetchCap = vi.fn(() => new Promise<number | null>(() => {}));
    await reserveFor({ ...spec, creditsPaid: false }, d);
    expect(d.fetchCap).toHaveBeenCalled(); // started for next time, never awaited
    expect((reserved[0].opts.limits as { scope: string }[]).some((l) => l.scope.startsWith("account"))).toBe(false);
  });

  it("keeps an enabled automation and the inbox sync running through a ledger outage, with an alarm (S8)", async () => {
    for (const extra of [{ automation: true }, { essential: true }]) {
      const { d, log } = deps("enforce", [{ ok: null, failure: "error" }]);
      expect(await withCost({ ...spec, source: "background", ...extra }, provider(log, "ran"), () => ({ micros: 1 }), { deps: d })).toBe("ran");
      expect(d.alarm).toHaveBeenCalled();
    }
  });

  it("takes a zero ceiling as zero, not as the default (S10)", () => {
    const b = budgets({ COST_SYSTEM_DAY_USD: "0", COST_FREE_ACCOUNT_MONTH_USD: "0", COST_BACKGROUND_SYSTEM_DAY_USD: "0" });
    expect([b.systemDayMicros, b.freeAccountMonthMicros, b.backgroundSystemDayMicros]).toEqual([0, 0, 0]);
    expect(budgets({ COST_SYSTEM_DAY_USD: "" }).systemDayMicros).toBe(250_000_000);
    expect(budgets({ COST_SYSTEM_DAY_USD: "lots" }).systemDayMicros).toBe(250_000_000);
  });

  it("gives every reservation a key, so a recorder can find it or write under it (S2)", async () => {
    const { d, reserved } = deps("shadow", [{ ok: null, failure: "error" }]);
    const t = await reserveFor({ ...spec, key: null }, d);
    expect(t.key).toMatch(/^reserve:op:/);
    expect(t.id).toBeNull();
    expect(reserved[0].opts.reservationKey).toBe(t.key);
    expect(await t.ready).toBeNull();
  });
});

describe("numbered attempts", () => {
  const released = { ok: true as const, id: "old", created: false, status: "released" as const, wouldRefuse: null, periodMicros: null, ceilingMicros: null };
  const fresh = { ok: true as const, id: "new", created: true, status: "reserved" as const, wouldRefuse: null, periodMicros: 0, ceilingMicros: null };

  it("asks the SQL for the next attempt in one call, and refuses past the policy in enforce (S1)", async () => {
    const a = deps("enforce", [fresh]);
    const t = await reserveFor({ ...spec, attempts: 3 }, a.d);
    expect(t.id).toBe("new");
    // One call: attempt 0 means "the next one", worked out by socia_cost_guard_reserve's one indexed read.
    expect(a.reserved.map((r) => [r.entry.key, r.opts.attempts, r.opts.reservationKey])).toEqual([["reserve:generation_job:j1#0", 3, "reserve:generation_job:j1"]]);
    const b = deps("enforce", [{ ok: false, refused: "retries_exhausted", periodMicros: null, ceilingMicros: null }]);
    await expect(reserveFor({ ...spec, attempts: 2 }, b.d)).rejects.toMatchObject({ reason: "retries_exhausted" });
    // An attempt still open (or settled) answers as a repeat: a duplicate.
    const c = deps("enforce", [{ ...released, status: "reserved" }]);
    await expect(reserveFor({ ...spec, attempts: 3 }, c.d)).rejects.toMatchObject({ reason: "duplicate" });
    expect(c.reserved).toHaveLength(1);
  });

  it("never waits past the budget, however the time is spent (S1)", async () => {
    const { d, reserved } = deps("shadow");
    let clock = 0;
    d.now = () => clock;
    d.reserve = vi.fn(async (entry: Record<string, unknown>, opts: Record<string, unknown>) => { reserved.push({ entry, opts }); clock += 2500; return { ok: true, id: "x", created: false, status: "reserved", wouldRefuse: null, periodMicros: null, ceilingMicros: null }; });
    // The repeat would need a second reservation, but the budget is spent: none is made.
    const t = await reserveFor(spec, d);
    expect(reserved).toHaveLength(1);
    expect(t.id).toBeNull();
    // A caller that already used the budget for a lookup of its own reserves nothing more.
    const e = deps("shadow");
    expect((await reserveFor({ ...spec, budgetMs: 0 }, e.d)).id).toBeNull();
    expect(e.reserved).toHaveLength(0);
  });

  it("reserves nothing under an owner the ledger says is gone (M3)", async () => {
    const { d } = deps("enforce", [{ ok: false, refused: "owner_gone", periodMicros: null, ceilingMicros: null }]);
    const t = await reserveFor(spec, d);
    expect(t.id).toBeNull();
  });
});

describe("off", () => {
  it("reserves nothing and just runs the call", async () => {
    const { d, log } = deps("off");
    expect(await withCost(spec, provider(log, 7), () => ({ micros: 1 }), { deps: d })).toBe(7);
    expect(log).toEqual(["provider"]);
  });
});

describe("helpers", () => {
  it("puts a key in the reservations' key space once", () => {
    expect(reserveKey("vizard:clip_job:1")).toBe("reserve:vizard:clip_job:1");
    expect(reserveKey("reserve:x")).toBe("reserve:x");
    expect(reserveKey("  ")).toBeNull();
  });
  it("classifies failures", () => {
    expect(classifyFailure({ status: 400 })).toBe("release");
    expect(classifyFailure({ status: 429 })).toBe("release");
    expect(classifyFailure({ status: 529 })).toBe("release");
    expect(classifyFailure({ status: 408 })).toBe("uncertain");
    expect(classifyFailure({ status: 500 })).toBe("uncertain");
    expect(classifyFailure(new Error("aborted"))).toBe("uncertain");
    expect(classifyFailure({ notSent: true })).toBe("release");
  });
});
