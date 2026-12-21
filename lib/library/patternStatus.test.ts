import { describe, expect, it } from "vitest";
import { generalStatus, industryStatus, missingForEstablished, observe, type PatternReel } from "./patternStatus";

const now = new Date("2026-12-21T12:00:00Z");
const ago = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
const reel = (i: number, over: Partial<PatternReel> = {}): PatternReel => ({ videoKey: `ig:R${i}`, account: `instagram:acct${i}`, multiplier: 2, onViews: true, publishedAt: ago(40 + i * 5), basis: "seen", ...over });
const six = () => [0, 1, 2, 3, 4, 5].map((i) => reel(i, { account: `instagram:acct${i % 4}` }));

describe("pattern evidence rules (R1.6, plan 7.3)", () => {
  it("counts one Reel once and one account once", () => {
    const o = observe([reel(1), reel(1), reel(2, { account: "instagram:acct1" })]);
    expect(o).toMatchObject({ reels: 2, accounts: 1 });
  });
  it("is nothing from one Reel or from one account, however many Reels", () => {
    expect(industryStatus([reel(1)], [], { now }).status).toBe("none");
    const oneCreator = Array.from({ length: 10 }, (_, i) => reel(i, { account: "instagram:same" }));
    expect(industryStatus(oneCreator, [], { now }).status).toBe("none");
  });
  it("is a candidate from two Reels by two accounts", () => {
    expect(industryStatus([reel(1), reel(2)], [], { now }).status).toBe("candidate");
  });
  it("is established only when every rule holds", () => {
    const ok = industryStatus(six(), [], { now });
    expect(ok.status).toBe("established");
    expect(ok.missing).toEqual([]);
    expect(ok.observed).toMatchObject({ reels: 6, accounts: 4, measuredOnViews: 6, spanDays: 25, medianMultiplier: 2, weakShare: 0, grounded: 6 });
  });
  it("stays a candidate on likes alone, in one week, with a weak median, too many misses, or an inferred technique", () => {
    const cases: [string, PatternReel[], PatternReel[]][] = [
      ["likes", six().map((r) => ({ ...r, onViews: false })), []],
      ["one week", six().map((r, i) => ({ ...r, publishedAt: ago(3 + i) })), []],
      ["median", six().map((r) => ({ ...r, multiplier: 1.3 })), []],
      ["misses", six(), [10, 11, 12].map((i) => reel(i, { multiplier: 0.4 }))],
      ["inferred", six().map((r) => ({ ...r, basis: "inferred" as const })), []],
      ["three accounts", six().map((r, i) => ({ ...r, account: `instagram:a${i % 3}` })), []],
    ];
    for (const [name, good, weak] of cases) {
      const s = industryStatus(good, weak, { now });
      expect(s.status, name).toBe("candidate");
      expect(s.missing.length, name).toBeGreaterThan(0);
    }
  });
  it("says in plain words what is still missing", () => {
    expect(missingForEstablished(observe([reel(1), reel(2)]))).toEqual(["2 of 6 Reels", "2 of 4 accounts", "2 of 4 measured on views", "seen over 5 of 14 days", "seen in the video in 2 of 4 Reels"]);
  });
  it("fades an established pattern whose recent Reels are at or under the usual, and keeps a retired one retired", () => {
    const recentWeak = [20, 21, 22, 23].map((i) => reel(i, { multiplier: 0.9, publishedAt: ago(i - 15) }));
    expect(industryStatus([...six(), ...recentWeak], [], { now, prior: "established" }).status).toBe("fading");
    expect(industryStatus(six(), [], { now, prior: "retired" }).status).toBe("retired");
    expect(industryStatus(six().slice(0, 3), [], { now, prior: "established" }).status).toBe("established");
  });
  it("is general only across two industries, and transferable when established in two", () => {
    expect(generalStatus({ food: "established" })).toMatchObject({ status: "none", transferable: false });
    expect(generalStatus({ food: "candidate", retail: "candidate" }).status).toBe("candidate");
    expect(generalStatus({ food: "established", retail: "established", fitness: "none" })).toEqual({ status: "established", transferable: true, establishedIn: ["food", "retail"] });
  });
});
