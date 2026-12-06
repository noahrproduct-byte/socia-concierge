// What is taken from a model's reply before anything is kept (lib/videoObservations/askModel.ts answerFrom). Pure:
// the model is not called here, or anywhere in the tests.

import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/anthropic", () => ({ anthropic: { messages: { create: vi.fn(async () => { throw new Error("TEST the model is never called in a test"); }) } }, FAST_MODEL: "claude-sonnet-5-5", effortFor: () => ({}) }));
const { answerFrom, LOOK_MODEL } = await import("./askModel");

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
