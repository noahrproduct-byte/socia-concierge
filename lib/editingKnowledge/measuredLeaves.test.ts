// What the editing model is given for a leaf that says how a finished video measures (style.ts MEASURED_LEAVES):
// the range written so it can be read, what the number is, and that nothing checks it. In-memory loaders, no model
// call, synthetic records only.
import { describe, expect, it } from "vitest";
import { compactValue, contextBlock } from "./contextBlock";
import { CUT_LIMITS, cutRequest } from "./cut";
import { keyWordsRule } from "./personalize";
import { retrieveEditingContext } from "./retrieve";
import { MEASURED_LEAVES, styleSpec, type StyleSpec } from "./style";
import { P1, WS_A, deps, pref, stated } from "./testFixtures";

const req = () => ({ ...cutRequest({ client: null, ownerId: "u-test", wsId: WS_A, brief: { prompt: "TEST a video" }, industry: "TEST pizza shop", brandDetail: null, projectId: P1 })!, format: "restaurant" }) as Parameters<typeof retrieveEditingContext>[0];
const linesFor = async (prefs: ReturnType<typeof pref>[]) => {
  const pkg = await retrieveEditingContext(req(), deps({ techniques: [], prefs }));
  return contextBlock(pkg, { keyWords: keyWordsRule({ prompt: "TEST a video" }), maxChars: CUT_LIMITS.blockChars }).text.split("\n").filter((l) => l.startsWith("- "));
};
const UNCHECKED = "not checked on a cut or against other preferences";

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
  it("says what the number is and that nothing checks it, after the range", async () => {
    const warm = pref(WS_A, { ...stated, category: "color", name: "TEST the picture's colour balance (below 0 leans blue, above 0 leans red and orange)", value: { color: { pictureWarmth: { min: -9, max: -3 } } } });
    const loud = pref(WS_A, { ...stated, kind: "rejected", category: "audio", name: "TEST the sound's loudness", value: { audio: { loudnessLufs: { min: -13, max: -9 } } } });
    const lines = await linesFor([warm, loud]);
    const w = lines.find((l) => l.includes("color.pictureWarmth"))!;
    expect(w).toContain(`color.pictureWarmth -9 to -3 (measured result, below 0 blue, above 0 red; ${UNCHECKED})`);
    const text = lines.join("\n");
    expect(text).not.toMatch(/-\d+(\.\d+)?--\d/);
    // A rejected one reaches the model as something to avoid, its range written out in full.
    expect(lines.filter((l) => l.includes("audio.loudnessLufs"))).toEqual([expect.stringContaining('- Avoid: The customer rejected: TEST the sound\'s loudness (audio.loudnessLufs {"min":-13,"max":-9})')]);
    // No other leaf gains a word.
    const pace = await linesFor([pref(WS_A, { ...stated, category: "pacing", name: "TEST pace", value: { pacing: { cutsPerMin: { min: 20, max: 30 } } } })]);
    expect(pace.find((l) => l.includes("pacing.cutsPerMin"))).toContain("pacing.cutsPerMin 20-30 [");
  });

  it("says the same where two sources speak to one measured leaf and the block names the one that won", async () => {
    const mine = pref(WS_A, { ...stated, category: "color", name: "TEST cool picture", value: { color: { pictureWarmth: { min: -9, max: -3 } } } });
    const noticed = pref(WS_A, { kind: "observed", confidence: "medium", source: "TEST noticed", isSynthetic: true, category: "color", name: "TEST warm picture", value: { color: { pictureWarmth: { min: 4, max: 10 } } } });
    const lines = await linesFor([mine, noticed]);
    const decided = lines.filter((l) => l.startsWith("- color.pictureWarmth: "));
    expect(decided).toHaveLength(1);
    expect(decided[0]).toContain(`- color.pictureWarmth: -9 to -3 (measured result, below 0 blue, above 0 red; ${UNCHECKED}), by confirmed preference`);
  });

  it("fits the line at the widest range each scale can hold, so the part that says it is unchecked is never cut off", async () => {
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
      expect(line, path).toContain(`; ${UNCHECKED})`);
      expect(line, path).not.toContain("…");
      expect(MEASURED_LEAVES[path].gloss.endsWith(UNCHECKED), path).toBe(true);
    }
  });
});
