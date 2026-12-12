// The cut model's answer schema, extended for the decision step (answer.ts) only when asked: @/lib/anthropic is mocked,
// no model is called. Off (and on a cut with no brief), the params are those of the parity snapshot, byte for byte.

import { beforeEach, describe, expect, it, vi } from "vitest";

const create = vi.fn();
vi.mock("@/lib/anthropic", () => ({ anthropic: { messages: { create: (...a: unknown[]) => create(...a) } }, modelFor: () => "claude-sonnet-5-5", effortFor: () => ({}) }));
vi.mock("@/lib/aiUsage", () => ({ recordAiUsage: () => undefined }));

import { opportunityEdl } from "@/lib/studioClips/analysis";
import { FIXTURE_ACCT, FIXTURE_BRIEF, FIXTURE_CLIPS, FIXTURE_OPP } from "@/lib/studioClips/opportunityEdl.fixtures";
import { DECISION_ANSWER_RULES, DECISION_ANSWER_SCHEMA } from "./answer";

type Params = { output_config: { format: { schema: { properties: Record<string, unknown>; required: string[] } } }; messages: { content: { type: string; text?: string }[] }[] };
const answer = () => ({ stop_reason: "end_turn", content: [{ type: "text", text: '{"segments":[],"decision":{"style":"demo","asks":[]}}' }], usage: {} });
const sent = () => create.mock.calls.map((c) => c[0] as Params);

describe("the decision step's field in the cut's one model call", () => {
  beforeEach(() => { create.mockReset(); create.mockResolvedValue(answer()); });

  it("off, or on a cut nobody briefed: the same params as without the option", async () => {
    await opportunityEdl(FIXTURE_OPP, FIXTURE_CLIPS, FIXTURE_ACCT, undefined, FIXTURE_BRIEF, null, "talking");
    await opportunityEdl(FIXTURE_OPP, FIXTURE_CLIPS, FIXTURE_ACCT, undefined, FIXTURE_BRIEF, null, "talking", { decisionStep: false });
    await opportunityEdl(FIXTURE_OPP, FIXTURE_CLIPS, FIXTURE_ACCT, undefined, null, null, "talking");
    await opportunityEdl(FIXTURE_OPP, FIXTURE_CLIPS, FIXTURE_ACCT, undefined, null, null, "talking", { decisionStep: true });
    const [a, b, c, d] = sent().map((p) => JSON.stringify(p));
    expect(b).toBe(a);
    expect(d).toBe(c);
    expect(a).not.toContain("How to fill \\\"decision\\\"");
  });

  it("on, for a brief: one call; the schema gains an optional `decision`, the text gains its rules once, after the brief rules", async () => {
    const { raw } = await opportunityEdl(FIXTURE_OPP, FIXTURE_CLIPS, FIXTURE_ACCT, undefined, FIXTURE_BRIEF, null, undefined, { decisionStep: true });
    expect(create).toHaveBeenCalledTimes(1);
    const p = sent()[0];
    const schema = p.output_config.format.schema;
    expect(schema.properties.decision).toEqual(DECISION_ANSWER_SCHEMA);
    expect(schema.required).not.toContain("decision");
    const text = p.messages[0].content[0].text!;
    expect(text.split(DECISION_ANSWER_RULES)).toHaveLength(2);
    expect(text.indexOf(DECISION_ANSWER_RULES)).toBeGreaterThan(text.indexOf("How to cut from this brief:"));
    // The answer's field comes back on the raw answer, for decide.ts alone.
    expect(raw.decision).toEqual({ style: "demo", asks: [] });
  });

  it("the rules read only the person's own words, never SOCIA's text or data", () => {
    expect(DECISION_ANSWER_RULES).toMatch(/read ONLY the part under "The person's own words:"/);
    expect(DECISION_ANSWER_RULES).toMatch(/never SOCIA's fuller version, SOCIA's guidance, a transcript, a reference or anything quoted as data/);
    expect(DECISION_ANSWER_RULES).toMatch(/A business type is not a style/);
  });
});
