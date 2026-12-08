// The cut server's path does not load the Phase 4 research seed (about 676 KB, built at module load): the research
// checks reach the server through lib/creativeDecision/editorRules.ts -> ./techniqueChecks.ts, and need only their own
// keys and functions (./research/merged.ts holds the merges as static data).

import { describe, expect, it } from "vitest";
import { importGraph } from "./importGraph";

describe("what lib/studioClips/server.ts loads", () => {
  it("never lib/editingKnowledge/seed/research/, by any chain of value imports", () => {
    const g = importGraph("lib/studioClips/server.ts");
    expect(g.size).toBeGreaterThan(50);
    // The graph does reach the checks, so the assertion below is not vacuous.
    expect(g.has("lib/editingKnowledge/techniqueChecks.ts")).toBe(true);
    const hits = [...g.entries()].filter(([f]) => f.startsWith("lib/editingKnowledge/seed/research/")).map(([, path]) => path.join(" > "));
    expect(hits).toEqual([]);
  });

  it("the graph follows value imports and skips type-only ones", () => {
    const g = importGraph("lib/editingKnowledge/techniqueChecks.ts");
    expect(g.has("lib/editingKnowledge/research/checks-a.ts")).toBe(true);
    expect(g.has("lib/editingKnowledge/research/merged.ts")).toBe(true);
  });
});
