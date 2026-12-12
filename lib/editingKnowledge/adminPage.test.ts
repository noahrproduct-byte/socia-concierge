// The admin editing knowledge page (app/(app)/admin/editing-knowledge): who may
// open it, what the query string may set, and what the loader says when it
// cannot read. No database. The page itself (a .tsx file) cannot be imported
// by vitest here (tsconfig jsx "preserve"), so its access decision lives in
// adminPageAccess, which the page calls before reading anything, and that is
// what is tested. The page was not opened in a browser.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  FILTER_KIND, FILTER_STAGE, OMIT_ROLE, OMIT_STAGE, adminPageAccess, budgetSummary, filteredCountRows, filteredItemRows, filteredSummary, loadEditingKnowledgeAdmin,
  omissionRows, parseAdminInputs,
} from "./admin";
import { DEFAULT_MAX_CHARS, retrieveEditingContext } from "./retrieve";
import { FILTERED_KINDS, type BudgetOmission, type BudgetReport, type FilterReport } from "./types";
import { WS_A, deps, pref, stated } from "./testFixtures";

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

  it("the page shows the master switch, and the view says for the brand inspected whether it is on and why (flag.ts)", () => {
    const page = readFileSync(join(process.cwd(), "app/(app)/admin/editing-knowledge/page.tsx"), "utf8");
    expect(page).toContain("flagOn={editingKnowledgeMasterOn()}");
    const view = readFileSync(join(process.cwd(), "components/admin/EditingKnowledgeView.tsx"), "utf8");
    expect(view).toContain("{brand.access.on ? \"on\" : \"off\"}");
    expect(view).toContain("{brand.access.why}");
    expect(view).toContain("brand.listed.ok");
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

describe("filtered before the decisions", () => {
  const report: FilterReport = {
    items: [
      { inventory: "D35", stage: "filter", library: "preferences", kind: "temporary", entryId: "p-1", name: "TEST slow talking head", rank: "project_instruction", reason: "it applies to talking head only and the request named no format" },
      { inventory: "D30", stage: "filter", library: "request", kind: "instruction", name: "instruction", rank: null, reason: "" },
    ],
    counts: [
      { inventory: "D1", stage: "load", library: "references", what: "TEST references", reason: "the library could not be read", count: null },
      { inventory: "D32", stage: "filter", library: "preferences", what: "preferences of another brand", reason: "not this brand's.", count: 1200 },
    ],
  };

  it("the admin view draws filtered.items and filtered.counts through the helpers, under its own heading", () => {
    const src = readFileSync(join(process.cwd(), "components/admin/EditingKnowledgeView.tsx"), "utf8");
    expect(src).toContain(`title="Filtered before the decisions"`);
    expect(src).toContain("filteredSummary(pkg.filtered)");
    expect(src).toContain("filteredItemRows(pkg.filtered).map(");
    expect(src).toContain("filteredCountRows(pkg.filtered).map(");
    for (const field of ["r.inventory", "r.stage", "r.library", "r.kind", "r.item", "r.id", "r.rank", "r.reason", "r.what", "r.count"]) expect(src).toContain(field);
    // It sits before the budget's "Left out": the order the package records them in.
    expect(src.indexOf(`title="Filtered before the decisions"`)).toBeLessThan(src.indexOf(`title="Left out"`));
    expect(src).not.toMatch(/—|\bwe\b/i);
  });

  it("every kind and stage has a label, in sentence case, with no em dash", () => {
    expect(Object.keys(FILTER_KIND).sort()).toEqual([...FILTERED_KINDS].sort());
    expect(Object.keys(FILTER_STAGE).sort()).toEqual(["filter", "load"]);
    for (const label of [...Object.values(FILTER_KIND), ...Object.values(FILTER_STAGE)]) {
      expect(label).toMatch(/^[A-Z][^A-Z]*$/);
      expect(label).not.toMatch(/—|\bwe\b/i);
    }
  });

  it("an item row shows its inventory, stage, library, kind, name, id, real rank or No rank, and the reason", () => {
    const rows = filteredItemRows(report);
    expect(rows[0]).toMatchObject({
      inventory: "D35", stage: "Filter", library: "preferences", kind: "Temporary preference for this project", item: "TEST slow talking head", id: "p-1",
      rank: "project instruction", reason: "It applies to talking head only and the request named no format.",
    });
    // No id and no rank are said so; a missing reason is unavailable, never made up.
    expect(rows[1]).toMatchObject({ inventory: "D30", kind: "Instruction with no author", id: "No id", rank: "No rank", reason: "Reason unavailable" });
    expect(new Set(rows.map((r) => r.key)).size).toBe(rows.length);
  });

  it("a count row shows the number, and a count that cannot be known as Count unavailable, never 0", () => {
    const rows = filteredCountRows(report);
    expect(rows[0]).toMatchObject({ inventory: "D1", stage: "Load", library: "references", what: "TEST references", reason: "The library could not be read.", count: "Count unavailable" });
    expect(rows[1]).toMatchObject({ inventory: "D32", stage: "Filter", reason: "Not this brand's.", count: "1,200" });
    expect(rows.some((r) => r.count === "0")).toBe(false);
  });

  it("the summary counts the records and says how many counts could not be known", () => {
    expect(filteredSummary({ items: [], counts: [] })).toBe("Nothing was dropped before the decisions.");
    expect(filteredSummary(report)).toBe("2 named items and 2 counts recorded before the decisions; 1 of the counts could not be known. Inventory ids are in docs/editing-knowledge/README.md.");
    expect(filteredSummary({ items: [report.items[0]], counts: [report.counts[1]] })).toBe("1 named item and 1 count recorded before the decisions. Inventory ids are in docs/editing-knowledge/README.md.");
  });

  it("a real retrieval with filtered items and counts: one row per record, every field read from it", async () => {
    // No format in the request: a format-scoped stated preference is filtered by name (D35). A deprecated preference is
    // counted (D32), and a references library that cannot be read is counted with no number (D1).
    const scoped = pref(WS_A, { ...stated, category: "captions", name: "TEST upper captions for talking head", value: { captions: { case: "upper" } }, formats: ["talking_head"] });
    const old = pref(WS_A, { ...stated, category: "pacing", name: "TEST old pace", value: { pacing: { rhythm: "slow" } } }, { status: "deprecated" });
    const pkg = await retrieveEditingContext(
      { brandId: WS_A, brief: { prompt: "TEST a video" } },
      { ...deps({ prefs: [scoped, old], techniques: [] }), loadReferences: async () => { throw new Error("TEST outage"); } },
    );
    expect(pkg.filtered.items.length).toBeGreaterThan(0);
    expect(pkg.filtered.counts.length).toBeGreaterThan(0);
    const items = filteredItemRows(pkg.filtered);
    expect(items).toHaveLength(pkg.filtered.items.length);
    items.forEach((r, n) => {
      const x = pkg.filtered.items[n];
      expect(r).toMatchObject({ inventory: x.inventory, stage: FILTER_STAGE[x.stage], library: x.library, kind: FILTER_KIND[x.kind], item: x.name, id: x.entryId ?? "No id", rank: x.rank ? x.rank.replace(/_/g, " ") : "No rank" });
      expect(r.reason).not.toBe("Reason unavailable");
    });
    expect(items).toContainEqual(expect.objectContaining({ inventory: "D35", stage: "Filter", library: "preferences", kind: "Stated preference", item: scoped.name, id: scoped.id, rank: "confirmed preference" }));
    const counts = filteredCountRows(pkg.filtered);
    expect(counts).toHaveLength(pkg.filtered.counts.length);
    counts.forEach((r, n) => {
      const c = pkg.filtered.counts[n];
      expect(r.count).toBe(c.count === null ? "Count unavailable" : c.count.toLocaleString("en-US"));
      expect(r).toMatchObject({ inventory: c.inventory, stage: FILTER_STAGE[c.stage], library: c.library, what: c.what });
    });
    expect(counts).toContainEqual(expect.objectContaining({ inventory: "D1", stage: "Load", library: "references", count: "Count unavailable" }));
    expect(counts).toContainEqual(expect.objectContaining({ inventory: "D32", library: "preferences", what: "preferences that are not active", count: "1" }));
    const s = filteredSummary(pkg.filtered);
    expect(s).toMatch(/^\d+ named items? and \d+ counts? recorded before the decisions; \d+ of the counts could not be known\./);
    expect(s).not.toMatch(/—|\bwe\b/i);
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
