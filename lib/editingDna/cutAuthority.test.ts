import { afterEach, describe, expect, it, vi } from "vitest";
import { AUTHORITY_SLOW, ownLookFor, personalStyleFor } from "./cutAuthority";

afterEach(() => { vi.unstubAllEnvs(); });

describe("asking which system governs never waits on the database for long", () => {
  /** A database that never answers. */
  const hung = () => {
    const calls: string[] = [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const q: any = new Proxy({}, { get: (_t, k) => (k === "then" ? () => new Promise(() => {}) : () => q) });
    return { calls, svc: { from: (table: string) => { calls.push(table); return q; }, rpc: () => q } };
  };
  const brand = { ownerId: "11111111-1111-4111-8111-111111111111", wsId: "22222222-2222-4222-8222-222222222222" };

  it("a database that does not answer is the existing behaviour, within the limit, and says why", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    const { svc, calls } = hung();
    const started = Date.now();
    expect(await personalStyleFor(svc, brand, { timeoutMs: 60 })).toEqual({ governs: "legacy", reason: AUTHORITY_SLOW });
    expect(Date.now() - started).toBeLessThan(1000);
    expect(calls.length).toBeGreaterThan(0);
  });

  it("the limit is the cut's own knowledge limit unless another is given", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    vi.useFakeTimers();
    try {
      const { svc } = hung();
      let answer: unknown = null;
      void personalStyleFor(svc, brand).then((a) => { answer = a; });
      await vi.advanceTimersByTimeAsync(1499);
      expect(answer).toBeNull();
      await vi.advanceTimersByTimeAsync(2);
      expect(answer).toEqual({ governs: "legacy", reason: AUTHORITY_SLOW });
    } finally { vi.useRealTimers(); }
  });

  it("with the server's setting off the answer is at once, with nothing read, no reason about time, and no server access even made", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "");
    const { svc, calls } = hung();
    const a = await personalStyleFor(svc, brand, { timeoutMs: 60_000 });
    expect([a.governs, a.reason === AUTHORITY_SLOW, calls]).toEqual(["legacy", false, []]);
    const make = vi.fn(() => svc);
    expect((await personalStyleFor(make, brand)).governs).toBe("legacy");
    expect(make).not.toHaveBeenCalled();
    // With the setting on, the access is made once and used.
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    expect(await personalStyleFor(make, brand, { timeoutMs: 40 })).toEqual({ governs: "legacy", reason: AUTHORITY_SLOW });
    expect(make).toHaveBeenCalledTimes(1);
    expect(calls.length).toBeGreaterThan(0);
    // An access that cannot be made is the plain "not switched on".
    expect((await personalStyleFor(() => null, brand)).reason).not.toBe(AUTHORITY_SLOW);
  });
});

describe("the look SOCIA read from the account's Reels, as a cut may use it", () => {
  const unsaved = { confirmed_at: null, name: "TEST read" };
  const saved = { confirmed_at: "2026-11-20T10:00:00.000Z", name: "TEST saved" };
  it("under the existing behaviour it is used as it is, saved or not", () => {
    expect(ownLookFor({ governs: "legacy" }, unsaved)).toBe(unsaved);
    expect(ownLookFor({ governs: "legacy" }, saved)).toBe(saved);
  });
  it("once the confirmed profile governs, only a look a person saved is used", () => {
    expect(ownLookFor({ governs: "dna" }, unsaved)).toBeNull();
    const undated: { confirmed_at?: string | null; name: string } = { name: "TEST no date at all" };
    expect(ownLookFor({ governs: "dna" }, undated)).toBeNull();
    expect(ownLookFor({ governs: "dna" }, { confirmed_at: "" })).toBeNull();
    expect(ownLookFor({ governs: "dna" }, saved)).toBe(saved);
  });
  it("nothing read is nothing to use, under either", () => {
    for (const governs of ["legacy", "dna"] as const) for (const none of [null, undefined]) expect(ownLookFor({ governs }, none)).toBeNull();
  });
});
