// The cut's answer schema stays under the API's grammar limit with every switch combination SOCIA sends, and with the
// craft guide on the reading of the person's own words is asked for beside the cut. @/lib/anthropic is mocked: no model
// is called here. The limit was measured on 2026-12-20 with small probes against the API (the founder ad failed in
// production with "The compiled grammar is too large"): the director's and the craft guide's fields together, 58
// properties, passed, and one more property of any type failed; the director's fields with the decision field (look
// asks included), 59 properties, passed; the craft guide's fields with the decision field, 69 to 77, failed. A count
// of properties is not the API's measure (59 passed in one shape and failed in another), so each shape is held to the
// largest of its own that passed.
import { beforeEach, describe, expect, it, vi } from "vitest";

const create = vi.fn();
vi.mock("@/lib/anthropic", () => ({ anthropic: { messages: { create: (...a: unknown[]) => create(...a) } }, modelFor: (t: string) => `model-${t}`, effortFor: () => ({}) }));
vi.mock("@/lib/aiUsage", () => ({ recordAiUsage: () => undefined }));

import { cutAnswerSchema, decisionApart, opportunityEdl } from "./analysis";
import { FIXTURE_ACCT, FIXTURE_BRIEF, FIXTURE_CLIPS, FIXTURE_OPP } from "./opportunityEdl.fixtures";
import { DECISION_ANSWER_RULES, DECISION_ANSWER_SCHEMA, DECISION_ANSWER_SCHEMA_LOOK } from "@/lib/creativeDecision/answer";

/** The largest answer that compiled in the probes: with the craft guide's fields, and without them. */
const PASSED = { craft: 58, other: 59 };
function properties(s: unknown): number {
  const o = s as { properties?: Record<string, unknown>; items?: unknown } | null;
  if (!o || typeof o !== "object") return 0;
  return Object.values(o.properties ?? {}).reduce<number>((n, v) => n + 1 + properties(v), 0) + properties(o.items);
}

type Params = { model: string; output_config: { format: { schema: { properties: Record<string, unknown> } } }; messages: { content: { type: string; text?: string }[] }[] };
const reply = (json: unknown) => ({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(json) }], usage: {} });
const cutJson = { segments: [], read: { kind: "talking_head", carrier: "words" } };
const reading = { style: "none", asks: [{ target: "captions", operation: "change", scope: "whole", quote: "bold captions" }] };
const isReading = (p: Params) => p.model === "model-studio_decision";

describe("the cut's answer and the API's grammar limit", () => {
  it("every combination SOCIA sends stays within what compiled", () => {
    for (const direct of [false, true]) for (const craft of [false, true]) for (const decide of [false, true]) for (const look of [false, true]) {
      const inline = decide && !decisionApart({ craft, decide });
      expect(properties(cutAnswerSchema({ direct, craft, decide: inline, look: inline && look })), JSON.stringify({ direct, craft, decide, look })).toBeLessThanOrEqual(craft ? PASSED.craft : PASSED.other);
    }
    // The reason the field moves out: inside, with the craft guide, it goes over.
    expect(properties(cutAnswerSchema({ direct: true, craft: true, decide: true, look: false }))).toBeGreaterThan(PASSED.craft);
  });
  it("the field moves out only with the craft guide and the decision step both on", () => {
    expect([decisionApart({ craft: true, decide: true }), decisionApart({ craft: true, decide: false }), decisionApart({ craft: false, decide: true })]).toEqual([true, false, false]);
  });
});

describe("with the craft guide on, the person's words are read beside the cut", () => {
  beforeEach(() => {
    vi.stubEnv("STUDIO_CRAFT", "1");
    create.mockReset();
    create.mockImplementation(async (p: Params) => (isReading(p) ? reply(reading) : reply(cutJson)));
  });

  it("two calls: the cut without the field, and the reading with its rules and the brief; the answer carries the reading", async () => {
    const { raw } = await opportunityEdl(FIXTURE_OPP, FIXTURE_CLIPS, FIXTURE_ACCT, undefined, FIXTURE_BRIEF, null, undefined, { decisionStep: true, lookAsks: true });
    const sent = create.mock.calls.map((c) => c[0] as Params);
    expect(sent).toHaveLength(2);
    const cut = sent.find((p) => !isReading(p))!, read = sent.find(isReading)!;
    expect(cut.output_config.format.schema.properties.decision).toBeUndefined();
    expect(cut.messages[0].content.map((c) => c.text ?? "").join("")).not.toContain(DECISION_ANSWER_RULES);
    expect(read.output_config.format.schema).toEqual(DECISION_ANSWER_SCHEMA_LOOK);
    const text = read.messages[0].content[0].text!;
    expect(text).toContain(DECISION_ANSWER_RULES);
    expect(text).toContain(FIXTURE_BRIEF.trim());
    expect((raw as { decision?: unknown }).decision).toEqual(reading);
  });

  it("without the look asks, the reading's schema is the plain one", async () => {
    await opportunityEdl(FIXTURE_OPP, FIXTURE_CLIPS, FIXTURE_ACCT, undefined, FIXTURE_BRIEF, null, undefined, { decisionStep: true });
    expect((create.mock.calls.map((c) => c[0] as Params).find(isReading)!).output_config.format.schema).toEqual(DECISION_ANSWER_SCHEMA);
  });

  it("a reading that fails leaves the field out and still returns the cut", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    create.mockImplementation(async (p: Params) => { if (isReading(p)) throw new Error("overloaded"); return reply(cutJson); });
    const { raw } = await opportunityEdl(FIXTURE_OPP, FIXTURE_CLIPS, FIXTURE_ACCT, undefined, FIXTURE_BRIEF, null, undefined, { decisionStep: true });
    expect(raw.segments).toEqual([]);
    expect((raw as { decision?: unknown }).decision).toBeUndefined();
  });

  it("no decision step, or no brief: one call, as before", async () => {
    await opportunityEdl(FIXTURE_OPP, FIXTURE_CLIPS, FIXTURE_ACCT, undefined, FIXTURE_BRIEF, null, undefined);
    await opportunityEdl(FIXTURE_OPP, FIXTURE_CLIPS, FIXTURE_ACCT, undefined, null, null, undefined, { decisionStep: true });
    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.calls.map((c) => c[0] as Params).some(isReading)).toBe(false);
  });
});
