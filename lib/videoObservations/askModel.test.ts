// What is taken from a model's reply before anything is kept (lib/videoObservations/askModel.ts answerFrom). Pure:
// the model is not called here, or anywhere in the tests.

import { describe, expect, it, vi } from "vitest";

const retrying = vi.fn(async () => { throw new Error("TEST the client that asks again is never used for a look"); });
const once = vi.fn();
vi.mock("@/lib/anthropic", () => ({ anthropic: { messages: { create: retrying, stream: retrying } }, createOnce: (...a: unknown[]) => once(...a), FAST_MODEL: "claude-sonnet-5-5", effortFor: () => ({}) }));
const { answerFrom, LOOK_MODEL, askAboutStills, askAboutStillsWithin, REAL_LOOK, JOB_LOOK } = await import("./askModel");
const { LOOK } = await import("./look");

describe("a model's reply", () => {
  it("is one JSON object, with a fence taken off if it came in one", () => {
    expect(answerFrom("end_turn", '{"hasText": false, "elements": []}')).toEqual({ hasText: false, elements: [] });
    expect(answerFrom("end_turn", '  ```json\n{"hasText": true, "elements": []}\n```  ')).toEqual({ hasText: true, elements: [] });
    expect(answerFrom(undefined, '```\n{"a": 1}\n```')).toEqual({ a: 1 });
  });

  it("that was cut off, is empty, is not an object, or is an object with words around it is no answer: nothing is repaired or guessed", () => {
    expect(answerFrom("max_tokens", '{"hasText": true, "elements": []}')).toBeNull();
    for (const text of [null, undefined, "", "   ", "The captions are bold.", '[{"a": 1}]', '{"hasText": true, "elements": [', 'Here it is: {"hasText": false, "elements": []}', '{"hasText": false, "elements": []} Hope that helps.', "{not json}"]) expect(answerFrom("end_turn", text), String(text)).toBeNull();
  });

  it("is asked of the faster model unless a setting says otherwise", () => {
    expect(LOOK_MODEL).toBe("claude-sonnet-5-5");
  });
});

describe("the call itself, with a stand-in for the client", () => {
  const frames = [{ atSec: 0.2, media_type: "image/jpeg" as const, data: "VEVTVA==" }, { atSec: 2, media_type: "image/jpeg" as const, data: "VEVTVA==" }];
  const cutOff = { model: "claude-sonnet-5-5", stop_reason: "max_tokens", usage: { input_tokens: 3000, output_tokens: 3000 }, content: [{ type: "text", text: '{"hasText": true, "elements": [' }] };

  it("is sent exactly once, even when the answer is cut off: never through the client that asks again with more room", async () => {
    for (const ask of [askAboutStills, askAboutStillsWithin(60_000), REAL_LOOK.ask]) {
      once.mockReset();
      once.mockResolvedValue(cutOff);
      const said = await ask("TEST prompt", frames);
      // The cut-off answer is no answer, and the usage is that one call's.
      expect(said).toEqual({ answer: null, model: "claude-sonnet-5-5", usage: { input_tokens: 3000, output_tokens: 3000 } });
      expect(once).toHaveBeenCalledTimes(1);
      const [body, options] = once.mock.calls[0] as [{ max_tokens: number; stream?: boolean; messages: { content: { type: string }[] }[] }, { maxRetries: number }];
      expect([body.max_tokens, body.stream, body.messages[0].content.map((c) => c.type), options.maxRetries]).toEqual([LOOK.maxOutputTokens, undefined, ["image", "image", "text"], 0]);
    }
    expect(retrying).not.toHaveBeenCalled();
  });

  it("for a job, is given a time limit that ends the whole call, not only the wait for its first bytes", async () => {
    once.mockReset();
    once.mockResolvedValue({ ...cutOff, stop_reason: "end_turn", content: [{ type: "text", text: '{"hasText": false, "elements": []}' }] });
    await askAboutStillsWithin(42_000)("TEST prompt", frames);
    await askAboutStillsWithin(10)("TEST prompt", frames);
    const options = once.mock.calls.map((c) => c[1] as { timeout: number; maxRetries: number; signal: AbortSignal });
    expect(options.map((o) => [o.timeout, o.maxRetries, o.signal instanceof AbortSignal, o.signal.aborted])).toEqual([[42_000, 0, true, false], [1_000, 0, true, false]]);
    // The signal that was handed to the call is the one that ends it, at the time given and not before: a call
    // that only ever ends when its signal fires is ended a second after it began (the shortest limit there is).
    once.mockReset();
    once.mockImplementation((_body: unknown, o: { signal: AbortSignal }) => new Promise((_res, rej) => o.signal.addEventListener("abort", () => rej(new Error("TEST ended by its signal")))));
    const began = Date.now();
    await expect(askAboutStillsWithin(1_000)("TEST prompt", frames)).rejects.toThrow("TEST ended by its signal");
    const took = Date.now() - began;
    expect(took).toBeGreaterThanOrEqual(900);
    expect(took).toBeLessThan(3_000);
    // The pair a job is handed: the model that is asked, and the call with the time limit it is given.
    expect([JOB_LOOK.model, REAL_LOOK.model]).toEqual([LOOK_MODEL, LOOK_MODEL]);
    once.mockReset();
    once.mockResolvedValue({ ...cutOff, stop_reason: "end_turn", content: [{ type: "text", text: '{"hasText": false, "elements": []}' }] });
    await JOB_LOOK.askWithin(33_000)("TEST prompt", frames);
    const [body, given] = once.mock.calls[0] as [{ model: string }, { timeout: number; maxRetries: number; signal: AbortSignal }];
    expect([body.model, given.timeout, given.maxRetries, given.signal instanceof AbortSignal]).toEqual([LOOK_MODEL, 33_000, 0, true]);
    // A call that is stopped throws, and the caller is told (a look writes that as a failed try).
    once.mockRejectedValue(new Error("TEST Request timed out."));
    await expect(askAboutStillsWithin(42_000)("TEST prompt", frames)).rejects.toThrow("TEST Request timed out.");
  });
});
