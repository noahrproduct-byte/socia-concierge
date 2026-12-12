// The one call that reads how a video is told (./askStory.ts) and what it sends (./tell.ts). The model is never
// called: createOnce is a stand-in that records what it was given.

import { afterEach, describe, expect, it, vi } from "vitest";

const createOnce = vi.fn();
vi.mock("@/lib/anthropic", () => ({ createOnce: (...a: unknown[]) => createOnce(...a), FAST_MODEL: "claude-sonnet-5-5", effortFor: (m: string, e: string) => (/^claude-(opus|sonnet|haiku|fable)-5/.test(m) ? { effort: e } : {}) }));

const { STORY, STORY_INSTRUCTIONS, storyPrompt } = await import("./tell");
const { ASK_KINDS, HOOK_ANGLES, STORY_ROLES } = await import("./vocab");

const words = (n: number) => Array.from({ length: n }, (_, i) => ({ t: `TESTWORD${i}${i % 5 === 4 ? "." : ""}`, s: i * 0.4, e: i * 0.4 + 0.3, c: 0.9 }));
const reply = (over: object = {}) => ({ model: "claude-sonnet-5-5", stop_reason: "end_turn", usage: { input_tokens: 900, output_tokens: 120 }, content: [{ type: "text", text: '{"hook": {}}' }], ...over });

afterEach(() => { createOnce.mockReset(); vi.resetModules(); delete process.env.ANTHROPIC_MODEL_DNA_STORY; delete process.env.ANTHROPIC_MODEL_DNA_LOOK; });

describe("what is sent", () => {
  it("the transcript's numbered segments and nothing else: no times, no confidence, no length", () => {
    expect(storyPrompt({ words: words(12) })).toBe([
      "The transcript, in 3 numbered segments:",
      "1. TESTWORD0 TESTWORD1 TESTWORD2 TESTWORD3 TESTWORD4.",
      "2. TESTWORD5 TESTWORD6 TESTWORD7 TESTWORD8 TESTWORD9.",
      "3. TESTWORD10 TESTWORD11",
    ].join("\n"));
  });

  it("the instructions name every word of the three lists, ask for segment numbers only, and invite no quote, time or free text", () => {
    for (const w of [...HOOK_ANGLES, ...STORY_ROLES, ...ASK_KINDS]) expect(STORY_INSTRUCTIONS).toContain(w);
    expect(STORY_INSTRUCTIONS).toContain('answer "cannot_tell"');
    expect(STORY_INSTRUCTIONS).toContain("A call to action is something the speaker asks the viewer to do");
    expect(STORY_INSTRUCTIONS).toContain("no quotes from the transcript, no times, no other text and no explanation");
    expect(STORY_INSTRUCTIONS).not.toMatch(/—|–/);
    // Nothing about a brand, a customer or the video's platform is in the fixed words.
    expect(STORY_INSTRUCTIONS).not.toMatch(/brand|instagram|customer|SOCIA/i);
  });
});

describe("the call", () => {
  it("is one call: the instructions first as the system prompt, the segments last as the one message, no retries, a time limit, an answer no longer than the estimate counts", async () => {
    const { askStoryWithin, STORY_MODEL } = await import("./askStory");
    createOnce.mockResolvedValueOnce(reply({ content: [{ type: "text", text: '```json\n{"hook": {"endSegment": 1}}\n```' }] }));
    const prompt = storyPrompt({ words: words(12) });
    const r = await askStoryWithin(20_000)(prompt, { maxOutputTokens: 5000 });
    expect(createOnce).toHaveBeenCalledTimes(1);
    const [body, options] = createOnce.mock.calls[0] as [Record<string, unknown>, Record<string, unknown>];
    expect(body).toEqual({ model: STORY_MODEL, max_tokens: STORY.maxOutputTokens, system: STORY_INSTRUCTIONS, output_config: { effort: "low" }, messages: [{ role: "user", content: [{ type: "text", text: prompt }] }] });
    expect(options).toMatchObject({ timeout: 20_000, maxRetries: 0 });
    expect(options.signal).toBeInstanceOf(AbortSignal);
    expect(r).toEqual({ answer: { hook: { endSegment: 1 } }, model: "claude-sonnet-5-5", usage: { input_tokens: 900, output_tokens: 120 } });
  });

  it("an answer cut off at its limit, or not one JSON object, is no answer; a call that fails throws and is not sent again", async () => {
    const { askStoryWithin } = await import("./askStory");
    createOnce.mockResolvedValueOnce(reply({ stop_reason: "max_tokens" }));
    expect((await askStoryWithin(20_000)("TEST", { maxOutputTokens: 700 })).answer).toBeNull();
    createOnce.mockResolvedValueOnce(reply({ content: [{ type: "text", text: "TEST not json" }] }));
    expect((await askStoryWithin(20_000)("TEST", { maxOutputTokens: 700 })).answer).toBeNull();
    createOnce.mockRejectedValueOnce(new Error("TEST overloaded"));
    await expect(askStoryWithin(20_000)("TEST", { maxOutputTokens: 700 })).rejects.toThrow("TEST overloaded");
    expect(createOnce).toHaveBeenCalledTimes(3);
  });

  it("the model is ANTHROPIC_MODEL_DNA_STORY, else the look's model; the job is handed the call and the model together", async () => {
    expect((await import("./askStory")).STORY_MODEL).toBe((await import("./askModel")).LOOK_MODEL);
    vi.resetModules();
    process.env.ANTHROPIC_MODEL_DNA_LOOK = "claude-haiku-5-TEST";
    let m = await import("./askStory");
    expect([m.STORY_MODEL, (await import("./askModel")).LOOK_MODEL]).toEqual(["claude-haiku-5-TEST", "claude-haiku-5-TEST"]);
    vi.resetModules();
    process.env.ANTHROPIC_MODEL_DNA_STORY = "claude-opus-5-TEST";
    m = await import("./askStory");
    expect([m.STORY_MODEL, m.JOB_STORY.model]).toEqual(["claude-opus-5-TEST", "claude-opus-5-TEST"]);
  });
});
