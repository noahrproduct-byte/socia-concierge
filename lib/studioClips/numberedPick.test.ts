import { describe, expect, it } from "vitest";
import { asksComment, asksNumberEach, numberEachShot, numbersEveryShot, COMMENT_LINE } from "./numberedPick";
import { sanitizeScenes, sceneSpans } from "./scenes";
import { validateEdl } from "./edl";
import type { Edl } from "./types";

// Noah's pasta and pizza cut (2026-12-11): he asked for a number on each clip so viewers comment their favourite.
// SOCIA's first cut grouped the clips by dish (1, 1, 2, 3 over four pizzas) as small text, and moved the comment
// ask into the caption.
const NOAH = "use these clips to make a video that basically illustrates all of them and the hook will be well which one is your favorite and then also clip I should clip short clips of each clip I'll go and there should be an animation number of one to three for each clip so they can comment below and illustrate each clip and just showcase and then it will call it to actually comment which one is your favorite";

function cut(n: number, shot = 3): Edl {
  const clips = Array.from({ length: n }, (_, i) => ({ id: `c${i}`, durationSec: 6, position: i }));
  const edl = validateEdl({ segments: clips.map((c) => ({ clipId: c.id, in: 0, out: shot })), text: [{ at: 0, end: 2, text: "Which one is your favorite?", role: "opening" }, { at: 0, end: 3, text: "1", role: "mid" }, { at: 3, end: 6, text: "1", role: "mid" }, { at: 6, end: 9, text: "2", role: "mid" }], notes: ["Number key: 1 = pastas, 2 = chicken parmesan, 3 = pizzas."] } as never, clips as never).edl;
  return edl;
}

describe("a number on each clip", () => {
  it("reads the ask in Noah's words and in the usual ways, not in other requests", () => {
    expect(asksNumberEach(NOAH)).toBe(true);
    expect(asksNumberEach("number out each clips 1 through 6 and then make a comment")).toBe(true);
    expect(asksNumberEach("number each shot 1-6")).toBe(true);
    expect(asksNumberEach("show the 3 best dishes")).toBe(false);
    expect(asksNumberEach("put the phone number at the end")).toBe(false);
  });

  it("numbers every shot 1 to 6 in order, one each, replacing the grouped text numbers, and puts the comment ask on screen", () => {
    const got = numberEachShot(cut(6), NOAH);
    expect(got.scenes?.map((s) => [s.kind, s.text, s.atSec])).toEqual([1, 2, 3, 4, 5, 6].map((n) => ["counter", String(n), (n - 1) * 3]));
    expect(got.text.map((t) => t.text)).toEqual(["Which one is your favorite?", COMMENT_LINE]);
    expect(got.text.find((t) => t.text === COMMENT_LINE)?.at).toBeGreaterThanOrEqual(15);
    expect(got.notes.some((n) => /number key/i.test(n))).toBe(false);
    expect(numbersEveryShot(got)).toBe(true);
  });

  it("every number survives saving and is drawn, each gone before the next shot", () => {
    const got = numberEachShot(cut(6, 2), NOAH);
    const saved = sanitizeScenes(got.scenes, new Set(got.segments.map((s) => s.clipId)));
    expect(saved?.map((s) => s.text)).toEqual(["1", "2", "3", "4", "5", "6"]);
    const spans = sceneSpans({ ...got, scenes: saved }, {});
    expect(spans.map((s) => s.scene.text)).toEqual(["1", "2", "3", "4", "5", "6"]);
    spans.slice(0, -1).forEach((s, i) => expect(s.from + s.durationInFrames).toBeLessThanOrEqual(spans[i + 1].from));
  });

  it("leaves a cut alone when nothing was asked, and counts one shot per clip (jump-cut pieces, a clip seen again)", () => {
    const plain = cut(6);
    expect(numberEachShot(plain, "make it fast")).toBe(plain);
    const base = cut(4);
    const [a, b, c, d] = base.segments;
    const pieces = { ...base, segments: [a, { ...b, out: 1.4 }, { ...b, in: 1.6, out: 3 }, c, { ...a, in: 3, out: 6 }, d] };
    expect(numberEachShot(pieces, NOAH).scenes?.map((s) => s.text)).toEqual(["1", "2", "3", "1", "4"]);
  });

  it("not for other uses of number, and the comment ask only when asked and not said already", () => {
    for (const x of ["show our phone number on each clip", "use any number of clips, keep each clip under 2 seconds", "put our phone number at the end, one to two minutes long"]) expect(asksNumberEach(x), x).toBe(false);
    for (const x of ["label each clip 1 to 6", "put 1, 2, 3 on each clip"]) expect(asksNumberEach(x), x).toBe(true);
    expect(asksComment("don't add a comment ask")).toBe(false);
    expect(asksComment("then make a comment")).toBe(true);
    const carded = { ...cut(6), endCard: { cta: "Comment which one you want" } } as Edl;
    expect(numberEachShot(carded, NOAH).text.some((t) => t.text === COMMENT_LINE)).toBe(false);
  });
});

describe("numbered last in the build (review 2026-12-11: numbering inside shaped() went stale once SOCIA added clips)", () => {
  it("the brief build numbers after fillCut, the second finish and the theme; shaped() does not number", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(new URL("./server.ts", import.meta.url), "utf8");
    const shaped = src.slice(src.indexOf("export function shaped("), src.indexOf("const UNDER_TARGET_NOTE"));
    expect(shaped).not.toContain("numberEachShot");
    const at = src.indexOf("replaceCut(edl, numberEachShot(edl, prompt))");
    expect(at).toBeGreaterThan(src.indexOf("const filled = fillCut("));
    expect(at).toBeGreaterThan(src.indexOf("const themed = withDefaultTheme(edl, forEdl, preset?.style"));
  });
});

describe("the request check runs last in a brief build", () => {
  it("after the numbering, and the make screen can switch it off", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(new URL("./server.ts", import.meta.url), "utf8");
    const at = src.indexOf("const checked = await requestChecked(");
    expect(at).toBeGreaterThan(src.indexOf("replaceCut(edl, numberEachShot(edl, prompt))"));
    expect(src.slice(at - 600, at)).toContain("if (args.check !== false)");
  });
});
