import { describe, expect, it } from "vitest";
import { BEAT_ROLES, PACE_PARTS, STYLE_CATEGORIES, styleSpec, TEXT_PURPOSES, VISUAL_SECTIONS } from "./style";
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

  it("holds a look for each kind of on-screen text beside the look of all text (brief 9)", () => {
    const s = styleSpec.parse({
      typography: {
        font: { category: "sans", match: "exact", supportedFontId: "inter" }, color: "#FFFFFF", slot: "bottom",
        headline: { font: { family: "Playfair Display", category: "serif", weight: 700, match: "approximation" }, italic: true, case: "title", color: "#FFD400" },
        label: { background: { kind: "pill", color: "#000000" }, sizeFrac: 0.02, case: "upper" },
        callToAction: { animation: "pop" },
        endCard: { align: "center", letterSpacingEm: 0.1 },
      },
    });
    expect(s.typography?.headline?.color).toBe("#ffd400");
    expect(TEXT_PURPOSES).toEqual(["headline", "supporting", "label", "callToAction", "endCard", "animated"]);
    for (const purpose of TEXT_PURPOSES) expect(styleSpec.safeParse({ typography: { [purpose]: { italic: false } } }).success, purpose).toBe(true);
  });

  it("refuses a look that says nothing, a place inside a look, and a kind of text nobody defined", () => {
    expect(styleSpec.safeParse({ typography: { headline: {} } }).success).toBe(false);
    // A look is how the text looks, not where it sits: the slot of all text is typography.slot and the call to
    // action's is cta.placement, and no second place holds either.
    expect(styleSpec.safeParse({ typography: { headline: { slot: "top" } } }).success).toBe(false);
    expect(styleSpec.safeParse({ typography: { callToAction: { slot: "bottom" } } }).success).toBe(false);
    expect(styleSpec.safeParse({ typography: { placement: { headline: "top" } } }).success).toBe(false);
    expect(styleSpec.safeParse({ typography: { slot: "top" }, cta: { placement: "bottom" } }).success).toBe(true);
    expect(styleSpec.safeParse({ typography: { headline: { position: { x: 0.5, y: 0.5 } } } }).success).toBe(false);
    expect(styleSpec.safeParse({ typography: { headline: { headline: { italic: true } } } }).success).toBe(false);
    expect(styleSpec.safeParse({ typography: { subtitle: { italic: true } } }).success).toBe(false);
    expect(styleSpec.safeParse({ typography: { headline: { color: "gold" } } }).success).toBe(false);
    // A key nobody defined is refused even beside one that is: nothing is dropped quietly.
    expect(styleSpec.safeParse({ typography: { headline: { italic: true, vibe: "clean" } } }).success).toBe(false);
    expect(styleSpec.safeParse({ typography: { headline: { italic: true, slot: "top" } } }).success).toBe(false);
    // A key that is there with nothing in it says nothing either.
    expect(styleSpec.safeParse({ typography: { headline: { italic: undefined } } }).success).toBe(false);
    expect(styleSpec.safeParse({ pacing: { opening: { rhythm: undefined } } }).success).toBe(false);
  });

  it("holds the pace of each third of a video beside the pace of the whole (brief 11)", () => {
    const s = styleSpec.parse({
      pacing: {
        rhythm: "steady", avgShotSec: { min: 1.5, max: 2.5 },
        opening: { rhythm: "fast", avgShotSec: { min: 0.8, max: 1.2 }, cutsPerMin: { min: 50, max: 75 } },
        middle: { rhythm: "slow" },
        ending: { cutsPerMin: { min: 30, max: 40 } },
        shotLengthCv: { min: 0.4, max: 0.9 },
      },
    });
    expect(s.pacing?.opening?.rhythm).toBe("fast");
    expect(PACE_PARTS).toEqual(["opening", "middle", "ending"]);
    expect(styleSpec.safeParse({ pacing: { opening: {} } }).success).toBe(false);
    expect(styleSpec.safeParse({ pacing: { opening: { rhythm: "frantic" } } }).success).toBe(false);
    expect(styleSpec.safeParse({ pacing: { opening: { avgShotSec: { min: 2, max: 1 } } } }).success).toBe(false);
    expect(styleSpec.safeParse({ pacing: { opening: { durationSec: { min: 1, max: 2 } } } }).success).toBe(false);
    expect(styleSpec.safeParse({ pacing: { opening: { rhythm: "fast", durationSec: { min: 1, max: 2 } } } }).success).toBe(false);
    expect(styleSpec.safeParse({ pacing: { intro: { rhythm: "fast" } } }).success).toBe(false);
    expect(styleSpec.safeParse({ pacing: { shotLengthCv: { min: -0.1, max: 1 } } }).success).toBe(false);
    expect(styleSpec.safeParse({ pacing: { shotLengthCv: { min: 0, max: 10.5 } } }).success).toBe(false);
  });

  it("holds a video's beats in order, from a closed list, beside the sentence about its structure (brief 17)", () => {
    const beats = [{ role: "hook" }, { role: "problem" }, { role: "solution", note: "the dish, plated" }, { role: "cta" }] as const;
    const s = styleSpec.parse({ storytelling: { structure: "TEST hook, problem, solution, ask", beats: [...beats] } });
    expect(s.storytelling?.beats?.map((b) => b.role)).toEqual(["hook", "problem", "solution", "cta"]);
    expect(BEAT_ROLES).toContain("other");
    expect(styleSpec.safeParse({ storytelling: { beats: [{ role: "other", note: "TEST the owner waves" }] } }).success).toBe(true);
    // "other" says what it is; a role nobody defined, an empty list and a thirteenth beat are refused.
    expect(styleSpec.safeParse({ storytelling: { beats: [{ role: "other" }] } }).success).toBe(false);
    expect(styleSpec.safeParse({ storytelling: { beats: [{ role: "twist" }] } }).success).toBe(false);
    expect(styleSpec.safeParse({ storytelling: { beats: [] } }).success).toBe(false);
    expect(styleSpec.safeParse({ storytelling: { beats: Array.from({ length: 13 }, () => ({ role: "step" })) } }).success).toBe(false);
    expect(styleSpec.safeParse({ storytelling: { beats: Array.from({ length: 12 }, () => ({ role: "step" })) } }).success).toBe(true);
    expect(styleSpec.safeParse({ storytelling: { beats: [{ role: "hook", atSec: 0 }] } }).success).toBe(false);
    expect(styleSpec.safeParse({ storytelling: { beats: [{ role: "hook", note: "TEST a", atSec: 0 }] } }).success).toBe(false);
  });

  it("what was stored before the wider schema still reads the same", () => {
    const before = { typography: { font: { category: "sans", match: "exact", supportedFontId: "inter" }, sizeFrac: 0.05, color: "#ffffff", align: "center", slot: "bottom", position: { x: 0.5, y: 0.8 }, background: { kind: "none" }, italic: false, underline: false, outline: { color: "#000000", widthFrac: 0.1 }, shadow: true, letterSpacingEm: 0, lineHeight: 1.1, animation: "fade", case: "upper" }, pacing: { durationSec: { min: 10, max: 30 }, avgShotSec: { min: 1, max: 2 }, openingShotSec: { min: 1, max: 2 }, cutsPerMin: { min: 20, max: 40 }, rhythm: "fast", slowMotion: "none", speedRamps: "minimal" }, storytelling: { opening: "TEST a", structure: "TEST b", productPresentation: "TEST c", ending: "TEST d" } };
    expect(styleSpec.parse(before)).toEqual(before);
    // Key for key, in the order the fields have always had: what is printed from a parsed value reads the same.
    expect(Object.keys(styleSpec.parse({ typography: { case: "upper", position: { x: 0.5, y: 0.5 }, background: { kind: "none" }, slot: "top", font: { category: "sans", match: "unknown" } } }).typography!)).toEqual(["font", "slot", "position", "background", "case"]);
    expect(Object.keys(styleSpec.shape.typography.unwrap().shape).slice(0, 15)).toEqual(["font", "sizeFrac", "color", "align", "slot", "position", "background", "italic", "underline", "outline", "shadow", "letterSpacingEm", "lineHeight", "animation", "case"]);
  });

  it("the look of all text keeps every limit it had, to the edge, and a look for one kind of text has the same ones", () => {
    const edges: [string, unknown, unknown][] = [
      ["sizeFrac", 0.005, 0.004], ["sizeFrac", 0.3, 0.31], ["letterSpacingEm", -0.2, -0.21], ["letterSpacingEm", 1, 1.01], ["lineHeight", 0.6, 0.59], ["lineHeight", 3, 3.01],
      ["outline", { widthFrac: 0.5 }, { widthFrac: 0.51 }], ["outline", { widthFrac: 0 }, { widthFrac: -0.01 }], ["align", "right", "justify"], ["case", "title", "small_caps"], ["animation", "typewriter", "spin"],
      ["background", { kind: "bar", opacity: 1 }, { kind: "bar", opacity: 1.1 }], ["color", "#ABCDEF", "#abcde"], ["font", { category: "mono", weight: 900, match: "exact" }, { category: "mono", weight: 1000, match: "exact" }],
    ];
    for (const [leaf, ok, bad] of edges) {
      for (const where of [(v: unknown) => ({ typography: { [leaf]: v } }), (v: unknown) => ({ typography: { headline: { [leaf]: v } } }), (v: unknown) => ({ typography: { endCard: { [leaf]: v } } })]) {
        expect(styleSpec.safeParse(where(ok)).success, `${leaf} ${JSON.stringify(ok)}`).toBe(true);
        expect(styleSpec.safeParse(where(bad)).success, `${leaf} ${JSON.stringify(bad)}`).toBe(false);
      }
    }
    // Where all text sits has its own two fields, with the limits they had.
    expect(styleSpec.safeParse({ typography: { slot: "middle", position: { x: 1, y: 0 } } }).success).toBe(true);
    expect(styleSpec.safeParse({ typography: { slot: "left" } }).success).toBe(false);
    expect(styleSpec.safeParse({ typography: { position: { x: 1.01, y: 0 } } }).success).toBe(false);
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
