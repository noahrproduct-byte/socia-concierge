// The category coverage table: generated from the seed, one row for every category in the type, and the README
// section is exactly what the data says.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TECHNIQUE_CATEGORIES } from "../types";
import { COVERAGE_END, COVERAGE_START, coverageSection, techniqueCoverage } from "./coverage";
import { HELD_BACK } from "./heldBack";
import { SEED_TECHNIQUES } from "./techniques";

const README = join(process.cwd(), "docs", "editing-knowledge", "README.md");
// Since branch ws-rules (18 held-back rules moved into the seed as editor rules): attention, audio_editing and
// quality_control are covered, by editor rules only. Phase 4 (2026-12-07) adds cinematography, media_management,
// platform and sound_design, by editor rules only, and color_grading by a staged entry; beat_sync, music, animation and
// social_editing have entries held back (heldBack.ts says why); emotion has no source.
const COVERED = ["attention", "audio_editing", "audio_hooks", "captions", "cinematography", "color_grading", "composition", "conversion", "cutting", "formats", "fundamentals", "media_management", "platform", "quality_control", "reference_analysis", "retention", "shot_selection", "sound_design", "spoken_hooks", "storytelling", "text_hooks", "timeline", "transitions", "typography", "visual_hooks"];

describe("techniqueCoverage", () => {
  const rows = techniqueCoverage();

  it("has one row for every technique category in the type, in its order", () => {
    expect(rows.map((r) => r.category)).toEqual([...TECHNIQUE_CATEGORIES]);
  });

  it("counts every seed and held-back entry once, in its own category", () => {
    expect(rows.flatMap((r) => r.entries).sort()).toEqual(SEED_TECHNIQUES.map((s) => s.technique.id).sort());
    expect(rows.flatMap((r) => r.heldBack).sort()).toEqual(HELD_BACK.map((s) => s.technique.id).sort());
  });

  it("says covered only with entries, held back only with held-back entries, and no source yet only with neither", () => {
    for (const r of rows) {
      if (r.status === "covered") expect(r.entries.length, r.category).toBeGreaterThan(0);
      if (r.status === "held_back") expect([r.entries.length, r.heldBack.length], r.category).toEqual([0, expect.any(Number)]);
      if (r.status === "no_source_yet") expect([r.entries.length, r.heldBack.length], r.category).toEqual([0, 0]);
    }
  });

  it("is the coverage measured on 2026-12-07, with the editor rules of branch ws-rules (a change to the seed changes this on purpose)", () => {
    const by = (s: string) => rows.filter((r) => r.status === s).map((r) => r.category);
    expect(by("covered").sort()).toEqual(COVERED);
    expect(by("held_back").sort()).toEqual(["animation", "beat_sync", "music", "social_editing"]);
    // Covered by editor rules alone, never sent as text.
    expect(rows.filter((r) => r.entries.length && r.editorRules.length === r.entries.length).map((r) => r.category).sort()).toEqual(["attention", "audio_editing", "media_management", "platform", "quality_control", "sound_design"]);
    expect(by("no_source_yet").sort()).toEqual(["emotion"]);
  });
});

describe("docs/editing-knowledge/README.md", () => {
  it("holds the generated coverage table exactly (UPDATE_COVERAGE_DOC=1 rewrites it)", () => {
    const doc = readFileSync(README, "utf8");
    const a = doc.indexOf(COVERAGE_START), b = doc.indexOf(COVERAGE_END);
    expect(a, "the README has no coverage section").toBeGreaterThan(0);
    expect(b).toBeGreaterThan(a);
    const now = doc.slice(a, b + COVERAGE_END.length);
    const want = coverageSection();
    if (process.env.UPDATE_COVERAGE_DOC === "1" && now !== want) writeFileSync(README, doc.slice(0, a) + want + doc.slice(b + COVERAGE_END.length));
    else expect(now, "run UPDATE_COVERAGE_DOC=1 npx vitest run lib/editingKnowledge/seed/coverage.test.ts").toBe(want);
  });

  it("is under its own heading", () => {
    const doc = readFileSync(README, "utf8");
    const heading = doc.indexOf("## Professional library: what it covers");
    expect(heading).toBeGreaterThan(0);
    expect(doc.indexOf(COVERAGE_START)).toBeGreaterThan(heading);
    expect(doc.slice(heading + 3).indexOf("\n## ") + heading + 3).toBeGreaterThan(doc.indexOf(COVERAGE_END));
  });
});
