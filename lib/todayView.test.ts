import { describe, expect, it } from "vitest";
import { filmHref, metaOf, postFromParam, shortReason } from "./todayView";

describe("Home's shared words", () => {
  it("writes the meta line from what the plan says", () => {
    expect(metaOf({ platform: "instagram", format: "Reel", seconds: 20, shots: 5 })).toBe("Instagram · Reel · 20 seconds · 5 shots");
    expect(metaOf({ platform: null, format: "Reel", seconds: null, shots: 1 })).toBe("Reel · 1 shot");
  });
  it("links a post to its filming page and back", () => {
    expect(filmHref({ planId: "p1", id: "abc", index: 2 })).toBe("/dashboard/film?plan=p1&post=abc");
    expect(filmHref({ planId: "p1", id: null, index: 2 }, "all")).toBe("/dashboard/film?plan=p1&post=i2#all");
    expect(postFromParam("i2")).toEqual({ id: null, index: 2 });
    expect(postFromParam("abc")).toEqual({ id: "abc", index: -1 });
    expect(postFromParam(undefined)).toBeNull();
  });
  it("keeps a reason to 25 words, on whole sentences, punctuated", () => {
    expect(shortReason("Your kitchen Reel had 412 interactions, 2.3x your median")).toBe("Your kitchen Reel had 412 interactions, 2.3x your median.");
    const long = "One two three four five six seven eight nine ten. Eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty twenty-one twenty-two twenty-three twenty-four twenty-five twenty-six.";
    expect(shortReason(long)).toBe("One two three four five six seven eight nine ten.");
    expect(shortReason("")).toBeNull();
    expect(shortReason(Array.from({ length: 30 }, (_, k) => `w${k}`).join(" "))).toBeNull();
  });
});
