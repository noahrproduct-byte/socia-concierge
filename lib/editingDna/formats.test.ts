import { describe, expect, it } from "vitest";
import { formatNames, formatsByVideo } from "./formats";

const read = [
  { name: "TEST talking to camera", ids: ["a", "b"] },
  { name: "TEST making the dough", ids: ["c", "b"] },
  { name: "  ", ids: ["z"] },
];

describe("the kind of each video", () => {
  it("is the customer's when they kept a kind of that name, however it is spaced or cased", () => {
    const m = formatsByVideo(read, [{ name: "test  Talking to camera" }]);
    expect(m.get("a")).toEqual({ format: "test  Talking to camera".trim(), basis: "customer" });
  });

  it("is only observed when SOCIA's read names it and the person did not keep it", () => {
    const m = formatsByVideo(read, [{ name: "TEST talking to camera" }]);
    expect(m.get("c")).toEqual({ format: "TEST making the dough", basis: "observed" });
  });

  it("a video under two kinds takes the one the person kept", () => {
    expect(formatsByVideo(read, [{ name: "TEST making the dough" }]).get("b")).toEqual({ format: "TEST making the dough", basis: "customer" });
    expect(formatsByVideo(read, []).get("b")).toEqual({ format: "TEST talking to camera", basis: "observed" });
  });

  it("is unknown for a video the read did not watch, and no kind is invented from a kept name alone", () => {
    const m = formatsByVideo(read, [{ name: "TEST offers" }]);
    expect(m.has("q")).toBe(false);
    expect(Array.from(m.values()).some((f) => f.format === "TEST offers")).toBe(false);
    expect(m.has("z")).toBe(false);
  });

  it("with no read there is no kind at all", () => {
    expect(formatsByVideo(null, [{ name: "TEST talking to camera" }]).size).toBe(0);
    expect(formatsByVideo(undefined, undefined).size).toBe(0);
  });

  it("gives the sample the names alone", () => {
    expect(Object.fromEntries(formatNames(formatsByVideo(read, [])))).toEqual({ a: "TEST talking to camera", b: "TEST talking to camera", c: "TEST making the dough" });
  });
});
