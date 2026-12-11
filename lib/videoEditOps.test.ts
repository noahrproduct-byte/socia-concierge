import { describe, expect, it } from "vitest";
import { CAPABILITIES } from "./editingKnowledge/capabilities";
import { EDIT_OPS, EDIT_OP_IDS, handList, opNote, opSupport } from "./videoEditOps";

describe("Who does each edit in a production plan", () => {
  it("ties every operation to a real capability of the editor, except the catch-all", () => {
    for (const op of EDIT_OP_IDS) {
      const id = EDIT_OPS[op].capability;
      if (op === "other") expect(id).toBeNull();
      else expect(id && id in CAPABILITIES, op).toBe(true);
    }
  });
  it("calls only a fully supported capability the editor's; partial is in part; unchecked, missing or unlisted is by hand", () => {
    expect(opSupport("cut")).toBe("editor");
    expect(opSupport("speed")).toBe("part");
    expect(opSupport("speed_ramp")).toBe("hand");
    expect(opSupport("quick_cuts")).toBe("hand");
    expect(opSupport("other")).toBe("hand");
    expect(opNote("cut")).toBeNull();
    expect(opNote("speed_ramp")).toMatch(/hasn't been checked/);
    expect(opNote("quick_cuts")).toMatch(/can't do this yet/);
  });
  it("lists what is done by hand once, with every shot that asks for it", () => {
    const shots: { ops: import("./videoEditOps").EditOp[] }[] = [{ ops: ["cut", "speed_ramp"] }, { ops: ["text"] }, { ops: ["speed_ramp", "quick_cuts", "speed"] }];
    expect(handList(shots).map((h) => [h.op, h.shots])).toEqual([["speed_ramp", [1, 3]], ["quick_cuts", [3]]]);
    expect(handList(shots, "part").map((h) => [h.op, h.shots])).toEqual([["speed", [3]]]);
  });
});
