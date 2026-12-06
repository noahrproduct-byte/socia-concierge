import { describe, expect, it } from "vitest";
import { MEASURES } from "./patterns";
import { SAMPLE_REASONS, STEP_STATES } from "./types";
import { schemaSupport, supportFor, supportOfPath } from "./support";
import { EDITOR_ACTS, EFFECT, rangeEffect } from "./ownRange";
import { CONFIDENCE_WORDS, NOT_USED_YET, PROGRESS_NOT_READ, NOT_KNOWN, REASON_WORDS, SETS_AS_FAR, SIGNED_OUT, STEP_STATE_WORDS, TRY_AGAIN, besideWords, callError, count, dayWords, differsWords, patternName, progressNotRead, scopeWords, styleWords, supportWords } from "./words";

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
    // The five about the picture and the sound have short names of their own, not the long sentence that says what is measured.
    const byPath = Object.fromEntries(MEASURES.map((m) => [m.path, patternName(m)]));
    expect([byPath["color.pictureBrightness"], byPath["color.pictureContrast"], byPath["color.pictureSaturation"], byPath["color.pictureWarmth"], byPath["audio.loudnessLufs"]]).toEqual(["Brightness of the picture", "Contrast of the picture", "Strength of colour", "Colour balance", "Loudness"]);
    for (const n of names) expect(n.length, n).toBeLessThanOrEqual(34);
    // A confirmed one is shown with its scale after the numbers.
    expect(styleWords({ color: { pictureBrightness: { min: 44, max: 64 }, pictureWarmth: { min: -9, max: -3 } }, audio: { loudnessLufs: { min: -16, max: -12 } } }).map((l) => [l.section, l.label, l.words])).toEqual([
      ["Colour", "Brightness of the picture", "44 to 64 (0 is black, 100 is white)"],
      ["Colour", "Colour balance", "-9 to -3 (below 0 is cooler, above 0 is warmer)"],
      ["Sound", "Loudness", "-16 to -12 LUFS (nearer 0 is louder)"],
    ]);
    // The strength of colour says what a real colour measures, not a top that none reaches.
    expect(styleWords({ color: { pictureSaturation: { min: 15, max: 25 } } })[0].words).toBe("15 to 25 (0 is grey, a pure red is about 72)");
    expect(patternName({ path: "pacing.somethingNew", what: "the something new" })).toBe("The something new");
  });

  it("what a kind of video differs in is said by the findings' names, never by where a value is kept", () => {
    expect(differsWords(["pacing.cutsPerMin", "color.pictureBrightness", "audio.loudnessLufs"])).toBe("cuts a minute, brightness of the picture, loudness");
    for (const m of MEASURES) expect(differsWords([m.path]), m.path).not.toMatch(/\.|[A-Z]/);
    expect(differsWords(["pacing.somethingNew"])).toBe("something new");
  });

  it("a finding about the picture says when the brand also holds a preference in other words, and that SOCIA does not compare them", () => {
    expect(besideWords([])).toBe("");
    expect(besideWords(["TEST bright, punchy colour"])).toBe('This brand also has a preference that says this in other words: "TEST bright, punchy colour". SOCIA cannot compare a measured range with it, so it does not check whether they agree. If you say this is your style, both are kept as they are.');
    // Once the person has said it is their style, nothing is said about what saying so would do.
    expect(besideWords(["TEST bright, punchy colour"], true)).toBe('This brand also has a preference that says this in other words: "TEST bright, punchy colour". SOCIA cannot compare a measured range with it, so it does not check whether they agree. Both are kept as they are.');
    expect(besideWords(["TEST a", "TEST b"], true)).toMatch(/whether they agree\. All are kept as they are\.$/);
    // Under a finding the person cannot say yes to, nothing is said about what saying yes would do (the two lines contradicted each other).
    expect(besideWords(["TEST bright, punchy colour"], false, "answer", true)).toBe("");
    expect(besideWords(["TEST bright, punchy colour"], true, "answer", true)).toMatch(/Both are kept as they are\.$/);
    // Before a range is added by hand, and on its row afterwards.
    expect(besideWords(["TEST bright, punchy colour"], false, "add")).toBe('This brand also has a preference that says this in other words: "TEST bright, punchy colour". SOCIA cannot compare a range of numbers with it, so it does not check whether they agree. If you add this, both are kept as they are.');
    expect(besideWords(["TEST a", "TEST b"], false, "add")).toMatch(/If you add this, all are kept as they are\.$/);
    expect(besideWords(["TEST bright, punchy colour"], false, "kept")).toMatch(/whether they agree\. Both are kept as they are\.$/);
    // Only a finding's range is called measured: one typed into the form, or held on a row, was not measured from anybody's videos.
    for (const how of ["add", "kept"] as const) { expect(besideWords(["TEST a"], false, how)).toMatch(/cannot compare a range of numbers with it/); expect(besideWords(["TEST a"], false, how)).not.toMatch(/measured/); }
    expect(besideWords(["TEST a"], false, "answer")).toMatch(/cannot compare a measured range with it/);
    expect(besideWords([], false, "add")).toBe("");
    expect(besideWords(["TEST a", "TEST b", "TEST c"])).toBe('This brand also has preferences that say this in other words: "TEST a", "TEST b" and "TEST c". SOCIA cannot compare a measured range with them, so it does not check whether they agree. If you say this is your style, all are kept as they are.');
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

  it("inside a third's pace, a number counted in seconds keeps its name: only cuts a minute says what it counts by itself", () => {
    const said = (v: object) => styleWords(v as never).map((l) => `${l.label}: ${l.words}`);
    // "Pace of the middle third: 2 to 3 seconds" would read as the third's own length.
    expect(said({ pacing: { middle: { avgShotSec: { min: 2, max: 3 } } } })).toEqual(["Pace of the middle third: average shot length 2 to 3 seconds"]);
    expect(said({ pacing: { opening: { rhythm: "fast", avgShotSec: { min: 0.8, max: 1.2 }, cutsPerMin: { min: 30, max: 40 } } } })).toEqual(["Pace of the opening third: rhythm fast, average shot length 0.8 to 1.2 seconds, 30 to 40 cuts a minute"]);
    expect(said({ pacing: { ending: { cutsPerMin: { min: 10, max: 20 } } } })).toEqual(["Pace of the last third: 10 to 20 cuts a minute"]);
    // No field's raw name is shown, and no number is left without what it counts.
    for (const line of said({ pacing: { opening: { rhythm: "fast", avgShotSec: { min: 0.8, max: 1.2 }, cutsPerMin: { min: 30, max: 40 } } } })) expect(line).not.toMatch(/avg shot sec|cuts per min|, \d[\d.]* to \d[\d.]* seconds/);
  });

  it("a field with no plain word is shown by its own name, never dropped, and a part of the video says its own fields", () => {
    const lines = styleWords({ pacing: { opening: { cutsPerMin: { min: 30, max: 40 }, rhythm: "fast" } }, animation: { avoidEffects: ["glitch", "shake"] }, typography: { font: { family: "TEST Serif", category: "serif", match: "approximation" } } });
    expect(lines.map((l) => [l.section, l.label, l.words])).toEqual([
      ["Pace", "Pace of the opening third", "30 to 40 cuts a minute, rhythm fast"],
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
    // Only an exact match is the editor's font plainly; any other match with one of the editor's fonts named says it is not set.
    expect(font({ category: "serif", match: "exact", supportedFontId: "playfair" })).toBe("Playfair Display");
    expect(font({ category: "serif", match: "unknown", supportedFontId: "playfair" })).toBe("Playfair Display (not set automatically)");
    expect(font({ category: "serif", supportedFontId: "playfair" })).toBe("Playfair Display (not set automatically)");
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
  const SETS = /has a setting for this/;

  it("what SOCIA does with a part of the style, said to the customer: a setting is spoken of only where a rule stands behind the path and the customer stated the value, and never as more than the rules do", () => {
    const all = schemaSupport();
    expect(all.length).toBeGreaterThan(70);
    for (const own of all) for (const holder of HOLDERS) {
      const mark = supportFor(own.path, holder);
      const says = supportWords(mark, holder);
      const mayBeSet = mark.level === "set_by_rule" && (mark.rule?.kind === "whole" || mark.rule?.kind === "part") && (holder === "stated" || holder === "this_project_only");
      expect([own.path, holder, SETS.test(says)]).toEqual([own.path, holder, mayBeSet]);
      // Nothing a rule does for some values or some cuts and not others is promised. The rules set an exact font
      // and not a near one, a caption box whatever its colour, a caption position's slot and not its exact place,
      // "no key words" only on a cut the person typed nothing for, and a preference for some kinds of video only
      // on a request that names one: so no "exactly", no "each new cut", no "for this brand", no "only where".
      expect(says, `${own.path} ${holder}`).not.toMatch(/exact|each new cut|every new cut|for this brand|only where|always|sets this on/i);
      // No words from inside SOCIA. ("Cut" is the editor's own word for a video it makes: "for the next cut".)
      expect(says, `${own.path} ${holder}`).not.toMatch(/capability|rule|model|\(emphasis\)/i);
      expect(says.includes(String.fromCharCode(0x2014))).toBe(false);
    }
    const at = (path: string, holder: (typeof HOLDERS)[number], opts?: { notUsedYet?: boolean }) => supportWords(supportFor(path, holder), holder, opts);
    expect(SETS_AS_FAR).toBe("SOCIA's editor has a setting for this. When SOCIA makes a new cut this applies to, it sets that setting from this as far as the editor's own choices allow: all of it, part of it or none of it, depending on the value and on the cut. What is not set is kept as guidance.");
    // Every path a rule sets says the same: what differs between them is in the value and the cut, which a
    // sentence about the path cannot know.
    for (const path of ["typography.font", "typography.background", "typography.shadow", "captions.style", "captions.placement", "captions.background", "captions.highlight"]) expect(at(path, "stated"), path).toBe(SETS_AS_FAR);
    // One project's instruction is said to be that project's, with no "for this brand" beside it.
    expect(at("typography.font", "this_project_only")).toBe(`${SETS_AS_FAR} This is for one project, so it applies to that project's videos only.`);
    // A text outline is read only with the text background: nothing is set from it alone.
    expect(at("typography.outline", "stated")).toBe("Used only together with the text background. It sets nothing by itself.");
    expect(at("pacing.opening", "pattern")).toBe("If you make this your style: it is kept as guidance for SOCIA's editing. No editor setting is made from it.");
    expect(at("storytelling.structure", "stated")).toBe("It is kept as guidance for SOCIA's editing. No editor setting is made from it.");
    expect(at("typography.headline", "stated")).toBe("SOCIA's editor cannot do this yet. It is kept and not applied.");
    expect(at("typography.headline", "pattern")).toBe("If you make this your style: SOCIA's editor cannot do this yet. It is kept and not applied.");
    expect(at("typography.font", "rejected")).toBe("SOCIA is told to avoid this when it makes a new cut this applies to. Nothing is set from it.");
    expect(at("pacing.opening", "observed")).toBe("This is SOCIA's own note. No editor setting is made from it.");
    // A mark with no note of how its rule works, or one set in part, says the same as the whole path.
    expect(supportWords({ path: "x.y", level: "set_by_rule" }, "stated")).toBe(SETS_AS_FAR);
    expect(supportWords({ path: "x.y", level: "set_by_rule", rule: { kind: "part", part: "the first half" } }, "stated")).toBe(SETS_AS_FAR);
    expect(supportWords({ path: "x.y", level: "set_by_rule", rule: { kind: "with", path: "x.someOtherField" } }, "stated")).toBe("Used only together with the some other field. It sets nothing by itself.");
  });

  it("a preference that is not for every video of the brand says its limit, and one that is says nothing", () => {
    expect(scopeWords({ formats: [], platforms: [] })).toBe("");
    expect(scopeWords({})).toBe("");
    expect(scopeWords({ formats: null, platforms: undefined })).toBe("");
    // No "yet": the sentence says what is so today and promises nothing.
    expect(scopeWords({ formats: ["educational"], platforms: ["tiktok"] })).not.toMatch(/\byet\b/);
    expect(scopeWords({ formats: ["educational"], platforms: [] })).toBe("Only for these kinds of video: educational. SOCIA's cuts do not name a kind of video or a platform, so no cut reads this today.");
    expect(scopeWords({ formats: [], platforms: ["instagram", "tiktok"] })).toBe("Only on: Instagram, TikTok. SOCIA's cuts do not name a kind of video or a platform, so no cut reads this today.");
    expect(scopeWords({ formats: ["talking_head", "behind_the_scenes"], platforms: ["tiktok"] })).toBe("Only for these kinds of video: talking head, behind the scenes. Only on: TikTok. SOCIA's cuts do not name a kind of video or a platform, so no cut reads this today.");
    // A rejection is the exception: with no kind or platform named, the editing model is told to avoid it anyway
    // (lib/editingKnowledge/retrieve.ts), so "no cut reads this" would be false of it.
    expect(scopeWords({ formats: [], platforms: ["tiktok"], standing: "rejected" })).toBe("Only on: TikTok. SOCIA's cuts do not name a kind of video or a platform, so the editing model is told to avoid this on a new cut in case the video is one of them.");
    for (const standing of ["stated", "observed", "inferred", "this_project_only"]) expect(scopeWords({ formats: ["educational"], standing })).toMatch(/so no cut reads this today\.$/);
  });

  it("a pattern's sentence answers what would happen if it became the customer's style, which holds because no pattern but the video's length sits on a path a rule sets, and the length's row says its own", () => {
    // The screen gives a pattern its mark as a pattern (./profileView.ts), which is never "set", when it has no
    // sentence of its own (components/editingStyle/EditingStyle.tsx: `p.effect || supportWords(p.support, "pattern")`).
    // That is the right answer only while no measured pattern without its own sentence is on a path a rule sets:
    // there, making it yours would set it. If this fails, the screen must be given the path's own mark for the "if
    // you make this your style" sentence.
    for (const m of MEASURES.filter((x) => x.path !== "pacing.durationSec")) expect(supportOfPath(m.path).level, m.path).not.toBe("set_by_rule");
    // The one exception, by name: a confirmed length is held on a cut (lib/editingKnowledge/lengthAim.ts). Its row
    // always has its own sentence, which says what the editor does with a confirmed range, so the pattern's mark is
    // never what is shown for it.
    expect(supportOfPath("pacing.durationSec").level).toBe("set_by_rule");
    expect(MEASURES.filter((m) => supportOfPath(m.path).level === "set_by_rule").map((m) => m.path)).toEqual(["pacing.durationSec"]);
    for (const at of ["finding", "answered", "blocked"] as const) expect(rangeEffect("pacing.durationSec", at), at).toBe(`${EFFECT.length(at)} ${EDITOR_ACTS.length}`);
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
    expect(supportWords(supportFor("typography.font", "stated"), "stated", { notUsedYet: true })).toBe(`Not used yet: nothing made on this page is used until you confirm your editing style. Once you have: ${SETS_AS_FAR}`);
    // The video's length is held on a cut by rule (lib/editingKnowledge/lengthAim.ts), so it is said as a path a rule sets.
    expect(supportWords(supportFor("pacing.durationSec", "stated"), "stated", { notUsedYet: true })).toBe("Not used yet: nothing made on this page is used until you confirm your editing style. Once you have: SOCIA's editor has a setting for this. When SOCIA makes a new cut this applies to, it sets that setting from this as far as the editor's own choices allow: all of it, part of it or none of it, depending on the value and on the cut. What is not set is kept as guidance.");
    // Every other measure of pace is still guidance.
    expect(supportWords(supportFor("pacing.avgShotSec", "stated"), "stated", { notUsedYet: true })).toBe("Not used yet: nothing made on this page is used until you confirm your editing style. Once you have: it is kept as guidance for SOCIA's editing. No editor setting is made from it.");
  });

  it("what the screen says when a route refuses or fails: the route's own sentence, and never that nothing was changed where that is not known", () => {
    const WRITE = true, READ = false;
    expect(callError(401, "Not signed in.", WRITE)).toBe(SIGNED_OUT);
    expect(SIGNED_OUT).toBe("You are signed out, so nothing was changed. Sign in again, then try once more.");
    expect(callError(401, "Not signed in.", READ)).toBe("You are signed out. Sign in again, then try once more.");
    expect(callError(404, "Not found.", WRITE)).toBe("My editing style is not available for this brand right now. Nothing was changed.");
    expect(callError(404, " Not found. ", READ)).toBe("My editing style is not available for this brand right now.");
    // A route's own sentence for something it could not find is kept; so is any other sentence of its own.
    expect(callError(404, "That video is not one of this brand's.", WRITE)).toBe("That video is not one of this brand's.");
    expect(callError(400, "A kind of video needs a name you can see, of 1 to 80 characters.", WRITE)).toBe("A kind of video needs a name you can see, of 1 to 80 characters.");
    expect(callError(500, "Not found.", WRITE)).toBe("Not found.");
    expect(callError(502, "SOCIA couldn't load this just now. Try again in a minute.", READ)).toBe("SOCIA couldn't load this just now. Try again in a minute.");
    for (const nothing of [undefined, null, "", "  ", 7, {}]) {
      // A change with no answer that can be read (no answer at all, a server failure, a 2xx that cannot be read):
      // whether it was made is not known, and the screen says exactly that.
      for (const status of [0, 200, 500, 502, 504]) expect(callError(status, nothing, WRITE), String(status)).toBe(NOT_KNOWN);
      // A refusal with no sentence means nothing was changed.
      for (const status of [400, 403, 413, 429]) expect(callError(status, nothing, WRITE), String(status)).toBe("That was refused, so nothing was changed. Try again in a minute.");
      // A read says nothing about a change, whatever went wrong.
      for (const status of [0, 200, 400, 500]) expect(callError(status, nothing, READ), String(status)).toBe(TRY_AGAIN);
    }
    expect(NOT_KNOWN).toBe("SOCIA didn't get an answer it could read, so it is not known whether this was saved. Load the page again to see what is stored.");
    expect(TRY_AGAIN).toBe("SOCIA couldn't reach the server just now. Try again in a minute.");
    for (const said of [TRY_AGAIN, NOT_KNOWN, PROGRESS_NOT_READ, callError(401, "", WRITE), callError(401, "", READ), callError(404, "Not found.", WRITE), callError(403, "", WRITE)]) {
      expect(said.includes(String.fromCharCode(0x2014))).toBe(false);
      expect(said).toMatch(/^[A-Z].*\.$/);
    }
    for (const said of [TRY_AGAIN, NOT_KNOWN, callError(401, "", READ), callError(404, "Not found.", READ)]) expect(said).not.toMatch(/nothing was changed/i);
    // One failed read of a study's progress: the reason where there is one, and always that what is shown may be old.
    expect(progressNotRead(TRY_AGAIN)).toBe(PROGRESS_NOT_READ);
    expect(progressNotRead("SOCIA couldn't load this just now. Try again in a minute.")).toBe(`SOCIA couldn't load this just now. Try again in a minute. ${PROGRESS_NOT_READ}`);
    // Signed out: it does not say it stopped asking (it has not), nor anything about a change.
    for (const e of [callError(401, "Not signed in.", READ), SIGNED_OUT]) expect(progressNotRead(e)).toBe("You are signed out, so the study's progress cannot be read and what is shown here may be out of date. Sign in again to see it.");
    for (const e of [TRY_AGAIN, SIGNED_OUT, callError(404, "Not found.", READ), "Anything else."]) {
      expect(progressNotRead(e)).toContain("may be out of date");
      expect(progressNotRead(e)).not.toMatch(/nothing was changed|no longer read/i);
    }
  });

  it("dates and counts", () => {
    expect(dayWords("2026-12-02T15:10:00.000Z", "UTC")).toBe("2 Dec 2026");
    // Zones at the two ends of the clock, so a date said in the machine's own zone is caught wherever it runs:
    // each of these is 2 Dec in UTC and in every zone between.
    expect(dayWords("2026-12-02T11:30:00.000Z", "Pacific/Kiritimati")).toBe("3 Dec 2026");
    expect(dayWords("2026-12-02T10:30:00.000Z", "Pacific/Pago_Pago")).toBe("1 Dec 2026");
    expect(dayWords("2026-12-02T03:10:00.000Z", "America/Chicago")).toBe("1 Dec 2026");
    expect([dayWords(null), dayWords("not a date")]).toEqual(["", ""]);
    expect([count(1, "video"), count(3, "video"), count(0, "video"), count(2, "reply", "replies")]).toEqual(["1 video", "3 videos", "0 videos", "2 replies"]);
  });
});
