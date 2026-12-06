import { describe, expect, it } from "vitest";
import { SIGNUPS_OPEN, START_HREF, START_LABEL, isBrandNew, isInvitePath } from "./signups";

describe("closed sign-ups", () => {
  it("sends start buttons to the waitlist while closed", () => {
    expect(SIGNUPS_OPEN).toBe(false);
    expect(START_HREF).toBe("/waitlist");
    expect(START_LABEL).toBe("Join the waitlist");
  });

  it("recognises only a team invite path", () => {
    expect(isInvitePath("/invite/abc-123")).toBe(true);
    expect(isInvitePath("/invite/")).toBe(false);
    expect(isInvitePath("/invite/abc/../dashboard")).toBe(false);
    expect(isInvitePath("/dashboard")).toBe(false);
    expect(isInvitePath(null)).toBe(false);
  });

  it("treats only an account made in the last ten minutes as brand new", () => {
    const now = Date.parse("2026-12-05T12:00:00Z");
    expect(isBrandNew("2026-12-05T11:55:00Z", now)).toBe(true);
    expect(isBrandNew("2026-12-05T11:40:00Z", now)).toBe(false);
    expect(isBrandNew("2025-01-01T00:00:00Z", now)).toBe(false);
    expect(isBrandNew(null, now)).toBe(false);
    expect(isBrandNew("not a date", now)).toBe(false);
  });
});
