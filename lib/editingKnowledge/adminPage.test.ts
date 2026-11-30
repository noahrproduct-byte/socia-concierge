// The admin editing knowledge page (app/(app)/admin/editing-knowledge): who may
// open it, what the query string may set, and what the loader says when it
// cannot read. No database. The page itself (a .tsx file) cannot be imported
// by vitest here (tsconfig jsx "preserve"), so its access decision lives in
// adminPageAccess, which the page calls before reading anything, and that is
// what is tested. The page was not opened in a browser.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { adminPageAccess, loadEditingKnowledgeAdmin, parseAdminInputs } from "./admin";
import { WS_A } from "./testFixtures";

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

describe("left out for length", () => {
  it("the admin view lists budget.omitted with part, rank and reason, and only the admin page draws it", () => {
    const src = readFileSync(join(process.cwd(), "components/admin/EditingKnowledgeView.tsx"), "utf8");
    expect(src).toContain(`title="Left out for length"`);
    expect(src).toContain("pkg.budget.omitted.map(");
    for (const field of ["PART_NAME[o.part]", "o.rank", "OMIT_REASON[o.reason]"]) expect(src).toContain(field);
    expect(src).not.toContain("—");
    const page = readFileSync(join(process.cwd(), "app/(app)/admin/editing-knowledge/page.tsx"), "utf8");
    expect(page).toContain("EditingKnowledgeView");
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
