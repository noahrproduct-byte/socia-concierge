// Research B's entries (./b.ts): each parses as a technique, is new to the library, is staged (a combination carries
// no reach), cites only sourced material, claims no more support than the capability map allows, and its
// combinations hold together over the seed plus these entries. Every evaluation line has a check or a reason
// (../../research/checks-b.ts), and the lines marked software are the measured ones.

import { describe, expect, it } from "vitest";
import { techniqueInput, TECHNIQUE_CATEGORIES } from "../../types";
import { deriveSupport, isCapabilityId, supportClaimIssue } from "../../capabilities";
import { combinationIssues } from "../../combinations";
import { SEED_TECHNIQUES } from "../techniques";
import { HELD_BACK } from "../heldBack";
import { researchChecksB, type ToolsB } from "../../research/checks-b";
import type { Rule } from "../../techniqueChecks";
import { BOOK, RESEARCH_B, SYNTHESIS } from "./b";

const mine = RESEARCH_B.map((s) => s.technique);
const seed = SEED_TECHNIQUES.map((s) => s.technique);
const held = HELD_BACK.map((s) => s.technique);
const myIds = new Set(mine.map((t) => t.id));

describe("research B entries", () => {
  it("every entry parses against the technique input schema", () => {
    for (const t of mine) {
      const r = techniqueInput.safeParse(t);
      expect(r.success, `${t.id}: ${r.success ? "" : JSON.stringify(r.error.issues)}`).toBe(true);
    }
    for (const s of RESEARCH_B) expect(s.seedVersion).toBeGreaterThanOrEqual(1);
  });

  it("ids are unique and collide with nothing in the seed or the held-back list", () => {
    expect(myIds.size).toBe(mine.length);
    const taken = new Set([...seed, ...held].map((t) => t.id));
    for (const id of myIds) expect(taken.has(id), id).toBe(false);
  });

  it("every technique is staged; a combination carries no reach of its own", () => {
    for (const t of mine) {
      if (t.combination) expect(t.reach, t.id).toBeUndefined();
      else expect(t.reach, t.id).toBe("staged");
    }
  });

  it("categories are valid, and every technique says what kind of knowledge it is", () => {
    for (const t of mine) {
      expect(TECHNIQUE_CATEGORIES).toContain(t.category);
      expect(t.kind, t.id).toBeTruthy();
    }
  });

  it("every source has a URL, or is a book marked as one; a combination says it is SOCIA's synthesis", () => {
    for (const t of mine) {
      for (const e of t.evidence) {
        const ok = Boolean(e.url) || (e.source.startsWith(BOOK) && Boolean(e.title) && Boolean(e.publisher));
        expect(ok, `${t.id}: ${e.source}`).toBe(true);
        if (e.url) expect(e.title && e.publisher, `${t.id}: ${e.source} needs its title and publisher`).toBeTruthy();
      }
      if (t.combination) expect(t.evidence[0].note.startsWith(SYNTHESIS), t.id).toBe(true);
    }
  });

  it("no stated support exceeds what the capability map derives, and every capability is in the map", () => {
    for (const t of mine.map((x) => techniqueInput.parse(x))) {
      for (const c of t.capabilities) expect(isCapabilityId(c), `${t.id}: ${c}`).toBe(true);
      if (t.support) expect(supportClaimIssue(t, t.support.level), t.id).toBeNull();
      // Where the editor cannot carry it out, the entry says what it would need. A combination is carried out by its
      // members, whose entries say it.
      if (t.combination) continue;
      const level = t.support?.level ?? deriveSupport(t).level;
      if (level !== "fully_executable") expect(t.support?.needs?.length ?? 0, `${t.id} (${level}) names what it needs`).toBeGreaterThan(0);
    }
  });

  it("the combinations hold together over the seed plus these entries", () => {
    const issues = combinationIssues([...seed, ...mine]).filter((i) => myIds.has(i.split(":")[0]));
    expect(issues).toEqual([]);
    expect(mine.filter((t) => t.combination).map((t) => t.id).sort()).toEqual(["clean-speech-bed", "sound-led-hook", "split-edit-flow"]);
  });

  it("related and conflicting ids exist in the seed or in this file (held-back ids are left to the integration step)", () => {
    const known = new Set([...seed.map((t) => t.id), ...myIds]);
    for (const t of mine) for (const id of [...(t.related ?? []), ...(t.conflicts ?? [])]) expect(known.has(id), `${t.id} names ${id}`).toBe(true);
  });

  it("one basis per evaluation line; no em dash anywhere", () => {
    for (const t of mine) expect(t.evaluationBasis?.length, t.id).toBe(t.evaluation?.length);
    expect(JSON.stringify(RESEARCH_B)).not.toMatch(/\u2014/);
  });

  it("every evaluation line has a check or a reason, and exactly the software lines are measured", () => {
    const fixed = new Set<Rule>();
    const measured = new Set<Rule>();
    const tools: ToolsB = {
      measure: (_spec, rule) => { measured.add(rule); return rule; },
      nc: (why) => { const r: Rule = () => ({ status: "not_checkable", why }); fixed.add(r); return r; },
      nope: (why) => ({ status: "not_checkable", why }),
      judge: (yes, why, m, e) => ({ status: yes ? "met" : "not_met", why, measured: m, expected: e }),
      PICTURE: () => ({ status: "not_checkable", why: "picture" }),
      SOUND: () => ({ status: "not_checkable", why: "sound" }),
      MEANING: () => ({ status: "not_checkable", why: "meaning" }),
    };
    for (const r of [tools.PICTURE, tools.SOUND, tools.MEANING]) fixed.add(r);
    const checks = researchChecksB(tools);
    expect(Object.keys(checks).sort()).toEqual([...myIds].sort());
    for (const t of mine) {
      const lines = checks[t.id];
      expect(Object.keys(lines).sort(), t.id).toEqual([...(t.evaluation ?? [])].sort());
      (t.evaluation ?? []).forEach((l, i) => {
        const software = t.evaluationBasis![i] === "software";
        expect(software ? measured.has(lines[l]) : fixed.has(lines[l]), `${t.id}: "${l}"`).toBe(true);
      });
    }
  });
});
