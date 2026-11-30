import { describe, expect, it } from "vitest";
import { STYLE_CATEGORIES, styleSpec, VISUAL_SECTIONS } from "./style";
import { CONFIDENCE, EVIDENCE_KINDS, evidence, observedConfidence } from "./evidence";
import {
  allowedIn, ASSET_ROLES, metadataOnlyIssues, PACKAGE_PARTS, PART_KINDS, preferenceInput, referenceInput, techniqueInput,
} from "./types";

const stated = { kind: "explicit", confidence: "confirmed", source: "TEST customer instruction", isSynthetic: true } as const;
const meta = { platform: "instagram", contentUrl: "https://www.instagram.com/reel/TEST/", source: "test_fixture", availability: { metadata: true, thumbnail: false, footage: false, audio: false, transcript: false } } as const;

describe("the shared style schema", () => {
  it("has the twelve sections of brief 12, and audio is the only one that needs no picture", () => {
    expect(STYLE_CATEGORIES).toEqual(["typography", "captions", "pacing", "shots", "composition", "transitions", "audio", "color", "animation", "storytelling", "hooks", "cta"]);
    expect(VISUAL_SECTIONS).not.toContain("audio");
  });

  it("accepts a full description in its units and lowercases colours", () => {
    const s = styleSpec.parse({
      typography: { font: { family: "Inter", category: "sans", weight: 700, match: "approximation", supportedFontId: "inter" }, sizeFrac: 0.05, color: "#FFFFFF", slot: "bottom", position: { x: 0.5, y: 0.8 }, background: { kind: "none" } },
      captions: { style: "highlight", highlight: { mode: "selective", color: "#FFD400" }, wordsPerPage: 3, case: "upper" },
      pacing: { avgShotSec: { min: 1, max: 2 }, rhythm: "fast" },
      transitions: { preferred: ["cut", "whip"], frequency: "minimal" },
      hooks: { kinds: ["visual", "curiosity"], styles: ["curiosity"] },
    });
    expect(s.typography?.color).toBe("#ffffff");
    expect(s.captions?.highlight?.color).toBe("#ffd400");
  });

  it("refuses what the editor could not translate: unknown keys, bad colours, inverted ranges, unknown ids", () => {
    expect(styleSpec.safeParse({ typography: { vibe: "clean" } }).success).toBe(false);
    expect(styleSpec.safeParse({ mood: {} }).success).toBe(false);
    expect(styleSpec.safeParse({ typography: { color: "white" } }).success).toBe(false);
    expect(styleSpec.safeParse({ pacing: { avgShotSec: { min: 3, max: 1 } } }).success).toBe(false);
    expect(styleSpec.safeParse({ transitions: { preferred: ["star-wipe"] } }).success).toBe(false);
    expect(styleSpec.safeParse({ typography: { position: { x: 1.2, y: 0 } } }).success).toBe(false);
    expect(styleSpec.safeParse({ typography: { font: { category: "sans" } } }).success).toBe(false); // match is required
    expect(styleSpec.safeParse({ typography: { font: { category: "sans", weight: 750, match: "exact" } } }).success).toBe(false);
  });
});

describe("evidence and confidence", () => {
  it("every kind and every level has a written meaning", () => {
    expect(Object.keys(EVIDENCE_KINDS)).toHaveLength(9);
    expect(Object.values(EVIDENCE_KINDS).every((m) => m.length > 20)).toBe(true);
    expect(Object.keys(CONFIDENCE)).toEqual(["confirmed", "high", "medium", "low", "unknown"]);
    expect(evidence.safeParse({ kind: "guess", source: "x", note: "y" }).success).toBe(false);
  });

  it("reuses the pattern library's rule and says unknown when nothing was seen", () => {
    expect(observedConfidence(0, 0, 0)).toBe("unknown");
    expect(observedConfidence(1, 1, 0)).toBe("low");
    expect(observedConfidence(3, 2, 2)).toBe("medium");
    expect(observedConfidence(5, 3, 4)).toBe("high");
  });
});

describe("preference input", () => {
  it("accepts the brief's example: transparent text background, explicit, confirmed, all formats", () => {
    const p = preferenceInput.parse({ ...stated, category: "typography", name: "TEST text background", value: { typography: { background: { kind: "none" } } } });
    expect(p).toMatchObject({ formats: [], platforms: [], observations: 0, projectId: null });
  });

  it("keeps the value to its category, confirmed to what the customer said, and temporary to one project", () => {
    const base = { ...stated, category: "typography", name: "TEST", value: { typography: { color: "#ffffff" } } } as const;
    expect(preferenceInput.safeParse({ ...base, value: { captions: { case: "upper" } } }).success).toBe(false);
    expect(preferenceInput.safeParse({ ...base, value: { typography: {}, captions: {} } }).success).toBe(false);
    expect(preferenceInput.safeParse({ ...base, kind: "observed" }).success).toBe(false); // observed can't be confirmed
    expect(preferenceInput.safeParse({ ...base, kind: "observed", confidence: "medium" }).success).toBe(true);
    expect(preferenceInput.safeParse({ ...base, confidence: "high" }).success).toBe(false); // explicit is confirmed
    expect(preferenceInput.safeParse({ ...base, kind: "temporary" }).success).toBe(false);
    expect(preferenceInput.safeParse({ ...base, kind: "temporary", projectId: "aaaaaaaa-0000-4000-8000-000000000009" }).success).toBe(true);
    expect(preferenceInput.safeParse({ ...base, projectId: "aaaaaaaa-0000-4000-8000-000000000009" }).success).toBe(false);
    expect(preferenceInput.safeParse({ ...base, formats: ["vlog"] }).success).toBe(false);
  });
});

describe("reference input", () => {
  it("a metadata-only reference with nothing claimed is valid", () => {
    expect(referenceInput.parse(meta)).toMatchObject({ characteristics: {}, observations: [], performance: "unknown", analysisStatus: "pending" });
  });

  it("refuses visual observations or characteristics without footage, and heard ones without audio or a transcript", () => {
    expect(referenceInput.safeParse({ ...meta, observations: [{ fromSec: 0, toSec: 1.5, kind: "shot", text: "TEST close-up", basis: "described" }] }).success).toBe(false);
    expect(referenceInput.safeParse({ ...meta, characteristics: { typography: { color: "#000000" } } }).success).toBe(false);
    expect(referenceInput.safeParse({ ...meta, observations: [{ fromSec: 0, toSec: 2, kind: "speech", text: "TEST", basis: "measured" }] }).success).toBe(false);
    expect(referenceInput.safeParse({ ...meta, availability: { ...meta.availability, transcript: true }, observations: [{ fromSec: 0, toSec: 2, kind: "speech", text: "TEST", basis: "measured" }] }).success).toBe(true);
    expect(referenceInput.safeParse({ ...meta, availability: { ...meta.availability, footage: true }, observations: [{ fromSec: 0, toSec: 1.5, kind: "shot", text: "TEST", basis: "measured" }] }).success).toBe(true);
  });

  it("stores only real metrics, with their date, and a relative class only with a baseline", () => {
    expect(referenceInput.safeParse({ ...meta, metrics: { views: 0, reach: 10 } }).success).toBe(false);
    expect(referenceInput.safeParse({ ...meta, metrics: { views: 100 } }).success).toBe(false);
    expect(referenceInput.safeParse({ ...meta, metrics: { views: 100 }, metricsAt: "2026-11-29T00:00:00Z" }).success).toBe(true);
    expect(referenceInput.safeParse({ ...meta, performance: "outperformer" }).success).toBe(false);
    expect(referenceInput.safeParse({ ...meta, performance: "outperformer", baseline: { medianViews: 500, sample: 4, basis: "TEST" } }).success).toBe(false);
    expect(referenceInput.safeParse({ ...meta, performance: "outperformer", baseline: { medianViews: 500, sample: 12, basis: "TEST median of 12 posts" } }).success).toBe(true);
    expect(metadataOnlyIssues({ availability: meta.availability })).toEqual([]);
  });
});

describe("technique input", () => {
  const t = {
    id: "test-reveal", name: "TEST reveal", category: "storytelling", description: "TEST", purpose: "TEST", useCases: [], avoidCases: [],
    evidence: [{ kind: "professional_principle", source: "TEST", note: "TEST note" }], evidenceClass: "professional_principle", confidence: "medium",
  } as const;
  it("needs a source, a slug id, a known category, and is never a customer's confirmed preference", () => {
    expect(techniqueInput.safeParse(t).success).toBe(true);
    expect(techniqueInput.safeParse({ ...t, evidence: [] }).success).toBe(false);
    expect(techniqueInput.safeParse({ ...t, id: "Test Reveal" }).success).toBe(false);
    expect(techniqueInput.safeParse({ ...t, category: "vibes" }).success).toBe(false);
    expect(techniqueInput.safeParse({ ...t, confidence: "confirmed" }).success).toBe(false);
    expect(techniqueInput.safeParse({ ...t, evidenceClass: "confirmed_preference" }).success).toBe(false);
  });

  it("holds a hook as parts that combine with other techniques", () => {
    const h = techniqueInput.parse({ ...t, category: "visual_hooks", hook: { openingFootage: "TEST finished dish, close", text: "TEST headline", timing: { atSec: 0, withinSec: 1.5 }, combinesWith: ["test-curiosity-headline"] } });
    expect(h.hook?.combinesWith).toEqual(["test-curiosity-headline"]);
  });
});

describe("package boundaries", () => {
  it("names the eleven labelled parts and keeps instructions, guidance and data apart", () => {
    expect(PACKAGE_PARTS).toHaveLength(11);
    expect(PART_KINDS.customer_instructions).toEqual(["customer_instruction"]);
    expect(allowedIn("customer_instructions", "internal_guidance")).toBe(false);
    expect(allowedIn("socia_guidance", "customer_instruction")).toBe(false);
    for (const part of ["dialogue", "competitive", "footage_analysis"] as const) {
      expect(PART_KINDS[part]).toEqual(["data"]);
    }
    const instructionParts = PACKAGE_PARTS.filter((p) => allowedIn(p, "customer_instruction"));
    expect(instructionParts).toEqual(["customer_instructions"]);
  });

  it("lists the asset roles", () => {
    expect(ASSET_ROLES).toEqual(["primary", "alternative_take", "broll", "establishing", "product_demo", "supplemental_audio", "unused"]);
  });
});
