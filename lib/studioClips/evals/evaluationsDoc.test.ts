// The generated parts of docs/editing-knowledge/EVALUATIONS.md match the code (evaluationsDoc.ts). No model call.
// After a change to the cases, the knowledge or the block: UPDATE_EVAL_DOC=1 npx vitest run lib/studioClips/evals/evaluationsDoc.test.ts
import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { withGenerated } from "./evaluationsDoc";

const DOC = new URL("../../../docs/editing-knowledge/EVALUATIONS.md", import.meta.url);

describe("EVALUATIONS.md", () => {
  it("prints the run levels and the exact knowledge each case's model receives, as the code makes them", async () => {
    const now = readFileSync(DOC, "utf8");
    const want = await withGenerated(now);
    if (process.env.UPDATE_EVAL_DOC === "1" && want !== now) writeFileSync(DOC, want);
    else expect(now, "run UPDATE_EVAL_DOC=1 npx vitest run lib/studioClips/evals/evaluationsDoc.test.ts").toBe(want);
  }, 60_000);
});
