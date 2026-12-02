import { describe, expect, it } from "vitest";
import { formatNames, formatsByVideo } from "./formats";

const read = [
  { name: "TEST talking to camera", ids: ["a", "b"] },
  { name: "TEST making the dough", ids: ["c", "b"] },
  { name: "  ", ids: ["z"] },
];

describe("the kind of each video", () => {
  it("is always SOCIA's observation, never the customer's: keeping a kind does not say which videos are of it", () => {
    for (const kept of [undefined, null, [], [{ name: "TEST talking to camera" }], [{ name: "TEST talking to camera" }, { name: "TEST making the dough" }]]) {
      const m = formatsByVideo(read, kept);
      expect(Array.from(m.values()).every((f) => f.basis === "observed")).toBe(true);
    }
  });

  it("before the person has kept any kinds, the read's kinds are used as they are", () => {
    expect(Object.fromEntries(formatsByVideo(read, []))).toEqual({
      a: { format: "TEST talking to camera", basis: "observed" },
      b: { format: "TEST talking to camera", basis: "observed" },
      c: { format: "TEST making the dough", basis: "observed" },
    });
  });

  it("a kept kind is used under the name the person gave it, however it is spaced or cased", () => {
    const m = formatsByVideo(read, [{ name: "  test  Talking to camera " }]);
    expect(m.get("a")).toEqual({ format: "test  Talking to camera", basis: "observed" });
  });

  it("once the person has kept kinds, a kind they dropped is not put on any video", () => {
    const m = formatsByVideo(read, [{ name: "TEST talking to camera" }]);
    expect(m.has("c")).toBe(false);
    expect(Array.from(m.values()).some((f) => f.format === "TEST making the dough")).toBe(false);
    expect(m.get("a")?.format).toBe("TEST talking to camera");
  });

  it("a kind they renamed no longer matches the read, so its videos have no known kind and the old name does not come back", () => {
    const m = formatsByVideo(read, [{ name: "TEST chats" }, { name: "TEST making the dough" }]);
    expect(m.has("a")).toBe(false);
    expect(Array.from(m.values()).some((f) => /talking/.test(f.format))).toBe(false);
    // And no video is given the new name on the strength of the name alone.
    expect(Array.from(m.values()).some((f) => f.format === "TEST chats")).toBe(false);
  });

  it("a video the read put under two kinds takes the first one that may be used", () => {
    expect(formatsByVideo(read, []).get("b")?.format).toBe("TEST talking to camera");
    expect(formatsByVideo(read, [{ name: "TEST making the dough" }]).get("b")?.format).toBe("TEST making the dough");
  });

  it("is unknown for a video the read did not watch, and a kind with no name is no kind", () => {
    const m = formatsByVideo(read, []);
    expect(m.has("q")).toBe(false);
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
