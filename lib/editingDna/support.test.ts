// The marks on a profile (./support.ts) say what the one decision system really does: each mark is held against
// the resolver (conflicts.ts, through retrieveEditingContext) and the rules that set a cut (personalize.ts), on a
// real cut made from fixtures. Pure; no model call. Every preference is synthetic ("TEST").

import { describe, expect, it } from "vitest";
import { FIXTURE_CLIPS } from "@/lib/studioClips/opportunityEdl.fixtures";
import { validateEdl, type ClipForEdl } from "@/lib/studioClips/edl";
import { DEFAULT_STYLE } from "@/lib/studioClips/style";
import type { Edl } from "@/lib/studioClips/types";
import { CAPABILITIES } from "@/lib/editingKnowledge/capabilities";
import { blockedPath } from "@/lib/editingKnowledge/conflicts";
import { RULE_PATHS, RULE_PATHS_READ_WITH, personalizeEdl } from "@/lib/editingKnowledge/personalize";
import { retrieveEditingContext } from "@/lib/editingKnowledge/retrieve";
import { STYLE_CAPABILITY, styleSpec, type StyleCategory, type StyleSpec } from "@/lib/editingKnowledge/style";
import { WS_A, deps, pref, stated } from "@/lib/editingKnowledge/testFixtures";
import { SUPPORT_LEVELS, schemaPaths, schemaSupport, supportCounts, supportOf, supportOfPath } from "./support";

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
    expect(paths).toContain("storytelling.beats");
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
    expect([marks.length, supportCounts(marks)]).toEqual([80, { set_by_rule: 8, editor_only: 26, unsupported: 1, not_recorded: 45 }]);
    expect(marks.filter((m) => m.level === "set_by_rule").map((m) => m.path)).toEqual([
      "typography.font", "typography.background", "typography.outline", "typography.shadow",
      "captions.style", "captions.placement", "captions.highlight", "captions.background",
    ]);
    expect(marks.filter((m) => m.level === "unsupported").map((m) => m.path)).toEqual(["typography.position"]);
    // A look for one kind of text, and the end card's, are things the editor does in part, with the limit said.
    expect(marks.filter((m) => m.status === "partial" && m.path.startsWith("typography.")).map((m) => [m.path, m.level, m.capability])).toEqual([
      ["typography.headline", "editor_only", "text_look_per_purpose"], ["typography.supporting", "editor_only", "text_look_per_purpose"], ["typography.label", "editor_only", "text_look_per_purpose"],
      ["typography.callToAction", "editor_only", "text_look_per_purpose"], ["typography.endCard", "editor_only", "end_card_style"], ["typography.animated", "editor_only", "text_look_per_purpose"],
    ]);
  });

  it("each mark is read from the decision system, not kept beside it", () => {
    for (const m of schemaSupport()) {
      expect(SUPPORT_LEVELS, m.path).toContain(m.level);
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
    expect(supportOfPath("typography.endCard").says).toMatch(/does part of this.*cannot have a font of its own/s);
    expect(supportOfPath("typography.headline").says).toMatch(/^The editor does part of this: .*A look can only be picked from the presets\..*No rule sets it from a preference\./s);
    // Every mark for a capability the editor has only in part says what part is missing.
    for (const m of schemaSupport().filter((x) => x.level === "editor_only" && x.status === "partial")) expect(m.says.length, m.path).toBeGreaterThan(200);
    expect(supportOfPath("pacing.speedRamps").says).toMatch(/has not been checked/);
    expect(supportOfPath("captions.highlight").says).toMatch(/sets part of this.*key words in the highlight colour/s);
    expect(supportOfPath("typography.outline").says).toBe("Read only as part of the rule for typography.background; it sets nothing by itself.");
  });

  it("a path nobody defined is not recorded, and a style's marks are one for each path it speaks to, in order", () => {
    expect(supportOfPath("typography.vibe")).toMatchObject({ level: "not_recorded", capability: null, status: null });
    // A name every object answers to is not a path: nothing throws and nothing is claimed for it.
    for (const odd of ["constructor", "toString", "hasOwnProperty", "__proto__", "", "typography", "typography.font.family"]) expect(supportOfPath(odd), odd).toMatchObject({ path: odd, level: "not_recorded", capability: null });
    expect(supportOf(null)).toEqual([]);
    expect(supportOf({})).toEqual([]);
    const marks = supportOf({ typography: { headline: { italic: true }, font: { category: "serif", match: "exact", supportedFontId: "playfair" } }, pacing: { opening: { rhythm: "fast" } }, storytelling: { beats: [{ role: "hook" }] } });
    expect(marks.map((m) => [m.path, m.level])).toEqual([
      ["pacing.opening", "editor_only"], ["storytelling.beats", "not_recorded"], ["typography.font", "set_by_rule"], ["typography.headline", "editor_only"],
    ]);
    expect(supportCounts(marks)).toEqual({ set_by_rule: 1, editor_only: 2, unsupported: 0, not_recorded: 1 });
    expect(supportCounts(supportOf({ typography: { position: { x: 0.5, y: 0.5 } } }))).toEqual({ set_by_rule: 0, editor_only: 0, unsupported: 1, not_recorded: 0 });
  });
});

describe("the marks against a real cut", () => {
  it("set by rule: a confirmed font the editor has is set on the cut", async () => {
    const { done } = await onACut({ typography: { font: { category: "serif", weight: 700, match: "exact", supportedFontId: "playfair" } } });
    expect(supportOfPath("typography.font").level).toBe("set_by_rule");
    expect(done.changes.map((c) => [c.path, c.field, c.to])).toEqual([["typography.font", "style.font", "playfair"]]);
  });

  it("unsupported: a confirmed free position for text wins nothing, is not set, and the cut says the editor cannot", async () => {
    const { pkg, done } = await onACut({ typography: { position: { x: 0.2, y: 0.3 } } });
    expect(supportOfPath("typography.position")).toMatchObject({ level: "unsupported", capability: "text_free_position", status: "none" });
    const d = pkg.decisions.find((x) => x.path === "typography.position")!;
    expect([d.winner.rank, d.winner.value]).toEqual(["capability_or_security", null]);
    expect(pkg.constraints.some((c) => c.kind === "unsupported_capability" && c.text.startsWith("typography.position cannot be set"))).toBe(true);
    expect(done.changes).toEqual([]);
    expect(done.skipped.map((s) => [s.path, s.reason])).toEqual([["typography.position", "The editor cannot do this."]]);
    expect(done.edl.style).toEqual(cut().style);
  });

  it("editor only, in part: a confirmed look for headlines is decided for the brand, and nothing of the cut is changed by it", async () => {
    const look = { font: { family: "TEST Serif", category: "serif" as const, match: "approximation" as const }, italic: true };
    const { pkg, done } = await onACut({ typography: { headline: look } });
    expect(supportOfPath("typography.headline")).toMatchObject({ level: "editor_only", capability: "text_look_per_purpose", status: "partial" });
    const d = pkg.decisions.find((x) => x.path === "typography.headline")!;
    expect([d.winner.rank, d.winner.value]).toEqual(["confirmed_preference", look]);
    // No rule sets a line's preset from it: the opening line, its preset and the cut's style are as they were.
    expect(done.changes).toEqual([]);
    expect(done.skipped.map((s) => s.path)).toEqual(["typography.headline"]);
    expect(done.skipped[0].reason).toMatch(/No editor field is set for this by rule/);
    expect([done.edl.style, done.edl.text]).toEqual([cut().style, cut().text]);
  });

  it("editor only: a confirmed pace for the opening third is decided for the brand and no rule sets it", async () => {
    const { pkg, done } = await onACut({ pacing: { opening: { rhythm: "fast", avgShotSec: { min: 0.8, max: 1.2 } }, ending: { rhythm: "fast" } } });
    for (const path of ["pacing.opening", "pacing.ending"]) {
      expect(supportOfPath(path)).toMatchObject({ level: "editor_only", capability: "cut_trim_reorder", status: "full" });
      expect(pkg.decisions.find((x) => x.path === path)!.winner.rank).toBe("confirmed_preference");
    }
    expect(done.changes).toEqual([]);
    expect(done.skipped.map((s) => s.path).sort()).toEqual(["pacing.ending", "pacing.opening"]);
    expect(done.skipped.every((s) => /No editor field is set for this by rule/.test(s.reason))).toBe(true);
    const before = cut();
    expect(done.edl.segments).toEqual(before.segments);
  });

  it("editor only, in part: the end card's look is kept and not set", async () => {
    const { pkg, done } = await onACut({ typography: { endCard: { case: "upper" } } });
    expect(supportOfPath("typography.endCard")).toMatchObject({ level: "editor_only", capability: "end_card_style", status: "partial" });
    expect(pkg.decisions.map((x) => [x.path, x.winner.rank])).toEqual([["typography.endCard", "confirmed_preference"]]);
    expect(done.changes).toEqual([]);
    expect(done.edl.endCard).toEqual(cut().endCard);
  });

  it("not recorded: a confirmed order of beats is kept, decided, and no rule sets anything from it", async () => {
    const { pkg, done } = await onACut({ storytelling: { beats: [{ role: "hook" }, { role: "demonstration" }, { role: "result" }] } });
    expect(supportOfPath("storytelling.beats")).toMatchObject({ level: "not_recorded", capability: null });
    expect(pkg.decisions.find((x) => x.path === "storytelling.beats")!.winner.value).toEqual([{ role: "hook" }, { role: "demonstration" }, { role: "result" }]);
    expect(done.changes).toEqual([]);
    expect(done.skipped.map((s) => s.path)).toEqual(["storytelling.beats"]);
  });
});
