// The seed's entries sent to the model as text are pinned (added at the Phase 4 integration step, 2026-12-07). A text
// entry's content and its seed version reach the model: the seed SQL raises a stored row's `version` when the seed
// version rises, and the knowledge block prints `v<version>` (contextBlock.ts techniqueLine). So a change to a text
// entry changes what a cut's model reads, and must be made on purpose, with the paid evaluation that goes with it.
//
// The digest is of main's text entries at 245bbd28 (34 sent as text and SOCIA's own 2 combinations, which have no reach):
// for each, its id, its seed version and a SHA-256 of its technique, in seed order. Research entries are left out.
// To change a text entry deliberately: make the change, raise its seedVersion, then replace PINNED below with the
// digest this test prints, and say in the pull request which entries changed and why.

import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { SEED_TECHNIQUES } from "./techniques";
import { RESEARCH_TECHNIQUES } from "./research/index";

const PINNED = { entries: 36, digest: "e3a7c7997e5b730f27419fdaa83248cd58b1e9d3fe9c89d794e94e303364a7c8" };

const sha = (x: string) => createHash("sha256").update(x).digest("hex");

describe("the seed's text entries", () => {
  it("are exactly main's: same ids, seed versions and content (update PINNED only on purpose)", () => {
    const research = new Set(RESEARCH_TECHNIQUES.map((s) => s.technique.id));
    const rows = SEED_TECHNIQUES.filter((s) => (s.technique.reach ?? "text") === "text" && !research.has(s.technique.id))
      .map((s) => [s.technique.id, s.seedVersion, sha(JSON.stringify(s.technique))]);
    expect({ entries: rows.length, digest: sha(JSON.stringify(rows)) }).toEqual(PINNED);
  });
});
