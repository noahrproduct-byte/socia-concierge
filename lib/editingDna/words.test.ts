import { describe, expect, it } from "vitest";
import { MEASURES } from "./patterns";
import { SAMPLE_REASONS, STEP_STATES } from "./types";
import { schemaSupport, supportFor, supportOfPath } from "./support";
import { CONFIDENCE_WORDS, NOT_USED_YET, PROGRESS_NOT_READ, REASON_WORDS, SETS_WHERE_EXACT, SIGNED_OUT, STEP_STATE_WORDS, TRY_AGAIN, callError, count, dayWords, patternName, progressNotRead, styleWords, supportWords } from "./words";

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
      ["Text", "Font", "TEST Serif (not one of the editor's fonts)"],
    ]);
    // One-sided ranges, empty lists and odd input.
    expect(styleWords({ pacing: { avgShotSec: { min: 2 } } } as never)[0].words).toBe("at least 2 seconds");
    expect(styleWords({ pacing: { avgShotSec: { max: 4.456 } } } as never)[0].words).toBe("at most 4.46 seconds");
    expect(styleWords({ transitions: { preferred: [] } })[0].words).toBe("none");
    for (const odd of [null, undefined, {}, "x" as never, { pacing: null } as never]) expect(styleWords(odd)).toEqual([]);
  });

  it("a font the editor only has something near to is never said as if it were the editor's font, and never as used", () => {
    const font = (f: Record<string, unknown>) => styleWords({ typography: { font: f } } as never)[0].words;
    expect(font({ family: "Canela", category: "serif", match: "approximation", supportedFontId: "playfair" })).toBe("Playfair Display, the nearest of the editor's fonts to Canela (not set automatically)");
    expect(font({ category: "serif", match: "approximation", supportedFontId: "playfair" })).toBe("Playfair Display, the nearest of the editor's fonts (not set automatically)");
    expect(font({ family: "Canela", category: "serif", match: "exact" })).toBe("Canela");
    for (const f of [{ family: "Canela", match: "approximation", supportedFontId: "playfair" }, { family: "Canela", match: "approximation" }]) expect(font(f)).not.toMatch(/is used|closest/);
  });

  it("each kind of stored value has its words: units, yes and no, nothing set, the names split, an unknown section", () => {
    const words = (spec: unknown) => styleWords(spec as never).map((l) => l.words);
    // A unit goes with the field it belongs to, on a range and on a single number, and with no other field.
    expect(words({ pacing: { openingShotSec: { min: 1, max: 3 }, durationSec: 20, avgShotSec: 2.5, cutsPerMin: 24, shotLengthCv: 0.456 } })).toEqual(["1 to 3 seconds", "20 seconds", "2.5 seconds", "24 cuts a minute", "0.46"]);
    // Booleans, nothing, and a value left undefined (which has no line at all).
    expect(styleWords({ audio: { duckUnderVoice: true, keepOriginal: false, music: null, level: undefined } } as never).map((l) => [l.label, l.words])).toEqual([["Duck under voice", "yes"], ["Keep original", "no"], ["Music", "not set"]]);
    // A stored code is split into words, underscores and capitals both.
    expect(words({ pacing: { rhythm: "slow_then_fast" }, hook: { style: "coldOpen" } })).toEqual(["slow then fast", "cold open"]);
    // A section with no word of its own is its name in sentence case.
    expect(styleWords({ soundDesign: { rhythm: "fast" } } as never).map((l) => l.section)).toEqual(["Sound design"]);
    // The values with a name in the editor.
    expect(words({ typography: { shadow: true } })).toEqual(["a soft shadow"]);
    expect(words({ typography: { background: { kind: "box", color: "#000000" } }, captions: { background: { kind: "box" } } })).toEqual(["a box in #000000", "a box"]);
    expect(words({ captions: { highlight: { mode: "none" } } })).toEqual(["no key words highlighted"]);
    expect(words({ captions: { highlight: { mode: "selective" } } })).toEqual(["key words highlighted"]);
    // "Every word" is said as what it is; it is not key words, and the editor does not set it.
    expect(words({ captions: { highlight: { mode: "every_word" } } })).toEqual(["every word marked as it is spoken"]);
    // A caption position that says more than where it sits keeps everything it says.
    expect(words({ captions: { placement: { slot: "top" } } })).toEqual(["top"]);
    expect(words({ captions: { placement: { slot: "top", avoidFace: true } } })).toEqual(["slot top, avoid face yes"]);
  });

  const HOLDERS = ["stated", "this_project_only", "rejected", "observed", "inferred", "pattern"] as const;
  const SETS = /sets this on each new cut/;

  it("what SOCIA does with a part of the style, said to the customer: said to be set only where a rule sets it from what the customer stated, and always with its condition", () => {
    const all = schemaSupport();
    expect(all.length).toBeGreaterThan(70);
    for (const own of all) for (const holder of HOLDERS) {
      const mark = supportFor(own.path, holder);
      const says = supportWords(mark, holder);
      const mayBeSet = mark.level === "set_by_rule" && (mark.rule?.kind === "whole" || mark.rule?.kind === "part") && (holder === "stated" || holder === "this_project_only");
      expect([own.path, holder, SETS.test(says)]).toEqual([own.path, holder, mayBeSet]);
      // Never the bare claim: every "sets" names the part or the condition.
      if (SETS.test(says)) expect(says, own.path).toMatch(/where it has a setting that matches the value exactly|only where it is /);
      // No words from inside SOCIA. ("Cut" is the editor's own word for a video it makes: "for the next cut".)
      expect(says, `${own.path} ${holder}`).not.toMatch(/capability|rule|model|\(emphasis\)/i);
      expect(says.includes(String.fromCharCode(0x2014))).toBe(false);
    }
    const at = (path: string, holder: (typeof HOLDERS)[number], opts?: { notUsedYet?: boolean }) => supportWords(supportFor(path, holder), holder, opts);
    expect(at("typography.font", "stated")).toBe(SETS_WHERE_EXACT);
    expect(SETS_WHERE_EXACT).toBe("SOCIA's editor sets this on each new cut it makes for this brand, where it has a setting that matches the value exactly. A value it has no exact setting for is kept as guidance and not set.");
    expect(at("typography.font", "this_project_only")).toBe(`${SETS_WHERE_EXACT} This is for one project, so it applies to that project's videos only.`);
    // A text outline is read only with the text background: nothing is set from it alone.
    expect(at("typography.outline", "stated")).toBe("Used only together with the text background. It sets nothing by itself.");
    // The key word highlight is set in part: chosen key words. "Every word" is in the rest.
    expect(at("captions.highlight", "stated")).toBe("SOCIA's editor sets this on each new cut it makes for this brand only where it is chosen key words in the highlight colour. Anything else here is kept as guidance and not set.");
    expect(at("pacing.opening", "pattern")).toBe("If you make this your style: it is kept as guidance for SOCIA's editing. No editor setting is made from it yet.");
    expect(at("storytelling.structure", "stated")).toBe("It is kept as guidance for SOCIA's editing. No editor setting is made from it yet.");
    expect(at("typography.headline", "stated")).toBe("SOCIA's editor cannot do this yet. It is kept and not applied.");
    expect(at("typography.headline", "pattern")).toBe("If you make this your style: SOCIA's editor cannot do this yet. It is kept and not applied.");
    expect(at("typography.font", "rejected")).toBe("SOCIA is told to avoid this when it makes a new cut this applies to. Nothing is set from it.");
    expect(at("pacing.opening", "observed")).toBe("This is SOCIA's own note. No editor setting is made from it.");
    // A mark with no note of how its rule works is read as the whole path, with the condition still said.
    expect(supportWords({ path: "x.y", level: "set_by_rule" }, "stated")).toBe(SETS_WHERE_EXACT);
    expect(supportWords({ path: "x.y", level: "set_by_rule", rule: { kind: "part", part: "the first half" } }, "stated")).toContain("sets this on each new cut it makes for this brand only where it is the first half. Anything else here");
    expect(supportWords({ path: "x.y", level: "set_by_rule", rule: { kind: "with", path: "x.someOtherField" } }, "stated")).toBe("Used only together with the some other field. It sets nothing by itself.");
  });

  it("a pattern's sentence answers what would happen if it became the customer's style, which holds because no pattern sits on a path a rule sets", () => {
    // The screen gives a pattern its mark as a pattern (./profileView.ts), which is never "set". That is the right
    // answer only while no measured pattern is on a path a rule sets: there, making it yours would set it. If this
    // fails, the screen must be given the path's own mark for the "if you make this your style" sentence.
    for (const m of MEASURES) expect(supportOfPath(m.path).level, m.path).not.toBe("set_by_rule");
  });

  it("a preference made on the page before the profile is confirmed says it is not used yet, and then what will hold", () => {
    for (const own of schemaSupport()) for (const holder of ["stated", "rejected"] as const) {
      const mark = supportFor(own.path, holder);
      const now = supportWords(mark, holder);
      const later = supportWords(mark, holder, { notUsedYet: true });
      // After the lead's colon the sentence goes on in lower case, unless it starts with SOCIA's name.
      expect(later).toBe(`${NOT_USED_YET} ${now.startsWith("SOCIA") ? now : now.charAt(0).toLowerCase() + now.slice(1)}`);
      expect(later.startsWith("Not used yet")).toBe(true);
      expect(later).not.toMatch(/: (It|Used|This) /);
      expect(supportWords(mark, holder, { notUsedYet: false })).toBe(now);
    }
    expect(supportWords(supportFor("typography.font", "stated"), "stated", { notUsedYet: true })).toBe(`Not used yet: nothing made on this page is used until you confirm your editing style. Once you have: ${SETS_WHERE_EXACT}`);
    expect(supportWords(supportFor("pacing.durationSec", "stated"), "stated", { notUsedYet: true })).toBe("Not used yet: nothing made on this page is used until you confirm your editing style. Once you have: it is kept as guidance for SOCIA's editing. No editor setting is made from it yet.");
  });

  it("what the screen says when a route refuses or fails: the route's own sentence, never a bare code or an empty line", () => {
    expect(callError(401, "Not signed in.")).toBe("You are signed out, so nothing was changed. Sign in again, then try once more.");
    expect(callError(404, "Not found.")).toBe("My editing style is not available for this brand right now. Nothing was changed.");
    // A route's own sentence for something it could not find is kept; so is any other sentence of its own.
    expect(callError(404, "That video is not one of this brand's.")).toBe("That video is not one of this brand's.");
    expect(callError(400, "A kind of video needs a name you can see, of 1 to 80 characters.")).toBe("A kind of video needs a name you can see, of 1 to 80 characters.");
    expect(callError(500, "Not found.")).toBe("Not found.");
    for (const nothing of [undefined, null, "", "  ", 7, {}]) expect(callError(502, nothing)).toBe(TRY_AGAIN);
    for (const said of [TRY_AGAIN, PROGRESS_NOT_READ, callError(401, ""), callError(404, "Not found.")]) {
      expect(said.includes(String.fromCharCode(0x2014))).toBe(false);
      expect(said).toMatch(/^[A-Z].*\.$/);
    }
    // One failed read of a study's progress: the reason where there is one, and always that what is shown may be old.
    expect(progressNotRead(TRY_AGAIN)).toBe(PROGRESS_NOT_READ);
    expect(progressNotRead("SOCIA couldn't load this just now. Try again in a minute.")).toBe(`SOCIA couldn't load this just now. Try again in a minute. ${PROGRESS_NOT_READ}`);
    expect(progressNotRead(callError(401, "Not signed in."))).toBe("You are signed out, so the study's progress is no longer read here and what is shown may be out of date. Sign in again to see it.");
    for (const e of [TRY_AGAIN, SIGNED_OUT, "Anything else."]) expect(progressNotRead(e)).toContain("may be out of date");
    // Neither claims a change was made or kept.
    expect(TRY_AGAIN).toContain("Nothing was changed");
    expect(PROGRESS_NOT_READ).toContain("may be out of date");
  });

  it("dates and counts", () => {
    expect(dayWords("2026-12-02T15:10:00.000Z", "UTC")).toBe("2 Dec 2026");
    expect(dayWords("2026-12-02T03:10:00.000Z", "America/Chicago")).toBe("1 Dec 2026");
    expect([dayWords(null), dayWords("not a date")]).toEqual(["", ""]);
    expect([count(1, "video"), count(3, "video"), count(0, "video"), count(2, "reply", "replies")]).toEqual(["1 video", "3 videos", "0 videos", "2 replies"]);
  });
});
