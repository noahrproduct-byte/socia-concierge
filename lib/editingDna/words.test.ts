import { describe, expect, it } from "vitest";
import { MEASURES } from "./patterns";
import { SAMPLE_REASONS, STEP_STATES } from "./types";
import { SUPPORT_LEVELS } from "./support";
import { CONFIDENCE_WORDS, NOT_USED_YET, REASON_WORDS, STEP_STATE_WORDS, count, dayWords, patternName, styleWords, supportWords } from "./words";

describe("words for what the profile holds as codes", () => {
  it("every code has words: each reason the sample has, each state a step has, each confidence", () => {
    expect(Object.keys(REASON_WORDS).sort()).toEqual([...SAMPLE_REASONS].sort());
    expect(Object.keys(STEP_STATE_WORDS).sort()).toEqual([...STEP_STATES].sort());
    expect(Object.keys(CONFIDENCE_WORDS).sort()).toEqual(["high", "low", "medium"]);
    for (const w of [...Object.values(REASON_WORDS), ...Object.values(STEP_STATE_WORDS), ...Object.values(CONFIDENCE_WORDS)]) {
      expect(/^[A-Z]/.test(w) && !w.includes(String.fromCharCode(0x2014)), w).toBe(true);
      expect(w.slice(1), w).toBe(w.slice(1).toLowerCase()); // sentence case
    }
  });

  it("every pattern SOCIA measures has a short name of its own, and an unknown one falls back to what it measures", () => {
    const names = MEASURES.map((m) => patternName(m));
    expect(new Set(names).size).toBe(MEASURES.length);
    expect(names).toContain("Video length");
    expect(patternName({ path: "pacing.somethingNew", what: "the something new" })).toBe("The something new");
  });

  it("a stored value is said as it is stored: ranges with their unit, the editor's own names, one line for each thing", () => {
    expect(styleWords({ pacing: { durationSec: { min: 15, max: 25 }, cutsPerMin: { min: 20, max: 20 }, rhythm: "fast" } })).toEqual([
      { path: "pacing.durationSec", section: "Pace", label: "Video length", words: "15 to 25 seconds" },
      { path: "pacing.cutsPerMin", section: "Pace", label: "Cuts a minute", words: "20 cuts a minute" },
      { path: "pacing.rhythm", section: "Pace", label: "Rhythm", words: "fast" },
    ]);
    expect(styleWords({ typography: { font: { category: "serif", weight: 700, match: "exact", supportedFontId: "playfair" }, background: { kind: "none" }, shadow: false } }).map((l) => [l.label, l.words])).toEqual([
      ["Font", "Playfair Display"], ["Text background", "none"], ["Text shadow", "no shadow"],
    ]);
    expect(styleWords({ captions: { style: "subtitle", placement: { slot: "top" }, highlight: { mode: "selective", color: "#ff3366" }, background: { kind: "box" } } }).map((l) => [l.label, l.words])).toEqual([
      ["Caption style", "Subtitle"], ["Caption position", "top"], ["Key word highlight", "key words in #ff3366"], ["Caption background", "a box"],
    ]);
  });

  it("a field with no plain word is shown by its own name, never dropped, and a part of the video says its own fields", () => {
    const lines = styleWords({ pacing: { opening: { cutsPerMin: { min: 30, max: 40 }, rhythm: "fast" } }, animation: { avoidEffects: ["glitch", "shake"] }, typography: { font: { family: "TEST Serif", category: "serif", match: "approximation" } } });
    expect(lines.map((l) => [l.section, l.label, l.words])).toEqual([
      ["Pace", "Pace of the opening third", "cuts per min 30 to 40 cuts a minute, rhythm fast"],
      ["Motion", "Avoid effects", "glitch, shake"],
      ["Text", "Font", "TEST Serif (the closest the editor has is used)"],
    ]);
    // One-sided ranges, empty lists and odd input.
    expect(styleWords({ pacing: { avgShotSec: { min: 2 } } } as never)[0].words).toBe("at least 2 seconds");
    expect(styleWords({ pacing: { avgShotSec: { max: 4.456 } } } as never)[0].words).toBe("at most 4.46 seconds");
    expect(styleWords({ transitions: { preferred: [] } })[0].words).toBe("none");
    for (const odd of [null, undefined, {}, "x" as never, { pacing: null } as never]) expect(styleWords(odd)).toEqual([]);
  });

  it("what SOCIA does with a part of the style, said to the customer: only what the customer stated is ever said to be set", () => {
    const HOLDERS = ["stated", "this_project_only", "rejected", "observed", "inferred", "pattern"] as const;
    for (const level of SUPPORT_LEVELS) for (const holder of HOLDERS) {
      const says = supportWords(level, holder);
      const saysSet = /sets this on each new cut/.test(says);
      expect([level, holder, saysSet]).toEqual([level, holder, level === "set_by_rule" && (holder === "stated" || holder === "this_project_only" || holder === "pattern")]);
      // No words from inside SOCIA. ("Cut" is the editor's own word for a video it makes: "for the next cut".)
      expect(says).not.toMatch(/capability|rule|model/i);
    }
    expect(supportWords("set_by_rule", "stated")).toBe("SOCIA's editor sets this on each new cut it makes for this brand.");
    expect(supportWords("set_by_rule", "this_project_only")).toBe("SOCIA's editor sets this on each new cut it makes for this brand. This is for one project, so it applies to that project's videos only.");
    expect(supportWords("editor_only", "pattern")).toBe("If you make this your style: it is kept as guidance for SOCIA's editing. No editor setting is made from it yet.");
    expect(supportWords("not_recorded", "stated")).toBe("It is kept as guidance for SOCIA's editing. No editor setting is made from it yet.");
    expect(supportWords("unsupported", "stated")).toBe("SOCIA's editor cannot do this yet. It is kept and not applied.");
    expect(supportWords("set_by_rule", "rejected")).toBe("SOCIA is told to avoid this when it makes a new cut this applies to. Nothing is set from it.");
    expect(supportWords("editor_only", "observed")).toBe("This is SOCIA's own note. No editor setting is made from it.");
  });

  it("a preference made on the page before the profile is confirmed says it is not used yet, and then what will hold", () => {
    for (const level of SUPPORT_LEVELS) for (const holder of ["stated", "rejected"] as const) {
      const now = supportWords(level, holder);
      const later = supportWords(level, holder, { notUsedYet: true });
      expect(later).toBe(`${NOT_USED_YET} ${now}`);
      expect(later.startsWith("Not used yet")).toBe(true);
      expect(supportWords(level, holder, { notUsedYet: false })).toBe(now);
    }
    expect(supportWords("set_by_rule", "stated", { notUsedYet: true })).toBe("Not used yet: nothing made on this page is used until you confirm your editing style. Once you have: SOCIA's editor sets this on each new cut it makes for this brand.");
  });

  it("dates and counts", () => {
    expect(dayWords("2026-12-02T15:10:00.000Z", "UTC")).toBe("2 Dec 2026");
    expect(dayWords("2026-12-02T03:10:00.000Z", "America/Chicago")).toBe("1 Dec 2026");
    expect([dayWords(null), dayWords("not a date")]).toEqual(["", ""]);
    expect([count(1, "video"), count(3, "video"), count(0, "video"), count(2, "reply", "replies")]).toEqual(["1 video", "3 videos", "0 videos", "2 replies"]);
  });
});
