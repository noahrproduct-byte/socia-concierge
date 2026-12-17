// The cut's model call with the director on: its fields and rules asked for, its answer made the editor's own, in one call.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const create = vi.fn();
vi.mock("@/lib/anthropic", () => ({ anthropic: { messages: { create: (...a: unknown[]) => create(...a) } }, modelFor: () => "claude-sonnet-5-5", effortFor: () => ({}) }));
vi.mock("@/lib/aiUsage", () => ({ recordAiUsage: () => undefined }));
import { opportunityEdl } from "./analysis";
import { FIXTURE_ACCT, FIXTURE_BRIEF, FIXTURE_CLIPS, FIXTURE_OPP } from "./opportunityEdl.fixtures";

const segment = { clipId: "c", in: 0, out: 4, move: "push_in", intent: { hold: "", join: "", move: "the price is the point", speed: "" } };
beforeEach(() => { create.mockReset(); create.mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ segments: [segment] }) }], usage: {} }); });
afterEach(() => vi.unstubAllEnvs());
const ask = () => opportunityEdl(FIXTURE_OPP, FIXTURE_CLIPS, FIXTURE_ACCT, undefined, FIXTURE_BRIEF, null, "talking");

it("off: none of it is asked for, and the answer is passed on as it came", async () => {
  const { raw } = await ask();
  expect(JSON.stringify(create.mock.calls[0][0])).not.toMatch(/You are the director of this video|push_in/);
  expect(raw.segments[0]).toEqual(segment);
});
it("on: one call, with the fields required and the move made the editor's own motion", async () => {
  vi.stubEnv("STUDIO_DIRECTOR", "1");
  const { raw } = await ask();
  expect(create).toHaveBeenCalledTimes(1);
  const p = create.mock.calls[0][0] as { output_config: { format: { schema: { properties: Record<string, { items: { required: string[] } }> } } } };
  expect(JSON.stringify(p)).toContain("You are the director of this video");
  expect(p.output_config.format.schema.properties.segments.items.required).toEqual(expect.arrayContaining(["move", "intent"]));
  expect(p.output_config.format.schema.properties.text.items.required).toContain("said");
  expect(raw.segments[0]).toMatchObject({ intent: { move: "the price is the point" }, motion: { zoom: { from: 1, to: 1.12 } } });
});
