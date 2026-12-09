import { describe, expect, it } from "vitest";
import { confirmedLookFor, withBrandLook, type LookPref } from "./brandLook";
import { resolveTheme } from "./themes/apply";
import type { Edl } from "./types";

const edl = (extra: Partial<Edl> = {}): Edl => ({ version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 10, max: 20 }, segments: [], text: [], captions: null, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [], theme: { id: "clean" }, ...extra }) as Edl;
const pref = (over: Partial<LookPref> = {}): LookPref => ({ id: "p1", category: "color", kind: "explicit", confidence: "confirmed", status: "active", formats: [], platforms: [], value: { color: { contrast: 0.5, saturation: -0.5 } }, ...over });

describe("brand look", () => {
  it("applies a confirmed look through the theme's grade, which is drawn over the corrected picture", () => {
    const before = resolveTheme(edl())!.color.grade;
    const r = withBrandLook(edl(), { preferences: [pref()] });
    expect(r.applied).toBe(true);
    const g = resolveTheme(r.edl)!.color.grade;
    expect(g.contrast).toBeCloseTo(before.contrast + 0.1, 2);
    expect(g.saturation).toBeCloseTo(before.saturation - 0.15, 2);
    expect(r.edl.brandLook?.id).toBe("p1");
    expect(r.edl.finish).toBeUndefined();
  });
  it("never applies an observed, inferred, temporary, rejected or deprecated look", () => {
    for (const p of [pref({ kind: "observed", confidence: "observed" }), pref({ kind: "inferred", confidence: "inferred" }), pref({ kind: "temporary" }), pref({ kind: "rejected" }), pref({ status: "deprecated" }), pref({ confidence: "proposed" })]) {
      const e = edl();
      expect(withBrandLook(e, { preferences: [p] })).toMatchObject({ applied: false, edl: e });
    }
  });
  it("a project instruction, or a look already chosen, wins", () => {
    const e = edl();
    expect(withBrandLook(e, { preferences: [pref()], projectSetsLook: true }).edl).toBe(e);
    const chosen = edl({ theme: { id: "clean", overrides: { color: { grade: { contrast: 1.3 } } } } });
    expect(withBrandLook(chosen, { preferences: [pref()] }).edl).toBe(chosen);
  });
  it("is scoped to its kind of video or format", () => {
    const e = edl();
    const k = pref({ formats: ["kind:menu reveal"] });
    expect(withBrandLook(e, { preferences: [k], scope: { kindKey: "behind the scenes" } }).applied).toBe(false);
    expect(withBrandLook(e, { preferences: [k] }).applied).toBe(false);
    expect(withBrandLook(e, { preferences: [k], scope: { kindKey: "menu reveal" } }).applied).toBe(true);
    const f = pref({ formats: ["restaurant"] });
    expect(withBrandLook(e, { preferences: [f], scope: { format: "pov" } }).applied).toBe(false);
    expect(withBrandLook(e, { preferences: [f], scope: { format: "restaurant" } }).applied).toBe(true);
    expect(confirmedLookFor([pref({ platforms: ["tiktok"] })], { platform: "instagram" })).toBeNull();
  });
  it("leaves an existing cut alone, and says what it could not apply", () => {
    const done = edl({ brandLook: { id: "p0", at: "2026-12-01T00:00:00.000Z" } });
    expect(withBrandLook(done, { preferences: [pref()] }).edl).toBe(done);
    const r = withBrandLook(edl(), { preferences: [pref({ value: { color: { contrast: 0.2, brightness: 0.3, grade: "warm" } } })] });
    expect(r.applied).toBe(true);
    expect(r.notApplied).toEqual(["brightness", "named grade"]);
    const none = withBrandLook(edl(), { preferences: [pref({ value: { color: { brightness: 0.3 } } })] });
    expect(none.applied).toBe(false);
  });
  it("a brand with no confirmed look is unchanged", () => {
    const e = edl();
    expect(withBrandLook(e, { preferences: [] })).toMatchObject({ applied: false, edl: e });
  });
});

describe("a preference with no stored scope lists (review of PR #536)", () => {
  it("reads missing formats and platforms as none: every kind of video, every platform", async () => {
    const { confirmedLookFor, lookPrefOf } = await import("./brandLook");
    const raw = { id: "TEST-colour", category: "color", kind: "explicit", confidence: "confirmed", status: "active", value: { color: { contrast: 0.5 } } };
    const p = lookPrefOf(raw);
    expect(p.formats).toEqual([]);
    expect(p.platforms).toEqual([]);
    expect(confirmedLookFor([p], {})?.id).toBe("TEST-colour");
    // Even without the mapping: absent lists are not read as arrays.
    expect(confirmedLookFor([raw as never], { platform: "tiktok", kindKey: "talking head" })?.id).toBe("TEST-colour");
    expect(confirmedLookFor([{ ...raw, formats: null, platforms: null } as never], {})?.id).toBe("TEST-colour");
  });
});
