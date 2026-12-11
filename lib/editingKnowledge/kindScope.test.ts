// A brand's own kind of video as a scope on a preference (kindScope.ts), and the schema that lets a preference hold
// one (types.ts preferenceInput, preferencePatch). Pure. Every preference is synthetic ("TEST").

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { kindKey as kindKeyFromDna, kindName as kindNameFromDna } from "@/lib/editingDna/kindPatterns";
import {
  CUTS_NAME_KINDS, KIND_KEY_MAX, KIND_PREFIX, hasKindScope, isKindKey, kindKey, kindName, kindOfScope, kindScope, scopedKind, splitScope,
} from "./kindScope";
import { FORMATS } from "./style";
import { preferenceInput, preferencePatch } from "./types";

// A kind entry can be written only while this is on (kindScope.ts kindsOn); it is set nowhere outside tests.
beforeEach(() => { vi.stubEnv("EDITING_DNA_KINDS", "1"); });
afterEach(() => { vi.unstubAllEnvs(); });

const base = { category: "pacing", name: "TEST pacing", value: { pacing: { rhythm: "slow" } }, kind: "explicit", confidence: "confirmed", source: "TEST", isSynthetic: true } as const;
const ok = (formats: unknown) => preferenceInput.safeParse({ ...base, formats }).success;

describe("kind names and keys", () => {
  it("the profile's kindName and kindKey are these ones", () => {
    expect(kindNameFromDna).toBe(kindName);
    expect(kindKeyFromDna).toBe(kindKey);
  });

  it("a key is what kindKey makes, and kindKey of a key is the key", () => {
    for (const name of ["Recipes", "  recipes  ", "RECIPES", "Café menu", "Café menu", "Behind  the\tscenes", "İstanbul eats", "ΣΟΦΙΑ", "straße"]) {
      const key = kindKey(name);
      expect(kindKey(key)).toBe(key);
      expect(isKindKey(key)).toBe(true);
      expect(kindScope(name)).toBe(`${KIND_PREFIX}${key}`);
      expect(kindOfScope(kindScope(name))).toBe(key);
    }
    expect(kindScope("Recipes")).toBe(kindScope(" recipes "));
    // A look-alike letter is another kind (Cyrillic "е" in place of the Latin "e").
    expect(kindScope("Recipеs")).not.toBe(kindScope("Recipes"));
  });

  it("refuses a name with no key and a key longer than the limit, counted in code points", () => {
    expect(() => kindScope("   ")).toThrow(RangeError);
    expect(() => kindScope("a".repeat(KIND_KEY_MAX + 1))).toThrow(RangeError);
    expect(kindScope("a".repeat(KIND_KEY_MAX))).toBe(`kind:${"a".repeat(KIND_KEY_MAX)}`);
    // An emoji is two UTF-16 units and one code point, as the database counts it.
    expect(kindScope("😀".repeat(KIND_KEY_MAX))).toBe(`kind:${"😀".repeat(KIND_KEY_MAX)}`);
    expect(() => kindScope("😀".repeat(KIND_KEY_MAX + 1))).toThrow(RangeError);
  });

  it("reads a kind entry only where it is well formed", () => {
    expect(kindOfScope("kind:recipes")).toBe("recipes");
    for (const bad of ["kind:", "kind:Recipes", "kind: recipes", "kind:recipes ", "KIND:recipes", "recipes", "restaurant", `kind:${"a".repeat(KIND_KEY_MAX + 1)}`]) expect(kindOfScope(bad), bad).toBeNull();
  });

  it("splits a scope and names the one kind only where it is exactly one well-formed kind entry", () => {
    expect(splitScope(["restaurant", "pov"])).toEqual({ fixed: ["restaurant", "pov"], kinds: [], malformed: 0 });
    expect(splitScope(["kind:recipes"])).toEqual({ fixed: [], kinds: ["recipes"], malformed: 0 });
    expect(splitScope(["kind:", "pov"])).toEqual({ fixed: ["pov"], kinds: [], malformed: 1 });
    expect(splitScope(null)).toEqual({ fixed: [], kinds: [], malformed: 0 });
    expect(scopedKind(["kind:recipes"])).toBe("recipes");
    for (const f of [[], ["pov"], ["kind:recipes", "pov"], ["kind:recipes", "kind:vlogs"], ["kind:"], ["kind:Recipes"], null, undefined]) expect(scopedKind(f as never), JSON.stringify(f)).toBeNull();
    expect(hasKindScope(["kind:"])).toBe(true);
    expect(hasKindScope(["kind:recipes"])).toBe(true);
    expect(hasKindScope(["pov"])).toBe(false);
    expect(hasKindScope(undefined)).toBe(false);
  });

  it("the brief route names a kind (step 3), and no other place is listed", () => {
    expect(CUTS_NAME_KINDS).toEqual({ brief: true });
  });
});

describe("a preference's formats: fixed formats or exactly one kind", () => {
  it("accepts what it accepted before, unchanged", () => {
    expect(ok([])).toBe(true);
    expect(ok(["restaurant"])).toBe(true);
    expect(ok([...FORMATS])).toBe(true);
    expect(preferenceInput.parse({ ...base }).formats).toEqual([]);
  });

  it("accepts exactly one well-formed kind entry", () => {
    expect(ok(["kind:recipes"])).toBe(true);
    expect(ok([kindScope("Café menu")])).toBe(true);
    expect(preferenceInput.parse({ ...base, formats: ["kind:recipes"] }).formats).toEqual(["kind:recipes"]);
  });

  it("refuses two kinds, a kind beside a format, kind: alone, a key not as kindKey writes it, and anything else", () => {
    for (const f of [["kind:recipes", "kind:vlogs"], ["kind:recipes", "kind:recipes"], ["kind:recipes", "pov"], ["pov", "kind:recipes"], ["kind:"], ["kind:Recipes"], ["kind: recipes"], ["Kind:recipes"], ["recipes"], [`kind:${"a".repeat(KIND_KEY_MAX + 1)}`], [1], "kind:recipes"]) {
      expect(ok(f), JSON.stringify(f)).toBe(false);
    }
    // More entries than there are formats is still refused, as before.
    expect(ok([...FORMATS, "pov"])).toBe(false);
  });

  it("a change to a preference follows the same rule", () => {
    expect(preferencePatch.safeParse({ formats: ["kind:recipes"] }).success).toBe(true);
    expect(preferencePatch.safeParse({ formats: ["kind:recipes", "pov"] }).success).toBe(false);
    expect(preferencePatch.safeParse({ formats: ["kind:recipes", "kind:vlogs"] }).success).toBe(false);
    expect(preferencePatch.safeParse({ formats: ["restaurant"] }).success).toBe(true);
  });
});
