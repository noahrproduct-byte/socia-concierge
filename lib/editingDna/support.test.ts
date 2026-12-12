// The marks on a profile (./support.ts) say what the one decision system really does: each mark is held against
// the resolver (conflicts.ts, through retrieveEditingContext) and the rules that set a cut (personalize.ts), on a
// real cut made from fixtures. Pure; no model call. Every preference is synthetic ("TEST").

import { describe, expect, it } from "vitest";
import { FIXTURE_CLIPS } from "@/lib/studioClips/opportunityEdl.fixtures";
import { validateEdl, type ClipForEdl } from "@/lib/studioClips/edl";
import { DEFAULT_STYLE } from "@/lib/studioClips/style";
import type { Edl } from "@/lib/studioClips/types";
import { CAPABILITIES } from "@/lib/editingKnowledge/capabilities";
import { SEEN_IN_EDITOR_TERMS, blockedPath } from "@/lib/editingKnowledge/conflicts";
import { INSIDE_SUPPORTED_PART, LENGTH_HELD_ELSEWHERE, LENGTH_ONLY, LENGTH_PATH, REJECTION_SETS_NOTHING, RULE_PATHS, RULE_PATHS_READ_WITH, RULE_SETS_ONLY, personalizeEdl } from "@/lib/editingKnowledge/personalize";
import { lengthAimOf } from "@/lib/editingKnowledge/lengthAim";
import { contextBlock } from "@/lib/editingKnowledge/contextBlock";
import { retrieveEditingContext } from "@/lib/editingKnowledge/retrieve";
import { STYLE_CAPABILITY, styleSpec, type StyleCategory, type StyleSpec } from "@/lib/editingKnowledge/style";
import { WS_A, deps, pref, stated } from "@/lib/editingKnowledge/testFixtures";
import { ONE_PROJECT_ONLY, ONE_PROJECT_READ, SUPPORT_LEVELS, schemaPaths, schemaSupport, supportCounts, supportFor, supportOf, supportOfPath, type Holder } from "./support";

const forEdl: ClipForEdl[] = FIXTURE_CLIPS.map((c) => ({
  id: c.id, position: c.position, durationSec: c.durationSec, words: c.transcript?.words ?? null, silences: null,
  medianLuma: null, warmth: null, brightness: null, contrastLevel: null, rmsDb: null, audioLevel: null, hasSpeech: Boolean(c.transcript?.words.length),
}));
function cut(): Edl {
  const { edl } = validateEdl({ segments: [{ clipId: "clip-a", in: 0.4, out: 4.6 }], text: [{ at: 0, end: 2, text: "the morning dish", role: "opening" }], enhance: [], cta: null, music: null, caption: "TEST caption", notes: [] }, forEdl);
  edl.captions = { source: "transcript" };
  edl.style = JSON.parse(JSON.stringify(DEFAULT_STYLE));
  return edl;
}
/** A confirmed preference holding `value` (one section), put through the resolver and the rules on a new cut. */
async function onACut(value: StyleSpec) {
  const category = Object.keys(value)[0] as StyleCategory;
  const p0 = pref(WS_A, { ...stated, category, name: `TEST Brand A ${category}`, value });
  const pkg = await retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" } }, deps({ prefs: [p0] }));
  return { pkg, done: personalizeEdl(cut(), pkg) };
}

describe("every path the profile can hold has one mark", () => {
  it("the paths are the schema's own, section by section", () => {
    const paths = schemaPaths();
    expect(new Set(paths).size).toBe(paths.length);
    expect(paths).toContain("typography.headline");
    expect(paths).toContain("pacing.opening");
    expect(paths).not.toContain("storytelling.beats");
    for (const [section, optional] of Object.entries(styleSpec.shape)) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      for (const leaf of Object.keys((optional as any).unwrap().shape)) expect(paths, `${section}.${leaf}`).toContain(`${section}.${leaf}`);
    }
    // Every path the two tables name is a path the schema has: a renamed leaf cannot leave a mark behind.
    for (const path of [...Object.keys(STYLE_CAPABILITY), ...Object.keys(RULE_PATHS), ...Object.keys(RULE_PATHS_READ_WITH), ...Object.values(RULE_PATHS_READ_WITH)]) expect(paths, path).toContain(path);
  });

  it("how much of it the editor acts on today, counted", () => {
    const marks = schemaSupport();
    expect(marks.map((m) => m.path)).toEqual(schemaPaths());
    // These numbers are quoted in docs/editing-knowledge/PERSONAL-DNA.md. They change when the schema, the capability
    // map or the rules change, and the document changes with them.
    expect([marks.length, supportCounts(marks)]).toEqual([97, { set_by_rule: 10, editor_only: 20, unsupported: 19, not_recorded: 48 }]);
    // The five added for what a file reading measures of the picture and the sound: the editor has no setting that
    // aims at a measured value, so none is recorded for them.
    for (const path of ["color.pictureBrightness", "color.pictureContrast", "color.pictureSaturation", "color.pictureWarmth", "audio.loudnessLufs"]) expect(supportOfPath(path).level, path).toBe("not_recorded");
    expect(marks.filter((m) => m.level === "set_by_rule").map((m) => m.path)).toEqual([
      "typography.font", "typography.background", "typography.outline", "typography.shadow",
      "captions.style", "captions.placement", "captions.highlight", "captions.background",
      // What a look saw of the captions: set in part, through the three editor places its words can name (D2).
      "captions.seen",
      "pacing.durationSec",
    ]);
    expect(marks.filter((m) => m.level === "unsupported").map((m) => [m.path, m.capability])).toEqual([
      ["typography.position", "text_free_position"], ["typography.headline", "text_look_per_purpose"], ["typography.supporting", "text_look_per_purpose"], ["typography.label", "text_look_per_purpose"],
      ["typography.callToAction", "text_look_per_purpose"], ["typography.endCard", "text_look_per_purpose"], ["typography.animated", "text_look_per_purpose"],
      // What a look at the brand's own videos saw, in its own words (style.ts SEEN_LEAVES): the editor has no operation that takes it.
      ["typography.headlineSeen", "look_as_seen"], ["typography.supportingSeen", "look_as_seen"], ["typography.labelSeen", "look_as_seen"],
      ["typography.callToActionSeen", "look_as_seen"], ["typography.endCardSeen", "look_as_seen"],
      ["composition.seen", "look_as_seen"], ["composition.treatmentSeen", "look_as_seen"],
      // What was heard in them and how they are told, as found (style.ts TOLD_LEAVES): nor anything that takes that.
      // In the schema's own order, so the sound's place comes before the colour's.
      ["audio.heard", "as_told"], ["color.seen", "look_as_seen"], ["storytelling.found", "as_told"], ["hooks.found", "as_told"], ["cta.found", "as_told"],
    ]);
  });

  it("each mark is read from the decision system, not kept beside it", () => {
    for (const m of schemaSupport()) {
      expect(SUPPORT_LEVELS, m.path).toContain(m.level);
      // The one place for what was seen that the editor acts on in part: the resolver still blocks the place itself
      // (nothing wins at captions.seen), and the rules act at the editor's places its words are carried into.
      if (Object.hasOwn(SEEN_IN_EDITOR_TERMS, m.path)) {
        expect([m.path, m.level, m.capability, m.status, blockedPath(m.path)?.id]).toEqual([m.path, "set_by_rule", null, null, "look_as_seen"]);
        for (const leaf of SEEN_IN_EDITOR_TERMS[m.path].leaves) expect(leaf in RULE_PATHS, leaf).toBe(true);
        continue;
      }
      // Unsupported is exactly what the resolver refuses to let anything win.
      expect(m.level === "unsupported", m.path).toBe(blockedPath(m.path) != null);
      // Set by rule is exactly the paths a rule reads.
      expect(m.level === "set_by_rule", m.path).toBe(m.path in RULE_PATHS || m.path in RULE_PATHS_READ_WITH);
      // Not recorded is exactly the paths the capability map names nothing for, and no rule reads.
      expect(m.level === "not_recorded", m.path).toBe(!(m.path in STYLE_CAPABILITY) && !(m.path in RULE_PATHS) && !(m.path in RULE_PATHS_READ_WITH));
      expect(m.capability == null, m.path).toBe(m.level === "not_recorded");
      if (m.capability) expect(m.status, m.path).toBe(CAPABILITIES[m.capability].status);
    }
  });

  it("says what happens in words: whole sentences, no dash standing in for a pause, and never 'applied' for knowledge only", () => {
    for (const m of schemaSupport()) {
      expect(m.says, m.path).toMatch(/^[A-Z].*\.$/s);
      expect(m.says, m.path).not.toMatch(/—|–|undefined|\s{2,}/);
      if (m.level === "editor_only" || m.level === "not_recorded") expect(m.says, m.path).toMatch(/No rule sets it from a preference|it is not run/);
      if (m.level === "unsupported") expect(m.says, m.path).toMatch(/^SOCIA's editor cannot do this\. .* nothing applies it\.$/s);
    }
    // A partial capability says its limit; one not checked says so.
    // What the editor cannot do is said with what it can do instead, word for word from the capability map.
    for (const path of ["typography.headline", "typography.endCard"]) {
      expect(supportOfPath(path).says, path).toBe(`SOCIA's editor cannot do this. It would need: ${CAPABILITIES.text_look_per_purpose.what} It is kept in the profile and nothing applies it.`);
    }
    // A capability the editor has only in part is never named in a mark without what is missing.
    for (const m of schemaSupport().filter((x) => x.status === "partial" && x.level === "editor_only")) expect(m.says, m.path).toContain((CAPABILITIES[m.capability!] as { limits: string }).limits);
    expect(supportOfPath("color.grade").says).toMatch(/^The editor does part of this: .*the preview drops it/s);
    expect(supportOfPath("pacing.speedRamps").says).toMatch(/has not been checked/);
    expect(supportOfPath("captions.highlight").says).toMatch(/sets part of this.*key words in the highlight colour/s);
    expect(supportOfPath("typography.outline").says).toBe("Read only as part of the rule for typography.background; it sets nothing by itself.");
  });

  it("a mark a rule stands behind notes how the rule uses the path, so a screen need not read the sentence; no other mark carries the note", () => {
    const noted = Object.fromEntries(schemaSupport().filter((m) => m.rule).map((m) => [m.path, m.rule]));
    expect(noted).toEqual({
      "typography.font": { kind: "whole" }, "typography.background": { kind: "whole" }, "typography.shadow": { kind: "whole" },
      "captions.style": { kind: "whole" }, "captions.placement": { kind: "part", part: RULE_SETS_ONLY["captions.placement"] }, "captions.background": { kind: "part", part: RULE_SETS_ONLY["captions.background"] },
      "captions.highlight": { kind: "part", part: INSIDE_SUPPORTED_PART.caption_word_highlight },
      "typography.outline": { kind: "with", path: "typography.background" },
      // The video's length: held where the cut is shaped (lib/editingKnowledge/lengthAim.ts), in part.
      "pacing.durationSec": { kind: "part", part: LENGTH_ONLY },
      // What a look saw of the captions: the parts carried into the three editor places (conflicts.ts SEEN_IN_EDITOR_TERMS).
      "captions.seen": { kind: "part", part: SEEN_IN_EDITOR_TERMS["captions.seen"].only },
    });
    for (const m of schemaSupport()) expect(Boolean(m.rule), m.path).toBe(m.level === "set_by_rule");
    // Held by anyone a rule does not set from, the mark is no longer "set by rule" and the note goes with it.
    for (const path of Object.keys(noted)) {
      for (const holder of ["rejected", "observed", "inferred", "pattern"] as const) expect("rule" in supportFor(path, holder), `${path} ${holder}`).toBe(false);
      // What was seen is carried only from what the customer stated for the brand (retrieve.ts: kind explicit), never
      // from one project's instruction, so that one has no rule.
      for (const holder of ["stated", "this_project_only"] as const) expect(supportFor(path, holder).rule, `${path} ${holder}`).toEqual(path === "captions.seen" && holder === "this_project_only" ? undefined : noted[path]);
    }
  });

  it("a path nobody defined is not recorded, and a style's marks are one for each path it speaks to, in order", () => {
    expect(supportOfPath("typography.vibe")).toMatchObject({ level: "not_recorded", capability: null, status: null });
    // A name every object answers to is not a path: nothing throws and nothing is claimed for it.
    for (const odd of ["constructor", "toString", "hasOwnProperty", "__proto__", "", "typography", "typography.font.family"]) expect(supportOfPath(odd), odd).toMatchObject({ path: odd, level: "not_recorded", capability: null });
    expect(supportOf(null)).toEqual([]);
    expect(supportOf({})).toEqual([]);
    const marks = supportOf({ typography: { headline: { italic: true }, font: { category: "serif", match: "exact", supportedFontId: "playfair" } }, pacing: { opening: { rhythm: "fast" } }, storytelling: { structure: "TEST hook, demonstration, result" } });
    expect(marks.map((m) => [m.path, m.level])).toEqual([
      ["pacing.opening", "editor_only"], ["storytelling.structure", "not_recorded"], ["typography.font", "set_by_rule"], ["typography.headline", "unsupported"],
    ]);
    expect(supportCounts(marks)).toEqual({ set_by_rule: 1, editor_only: 1, unsupported: 1, not_recorded: 1 });
  });
});

describe("the mark of a value as one holder holds it", () => {
  const HOLDERS: Holder[] = ["stated", "this_project_only", "rejected", "observed", "inferred", "pattern"];
  const P1 = "00000000-0000-4000-8000-0000000000c1", P2 = "00000000-0000-4000-8000-0000000000c2";
  const font = { typography: { font: { category: "serif" as const, weight: 700, match: "exact" as const, supportedFontId: "playfair" as const } } };

  it("where the path has a rule, only what the customer stated (for the brand or for one project) is set by rule; one project's instruction says so at every path; otherwise the mark is the path's own", () => {
    for (const path of schemaPaths()) {
      const own = supportOfPath(path);
      for (const holder of HOLDERS) {
        const m = supportFor(path, holder);
        if (Object.hasOwn(SEEN_IN_EDITOR_TERMS, path) && holder !== "stated") {
          // Held any other way than stated for the brand (a measured pattern included), what was seen reaches no cut: the place's own mark, the editor cannot do it.
          expect([path, holder, m.level, m.capability, m.status, "rule" in m]).toEqual([path, holder, "unsupported", "look_as_seen", "none", false]);
          if (holder === "this_project_only") expect(m.says.endsWith(ONE_PROJECT_READ), path).toBe(true);
          continue;
        }
        expect([m.path, m.capability, m.status], `${path} ${holder}`).toEqual([own.path, own.capability, own.status]);
        if (holder === "this_project_only") { expect(m, path).toEqual({ ...own, says: `${own.says} ${own.level === "set_by_rule" ? ONE_PROJECT_ONLY : ONE_PROJECT_READ}` }); continue; }
        if (own.level !== "set_by_rule") { expect(m, `${path} ${holder}`).toEqual(own); continue; }
        if (holder === "stated") expect(m).toEqual(own);
        else {
          expect([m.level, m.says.startsWith("A rule sets this on a cut only from a preference the customer stated or confirmed. ")], `${path} ${holder}`).toEqual(["editor_only", true]);
          expect(m.says, `${path} ${holder}`).not.toMatch(/^A rule sets (part of )?this on a cut from a confirmed preference/);
        }
      }
    }
    // The four that are not set by rule each say their own reason.
    expect(new Set((["rejected", "observed", "inferred", "pattern"] as const).map((h) => supportFor("typography.font", h).says)).size).toBe(4);
    expect(supportOf(font).map((m) => m.level)).toEqual(["set_by_rule"]);
    expect(supportOf(font, "observed").map((m) => m.level)).toEqual(["editor_only"]);
  });

  it("against a real cut: the same font is set from what the customer stated and from one project's instruction on that project, and from nothing else", async () => {
    const held = {
      stated: pref(WS_A, { ...stated, category: "typography", name: "TEST font stated", value: font }),
      this_project_only: pref(WS_A, { ...stated, kind: "temporary", projectId: P1, category: "typography", name: "TEST font for one project", value: font }),
      rejected: pref(WS_A, { ...stated, kind: "rejected", category: "typography", name: "TEST font rejected", value: font }),
      observed: pref(WS_A, { kind: "observed", confidence: "high", category: "typography", name: "TEST font observed", value: font, source: "TEST scan", observations: 9, isSynthetic: true }),
      inferred: pref(WS_A, { kind: "inferred", confidence: "medium", category: "typography", name: "TEST font inferred", value: font, source: "TEST guess", isSynthetic: true }),
    };
    const setOn = async (holder: keyof typeof held, projectId: string | null) => {
      const pkg = await retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" }, projectId }, deps({ prefs: [held[holder]] }));
      return personalizeEdl(cut(), pkg).changes.some((c) => c.path === "typography.font" && c.to === "playfair");
    };
    for (const holder of Object.keys(held) as (keyof typeof held)[]) {
      const marked = supportFor("typography.font", holder).level === "set_by_rule";
      expect([holder, await setOn(holder, holder === "this_project_only" ? P1 : null)]).toEqual([holder, marked]);
    }
    expect(["stated", "this_project_only", "rejected", "observed", "inferred"].map((h) => supportFor("typography.font", h as Holder).level === "set_by_rule")).toEqual([true, true, false, false, false]);
    // One project's instruction on another project's cut, and on a cut of no project: not set, as its mark says.
    expect([await setOn("this_project_only", P2), await setOn("this_project_only", null)]).toEqual([false, false]);
    expect(supportFor("typography.font", "this_project_only").says).toContain("on that project's cuts only");
  });

  it("against a real cut, at every path a rule sets or reads: a rejection sets nothing, even when it is the only thing left standing at the path", async () => {
    // A value for each path that a rule does set when the customer states it, with what else the customer has to
    // have stated for the rule to act (the outline is read only with "no text background").
    const AT: Record<string, { value: StyleSpec; withStated?: StyleSpec }> = {
      "typography.font": { value: font },
      "typography.background": { value: { typography: { background: { kind: "box", color: "#ffffff", opacity: 0.92 } } } },
      "typography.outline": { value: { typography: { outline: { color: "#000000", widthFrac: 0.1 } } }, withStated: { typography: { background: { kind: "none" } } } },
      "typography.shadow": { value: { typography: { shadow: false } } },
      "captions.style": { value: { captions: { style: "subtitle" } } },
      "captions.placement": { value: { captions: { placement: { slot: "top" } } } },
      "captions.highlight": { value: { captions: { highlight: { mode: "selective", color: "#ff3366" } } } },
      "captions.background": { value: { captions: { background: { kind: "box" } } } },
    };
    // Every path a rule sets or reads, and the video's length, which is the one not set here but where the cut is
    // shaped (lib/editingKnowledge/lengthAim.ts): it is held to its own account below.
    expect([...Object.keys(AT), LENGTH_PATH].sort()).toEqual([...Object.keys(RULE_PATHS), ...Object.keys(RULE_PATHS_READ_WITH)].sort());
    const run = async (prefs: ReturnType<typeof pref>[]) => {
      const pkg = await retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" } }, deps({ prefs }));
      // The cut has a key word of its own, so the highlight rule has a word to colour.
      const done = personalizeEdl({ ...cut(), emphasis: ["morning"] }, pkg);
      return { pkg, done, look: JSON.stringify(done.edl) };
    };
    for (const [path, at] of Object.entries(AT)) {
      const category = path.split(".")[0] as StyleCategory;
      const companions = at.withStated ? [pref(WS_A, { ...stated, category, name: `TEST ${path} companion`, value: at.withStated })] : [];
      const base = await run(companions);
      // Teeth: stated by the customer, the value does change the cut at this path.
      const whenStated = await run([...companions, pref(WS_A, { ...stated, category, name: `TEST ${path} stated`, value: at.value })]);
      expect(whenStated.look, `${path} stated`).not.toBe(base.look);
      // Rejected, beside a weaker source that says the same thing (so the rejection is all that is left at the path),
      // and rejected with nothing else there: the cut is the same as without either.
      const observed = pref(WS_A, { kind: "observed", confidence: "high", category, name: `TEST ${path} observed`, value: at.value, source: "TEST scan", observations: 9, isSynthetic: true });
      const rejected = pref(WS_A, { ...stated, kind: "rejected", category, name: `TEST ${path} rejected`, value: at.value });
      for (const prefs of [[...companions, observed, rejected], [...companions, rejected]]) {
        const got = await run(prefs);
        expect(got.look, `${path} rejected (${prefs.length})`).toBe(base.look);
        expect(got.done.changes, path).toEqual(base.done.changes);
        expect(got.pkg.constraints.some((c) => c.kind === "avoid" && c.text.includes(`TEST ${path} rejected`)), path).toBe(true);
      }
      const struck = await run([...companions, observed, rejected]);
      const d = struck.pkg.decisions.find((x) => x.path === path)!;
      expect([path, d.winner.value]).toEqual([path, { avoid: Object.values(Object.values(at.value)[0] as object)[0] }]);
      expect(struck.done.skipped.filter((s) => s.path === path).map((s) => s.reason), path).toEqual([REJECTION_SETS_NOTHING]);
      expect(supportFor(path, "rejected").level, path).toBe("editor_only");
    }
    // The video's length: personalizeEdl leaves the cut alone at it whoever holds it, and says where it is held. What
    // holds it is lengthAimOf, read where the cut is shaped: the range when the customer stated it, nothing when the
    // only thing left at the path is a rejection.
    const range = { min: 20, max: 30 };
    const length: StyleSpec = { pacing: { durationSec: range } };
    const base = await run([]);
    const whenStated = await run([pref(WS_A, { ...stated, category: "pacing", name: "TEST length stated", value: length })]);
    expect(whenStated.look).toBe(base.look);
    expect(whenStated.done.changes).toEqual(base.done.changes);
    expect(whenStated.done.skipped.filter((s) => s.path === LENGTH_PATH).map((s) => s.reason)).toEqual([LENGTH_HELD_ELSEWHERE]);
    expect(lengthAimOf(whenStated.pkg)).toEqual({ ...range, provenance: whenStated.pkg.decisions.find((x) => x.path === LENGTH_PATH)!.winner.provenance });
    const lengthObserved = pref(WS_A, { kind: "observed", confidence: "high", category: "pacing", name: "TEST length observed", value: length, source: "TEST scan", observations: 9, isSynthetic: true });
    const lengthRejected = pref(WS_A, { ...stated, kind: "rejected", category: "pacing", name: "TEST length rejected", value: length });
    for (const prefs of [[lengthObserved, lengthRejected], [lengthRejected]]) {
      const got = await run(prefs);
      expect(got.look, `length rejected (${prefs.length})`).toBe(base.look);
      expect(got.done.changes).toEqual(base.done.changes);
      expect(got.pkg.constraints.some((c) => c.kind === "avoid" && c.text.includes("TEST length rejected"))).toBe(true);
      expect(lengthAimOf(got.pkg), `length rejected (${prefs.length})`).toBeNull();
    }
    // Beside the observed one, the rejection is what is left standing at the path, and it sets nothing.
    const struck = await run([lengthObserved, lengthRejected]);
    expect(struck.pkg.decisions.find((x) => x.path === LENGTH_PATH)!.winner.value).toEqual({ avoid: range });
    expect(struck.done.skipped.filter((s) => s.path === LENGTH_PATH).map((s) => s.reason)).toEqual([REJECTION_SETS_NOTHING]);
    // Observed only, it is not the customer's: no length is held.
    expect(lengthAimOf((await run([lengthObserved])).pkg)).toBeNull();
    expect(supportFor(LENGTH_PATH, "rejected").level).toBe("editor_only");
  });
});

describe("the marks against a real cut", () => {
  it("set by rule: a confirmed font the editor has is set on the cut", async () => {
    const { done } = await onACut({ typography: { font: { category: "serif", weight: 700, match: "exact", supportedFontId: "playfair" } } });
    expect(supportOfPath("typography.font").level).toBe("set_by_rule");
    expect(done.changes.map((c) => [c.path, c.field, c.to])).toEqual([["typography.font", "style.font", "playfair"]]);
  });

  it("unsupported: a confirmed look for headlines or for the end card wins nothing, is not set, and the editing model is told it cannot be", async () => {
    for (const purpose of ["headline", "endCard"] as const) {
      const { pkg, done } = await onACut({ typography: { [purpose]: { font: { family: "TEST Serif", category: "serif", match: "approximation" }, color: "#ff0000" } } });
      const path = `typography.${purpose}`;
      expect(supportOfPath(path)).toMatchObject({ level: "unsupported", capability: "text_look_per_purpose", status: "none" });
      const d = pkg.decisions.find((x) => x.path === path)!;
      expect([d.winner.rank, d.winner.value]).toEqual(["capability_or_security", null]);
      expect(pkg.constraints.filter((c) => c.kind === "unsupported_capability").map((c) => c.text)).toEqual([`${path} cannot be set: the editor has no text_look_per_purpose (${CAPABILITIES.text_look_per_purpose.what})`]);
      expect(done.changes).toEqual([]);
      expect(done.skipped.map((s) => [s.path, s.reason])).toEqual([[path, "The editor cannot do this."]]);
      expect([done.edl.style, done.edl.text, done.edl.endCard]).toEqual([cut().style, cut().text, cut().endCard]);
      // What the model is sent: the look is not given to it as something decided for the brand, and it is told the
      // editor cannot set it.
      const block = contextBlock(pkg).text;
      expect(block, purpose).toMatch(new RegExp(`${path.replace(".", "\\.")} cannot be set`));
      expect(block, purpose).not.toMatch(new RegExp(`${path.replace(".", "\\.")}: \\{`));
    }
  });

  it("no measure of pace but the video's length is marked as something the editor can do: every other path filed under cutting says nothing aims at a number", () => {
    const cutting = schemaSupport().filter((m) => m.capability === "cut_trim_reorder");
    expect(cutting.map((m) => m.path).sort()).toEqual(["pacing.avgShotSec", "pacing.cutsPerMin", "pacing.durationSec", "pacing.ending", "pacing.middle", "pacing.opening", "pacing.openingShotSec", "pacing.shotLengthCv"]);
    // The one exception, by name: the video's length is held where the cut is shaped (lib/editingKnowledge/lengthAim.ts), in part.
    expect(supportOfPath(LENGTH_PATH)).toEqual({
      path: LENGTH_PATH, level: "set_by_rule", capability: "cut_trim_reorder", status: "full",
      says: `A rule sets part of this on a cut from a confirmed preference: ${LENGTH_ONLY}.`, rule: { kind: "part", part: LENGTH_ONLY },
    });
    const pace = cutting.filter((m) => m.path !== LENGTH_PATH);
    expect(pace.length).toBe(7);
    for (const m of pace) {
      expect([m.path, m.level, "rule" in m]).toEqual([m.path, "editor_only", false]);
      expect(m.says, m.path).toMatch(/^The editor has the operation this comes from \(.+\) and nothing in it aims at a number for this\. /);
    }
    // No other mark is worded that way, and none of these is worded as the others are.
    expect(schemaSupport().filter((m) => /aims at a number/.test(m.says)).length).toBe(pace.length);
  });

  it("a rule that leaves part of a value out is marked as setting part, with what it sets and leaves out; on a real cut it does leave it out", async () => {
    expect(LENGTH_HELD_ELSEWHERE).toBe("Where it applies to a cut, its length is held to this where the cut is shaped, before its joins (lengthAim.ts); nothing is set here.");
    expect(LENGTH_ONLY).toBe("the length of a post SOCIA suggests from your footage (a cut longer than your range is trimmed toward it; not on a video made from a brief, a reference or a voiceover, not on a cut made again from an earlier one, and not for a range that ends under three seconds)");
    expect(RULE_SETS_ONLY).toEqual({
      "captions.background": "the caption box on or off; its colour, opacity and shape are not set",
      "captions.placement": "the slot (top, middle or bottom); an exact position is not set",
      "pacing.durationSec": "the length of a post SOCIA suggests from your footage (a cut longer than your range is trimmed toward it; not on a video made from a brief, a reference or a voiceover, not on a cut made again from an earlier one, and not for a range that ends under three seconds)",
    });
    for (const [path, part] of Object.entries(RULE_SETS_ONLY)) {
      expect(supportOfPath(path)).toMatchObject({ level: "set_by_rule", rule: { kind: "part", part }, says: `A rule sets part of this on a cut from a confirmed preference: ${part}.` });
      expect(RULE_PATHS[path], path).toBeDefined();
    }
    // The box in a colour, with an opacity and rounded: the cut gets the box, and none of the rest.
    const boxed = await onACut({ captions: { background: { kind: "box", color: "#ff3366", opacity: 0.5 } } });
    expect(boxed.done.changes.map((c) => [c.path, c.field, c.to])).toEqual([["captions.background", "style.captions.box", true]]);
    expect(JSON.stringify(boxed.done.edl)).not.toMatch(/ff3366/i);
    // A slot with an exact place: the cut gets the slot.
    const placed = await onACut({ captions: { placement: { slot: "top", position: { x: 0.5, y: 0.31 } } } });
    expect(placed.done.changes.map((c) => [c.path, c.field, c.to])).toEqual([["captions.placement", "style.captions.position", "top"]]);
    expect(JSON.stringify(placed.done.edl)).not.toMatch(/0\.31/);
  });

  it("editor only: a confirmed pace for the opening third is decided for the brand and no rule sets it", async () => {
    const { pkg, done } = await onACut({ pacing: { opening: { rhythm: "fast", avgShotSec: { min: 0.8, max: 1.2 } }, ending: { rhythm: "fast" } } });
    for (const path of ["pacing.opening", "pacing.ending"]) {
      expect(supportOfPath(path)).toMatchObject({ level: "editor_only", capability: "cut_trim_reorder", status: "full" });
      // The editor cuts; nothing in it aims at a number. The mark does not say "the editor can do this" of a pace.
      expect(supportOfPath(path).says).toMatch(/nothing in it aims at a number for this\. No rule sets it from a preference\./);
      expect(supportOfPath(path).says).not.toMatch(/The editor can do this/);
      expect(pkg.decisions.find((x) => x.path === path)!.winner.rank).toBe("confirmed_preference");
    }
    expect(done.changes).toEqual([]);
    expect(done.skipped.map((s) => s.path).sort()).toEqual(["pacing.ending", "pacing.opening"]);
    expect(done.skipped.every((s) => /No editor field is set for this by rule/.test(s.reason))).toBe(true);
    const before = cut();
    expect(done.edl.segments).toEqual(before.segments);
  });

  it("not recorded: a confirmed structure is kept, decided, and no rule sets anything from it", async () => {
    const { pkg, done } = await onACut({ storytelling: { structure: "TEST hook, demonstration, result" } });
    expect(supportOfPath("storytelling.structure")).toMatchObject({ level: "not_recorded", capability: null });
    expect(pkg.decisions.find((x) => x.path === "storytelling.structure")!.winner.value).toBe("TEST hook, demonstration, result");
    expect(done.changes).toEqual([]);
    expect(done.skipped.map((s) => s.path)).toEqual(["storytelling.structure"]);
  });
});
