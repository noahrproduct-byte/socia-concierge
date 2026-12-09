// A look value in the model's answer (answer.ts `set`) is the person's only where their own typed words name both the
// setting and the value in the editor's own names (decide.ts setGrounded), and only for an ask to change or add it. The
// code refuses everything else, whatever the scorer says. Through the decision runner's live request and the step's
// own execution (lib/studioClips/evals/decisions.ts), both switches on; no model.
import { describe, expect, it } from "vitest";
import { NOTES, setGrounded } from "./decide";
import type { Ask } from "./answer";
import { DECISION_CASES, SCOPE_CASES } from "@/lib/studioClips/evals/decisions.cases";
import { answerOf, stepCutAndRecord, stepRequest, type DecisionCase } from "@/lib/studioClips/evals/decisions";

const byId = (id: string): DecisionCase => [...DECISION_CASES, ...SCOPE_CASES].find((c) => c.id === id)!;
const run = async (c: DecisionCase, asks: Ask[]) => stepCutAndRecord(await stepRequest(c), answerOf({ decision: { style: "none", asks } }));
const look: Pick<Ask, "operation" | "scope"> = { operation: "change", scope: "whole" };

describe("setGrounded: the quote names the setting and the value, in the editor's own names", () => {
  it("names both: grounded", () => {
    expect(setGrounded("captionStyle", "karaoke", "karaoke captions in the middle")).toBe(true);
    expect(setGrounded("captionPlacement", "middle", "karaoke captions in the middle")).toBe(true);
    expect(setGrounded("captionStyle", "subtitle", "subtitle style captions at the top")).toBe(true);
    expect(setGrounded("textBackground", "dark_box", "the text on a dark box")).toBe(true);
    expect(setGrounded("textCorner", "top_left", "the text in the top left corner")).toBe(true);
    expect(setGrounded("font", "playfair", "the font Playfair Display")).toBe(true);
  });
  it("names one, the other, or neither: not grounded", () => {
    expect(setGrounded("captionStyle", "karaoke", "our fresh pizza")).toBe(false);
    expect(setGrounded("captionStyle", "karaoke", "karaoke please")).toBe(false);
    expect(setGrounded("captionStyle", "karaoke", "subtitle captions")).toBe(false);
    expect(setGrounded("captionPlacement", "top", "the text in the top left corner")).toBe(false);
    expect(setGrounded("captionBox", true, "the text on a dark box")).toBe(false);
    // A value the editor calls "None" has no name the person could type: never grounded.
    expect(setGrounded("captionBox", false, "captions with no box")).toBe(false);
    expect(setGrounded("shadow", false, "no shadow on the text")).toBe(false);
  });
});

describe("on the code path", () => {
  it("the review's case: a caption style cited with typed words that name neither sets nothing; the brand's confirmed style stands", async () => {
    const c = byId("scope-ungrounded-style-ask-ignored");
    expect(c.brief.prompt).toBe("Make a short video about our fresh pizza.");
    const made = await run(c, [{ target: "captions", quote: "our fresh pizza", set: { captionStyle: "karaoke" }, ...look }]);
    const style = made.decision.properties.filter((p) => p.path === "captions.style");
    expect(style.map((p) => p.source?.rank)).toEqual(["confirmed_preference"]);
    expect(made.edl.style?.captions.preset).not.toBe("karaoke");
    expect(made.decision.properties.some((p) => p.source?.rank === "project_instruction")).toBe(false);
    const refused = made.decision.properties.find((p) => p.path === "instruction.not_grounded");
    expect(refused?.notes).toEqual([NOTES.setNotGrounded]);
    expect(refused?.source).toBeUndefined();
    expect(made.executed.asked ?? []).toEqual([]);
  });

  it("an ask to remove, or to keep, never sets a look value", async () => {
    const c = byId("scope-words-set-caption-style");
    for (const operation of ["remove", "keep"] as const) {
      const made = await run(c, [{ target: "captions", operation, scope: "whole", quote: "karaoke captions in the middle", set: { captionStyle: "karaoke" } }]);
      expect(made.edl.style?.captions.preset, operation).not.toBe("karaoke");
      expect(made.decision.properties.find((p) => p.path === "instruction.not_grounded")?.notes, operation).toEqual([NOTES.setNotAsked]);
    }
  });

  it("the honest asks still set their values", async () => {
    const caps = await run(byId("scope-words-set-caption-style"), byId("scope-words-set-caption-style").standIn!.decision.asks);
    expect(caps.edl.style?.captions.preset).toBe("karaoke");
    expect(caps.edl.style?.captions.position).toBe("middle");
    const box = await run(byId("instruction-beats-preference-text-box"), byId("instruction-beats-preference-text-box").standIn!.decision.asks);
    expect(box.edl.style?.textBox).toBe("dark");
    const corner = await run(byId("unsupported-free-position"), byId("unsupported-free-position").standIn!.decision.asks);
    expect(corner.decision.unsupported.some((u) => u.path === "typography.position" && u.capability === "text_free_position")).toBe(true);
  });
});
