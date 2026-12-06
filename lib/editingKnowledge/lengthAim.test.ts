// The confirmed length a cut is held to (./lengthAim.ts): which decision gives one, which ranges can be held, when a
// cut is made without one, and the one note a cut carries about its length. Pure; every preference is synthetic
// ("TEST"), put through the real resolver (retrieveEditingContext).
import { describe, expect, it } from "vitest";
import { retrieveEditingContext } from "./retrieve";
import { LENGTH_PATH } from "./personalize";
import { LENGTH_AIM, isLengthNote, lengthAimFor, lengthAimOf, lengthNote } from "./lengthAim";
import { P1, WS_A, deps, pref, stated } from "./testFixtures";
import type { EditingContextPackage, Preference } from "./types";

const RANGE = { min: 20, max: 30 };
const value = (v: unknown = RANGE) => ({ pacing: { durationSec: v } }) as Preference["value"];
const LEN = (v: unknown = RANGE) => pref(WS_A, { ...stated, category: "pacing", name: "TEST length", value: value() }, { value: value(v) });
async function pkgOf(prefs: Preference[], projectId: string | null = null): Promise<EditingContextPackage> {
  return retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" }, projectId }, deps({ prefs }));
}
const decisionAt = (pkg: EditingContextPackage) => pkg.decisions.find((d) => d.path === LENGTH_PATH);

describe("lengthAimOf: the confirmed length in a cut's knowledge", () => {
  it("a confirmed preference and this project's instruction give the range, with the provenance of what decided it", async () => {
    const brand = await pkgOf([LEN()]);
    expect(decisionAt(brand)!.winner.rank).toBe("confirmed_preference");
    expect(lengthAimOf(brand)).toEqual({ ...RANGE, provenance: decisionAt(brand)!.winner.provenance });
    expect(lengthAimOf(brand)!.provenance).toMatchObject({ library: "preferences", confidence: "confirmed", evidence: "confirmed_preference" });
    const forProject = pref(WS_A, { kind: "temporary", confidence: "confirmed", source: "TEST instruction for this project", isSynthetic: true, projectId: P1, category: "pacing", name: "TEST length for this project", value: value({ min: 8, max: 12 }) });
    const project = await pkgOf([LEN(), forProject], P1);
    expect(decisionAt(project)!.winner.rank).toBe("project_instruction");
    expect(lengthAimOf(project)).toEqual({ min: 8, max: 12, provenance: decisionAt(project)!.winner.provenance });
    expect(lengthAimOf(project)!.provenance.entryId).toBe(forProject.id);
  });

  it("a rejection, a preference not confirmed, an observed or inferred one, no decision and no package give none", async () => {
    const observed = pref(WS_A, { kind: "observed", confidence: "high", category: "pacing", name: "TEST length observed", value: value(), source: "TEST scan", observations: 9, isSynthetic: true });
    const inferred = pref(WS_A, { kind: "inferred", confidence: "medium", category: "pacing", name: "TEST length inferred", value: value(), source: "TEST guess", isSynthetic: true });
    // A stated preference whose stored confidence is not "confirmed" (the input schema does not let one be made so).
    const unconfirmed = pref(WS_A, { ...stated, category: "pacing", name: "TEST length not confirmed", value: value() }, { confidence: "high" });
    const rejected = pref(WS_A, { ...stated, kind: "rejected", category: "pacing", name: "TEST length rejected", value: value() });
    // The rejection beside the observed one is what is left standing at the path: a decision whose value is { avoid }.
    const struck = await pkgOf([observed, rejected]);
    expect(decisionAt(struck)!.winner.value).toEqual({ avoid: RANGE });
    expect(lengthAimOf(struck)).toBeNull();
    for (const [name, prefs] of [["observed", [observed]], ["inferred", [inferred]], ["not confirmed", [unconfirmed]], ["rejected alone", [rejected]], ["nothing", []]] as const) {
      const pkg = await pkgOf([...prefs]);
      expect([name, lengthAimOf(pkg)]).toEqual([name, null]);
    }
    // The decision is there for the observed one, and it is not the customer's.
    expect(decisionAt(await pkgOf([observed]))!.winner.provenance.confidence).not.toBe("confirmed");
    expect(lengthAimOf({ decisions: [] })).toBeNull();
    expect(lengthAimOf(null)).toBeNull();
    expect(lengthAimOf(undefined)).toBeNull();
    // Teeth: a confirmed decision with the same range does give one.
    const good = await pkgOf([LEN()]);
    expect(lengthAimOf(good)).toMatchObject(RANGE);
    // Each condition on its own, on that decision: a rank a rule does not act on, though marked confirmed; and the
    // rank a rule acts on, without the customer's confirmation.
    const d = decisionAt(good)!;
    for (const rank of ["brand_requirement", "professional_principle", "observed_preference", "competitive_pattern", "hypothesis", "capability_or_security"] as const) {
      expect([rank, lengthAimOf({ decisions: [{ ...d, winner: { ...d.winner, rank } }] })]).toEqual([rank, null]);
    }
    for (const confidence of ["high", "medium", "low", "unknown"] as const) {
      expect([confidence, lengthAimOf({ decisions: [{ ...d, winner: { ...d.winner, provenance: { ...d.winner.provenance, confidence } } }] })]).toEqual([confidence, null]);
    }
  });

  it("only a range a cut can be held to: two numbers in order, the bottom not below 0, the top from LENGTH_AIM.minTopSec to maxTopSec", async () => {
    expect(LENGTH_AIM).toEqual({ minTopSec: 3, maxTopSec: 600 });
    // The resolver passes the stored value through as it is; the store's own checks are not what is tested here.
    const at = async (v: unknown) => lengthAimOf(await pkgOf([LEN(v)]));
    const held: [unknown, { min: number; max: number }][] = [
      [{ min: 0, max: 3 }, { min: 0, max: 3 }],
      [{ min: 3, max: 3 }, { min: 3, max: 3 }],
      [{ min: 15, max: 15 }, { min: 15, max: 15 }],
      [{ min: 590, max: 600 }, { min: 590, max: 600 }],
      [{ min: 2.5, max: 7.25 }, { min: 2.5, max: 7.25 }],
    ];
    for (const [v, want] of held) expect([v, await at(v)], JSON.stringify(v)).toEqual([v, expect.objectContaining(want)]);
    const refused: unknown[] = [
      { min: 31, max: 30 }, { min: -1, max: 30 }, { min: "20", max: "30" }, { min: 20 }, { max: 30 }, { min: NaN, max: 30 }, { min: 20, max: NaN },
      { min: 20, max: Infinity }, { min: 0, max: 2.99 }, { min: 0, max: 600.01 }, { min: 0, max: 601 }, null, [20, 30], 25, "20 to 30",
    ];
    for (const v of refused) expect([v, await at(v)], String(JSON.stringify(v))).toEqual([v, null]);
  });
});

describe("lengthAimFor: the length a cut is held to, or none", () => {
  it("none when the person asked a length, gave a reference or a voiceover, or there is no knowledge; the range otherwise", async () => {
    const knowledge = { pkg: await pkgOf([LEN()]) };
    const plain = { askedSec: null, reference: false, voiceover: false };
    expect(lengthAimFor(knowledge, plain)).toEqual(lengthAimOf(knowledge.pkg));
    expect(lengthAimFor(knowledge, plain)).toMatchObject(RANGE);
    expect(lengthAimFor(knowledge, { ...plain, askedSec: 15 })).toBeNull();
    // Any length asked, however short, is the person's: it is not compared with the range.
    expect(lengthAimFor(knowledge, { ...plain, askedSec: 0 })).toBeNull();
    expect(lengthAimFor(knowledge, { ...plain, askedSec: 25 })).toBeNull();
    expect(lengthAimFor(knowledge, { ...plain, reference: true })).toBeNull();
    expect(lengthAimFor(knowledge, { ...plain, voiceover: true })).toBeNull();
    expect(lengthAimFor(null, plain)).toBeNull();
    expect(lengthAimFor(undefined, plain)).toBeNull();
    // Knowledge without a confirmed length.
    expect(lengthAimFor({ pkg: await pkgOf([]) }, plain)).toBeNull();
  });
});

describe("lengthNote: the one note a cut carries about its length", () => {
  const A = { min: 20, max: 30 };
  it("says the range and what the cut runs: inside, above, below with and without footage added, and a range of one number", () => {
    expect(lengthNote(A, 25, { filled: true })).toBe("Your editing style says your videos run 20 to 30 seconds. SOCIA held this cut to that: it runs 25 seconds.");
    expect(lengthNote(A, 25, { filled: false })).toBe(lengthNote(A, 25, { filled: true }));
    // The bounds are inside, to a tenth of a second.
    expect(lengthNote(A, 30, { filled: false })).toBe("Your editing style says your videos run 20 to 30 seconds. SOCIA held this cut to that: it runs 30 seconds.");
    expect(lengthNote(A, 30.04, { filled: false })).toBe("Your editing style says your videos run 20 to 30 seconds. SOCIA held this cut to that: it runs 30 seconds.");
    expect(lengthNote(A, 19.96, { filled: false })).toBe("Your editing style says your videos run 20 to 30 seconds. SOCIA held this cut to that: it runs 20 seconds.");
    expect(lengthNote(A, 31.26, { filled: true })).toBe("Your editing style says your videos run 20 to 30 seconds. This cut runs 31.3 seconds: SOCIA trimmed it as far as its shots and their sentences allow.");
    expect(lengthNote(A, 30.06, { filled: false })).toBe("Your editing style says your videos run 20 to 30 seconds. This cut runs 30.1 seconds: SOCIA trimmed it as far as its shots and their sentences allow.");
    expect(lengthNote(A, 12.34, { filled: true })).toBe("Your editing style says your videos run 20 to 30 seconds. This cut runs 12.3 seconds: that is as long as SOCIA could make it from this footage.");
    expect(lengthNote(A, 12.34, { filled: false })).toBe("Your editing style says your videos run 20 to 30 seconds. This cut runs 12.3 seconds, which is shorter: SOCIA trims a cut to your length, and does not add footage to a cut it suggested itself.");
    expect(lengthNote({ min: 15, max: 15 }, 15, { filled: true })).toBe("Your editing style says your videos run 15 seconds. SOCIA held this cut to that: it runs 15 seconds.");
    expect(lengthNote({ min: 15, max: 15 }, 16, { filled: true })).toBe("Your editing style says your videos run 15 seconds. This cut runs 16 seconds: SOCIA trimmed it as far as its shots and their sentences allow.");
    expect(lengthNote({ min: 7.25, max: 9.75 }, 8, { filled: true })).toBe("Your editing style says your videos run 7.3 to 9.8 seconds. SOCIA held this cut to that: it runs 8 seconds.");
  });

  it("every sentence is in sentence case with no em dash, and isLengthNote knows each one and no other note", () => {
    const all = [[A, 25], [A, 31.26], [A, 12.34], [{ min: 15, max: 15 }, 15], [{ min: 15, max: 15 }, 9]].flatMap(([a, sec]) => [true, false].map((filled) => lengthNote(a as typeof A, sec as number, { filled })));
    // Inside and above say the same filled or not: seven sentences in all.
    expect(new Set(all).size).toBe(7);
    for (const s of all) {
      expect(s, s).toMatch(/^[A-Z].*\.$/);
      expect(s, s).not.toMatch(/—|–|undefined|NaN|\s{2,}/);
      // Sentence case: after the first word, a capital only for SOCIA or a sentence's first word.
      const words = s.split(/\s+/);
      words.slice(1).forEach((w, i) => { if (/^[A-Z]/.test(w)) expect([s, w], s).toEqual([s, /\.$/.test(words[i]) || w === "SOCIA" ? w : `${w} (lower case expected)`]); });
      expect(isLengthNote(s), s).toBe(true);
    }
    for (const other of ["This cut runs 12.3s, under the recommended 15s. Add another moment or let a clip breathe longer.", "SOCIA checked the cut before showing it: Clip 2 no longer replays a moment already shown.", " Your editing style says your videos run 20 to 30 seconds.", "your editing style says your videos run 20 to 30 seconds.", ""]) expect(isLengthNote(other), other).toBe(false);
  });
});
