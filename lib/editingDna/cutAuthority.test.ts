import { describe, expect, it } from "vitest";
import { ownLookFor } from "./cutAuthority";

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
