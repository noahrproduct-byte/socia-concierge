// The consolidated testing runbook (docs/editing-knowledge/CONSOLIDATED-TESTING.md) adds up, and EVALUATIONS.md lists
// every decision case. Reads the two files; no model call.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DECISION_CASES, PLAN_CASES, SCOPE_CASES } from "./decisions.cases";
import { sentCases } from "./decisions";

const read = (name: string) => readFileSync(new URL(`../../../docs/editing-knowledge/${name}`, import.meta.url), "utf8");
const dollars = (s: string) => Number(s.replace(/[$,]/g, ""));
const cents = (n: number) => Math.round(n * 100);

describe("the consolidated testing runbook", () => {
  const doc = read("CONSOLIDATED-TESTING.md");

  it("states a total maximum at the top that is the sum of its parts", () => {
    const total = dollars(/\*\*At most (\$[\d.,]+) in all, by estimate\.\*\*/.exec(doc)![1]);
    const table = doc.slice(doc.indexOf("| Part |"), doc.indexOf("Steps 1, 12 and 13"));
    const parts = [...table.matchAll(/^\|[^|]+\|[^|]+\| (\$[\d.,]+) \|/gm)].map((m) => dollars(m[1]));
    // Eight parts since step 6b (releasing staged knowledge, with the technique plan) was added on branch ws-plan.
    expect(parts).toHaveLength(8);
    expect(cents(parts.reduce((a, n) => a + n, 0))).toBe(cents(total));
    expect(doc.indexOf("**At most")).toBeLessThan(doc.indexOf("## The steps"));
  });

  it("each paid step's maximum adds up to its part of the total", () => {
    const step = (n: number) => {
      const body = doc.slice(doc.indexOf(`### ${n}. `), doc.indexOf(`### ${n + 1}. `));
      const m = /at most (\$\d+(?:\.\d+)?)/i.exec(body);
      return m ? dollars(m[1]) : 0;
    };
    const runner = [2, 3, 4, 5, 6].reduce((a, n) => a + step(n), 0);
    const live = [9, 10, 11].reduce((a, n) => a + step(n), 0);
    // Levels 1 to 6 ($13.15, 72 calls) and the decision and scope cases the runner sends ($2.59, 14 calls), by estimate.
    expect(cents(runner)).toBe(cents(13.15 + 2.59));
    expect(cents(step(5))).toBe(cents(2.59));
    // Every paid call a live cut can make: the cut's call, graphics, the fuller brief, new footage, the voiceover.
    expect(cents(live)).toBe(cents(15.4 + 3.63 + 4.33 + 0.17));
    expect(cents(11 * (1.4 + 0.25 + 0.08))).toBe(cents(15.4 + 3.63));
    expect(doc).toContain("`--budget 15.74`");
    expect(doc).toContain("It sends 14 cases");
    // The decision and scope cases the runner sends by default: every one the step can make the record of, no plan.
    expect(sentCases([...DECISION_CASES, ...SCOPE_CASES.filter((c) => !c.plan)])).toHaveLength(14);
    // Nothing in it is written as run or passed.
    expect(doc).toMatch(/NOT run\. Nothing below has been done\./);
  });

  it("step 6b's ceiling is steps 2 to 6 and its five plan cases, and names each of them", () => {
    const six = doc.slice(doc.indexOf("### 6b. "), doc.indexOf("### 7. "));
    const plan = [...PLAN_CASES, ...SCOPE_CASES.filter((c) => c.plan)];
    expect(plan).toHaveLength(5);
    expect(six).toContain(`--only ${plan.map((c) => c.id).join(",")}`);
    expect(six).toContain("--budget 16.67");
    expect(cents(13.15 + 2.59 + 0.93)).toBe(cents(16.67));
    expect(six).toMatch(/At most \$4\.40 \(by estimate: \$0\.93 for the five plan cases/);
    expect(cents(Math.ceil((0.93 + 2 * 1.7348) * 100) / 100)).toBe(cents(4.4));
  });

  it("no step still waits on a workstream that is merged", () => {
    expect(doc).not.toMatch(/only if workstream C is merged|only after the decision step is merged|decision step merged \|/);
  });
});

describe("EVALUATIONS.md", () => {
  it("lists every decision and scope case, and still records no result", () => {
    const doc = read("EVALUATIONS.md");
    for (const c of [...DECISION_CASES, ...SCOPE_CASES]) expect(doc, c.id).toContain(`| ${c.id} | ${c.level} |`);
    expect(doc.slice(doc.indexOf("## Results"))).toMatch(/^## Results\n\nNone\./);
  });
});
