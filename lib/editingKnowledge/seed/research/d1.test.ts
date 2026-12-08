// Research D1's entries (./d1.ts): valid against the technique schema, ids new to the library, staged, sourced only
// as the research file records its sources, combinations sound against the seed, no support claimed beyond the
// capability map, and links only to entries that exist here or in the seed.

import { describe, expect, it } from "vitest";
import { TECHNIQUE_CATEGORIES, partnerId, techniqueInput } from "../../types";
import { combinationIssues } from "../../combinations";
import { deriveSupport, isCapabilityId, supportClaimIssue } from "../../capabilities";
import { SEED_TECHNIQUES } from "../techniques";
import { RESEARCH_TECHNIQUES } from "./index";
import { HELD_BACK } from "../heldBack";
import { D1_SOURCES, RESEARCH_D1 } from "./d1";

const mine = RESEARCH_D1.map((s) => s.technique);
// SOCIA's own seed entries: since the integration step the seed also holds the research entries (./index.ts), which
// this file's own checks read before the merge.
const researchIds = new Set(RESEARCH_TECHNIQUES.map((s) => s.technique.id));
const seed = SEED_TECHNIQUES.map((s) => s.technique).filter((t) => !researchIds.has(t.id));
const held = HELD_BACK.map((s) => s.technique);
const known = new Set([...seed, ...mine].map((t) => t.id));
const byId = new Map(mine.map((t) => [t.id, t]));
const urls = new Set<string>(Object.values(D1_SOURCES).map((s) => s.url));

describe("research D1 entries", () => {
  it("every entry parses against the technique input schema", () => {
    for (const t of mine) {
      const r = techniqueInput.safeParse(t);
      expect(r.success ? "" : `${t.id}: ${r.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`).toBe("");
    }
  });

  it("holds 42 techniques and 7 combinations, by category", () => {
    const count = (xs: typeof mine) => xs.reduce<Record<string, number>>((m, t) => ({ ...m, [t.category]: (m[t.category] ?? 0) + 1 }), {});
    expect(count(mine.filter((t) => !t.combination))).toEqual({ storytelling: 9, emotion: 8, attention: 6, retention: 5, cutting: 6, text_hooks: 2, spoken_hooks: 2, visual_hooks: 4 });
    expect(mine.filter((t) => t.combination).map((t) => t.id)).toEqual([
      "result-first-with-a-question", "open-loop-to-the-reveal", "problem-to-proof", "a-feeling-held", "transformation-told-result-first", "fast-then-hold", "talking-head-covered",
    ]);
    for (const s of RESEARCH_D1) expect(s.seedVersion).toBe(1);
  });

  it("ids are unique and collide with nothing in the seed or the held-back list", () => {
    expect(new Set(mine.map((t) => t.id)).size).toBe(mine.length);
    const taken = new Set([...seed, ...held].map((t) => t.id));
    for (const t of mine) expect(taken.has(t.id), t.id).toBe(false);
  });

  it("every entry that is not a combination is staged; a combination has no reach and a staged member", () => {
    for (const t of mine) {
      if (t.combination) {
        expect(t.reach, t.id).toBeUndefined();
        expect(t.combination.members.some((m) => byId.get(m.id)?.reach === "staged"), t.id).toBe(true);
      } else expect(t.reach, t.id).toBe("staged");
    }
  });

  it("categories are valid", () => {
    for (const t of mine) expect(TECHNIQUE_CATEGORIES as readonly string[]).toContain(t.category);
  });

  it("every source has a URL from the research file's register and a reference; a combination says it is SOCIA's synthesis", () => {
    for (const t of mine) {
      expect(t.evidence.length, t.id).toBeGreaterThan(0);
      for (const e of t.evidence) {
        expect(e.ref?.trim(), `${t.id}: ${e.source}`).toBeTruthy();
        if (t.combination) {
          expect(e.source).toMatch(/^SOCIA's synthesis of its sourced members/);
          expect(e.kind).toBe("hypothesis");
        } else {
          expect(e.url, `${t.id}: ${e.source}`).toBeTruthy();
          expect(urls.has(e.url!), `${t.id}: ${e.url}`).toBe(true);
          expect(e.ref).toBe(e.url);
        }
      }
      expect(t.isSynthetic ?? false).toBe(false);
    }
  });

  it("no hook type is an established principle, and the confidence is never high", () => {
    for (const t of mine) expect(t.confidence, t.id).not.toBe("high");
    for (const t of mine.filter((x) => x.category.endsWith("_hooks") && !x.combination)) expect(t.kind, t.id).not.toBe("established_principle");
    // Ads guidance is a platform recommendation and says it is ads guidance.
    for (const t of mine.filter((x) => x.kind === "platform_recommendation")) expect(`${t.description} ${t.rationale}`, t.id).toMatch(/ads/);
  });

  it("no entry's stated support exceeds what the capability map derives, and every capability is in the map", () => {
    for (const t of mine) {
      for (const c of t.capabilities ?? []) expect(isCapabilityId(c), `${t.id}: ${c}`).toBe(true);
      if (t.support) expect(supportClaimIssue(t, t.support.level), t.id).toBeNull();
      // A level below fully executable says what is missing, in words.
      if (t.support && t.support.level !== "fully_executable") expect(t.support.needs?.length, t.id).toBeGreaterThan(0);
      if (!t.combination) expect(t.support, t.id).toBeTruthy();
    }
    // The one entry the editor cannot carry out at all says so.
    expect(byId.get("j-cut-previews-the-next-shot")!.support!.level).toBe("not_supported");
    expect(deriveSupport(byId.get("l-cut-carries-feeling-over")!).level).toBe("fully_executable");
  });

  it("one evaluation basis per line, every line has a basis", () => {
    for (const t of mine) {
      expect(t.evaluation?.length, t.id).toBeGreaterThan(0);
      expect(t.evaluationBasis?.length, t.id).toBe(t.evaluation!.length);
    }
  });

  it("use and avoid cases make each entry situational", () => {
    for (const t of mine) {
      expect(t.useCases.length, t.id).toBeGreaterThan(0);
      expect(t.avoidCases.length, t.id).toBeGreaterThan(0);
    }
  });

  it("links name only entries in the seed or this file, and conflicts are mutual within this file", () => {
    for (const t of mine) {
      for (const r of [...(t.related ?? []), ...(t.conflicts ?? []), ...(t.hook?.combinesWith ?? []).map(partnerId), ...(t.combination?.members ?? []).map((m) => m.id)]) {
        expect(known.has(r), `${t.id} -> ${r}`).toBe(true);
        expect(r).not.toBe(t.id);
      }
      for (const c of t.conflicts ?? []) {
        expect(byId.has(c), `${t.id}: a conflict with a seed entry goes to the integration step, not here (${c})`).toBe(true);
        expect(byId.get(c)!.conflicts ?? [], `${c} should list ${t.id}`).toContain(t.id);
      }
    }
  });

  it("combinationIssues over the seed and these entries reports nothing", () => {
    // This file's own entries (the seed's own hooks now name partners from other workstreams; the whole seed is checked in
    // ../techniques.test.ts).
    expect(combinationIssues([...seed, ...mine]).filter((i) => mine.some((t) => i.startsWith(`${t.id}:`)))).toEqual([]);
  });

  it("hooks are structured: a kind, parts, timing, a payoff and partners with roles", () => {
    const hooks = mine.filter((t) => t.hook);
    expect(hooks.map((t) => t.id).sort()).toEqual([
      "curiosity-gap-hook", "demonstration-hook", "emotional-face-hook", "hook-works-without-sound", "result-first-transformation-hook", "spoken-line-matches-picture", "story-hook", "text-states-the-proposition",
    ]);
    for (const t of hooks) {
      expect(t.hook!.kind, t.id).toBeTruthy();
      expect(t.hook!.timing, t.id).toBeTruthy();
      expect(t.hook!.payoff, t.id).toBeTruthy();
      expect(t.hook!.combinesWith?.length, t.id).toBeGreaterThan(0);
      expect(["openingFootage", "spoken", "text", "camera", "sound"].some((k) => t.hook![k as "spoken"]), t.id).toBe(true);
    }
    // The six hook types of the brief that survived are recorded as their kinds.
    expect(hooks.map((t) => t.hook!.kind).sort()).toEqual(["curiosity", "demonstration", "emotional", "spoken", "storytelling", "text", "transformation", "visual"]);
    expect(hooks.some((t) => t.hook!.partTiming)).toBe(true);
    expect(hooks.some((t) => t.hook!.combinesWith!.some((p) => typeof p !== "string" && p.role))).toBe(true);
  });

  it("a contested figure carries both positions", () => {
    const notes = (id: string) => (byId.get(id)!.timingNotes ?? []).join(" ");
    expect(notes("hook-opening-promise-and-proof")).toMatch(/3 s[\s\S]*6 s[\s\S]*5 s[\s\S]*Contested/);
    expect(notes("edit-rate-raises-arousal")).toMatch(/Contested: Lang[\s\S]*against/);
    expect(notes("vary-shot-length")).toMatch(/Contested: Cutting, DeLong and Brunick 2018[\s\S]*against Salt/);
  });

  it("where the editor already decides, the entry says its behaviour stands", () => {
    for (const id of ["hold-the-feeling-moment", "emotion-first-cut-criterion", "edit-rate-raises-arousal", "pace-from-content", "hook-opening-promise-and-proof", "text-states-the-proposition", "hold-wide-shots-longer"]) {
      expect(byId.get(id)!.description, id).toMatch(/stand/);
    }
  });

  it("uses no em dashes", () => {
    expect(JSON.stringify(mine)).not.toContain("—");
  });
});
