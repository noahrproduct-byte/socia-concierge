import { describe, expect, it } from "vitest";
import { handedPlanFor } from "./planHandoff";

const plan = { id: "00000000-0000-4000-8000-000000000001", index: 2 };

describe("the plan post goes with the brief only while the prompt is the one it handed over", () => {
  it("sent with the handed prompt, unchanged (spacing at the ends aside)", () => {
    expect(handedPlanFor({ prompt: "TEST the plan's brief", plan }, "  TEST the plan's brief ", 1500)).toEqual(plan);
  });
  it("not sent once the prompt is rewritten, cleared, or where no plan was handed over", () => {
    expect(handedPlanFor({ prompt: "TEST the plan's brief", plan }, "TEST something else", 1500)).toBeNull();
    expect(handedPlanFor({ prompt: "TEST the plan's brief", plan }, "", 1500)).toBeNull();
    expect(handedPlanFor({ prompt: null, plan }, "TEST anything", 1500)).toBeNull();
    expect(handedPlanFor({ prompt: "TEST the plan's brief", plan: null }, "TEST the plan's brief", 1500)).toBeNull();
    expect(handedPlanFor(null, "TEST the plan's brief", 1500)).toBeNull();
  });
  it("compares with the handed prompt as the box holds it (cut to the box's limit)", () => {
    expect(handedPlanFor({ prompt: "abcdef", plan }, "abc", 3)).toEqual(plan);
  });
});
