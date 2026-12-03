import { describe, expect, it } from "vitest";
import { pref, stated, WS_A } from "@/lib/editingKnowledge/testFixtures";
import { answerFor, answerView, answers } from "./answers";

const pace = (over: object = {}, row: object = {}) => pref(WS_A, { ...stated, category: "pacing", name: "TEST A cuts a minute", value: { pacing: { cutsPerMin: { min: 20, max: 30 } } }, ...over }, row);

describe("the customer's answer to a pattern is a preference of theirs about exactly that thing", () => {
  it("a stated or rejected preference for the whole brand that speaks to that path and nothing else", () => {
    expect(answers(pace(), "pacing.cutsPerMin")).toBe(true);
    expect(answers(pace({ kind: "rejected" }), "pacing.cutsPerMin")).toBe(true);
    expect(answers(pace(), "pacing.avgShotSec")).toBe(false);
  });

  it("not one SOCIA only observed or inferred, not one for a project, a format or a platform, not one that is no longer used, not one that says more", () => {
    expect(answers(pace({ kind: "observed", confidence: "low" }), "pacing.cutsPerMin")).toBe(false);
    expect(answers(pace({ kind: "inferred", confidence: "low" }), "pacing.cutsPerMin")).toBe(false);
    expect(answers(pace({ kind: "temporary", projectId: "11111111-5555-4000-8000-000000000001" }), "pacing.cutsPerMin")).toBe(false);
    expect(answers(pace({ formats: ["talking_head"] }), "pacing.cutsPerMin")).toBe(false);
    expect(answers(pace({ platforms: ["instagram"] }), "pacing.cutsPerMin")).toBe(false);
    for (const status of ["removed", "deprecated", "superseded"] as const) expect(answers(pace({}, { status }), "pacing.cutsPerMin"), status).toBe(false);
    expect(answers(pace({ value: { pacing: { cutsPerMin: { min: 20, max: 30 }, rhythm: "fast" } } }), "pacing.cutsPerMin")).toBe(false);
    expect(answers(pace({ value: { pacing: {} } }), "pacing.cutsPerMin")).toBe(false);
  });

  it("of two, the one changed last, the same way whatever order they come in; none is no answer", () => {
    const older = pace({}, { updatedAt: "2026-12-01T00:00:00.000Z" });
    const newer = pace({ kind: "rejected" }, { updatedAt: "2026-12-02T00:00:00.000Z" });
    const other = pace({ value: { pacing: { avgShotSec: { min: 1, max: 2 } } } });
    for (const list of [[older, newer, other], [other, newer, older]]) expect(answerFor("pacing.cutsPerMin", list)?.id).toBe(newer.id);
    const [a, b] = [pace({}, { updatedAt: "2026-12-02T00:00:00.000Z" }), pace({}, { updatedAt: "2026-12-02T00:00:00.000Z" })];
    expect(answerFor("pacing.cutsPerMin", [a, b])?.id).toBe(answerFor("pacing.cutsPerMin", [b, a])?.id);
    expect(answerFor("pacing.cutsPerMin", [other])).toBeNull();
    expect(answerFor("pacing.cutsPerMin", [])).toBeNull();
    expect([answerView(newer), answerView(older), answerView(null)]).toEqual([{ preferenceId: newer.id, standing: "rejected" }, { preferenceId: older.id, standing: "stated" }, null]);
  });
});
