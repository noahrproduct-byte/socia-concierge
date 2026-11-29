import { describe, expect, it } from "vitest";
import { briefParts } from "./briefParts";
import { pickStyle } from "./profiles";
import { PICTURE_BRIEF } from "./quickEdit";

describe("the person's words and SOCIA's guide stay apart", () => {
  const own = "Make a 14 second video. Open on the question.";
  it("gives the model both and keeps only the person's words as what they asked", () => {
    const p = briefParts(own, PICTURE_BRIEF, 2000);
    expect(p.asked).toBe(own);
    expect(p.forModel).toBe(`${own}\n\n${PICTURE_BRIEF}`);
    // The guide names "the making"; read as a request it would ask for a food-and-process edit. It is not in `asked`.
    expect(pickStyle({ brief: p.forModel, niche: null, speechShare: 1 }).basis).toBe("asked");
    expect(pickStyle({ brief: p.asked, niche: null, speechShare: 1 })).toMatchObject({ id: "talking", basis: "footage" });
  });
  it("is the person's words alone when there is no guide, and nothing when there is nothing", () => {
    expect(briefParts(own, null, 2000)).toEqual({ asked: own, forModel: own });
    expect(briefParts("  ", "", 2000)).toEqual({ asked: null, forModel: null });
    expect(briefParts(null, PICTURE_BRIEF, 2000).asked).toBeNull();
  });
  it("shortens SOCIA's guide, never the person's words, when the two don't fit", () => {
    const long = "word ".repeat(380).trim();
    const p = briefParts(long, PICTURE_BRIEF, 2000);
    expect(p.forModel!.startsWith(long)).toBe(true);
    expect(p.forModel!.length).toBeLessThanOrEqual(2000);
    expect(p.asked).toBe(long);
  });
});
