// Phase 4 research workstream A (./a.ts): every entry is valid, staged and sourced; ids are new; links resolve;
// combinations hold together over the seed; no stated support claims more than the capability map allows; every
// evaluation line has a check or a reason, and a line marked software is the one a measured check reads.

import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TECHNIQUE_CATEGORIES, techniqueInput } from "../../types";
import { combinationIssues } from "../../combinations";
import { deriveSupport, isCapabilityId, SUPPORT_LEVELS } from "../../capabilities";
import { SEED_TECHNIQUES } from "../techniques";
import { RESEARCH_TECHNIQUES } from "./index";
import { HELD_BACK } from "../heldBack";
import { researchChecksA } from "../../research/checks-a";
import { CHECK_TOOLS, ruleSpec, type Rule } from "../../techniqueChecks";
import { BOOK_MARK, RESEARCH_A } from "./a";

const mine = RESEARCH_A.map((s) => s.technique);
// SOCIA's own seed entries: since the integration step the seed also holds the research entries (./index.ts), which
// this file's own checks read before the merge.
const researchIds = new Set(RESEARCH_TECHNIQUES.map((s) => s.technique.id));
const seed = SEED_TECHNIQUES.map((s) => s.technique).filter((t) => !researchIds.has(t.id));
const held = HELD_BACK.map((s) => s.technique);
const ids = new Set(mine.map((t) => t.id));
const seedIds = new Set(seed.map((t) => t.id));
const CATEGORIES = ["media_management", "cinematography", "color_grading", "shot_selection", "quality_control"];

/** Tools that only say whether a rule is measured; enough to read the map's shape. */
// The real tools of ../../techniqueChecks.ts (since the integration step); ruleSpec says whether a rule is measured.
const MEASURED = { has: (r: Rule) => { const x = ruleSpec(r); return x !== undefined && x !== "fixed"; } };

describe("research workstream A entries", () => {
  it("every entry validates against the technique schema", () => {
    for (const t of mine) {
      const r = techniqueInput.safeParse(t);
      expect(r.success ? "" : `${t.id}: ${r.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`).toBe("");
    }
  });

  it("holds 40 techniques and 8 combinations in the five categories, with ids that are unique and new", () => {
    expect(mine.filter((t) => !t.combination).length).toBe(40);
    expect(mine.filter((t) => t.combination).length).toBe(8);
    expect(ids.size).toBe(mine.length);
    for (const t of mine) {
      expect(seedIds.has(t.id), `${t.id} is in the seed`).toBe(false);
      expect(held.some((h) => h.id === t.id), `${t.id} is held back`).toBe(false);
      expect((TECHNIQUE_CATEGORIES as readonly string[]).includes(t.category), t.id).toBe(true);
      expect(CATEGORIES, t.id).toContain(t.category);
    }
    const by = (c: string) => mine.filter((t) => t.category === c && !t.combination).length;
    expect(CATEGORIES.map(by)).toEqual([9, 13, 9, 4, 5]);
  });

  it("every technique is staged; a combination has no reach of its own", () => {
    for (const t of mine) expect(t.reach, t.id).toBe(t.combination ? undefined : "staged");
    for (const s of RESEARCH_A) expect(s.seedVersion).toBe(1);
  });

  it("every source is a web page with its URL as the ref, a marked book, or a file in the repository", () => {
    for (const t of mine) {
      expect(t.evidence.length, t.id).toBeGreaterThan(0);
      for (const e of t.evidence) {
        if (e.url) {
          expect(e.ref, `${t.id}: ${e.url}`).toBe(e.url);
          expect(e.title && e.publisher && e.date, `${t.id}: ${e.url} needs title, publisher and date`).toBeTruthy();
        } else if (e.ref === BOOK_MARK) {
          expect(e.title, t.id).toBeTruthy();
        } else {
          const path = /^(lib\/[\w./-]+\.ts)/.exec(e.ref ?? "")?.[1];
          expect(path && existsSync(join(process.cwd(), path)), `${t.id}: ${e.ref}`).toBe(true);
          expect(e.kind, t.id).toBe("technical_fact");
        }
      }
    }
  });

  it("no technique is reviewed, synthetic or confirmed; synthesis is never an established principle", () => {
    for (const t of mine) {
      expect(t.reviewedAt ?? null, t.id).toBeNull();
      expect(t.isSynthetic ?? false, t.id).toBe(false);
      if (t.combination) expect([t.kind, t.evidenceClass, t.confidence], t.id).toEqual(["hypothesis", "hypothesis", "low"]);
      if (t.kind === "hypothesis") expect(t.confidence, t.id).toBe("low");
    }
  });

  it("names only capabilities in the map, and states no more support than the map derives", () => {
    const rank = (l: string) => (l === "fully_executable" ? 2 : l === "partially_executable" ? 1 : 0);
    for (const t of mine) {
      for (const c of t.capabilities ?? []) expect(isCapabilityId(c), `${t.id}: ${c}`).toBe(true);
      if (!t.support) continue;
      expect(SUPPORT_LEVELS).toContain(t.support.level);
      expect(rank(t.support.level) <= rank(deriveSupport(t).level), `${t.id}: ${t.support.level} over ${deriveSupport(t).level}`).toBe(true);
      // A level that does not execute says what it would need, unless it is pure judgement.
      if (t.support.level === "not_supported") expect(t.support.needs?.length, t.id).toBeGreaterThan(0);
    }
    for (const t of mine.filter((x) => !x.combination)) expect(t.support, t.id).toBeTruthy();
  });

  it("links only to entries in the seed or in this file; conflicts are between entries of this file and mutual", () => {
    for (const t of mine) {
      for (const r of [...(t.related ?? []), ...(t.combination?.members ?? []).map((m) => m.id)]) {
        expect(ids.has(r) || seedIds.has(r), `${t.id} -> ${r}`).toBe(true);
        expect(r).not.toBe(t.id);
      }
      for (const c of t.conflicts ?? []) {
        expect(ids.has(c), `${t.id} conflicts with ${c}, which is not in this file`).toBe(true);
        expect(mine.find((o) => o.id === c)!.conflicts, `${c} should list ${t.id}`).toContain(t.id);
      }
    }
  });

  it("the combinations hold together over the seed and this file, and name no editor rule as a member", () => {
    const library = [...seed, ...mine];
    // This file's own entries (the seed's own hooks now name partners from other workstreams; the whole seed is checked in
    // ../techniques.test.ts).
    expect(combinationIssues(library).filter((i) => mine.some((t) => i.startsWith(`${t.id}:`)))).toEqual([]);
    const byId = new Map(library.map((t) => [t.id, t]));
    for (const t of mine.filter((x) => x.combination)) for (const m of t.combination!.members) expect(byId.get(m.id)!.reach, `${t.id}: ${m.id}`).not.toBe("editor_rule");
  });

  it("uses no em dashes, and every creative entry says when not to use it", () => {
    expect(JSON.stringify(RESEARCH_A)).not.toContain("—");
    for (const t of mine) {
      expect(t.useCases.length, t.id).toBeGreaterThan(0);
      expect(t.avoidCases.length, t.id).toBeGreaterThan(0);
    }
  });
});

describe("research workstream A checks", () => {
  const checks = researchChecksA(CHECK_TOOLS);

  it("every evaluation line has a check or a reason, keyed by its exact words, and nothing else is keyed", () => {
    for (const t of mine) {
      expect(Object.keys(checks[t.id] ?? {}).sort(), t.id).toEqual([...t.evaluation!].sort());
      expect(t.evaluationBasis?.length, t.id).toBe(t.evaluation!.length);
    }
    expect(Object.keys(checks).sort()).toEqual([...ids].sort());
  });

  it("a line is marked software exactly when a measured check reads it", () => {
    const software: string[] = [], measured: string[] = [];
    for (const t of mine) t.evaluation!.forEach((l, i) => {
      if (t.evaluationBasis![i] === "software") software.push(`${t.id}: ${l}`);
      if (MEASURED.has(checks[t.id][l])) measured.push(`${t.id}: ${l}`);
    });
    expect(software).toEqual(measured);
    expect(software.length).toBe(2);
  });
});
