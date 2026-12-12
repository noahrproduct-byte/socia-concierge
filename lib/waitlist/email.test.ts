import { describe, expect, it } from "vitest";
import { cleanEmail, emailProblem } from "./email";

describe("waitlist email", () => {
  it("stores one form per address", () => {
    expect(cleanEmail("  Noah.R+Socia@Example.COM ")).toBe("noah.r+socia@example.com");
    expect(cleanEmail("a@b.co")).toBe("a@b.co");
    expect(cleanEmail("x@sub.domain.org")).toBe("x@sub.domain.org");
  });
  it("refuses what isn't an address", () => {
    for (const bad of ["", "noah", "noah@", "@example.com", "noah@example", "noah@@example.com", "no ah@example.com", "noah@exa mple.com", "noah@-example.com", ".noah@example.com", "no..ah@example.com", "noah@example.c", `${"a".repeat(65)}@example.com`, `a@${"b".repeat(250)}.com`, 42, null]) {
      expect(cleanEmail(bad as string)).toBeNull();
    }
  });
  it("says what's wrong in plain words", () => {
    expect(emailProblem("   ")).toBe("Enter your email address.");
    expect(emailProblem("noah@")).toMatch(/doesn't look right/);
    expect(emailProblem("noah@example.com")).toBeNull();
  });
});
