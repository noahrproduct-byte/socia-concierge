// EVALUATIONS.md's "Phase 8 criteria for subjective lines" is exactly what the seed says, and says nothing was run.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { basedLines, subjectiveSection, withSubjective } from "./subjectiveLines";

const DOC = join(process.cwd(), "docs", "editing-knowledge", "EVALUATIONS.md");

describe("Phase 8 criteria for subjective lines", () => {
  it("is in EVALUATIONS.md as generated (UPDATE_SUBJECTIVE_DOC=1 rewrites it)", () => {
    const now = readFileSync(DOC, "utf8");
    const want = withSubjective(now);
    if (process.env.UPDATE_SUBJECTIVE_DOC === "1" && want !== now) writeFileSync(DOC, want);
    else expect(now, "run UPDATE_SUBJECTIVE_DOC=1 npx vitest run lib/editingKnowledge/subjectiveLines.test.ts").toBe(want);
  });

  it("counts every based line once, and marks nothing as run", () => {
    const lines = basedLines();
    expect(lines.every((l) => l.line)).toBe(true);
    const s = subjectiveSection();
    expect(s).toContain("Not run.");
    expect(s).not.toMatch(/\b(passed|failed|verdict)\b/i);
    const total = s.split("\n").find((l) => l.startsWith("| All |"))!.split("|").slice(2, 5).map((x) => Number(x.trim()));
    expect(total.reduce((a, b) => a + b, 0)).toBe(lines.length);
  });
});
