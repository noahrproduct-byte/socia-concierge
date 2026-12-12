// Support levels from the capability map (capabilities.ts deriveSupport, supportClaimIssue, techniqueSupport,
// capabilityBacklog): derived, never over-claimed, and listed for every technique.

import { describe, expect, it } from "vitest";
import { capabilityBacklog, deriveSupport, supportClaimIssue, techniqueSupport } from "./capabilities";
import { techniqueInput, type TechniqueInput } from "./types";
import { SEED_TECHNIQUES } from "./seed/techniques";
import { HELD_BACK } from "./seed/heldBack";

const base = (over: Partial<TechniqueInput> = {}): TechniqueInput => ({
  id: "t-one", name: "TEST", category: "cutting", description: "d", purpose: "p", useCases: ["u"], avoidCases: ["a"],
  evidence: [{ kind: "technical_fact", source: "TEST", ref: "TEST", note: "n" }], evidenceClass: "technical_fact", confidence: "high", ...over,
});

describe("deriveSupport", () => {
  it("reads the level from the capability map", () => {
    expect(deriveSupport({ capabilities: ["text_timing"] }).level).toBe("fully_executable");
    expect(deriveSupport({ capabilities: ["text_timing", "speed_change"] }).level).toBe("partially_executable");
    expect(deriveSupport({ capabilities: ["beat_sync"] }).level).toBe("partially_executable");
    expect(deriveSupport({ capabilities: ["text_follows_shot"] }).level).toBe("not_supported");
    expect(deriveSupport({ capabilities: ["no_such_thing"] }).level).toBe("not_supported");
    expect(deriveSupport({ capabilities: [] }).level).toBe("guidance_only");
  });

  it("counts the capabilities a technique's style needs", () => {
    expect(deriveSupport({ capabilities: [], style: { typography: { position: { x: 0.5, y: 0.5 } } } }).level).toBe("not_supported");
  });
});

describe("a stated support level", () => {
  it("may say less than the map allows, never more; the schema refuses an over-claim", () => {
    expect(supportClaimIssue({ capabilities: ["speed_change"] }, "partially_executable")).toBeNull();
    expect(supportClaimIssue({ capabilities: ["speed_change"] }, "guidance_only")).toBeNull();
    expect(supportClaimIssue({ capabilities: ["speed_change"] }, "fully_executable")).toMatch(/claims more than the capability map allows \("partially_executable": speed_change \(partial\)\)/);
    expect(techniqueInput.safeParse(base({ capabilities: ["text_follows_shot"], support: { level: "partially_executable" } })).success).toBe(false);
    expect(techniqueInput.safeParse(base({ capabilities: ["text_follows_shot"], support: { level: "not_supported", needs: ["text anchored to its shot"] } })).success).toBe(true);
  });

  it("one evaluation basis per evaluation line", () => {
    expect(techniqueInput.safeParse(base({ evaluation: ["a", "b"], evaluationBasis: ["software"] })).success).toBe(false);
    expect(techniqueInput.safeParse(base({ evaluation: ["a", "b"], evaluationBasis: ["software", "human"] })).success).toBe(true);
  });
});

describe("techniqueSupport (the editor capability mapping) and capabilityBacklog", () => {
  const all = [...SEED_TECHNIQUES, ...HELD_BACK].map((s) => s.technique);
  const rows = techniqueSupport(all);

  it("lists every technique once, by id, with its derived level and its gaps", () => {
    expect(rows.map((r) => r.id)).toEqual(all.map((t) => t.id).sort());
    const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
    expect(byId["text-time-to-read"]).toMatchObject({ level: "fully_executable", missing: [], limited: [] });
    expect(byId["cuts-on-the-beat"]).toMatchObject({ level: "partially_executable", limited: [expect.objectContaining({ id: "beat_sync", status: "verify" })] });
    expect(byId["filming-direction-names-spot-and-camera"].level).toBe("guidance_only");
    expect(byId["change-one-element"]).toMatchObject({ level: "not_supported", missing: [expect.objectContaining({ id: "text_follows_shot" })] });
  });

  it("the backlog names each missing capability with the techniques that need it, most needed first", () => {
    const backlog = capabilityBacklog(rows);
    expect(backlog.length).toBeGreaterThan(0);
    for (let i = 1; i < backlog.length; i++) expect(backlog[i - 1].neededBy.length).toBeGreaterThanOrEqual(backlog[i].neededBy.length);
    expect(backlog.find((b) => b.capability === "text_follows_shot")?.neededBy).toContain("change-one-element");
  });
});
