// The clip card asks for the footage's content format (analysis.ts clipCard `format`) only when the decision step is
// on for the account. With it off the request is byte for byte main's: the hashes below were written by THIS test at
// main a8a8d65f, on branch ws-final-a before any change to analysis.ts (the file was added first and run once).
// @/lib/anthropic is mocked: no model is called. Every record is synthetic ("TEST").

import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("@/lib/anthropic", async (orig) => ({ ...(await orig<Record<string, unknown>>()), anthropic: { messages: { create: (...a: unknown[]) => h.create(...a) } }, modelFor: () => "claude-sonnet-5-5", effortFor: () => ({}) }));
vi.mock("@/lib/aiUsage", () => ({ recordAiUsage: () => undefined }));

import { clipCard, type AccountContext, type ClipInput } from "./analysis";

const ACCT: AccountContext = { niche: "TEST cafe", location: null, goals: null, brand: null, ownerId: "u-test" };
const CLIP = {
  id: "c-test", position: 0, name: "TEST clip.mp4", durationSec: 12, recordedAt: null,
  facts: null, transcript: null, frames: [{ t: 1, url: "https://example.test/f1.jpg" }, { t: 6, url: "https://example.test/f2.jpg" }],
} as unknown as ClipInput;
const ANSWER = { subject: "TEST", setting: "TEST", action: "TEST", people: "one", moments: [], speech: { present: false, summary: "", hookLine: "" }, quality: { visual: "ok", audio: "ok", notes: [] }, tags: [], openerCandidate: false };

async function sent(opts?: object, answer: object = ANSWER) {
  h.create.mockReset();
  h.create.mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(answer) }], usage: {} });
  const card = await clipCard(CLIP, ACCT, opts as never);
  const params = h.create.mock.calls[0][0];
  return { card, params, hash: createHash("sha256").update(JSON.stringify(params)).digest("hex") };
}

describe("the clip card request is main's unless the format is asked for", () => {
  it("no options and cache on: main's bytes", async () => {
    expect((await sent()).hash).toBe("f8e8ec7bf3f8c032605f21def1b2c546fbb9f046729b1113dcaf5e234c19825f");
    expect((await sent({ cache: true })).hash).toBe("0d5df49b9fc7faf1a5e25a77cd98edc7b1fde463f077bffdb86805b5acb3063a");
  });
  it("format off: main's bytes, and no format on the card", async () => {
    const a = await sent({ format: false }, { ...ANSWER, format: "pov" });
    expect(a.hash).toBe("f8e8ec7bf3f8c032605f21def1b2c546fbb9f046729b1113dcaf5e234c19825f");
    expect(a.card.format).toBeUndefined();
    expect((await sent({ cache: true, format: false })).hash).toBe("0d5df49b9fc7faf1a5e25a77cd98edc7b1fde463f077bffdb86805b5acb3063a");
  });
});

describe("with the decision step on, the same call also reads the clip's format", () => {
  it("one more rule and one more required field; a format of the list is kept, anything else is none", async () => {
    const on = await sent({ format: true }, { ...ANSWER, format: "restaurant" });
    expect(h.create).toHaveBeenCalledTimes(1);
    expect(on.params.system).toMatch(/\nformat: which one of these kinds of video this clip is/);
    const schema = on.params.output_config.format.schema;
    expect(schema.required).toContain("format");
    expect(schema.properties.format.enum).toContain("unclear");
    expect(on.card.format).toBe("restaurant");
    expect((await sent({ format: true }, { ...ANSWER, format: "unclear" })).card.format).toBeUndefined();
    expect((await sent({ format: true }, { ...ANSWER, format: "vlog" })).card.format).toBeUndefined();
  });
});
