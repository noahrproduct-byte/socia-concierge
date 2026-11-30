// The admin editing knowledge page (app/(app)/admin/editing-knowledge): who may
// open it, what the query string may set, and what the loader says when it
// cannot read. No database. The page itself (a .tsx file) cannot be imported
// by vitest here (tsconfig jsx "preserve"), so its access decision lives in
// adminPageAccess, which the page calls before reading anything, and that is
// what is tested. The page was not opened in a browser.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { OMIT_ROLE, OMIT_STAGE, adminPageAccess, budgetSummary, loadEditingKnowledgeAdmin, omissionRows, parseAdminInputs } from "./admin";
import { DEFAULT_MAX_CHARS, retrieveEditingContext } from "./retrieve";
import type { BudgetOmission, BudgetReport } from "./types";
import { WS_A, deps } from "./testFixtures";

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("ADMIN_EMAILS", "admin@test.example");
});
afterEach(() => vi.unstubAllEnvs());

describe("who may open the page", () => {
  it("a signed-in person who is not an admin is hidden (404)", () => {
    expect(adminPageAccess({ email: "someone@test.example" })).toBe("hidden");
    expect(adminPageAccess({ email: null })).toBe("hidden");
  });

  it("nobody signed in is sent to sign in", () => {
    expect(adminPageAccess(null)).toBe("login");
  });

  it("an admin (any letter case) may open it", () => {
    expect(adminPageAccess({ email: "Admin@test.example" })).toBe("admin");
  });

  it("the page checks access before it reads anything, and answers 404 for anyone else", () => {
    const src = readFileSync(join(process.cwd(), "app/(app)/admin/editing-knowledge/page.tsx"), "utf8");
    const check = src.indexOf("adminPageAccess(user)");
    expect(check).toBeGreaterThan(0);
    expect(src).toMatch(/if \(access === "hidden"\) notFound\(\);/);
    expect(src.indexOf("loadEditingKnowledgeAdmin(")).toBeGreaterThan(check);
    expect(src.indexOf("createServiceClient(")).toBeGreaterThan(check);
  });
});

const omission = (over: Partial<BudgetOmission>): BudgetOmission => ({
  part: "professional", kind: "technique", entryId: "test-tech", source: "TEST technique", rank: "professional_principle",
  role: "losing_value", wins: [], chars: 120, stage: "budget", reason: "character budget of 900: removed from the bottom of the order until the rest fit", ...over,
});
const report = (omitted: BudgetOmission[], over: Partial<BudgetReport> = {}): BudgetReport => ({
  maxChars: 900, invalidMaxChars: null, chars: 800, mandatoryChars: 300, overBudget: false, omitted, ...over,
});
const ROLES: BudgetOmission["role"][] = ["winning_value", "losing_value", "ranked_note", "supporting", "attached"];

describe("left out", () => {
  it("the admin view draws budget.omitted through omissionRows and budgetSummary, and only the admin page draws it", () => {
    const src = readFileSync(join(process.cwd(), "components/admin/EditingKnowledgeView.tsx"), "utf8");
    expect(src).toContain(`title="Left out"`);
    expect(src).toContain("omissionRows(pkg.budget).map(");
    expect(src).toContain("budgetSummary(pkg.budget)");
    for (const field of ["PART_NAME[r.part]", "r.stage", "r.reason", "r.rank", "r.role", "r.won", "r.chars"]) expect(src).toContain(field);
    expect(src).not.toContain("—");
    const page = readFileSync(join(process.cwd(), "app/(app)/admin/editing-knowledge/page.tsx"), "utf8");
    expect(page).toContain("EditingKnowledgeView");
  });

  it("every role and stage has a label, in sentence case, with no em dash", () => {
    for (const label of [...Object.values(OMIT_ROLE), ...Object.values(OMIT_STAGE)]) {
      expect(label).toMatch(/^[A-Z][^A-Z]*$/);
      expect(label).not.toContain("—");
    }
    expect(Object.keys(OMIT_ROLE).sort()).toEqual([...ROLES].sort());
  });

  it("a row shows the stage, the reason sentence, the real rank, the role and the paths won", () => {
    const rows = omissionRows(report([
      omission({ role: "winning_value", rank: "competitive_pattern", wins: ["pacing.rhythm", "typography.background"], entryId: "ref-1", source: "TEST reference", part: "competitive", kind: "data" }),
      omission({ role: "attached", rank: "professional_principle", entryId: undefined, source: "TEST capability note", part: "capabilities", kind: "capability", chars: 40 }),
      omission({ role: "supporting", rank: null, stage: "cap", reason: "count cap: at most 3 techniques listed for reference only; it came lowest in the order" }),
      omission({ role: "ranked_note", rank: "confirmed_preference", reason: "" }),
    ]));
    expect(rows[0]).toMatchObject({
      part: "competitive", item: "data", detail: "ref-1. TEST reference", stage: "Character budget",
      reason: "Character budget of 900: removed from the bottom of the order until the rest fit.", rank: "competitive pattern",
      role: OMIT_ROLE.winning_value, won: "pacing.rhythm, typography.background", chars: 120,
    });
    expect(rows[1]).toMatchObject({ detail: "TEST capability note", rank: "professional principle", role: OMIT_ROLE.attached, won: "None", chars: 40 });
    expect(rows[2]).toMatchObject({ stage: "Count cap", reason: "Count cap: at most 3 techniques listed for reference only; it came lowest in the order.", rank: "No rank (below every rank)", role: OMIT_ROLE.supporting });
    // A missing reason is shown as unavailable, never made up.
    expect(rows[3]).toMatchObject({ reason: "Reason unavailable", rank: "confirmed preference", role: OMIT_ROLE.ranked_note });
    expect(new Set(rows.map((r) => r.key)).size).toBe(rows.length);
  });

  it("the summary says when the budget given could not be used, and counts by stage from the records", () => {
    expect(budgetSummary(report([]))).toEqual([
      "Budget 900 characters; the person's words and the request's requirements take 300. Every decision above was made before anything was left out.",
      "Nothing was left out.",
    ]);
    const s = budgetSummary(report([omission({ stage: "cap" }), omission({}), omission({})], { invalidMaxChars: "NaN", maxChars: DEFAULT_MAX_CHARS, overBudget: true }));
    expect(DEFAULT_MAX_CHARS).toBe(4000);
    expect(s[0]).toContain("over the budget on their own");
    expect(s[1]).toBe("The budget given (NaN) is not a usable number, so the default of 4,000 characters was used.");
    expect(s[2]).toBe("1 left out by a count cap, 2 by the character budget.");
    for (const line of s) expect(line).not.toContain("—");
  });

  it("a real retrieval given an unusable budget: the summary shows the default the code used", async () => {
    const pkg = await retrieveEditingContext({ brandId: WS_A, format: "educational", brief: { prompt: "a video" }, maxChars: Number.NaN }, deps());
    expect(pkg.budget.invalidMaxChars).toBe("NaN");
    expect(pkg.budget.maxChars).toBe(DEFAULT_MAX_CHARS);
    const s = budgetSummary(pkg.budget);
    expect(s[0]).toMatch(/^Budget 4,000 characters;/);
    expect(s[1]).toBe(`The budget given (NaN) is not a usable number, so the default of ${DEFAULT_MAX_CHARS.toLocaleString("en-US")} characters was used.`);
    for (const line of s) expect(line).not.toMatch(/—|\bwe\b/i);
  });

  it("rows from a real retrieval with omissions: one per record, each with a stage, a reason and a role label", async () => {
    const pkg = await retrieveEditingContext({ brandId: WS_A, format: "educational", brief: { prompt: "a video" }, maxChars: 0 }, deps());
    expect(pkg.budget.omitted.length).toBeGreaterThan(0);
    const rows = omissionRows(pkg.budget);
    expect(rows).toHaveLength(pkg.budget.omitted.length);
    rows.forEach((r, n) => {
      const o = pkg.budget.omitted[n];
      expect(r.stage).toBe(OMIT_STAGE[o.stage]);
      expect(r.role).toBe(OMIT_ROLE[o.role]);
      expect(r.reason).not.toBe("Reason unavailable");
      expect(r.won).toBe(o.wins.length ? o.wins.join(", ") : "None");
      expect(r.rank).toBe(o.rank ? o.rank.replace(/_/g, " ") : "No rank (below every rank)");
    });
    expect(budgetSummary(pkg.budget).at(-1)).toMatch(/^\d+ left out by a count cap, \d+ by the character budget\.$/);
  });
});

describe("the query string", () => {
  it("is bounded and checked: a bad id, format or platform is named and not used", () => {
    const { inputs, problems } = parseAdminInputs({ workspace: "not-an-id", format: "vlog", platform: "myspace", objective: "x".repeat(900) });
    expect(inputs).toMatchObject({ workspace: null, format: null, platform: null });
    expect(inputs.objective).toHaveLength(600);
    expect(problems).toHaveLength(3);
  });

  it("valid inputs are kept", () => {
    const { inputs, problems } = parseAdminInputs({ workspace: WS_A.toUpperCase(), format: "cinematic", platform: "instagram", prompt: ["slow and clean", "ignored"] });
    expect(problems).toEqual([]);
    expect(inputs).toEqual({ workspace: WS_A, format: "cinematic", platform: "instagram", objective: null, prompt: "slow and clean" });
  });
});

describe("the loader without a service role", () => {
  it("says the libraries cannot be read, never shows them as empty", async () => {
    const v = await loadEditingKnowledgeAdmin(null, { workspace: WS_A, format: null, platform: null, objective: null, prompt: null });
    expect(v.techniques).toMatchObject({ ok: false, reason: expect.stringMatching(/service-role key is not set/) });
    expect(v.brand).toMatchObject({ ok: false });
    expect(v.capabilities.length).toBeGreaterThan(10);
  });

  it("no workspace asked for: no brand section", async () => {
    const v = await loadEditingKnowledgeAdmin(null, { workspace: null, format: null, platform: null, objective: null, prompt: null });
    expect(v.brand).toBeNull();
  });
});
