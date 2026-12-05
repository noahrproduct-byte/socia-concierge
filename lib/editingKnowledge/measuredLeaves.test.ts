// What the editing model is given for a leaf that says how a finished video measures (style.ts MEASURED_LEAVES):
// the range written so it can be read, what the number is, and what does not check it. In-memory loaders, no model
// call, synthetic records only.
import { describe, expect, it } from "vitest";
import { compactValue, contextBlock } from "./contextBlock";
import { CUT_LIMITS, cutRequest } from "./cut";
import { keyWordsRule } from "./personalize";
import { retrieveEditingContext } from "./retrieve";
import { MEASURED_LEAVES, styleSpec, type StyleSpec } from "./style";
import { P1, WS_A, deps, pref, stated } from "./testFixtures";

const req = () => ({ ...cutRequest({ client: null, ownerId: "u-test", wsId: WS_A, brief: { prompt: "TEST a video" }, industry: "TEST pizza shop", brandDetail: null, projectId: P1 })!, format: "restaurant" }) as Parameters<typeof retrieveEditingContext>[0];
const blockFor = async (prefs: ReturnType<typeof pref>[]) => {
  const pkg = await retrieveEditingContext(req(), deps({ techniques: [], prefs }));
  return contextBlock(pkg, { keyWords: keyWordsRule({ prompt: "TEST a video" }), maxChars: CUT_LIMITS.blockChars });
};
const linesFor = async (prefs: ReturnType<typeof pref>[]) => (await blockFor(prefs)).text.split("\n").filter((l) => l.startsWith("- "));
const ON_A_CUT = "not checked on a cut";
const PICTURE = `${ON_A_CUT} or against a grade or adjustment`;

describe("a range with an end below zero", () => {
  it("is written with a word between its ends, and every other range as before", () => {
    expect(compactValue({ min: -9, max: -3 })).toBe("-9 to -3");
    expect(compactValue({ min: -13.5, max: -9 })).toBe("-13.5 to -9");
    expect(compactValue({ min: -3, max: 3 })).toBe("-3 to 3");
    expect(compactValue({ min: -5, max: -5 })).toBe("-5");
    expect(compactValue({ min: 15, max: 25 })).toBe("15-25");
    expect(compactValue({ min: 0, max: 5 })).toBe("0-5");
  });
});

describe("a measured leaf in the block for the editing model", () => {
  it("says what the number is and what does not check it, after the range", async () => {
    const warm = pref(WS_A, { ...stated, category: "color", name: "TEST the picture's colour balance (below 0 is cooler, above 0 is warmer)", value: { color: { pictureWarmth: { min: -9, max: -3 } } } });
    const lines = await linesFor([warm]);
    expect(lines.find((l) => l.includes("color.pictureWarmth"))).toContain(`color.pictureWarmth -9 to -3 (below 0 is cooler; ${PICTURE})`);
    expect(lines.join("\n")).not.toMatch(/-\d+(\.\d+)?--\d/);
    // No other leaf gains a word.
    const pace = await linesFor([pref(WS_A, { ...stated, category: "pacing", name: "TEST pace", value: { pacing: { cutsPerMin: { min: 20, max: 30 } } } })]);
    expect(pace.find((l) => l.includes("pacing.cutsPerMin"))).toContain("pacing.cutsPerMin 20-30 [");
  });

  it("claims only what is true: a cut is not measured against it, and the picture's is not compared with a look in words or an adjustment", () => {
    // At its own place a measured range is ranked against every other source like any value, so no gloss says it is
    // unchecked "against other preferences". Loudness has no leaf beside it, so its gloss says nothing about any.
    for (const [path, m] of Object.entries(MEASURED_LEAVES)) {
      expect(m.gloss, path).not.toMatch(/other preferences/);
      expect(m.gloss.endsWith(m.beside.length ? PICTURE : ON_A_CUT), path).toBe(true);
      // The scale, said plainly: never "measured" (a range typed by hand sits at the same place), and no label of
      // its own in front, which read as two colons in a row where the leaf is named ("pictureBrightness: scale: 0 black").
      expect(m.gloss, path).not.toMatch(/measured|^scale|: /);
      // A range typed by hand sits at the same place as a measured one, so the words name the scale and do not say SOCIA measured it.
      expect(m.gloss, path).not.toMatch(/measured/);
    }
    expect(MEASURED_LEAVES["audio.loudnessLufs"].gloss).toBe(`in LUFS, nearer 0 louder; ${ON_A_CUT}`);
  });

  it("says the same where two sources speak to one measured leaf and the block names the one that won", async () => {
    const mine = pref(WS_A, { ...stated, category: "color", name: "TEST cool picture", value: { color: { pictureWarmth: { min: -9, max: -3 } } } });
    const noticed = pref(WS_A, { kind: "observed", confidence: "medium", source: "TEST noticed", isSynthetic: true, category: "color", name: "TEST warm picture", value: { color: { pictureWarmth: { min: 4, max: 10 } } } });
    const decided = (await linesFor([mine, noticed])).filter((l) => l.startsWith("- color.pictureWarmth: "));
    expect(decided).toHaveLength(1);
    // The line says it won over another source, and its words do not deny that it was compared with one.
    expect(decided[0]).toContain(`- color.pictureWarmth: -9 to -3 (below 0 is cooler; ${PICTURE}), by confirmed preference`);
    expect(decided[0]).toContain("over 1 other source");
  });

  it("a preference of one measured leaf fits the line at the widest range its scale can hold, explaining words and all", async () => {
    const widest: Record<string, { min: number; max: number }> = {
      "color.pictureBrightness": { min: 87.25, max: 100 }, "color.pictureContrast": { min: 87.25, max: 100 }, "color.pictureSaturation": { min: 87.25, max: 100 },
      "color.pictureWarmth": { min: -100, max: -97.25 }, "audio.loudnessLufs": { min: -69.75, max: -66.25 },
    };
    expect(Object.keys(widest).sort()).toEqual(Object.keys(MEASURED_LEAVES).sort());
    for (const [path, range] of Object.entries(widest)) {
      const [sec, leaf] = path.split(".");
      const value = { [sec]: { [leaf]: range } } as StyleSpec;
      expect(styleSpec.safeParse(value).success, path).toBe(true);
      const lines = await linesFor([pref(WS_A, { ...stated, category: sec as "color" | "audio", name: `TEST ${leaf}`, value })]);
      const line = lines.find((l) => l.includes(`${path} `))!;
      expect(line, path).toContain(`${path} ${compactValue(range)} (${MEASURED_LEAVES[path].gloss}) [`);
      expect(line, path).not.toContain("…");
    }
  });

  it("a preference of several leaves keeps every value: where its line is cut, the explaining words go and no number does", async () => {
    const many = pref(WS_A, { ...stated, category: "color", name: "TEST a whole look", value: { color: { grade: "TEST warm film", pictureBrightness: { min: 40, max: 60 }, pictureWarmth: { min: -9, max: -3 } } } });
    const block = await blockFor([many]);
    const line = block.text.split("\n").find((l) => l.includes("color.grade"))!;
    expect(line).toContain('color.grade "TEST warm film"; color.pictureBrightness 40-60; color.pictureWarmth -9 to -3 (pictureBrightness: 0 black');
    // Its whole text, which the record keeps, has both explanations.
    const whole = [line, ...block.shortened.map((s) => s.whole)].find((t) => t.includes("pictureWarmth: below 0"))!;
    expect(whole).toContain(`(pictureBrightness: 0 black to 100 white; ${PICTURE}; pictureWarmth: below 0 is cooler; ${PICTURE})`);
  });
});
