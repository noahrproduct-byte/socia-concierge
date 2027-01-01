import { expect, it } from "vitest";
import { CLIENT_PROOF as P, times } from "./clientProof";

it("works the multiple out from the figures and never rounds it up", () => {
  expect(times(P.viewsBefore, P.viewsAfter)).toBe("200x");
  expect(times(P.followersBefore, P.followersAfter)).toBe("10x");
  expect(times(100, 199)).toBe("1x");
});
