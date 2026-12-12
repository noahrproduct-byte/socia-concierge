import { describe, expect, it } from "vitest";
import { ZONES, withDestinationZone, zoneIdFor, zoneIdOf } from "./safeZones";
import { SAFE_INSETS_REF, TEXT_PRESETS, TEXT_PRESET_IDS, safeZoneFor } from "./textPresets";
import { layoutTextLayer, renderKey, type Measure } from "./textRender";
import { ASPECTS } from "./studioClips/types";

const measure: Measure = (text, font) => Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 16) * 0.55 * text.length;

describe("safe zone table", () => {
  it("keeps the editor's zone for organic on every platform, and for ads without an official figure", () => {
    for (const platform of ["instagram", "facebook", "tiktok", "youtube"] as const) expect(zoneIdFor({ platform })).toBe("editor");
    expect(zoneIdFor({ platform: "tiktok", ad: true })).toBe("editor");
    expect(zoneIdFor({ platform: "youtube", ad: true })).toBe("editor");
    expect(zoneIdFor(null)).toBe("editor");
    expect(ZONES.editor.insets).toEqual(SAFE_INSETS_REF);
    expect(safeZoneFor(1080, 1920)).toEqual({ x: 60, y: 250, width: 880, height: 1190 });
  });
  it("uses Meta's official bottom 35% for Meta ads only, and says where it comes from", () => {
    expect(zoneIdFor({ platform: "instagram", ad: true })).toBe("meta_ad");
    expect(zoneIdFor({ platform: "facebook", ad: true })).toBe("meta_ad");
    expect(ZONES.meta_ad.insets.bottom).toBe(672);
    expect(ZONES.meta_ad.insets.top).toBe(ZONES.editor.insets.top);
    expect(ZONES.meta_ad.official && ZONES.meta_ad.source.length > 0 && ZONES.meta_ad.date.length > 0).toBe(true);
    expect(safeZoneFor(1080, 1920, "meta_ad")).toEqual({ x: 60, y: 250, width: 880, height: 998 });
  });
  it("lays every preset inside the Meta ad zone on every aspect", () => {
    for (const a of ASPECTS) {
      const z = safeZoneFor(a.width, a.height, "meta_ad");
      for (const id of TEXT_PRESET_IDS) for (const slot of ["top", "middle", "bottom"] as const) {
        const l = layoutTextLayer({ preset: TEXT_PRESETS[id], text: TEXT_PRESETS[id].sample, slot, width: a.width, height: a.height, measure, zone: "meta_ad" });
        if (!l.fits) continue;
        expect(l.box.y + l.box.height, `${id} ${slot}`).toBeLessThanOrEqual(z.y + z.height + 0.01);
        expect(l.box.y).toBeGreaterThanOrEqual(z.y);
      }
    }
  });
  it("renders a line the same without a zone as in the editor's zone, and the cache key does not change", () => {
    const base = { preset: TEXT_PRESETS.hook_title, text: "Open at 7", slot: "bottom" as const, width: 1080, height: 1920, measure };
    expect(layoutTextLayer(base)).toEqual(layoutTextLayer({ ...base, zone: "editor" }));
    const a = { presetId: "hook_title" as const, text: "x", width: 1080, height: 1920 };
    expect(renderKey(a)).toBe(renderKey({ ...a, zone: "editor" }));
    expect(renderKey(a)).not.toBe(renderKey({ ...a, zone: "meta_ad" }));
  });
});

describe("a cut's zone", () => {
  const cut = (text: { slot?: string }[], safeZone?: "meta_ad") => ({ text, ...(safeZone ? { safeZone } : {}) });
  it("a new Meta ad cut is stamped; an organic one is returned untouched", () => {
    expect(withDestinationZone(cut([{}]), { platform: "instagram", ad: true }).safeZone).toBe("meta_ad");
    const organic = cut([{}]);
    expect(withDestinationZone(organic, { platform: "instagram" })).toBe(organic);
    expect(withDestinationZone(organic, null)).toBe(organic);
  });
  it("never moves a manually placed line or an existing zone", () => {
    const placed = cut([{ slot: "bottom" }]);
    expect(withDestinationZone(placed, { platform: "instagram", ad: true })).toBe(placed);
    const stamped = cut([{}], "meta_ad");
    expect(withDestinationZone(stamped, { platform: "tiktok" })).toBe(stamped);
  });
  it("a saved cut with no zone reads as the editor's", () => {
    expect(zoneIdOf({})).toBe("editor");
    expect(zoneIdOf({ safeZone: "nonsense" })).toBe("editor");
    expect(zoneIdOf({ safeZone: "meta_ad" })).toBe("meta_ad");
  });
});
