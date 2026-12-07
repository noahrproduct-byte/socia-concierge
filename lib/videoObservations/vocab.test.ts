// The fixed lists a reading of a transcript answers in (lib/videoObservations/vocab.ts), held to the shared style
// schema's own lists so the two cannot drift apart. Pure.

import { describe, expect, it } from "vitest";
import { HOOK_KINDS, cta } from "@/lib/editingKnowledge/style";
import { ASK_KINDS, HOOK_ANGLES, STORY_ROLES } from "./vocab";

/** The style schema's call to action kinds, read from the schema itself. */
const ctaKinds = (): string[] => {
  const kind = cta.shape.kind.unwrap();
  return [...kind.options] as string[];
};

describe("the lists a reading of a transcript answers in", () => {
  it("a call to action said asks for one of the style schema's kinds of call to action, every one but none", () => {
    expect(ctaKinds()).toContain("none");
    expect([...ASK_KINDS]).toEqual(ctaKinds().filter((k) => k !== "none"));
  });

  it("a hook's angle is one of the style schema's hook kinds: the eight that say what a hook does, not the four that say how it reaches the viewer", () => {
    const modes = ["spoken", "visual", "text", "audio"];
    expect(HOOK_KINDS.filter((k) => !modes.includes(k))).toEqual([...HOOK_ANGLES]);
    expect(HOOK_ANGLES.every((a) => (HOOK_KINDS as readonly string[]).includes(a))).toBe(true);
    expect(HOOK_ANGLES.some((a) => modes.includes(a))).toBe(false);
    expect(HOOK_ANGLES).toHaveLength(8);
  });

  it("the parts a story is told in, each once, none of them an answer", () => {
    expect([...STORY_ROLES]).toEqual(["hook", "setup", "problem", "main_points", "payoff", "call_to_action", "sign_off", "other"]);
    for (const list of [HOOK_ANGLES, STORY_ROLES, ASK_KINDS] as readonly (readonly string[])[]) {
      expect(new Set(list).size).toBe(list.length);
      expect(list).not.toContain("cannot_tell");
      expect(list.every((w) => /^[a-z_]+$/.test(w))).toBe(true);
    }
  });
});
