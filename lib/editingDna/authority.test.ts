import { describe, expect, it } from "vitest";
import { styleAuthority } from "./authority";

const confirmed = { confirmedAt: "2026-12-02T10:00:00.000Z" };

describe("which style system decides the personal side of a cut", () => {
  it("is the existing behaviour for every account the feature is not switched on for, confirmed or not", () => {
    expect(styleAuthority({ enabled: false, profile: null }).governs).toBe("legacy");
    expect(styleAuthority({ enabled: false, profile: confirmed }).governs).toBe("legacy");
  });
  it("is the existing behaviour until the customer confirms the profile", () => {
    expect(styleAuthority({ enabled: true, profile: null }).governs).toBe("legacy");
    expect(styleAuthority({ enabled: true, profile: undefined }).governs).toBe("legacy");
    expect(styleAuthority({ enabled: true, profile: { confirmedAt: null } }).governs).toBe("legacy");
  });
  it("is Personal Editing DNA once the customer confirmed it and the account is switched on", () => {
    expect(styleAuthority({ enabled: true, profile: confirmed }).governs).toBe("dna");
  });
  it("gives exactly one answer, with the reason in words", () => {
    for (const a of [{ enabled: false, profile: null }, { enabled: true, profile: { confirmedAt: null } }, { enabled: true, profile: confirmed }]) {
      const r = styleAuthority(a);
      expect(["legacy", "dna"]).toContain(r.governs);
      expect(r.reason.length).toBeGreaterThan(10);
    }
  });
});
