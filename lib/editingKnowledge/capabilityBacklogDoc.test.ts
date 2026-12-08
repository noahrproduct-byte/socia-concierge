// docs/editing-knowledge/CAPABILITY-BACKLOG.md is exactly what the capability map and the library say (generated, in
// the coverage table's style).

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CAPABILITIES } from "./capabilities";
import { capabilityBacklogDoc } from "./capabilityBacklogDoc";

const DOC = join(process.cwd(), "docs", "editing-knowledge", "CAPABILITY-BACKLOG.md");

describe("docs/editing-knowledge/CAPABILITY-BACKLOG.md", () => {
  it("is the generated backlog exactly (UPDATE_BACKLOG_DOC=1 rewrites it)", () => {
    const want = capabilityBacklogDoc();
    if (process.env.UPDATE_BACKLOG_DOC === "1") writeFileSync(DOC, want);
    expect(readFileSync(DOC, "utf8"), "run UPDATE_BACKLOG_DOC=1 npx vitest run lib/editingKnowledge/capabilityBacklogDoc.test.ts").toBe(want);
  });

  it("names every capability the map marks not supported, once", () => {
    const doc = capabilityBacklogDoc();
    for (const [id, c] of Object.entries(CAPABILITIES)) {
      const rows = doc.split("\n").filter((l) => l.startsWith(`| \`${id}\` |`));
      expect(rows.length, id).toBe(c.status === "none" ? 1 : 0);
    }
  });
});
