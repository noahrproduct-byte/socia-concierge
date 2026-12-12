import { describe, expect, it } from "vitest";
import { keepOwnedFootage } from "./guidedCreationServer";

const MINE = "11111111-1111-4111-8111-111111111111";
const THEIRS = "22222222-2222-4222-8222-222222222222";
const P_MINE = "33333333-3333-4333-8333-333333333333";
const P_THEIRS = "44444444-4444-4444-8444-444444444444";
const owned = new Set([MINE]);

describe("Guided Creation: saved footage belongs to the owner", () => {
  it("drops another account's clips and project, and keeps the owner's", () => {
    const [item] = keepOwnedFootage([{
      footage: P_THEIRS,
      beats: [{ takes: { clips: [MINE, THEIRS], chosen: THEIRS, skipped: false } }, { takes: { clips: [THEIRS], chosen: THEIRS, skipped: false } }, { label: "x" }],
    }], new Set([P_MINE]), owned);
    expect(item.footage).toBeUndefined();
    expect(item.beats![0].takes).toEqual({ clips: [MINE], chosen: null, skipped: false });
    expect(item.beats![1].takes).toBeUndefined();
    expect(item.beats![2]).toEqual({ label: "x" });
  });
  it("keeps the owner's project and chosen take as they are", () => {
    const [item] = keepOwnedFootage([{ footage: P_MINE, beats: [{ takes: { clips: [MINE], chosen: MINE, skipped: false } }] }], new Set([P_MINE]), owned);
    expect(item.footage).toBe(P_MINE);
    expect(item.beats![0].takes).toEqual({ clips: [MINE], chosen: MINE, skipped: false });
  });
});
