import { expect, it } from "vitest";
import { COUNT_MS, DOTS, countAt, dotDelay } from "./signupProof";

it("draws 200 dots, the client's real proportion", () => expect(DOTS).toBe(200));

it("lights them in a diagonal wave that ends before the count does, and plays back the other way", () => {
  expect(dotDelay(0)).toBe(0);
  expect(dotDelay(1)).toBe(dotDelay(20));
  expect(dotDelay(DOTS - 1)).toBeLessThan(COUNT_MS);
  expect(dotDelay(DOTS - 1, true)).toBe(0);
  expect(dotDelay(0, true)).toBe(dotDelay(DOTS - 1));
});

it("counts from one real figure to the other and never past it", () => {
  expect(countAt(500, 100_000, 0)).toBe(500);
  expect(countAt(500, 100_000, 1)).toBe(100_000);
  expect(countAt(100_000, 500, 1)).toBe(500);
  expect(countAt(500, 100_000, 0.5)).toBeLessThan(100_000);
});
