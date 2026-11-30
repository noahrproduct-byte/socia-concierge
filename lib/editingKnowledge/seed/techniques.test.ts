// Library 2's seed: every entry is valid and cited, the hooks are structured
// and combinable, Noah's five decisions are there as principles, every
// capability named is in the capability map, and the generated SQL is exactly
// what the seed produces (drift test).

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { techniqueInput } from "../types";
import { isCapabilityId } from "../capabilities";
import { SEED_TECHNIQUES } from "./techniques";
import { seedRow, seedSql } from "./sql";

const all = SEED_TECHNIQUES.map((s) => s.technique);
const ids = new Set(all.map((t) => t.id));
const NOAH = "Noah, product decision 2026-11-29";

describe("Library 2 seed", () => {
  it("holds 15 to 25 techniques with unique ids and positive seed versions", () => {
    expect(all.length).toBeGreaterThanOrEqual(15);
    expect(all.length).toBeLessThanOrEqual(25);
    expect(ids.size).toBe(all.length);
    for (const s of SEED_TECHNIQUES) expect(Number.isInteger(s.seedVersion) && s.seedVersion >= 1).toBe(true);
  });

  it("every entry validates against the technique schema", () => {
    for (const t of all) {
      const r = techniqueInput.safeParse(t);
      expect(r.success ? "" : `${t.id}: ${r.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`).toBe("");
    }
  });

  it("every entry cites a source with a reference, and none is synthetic", () => {
    for (const t of all) {
      expect(t.evidence.length, t.id).toBeGreaterThan(0);
      for (const e of t.evidence) expect(e.ref?.trim(), `${t.id}: ${e.source}`).toBeTruthy();
      expect(t.isSynthetic ?? false).toBe(false);
    }
  });

  it("use and avoid cases make creative techniques situational, not universal rules", () => {
    for (const t of all) {
      expect(t.useCases.length, t.id).toBeGreaterThan(0);
      // A principle about how SOCIA treats its own editor may hold everywhere; a creative technique says when not to use it.
      const universal = t.evidenceClass === "professional_principle" && ["fundamentals", "timeline", "captions", "composition"].includes(t.category);
      if (!universal) expect(t.avoidCases.length, t.id).toBeGreaterThan(0);
    }
  });

  it("related, conflicting and combinable techniques exist, and conflicts are mutual", () => {
    for (const t of all) {
      for (const r of [...(t.related ?? []), ...(t.conflicts ?? []), ...(t.hook?.combinesWith ?? [])]) {
        expect(ids.has(r), `${t.id} -> ${r}`).toBe(true);
        expect(r).not.toBe(t.id);
      }
      for (const c of t.conflicts ?? []) {
        const other = all.find((o) => o.id === c)!;
        expect(other.conflicts ?? [], `${c} should list ${t.id} as a conflict`).toContain(t.id);
      }
    }
  });

  it("names only capabilities the capability map defines", () => {
    for (const t of all) for (const c of t.capabilities ?? []) expect(isCapabilityId(c), `${t.id}: ${c}`).toBe(true);
  });

  it("hooks are structured (brief 7): each hook technique has parts, timing and what it combines with", () => {
    const hooks = all.filter((t) => t.category.endsWith("_hooks"));
    expect(hooks.length).toBeGreaterThanOrEqual(5);
    for (const t of hooks.filter((h) => h.hook)) {
      const parts = ["openingFootage", "spoken", "text", "camera", "sound"].filter((k) => t.hook![k as keyof typeof t.hook]);
      expect(parts.length, t.id).toBeGreaterThan(0);
      expect(t.hook!.timing, t.id).toBeTruthy();
      expect(t.hook!.combinesWith?.length, t.id).toBeGreaterThan(0);
      expect(t.hook!.payoff, t.id).toBeTruthy();
    }
    // Visual, spoken, text and audio hooks are all represented.
    for (const c of ["visual_hooks", "spoken_hooks", "text_hooks", "audio_hooks"]) expect(hooks.some((h) => h.category === c), c).toBe(true);
    // HookStyle vocabulary (lib/studio.ts) is used where it maps.
    expect(all.flatMap((t) => t.style?.hooks?.styles ?? [])).toEqual(expect.arrayContaining(["direct", "curiosity", "story"]));
  });

  it("carries Noah's five decisions of 2026-11-29 as product principles", () => {
    const byNoah = all.filter((t) => t.evidence.some((e) => e.source === NOAH));
    expect(byNoah.map((t) => t.id).sort()).toEqual([
      "caption-style-independent", "clean-default-text", "ending-follows-brand", "no-automatic-opening-headline", "structured-font-matching",
    ]);
    for (const t of byNoah) {
      expect(t.evidenceClass).toBe("professional_principle");
      expect(t.confidence).toBe("high");
    }
    const clean = all.find((t) => t.id === "clean-default-text")!;
    expect(clean.style?.typography).toMatchObject({ color: "#ffffff", background: { kind: "none" }, italic: false, underline: false });
    expect(clean.style?.typography?.font?.category).toBe("sans");
  });

  it("includes the brief's Product Reveal example as given", () => {
    const t = all.find((x) => x.id === "product-reveal")!;
    expect(t).toMatchObject({ category: "storytelling", purpose: "Build anticipation before revealing the finished product." });
    expect(t.useCases).toEqual(["Food preparation", "Product transformations", "Manufacturing", "Before-and-after content"]);
    expect(t.evaluation).toEqual(["Clear anticipation", "Satisfying payoff", "Appropriate pacing"]);
  });

  it("uses no em dashes", () => {
    expect(JSON.stringify(all)).not.toContain("—");
  });
});

describe("supabase/editing-knowledge-seed.sql", () => {
  it("stores each entry exactly as the schema reads it (defaults and normalisation agree)", () => {
    for (const t of all) {
      const { reviewedAt, isSynthetic, ...parsed } = techniqueInput.parse(t);
      const { reviewedAt: r2, isSynthetic: s2, ...row } = seedRow(t);
      expect(row, t.id).toEqual(parsed);
      expect([r2, s2]).toEqual([reviewedAt, isSynthetic]);
    }
  });

  it("matches the seed (regenerate with `node scripts/editing-knowledge-seed.mjs`)", () => {
    const file = readFileSync(join(process.cwd(), "supabase", "editing-knowledge-seed.sql"), "utf8");
    expect(file === seedSql(SEED_TECHNIQUES), "supabase/editing-knowledge-seed.sql is out of date: run `node scripts/editing-knowledge-seed.mjs`").toBe(true);
  });

  it("overwrites only when the seed version is higher", () => {
    const sql = seedSql(SEED_TECHNIQUES);
    expect(sql).toMatch(/on conflict \(id\) do update set/);
    expect(sql).toMatch(/where public\.editing_techniques\.seed_version is not null\s+and public\.editing_techniques\.seed_version < excluded\.seed_version;/);
  });
});
