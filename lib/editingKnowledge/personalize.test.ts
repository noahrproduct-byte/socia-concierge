// The text shadow is independent of the text background (Noah, 2026-12-01): "The transparent text background with a
// soft shadow is approved as a readability default. However, an explicit request for no shadow must remove the shadow
// independently of the background." The shared style schema holds the shadow apart from the background
// (lib/editingKnowledge/style.ts typography.shadow), so a confirmed "no shadow" is set through the editor's own
// no-shadow choices: Text background "None" (style.textBox "plain") and Caption edge "None" (style.captions.textBox
// "plain"). What is checked is what draws: lib/textPresets.ts presetInStyle for the lines, captionEdgeDrawn (which the
// renderer and the Caption edge control read) for the captions. Pure; no model call.

import { describe, expect, it } from "vitest";
import { FIXTURE_CLIPS } from "@/lib/studioClips/opportunityEdl.fixtures";
import { revalidateEdl, validateEdl, type ClipForEdl } from "@/lib/studioClips/edl";
import { DEFAULT_STYLE, captionEdgeDrawn, type EdlStyle } from "@/lib/studioClips/style";
import { presetForLine, presetInStyle } from "@/lib/textPresets";
import type { Edl } from "@/lib/studioClips/types";
import { CAPTION_EDGE_STEP, KEY_WORDS_STATED, keyWordsRule, personalizeEdl, personalizeNote } from "./personalize";
import { BRAND_CAPTION_EDGE_ID } from "./existingStyle";
import { retrieveEditingContext } from "./retrieve";
import type { StyleSpec } from "./style";
import { WS_A, deps, pref, stated } from "./testFixtures";

const forEdl: ClipForEdl[] = FIXTURE_CLIPS.map((c) => ({
  id: c.id, position: c.position, durationSec: c.durationSec, words: c.transcript?.words ?? null, silences: null,
  medianLuma: null, warmth: null, brightness: null, contrastLevel: null, rmsDb: null, audioLevel: null, hasSpeech: Boolean(c.transcript?.words.length),
}));

/** A new cut in the clean default look (DEFAULT_STYLE: no box, a soft shadow on the lines and on the captions), or in `style`. */
function cut(style: EdlStyle = DEFAULT_STYLE): Edl {
  const { edl } = validateEdl({ segments: [{ clipId: "clip-a", in: 0.4, out: 4.6 }], text: [{ at: 0, end: 2, text: "the morning dish", role: "opening" }], enhance: [], cta: null, music: null, caption: "TEST caption", notes: [] }, forEdl);
  edl.captions = { source: "transcript" };
  edl.style = JSON.parse(JSON.stringify(style));
  return edl;
}

async function personalised(typography: StyleSpec["typography"], from: Edl = cut()) {
  const p0 = pref(WS_A, { ...stated, category: "typography", name: "TEST Brand A text shadow choice", value: { typography } });
  const pkg = await retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" } }, deps({ prefs: [p0] }));
  const p = personalizeEdl(from, pkg);
  return { p, saved: revalidateEdl(p.edl, forEdl).edl };
}

/** What the opening line is drawn with: a soft shadow, nothing, an outline, or a filled box. */
const lineDrawn = (s: EdlStyle): string => {
  const box = presetInStyle(presetForLine("opening", "the morning dish"), s.font, s.textBox, s.accent).box;
  return box.kind === "fill" ? "fill" : box.kind === "outline" ? "outline" : box.shadow ? "shadow" : "plain";
};

describe("the text shadow, independent of the text background", () => {
  it("the default stays: no background means no box with a soft shadow, on the lines and the captions", async () => {
    expect(lineDrawn(DEFAULT_STYLE)).toBe("shadow");
    expect(captionEdgeDrawn(DEFAULT_STYLE)).toBe("shadow");
    const { saved } = await personalised({ background: { kind: "none" } }, cut({ ...DEFAULT_STYLE, textBox: "dark" }));
    expect(saved.style!.textBox).toBe("none");
    expect(lineDrawn(saved.style!)).toBe("shadow");
  });

  it("no background with a shadow: no box, the soft shadow drawn (from a cut that had none)", async () => {
    const { p, saved } = await personalised({ background: { kind: "none" }, shadow: true }, cut({ ...DEFAULT_STYLE, textBox: "plain", captions: { ...DEFAULT_STYLE.captions, textBox: "plain" } }));
    expect(saved.style).toMatchObject({ textBox: "none", captions: { textBox: "none", box: false } });
    expect(lineDrawn(saved.style!)).toBe("shadow");
    expect(captionEdgeDrawn(saved.style!)).toBe("shadow");
    // The background sets the lines' Soft shadow; the shadow brings the captions' soft shadow back too.
    expect(p.changes.map((c) => [c.path, c.to])).toEqual([["typography.background", "none"], ["typography.shadow", { textBox: "none", captionEdge: "none" }]]);
  });

  it("no background without a shadow: no box and no shadow, Text background None and Caption edge None", async () => {
    const { p, saved } = await personalised({ background: { kind: "none" }, shadow: false });
    expect(saved.style).toMatchObject({ textBox: "plain", captions: { textBox: "plain", box: false } });
    expect(lineDrawn(saved.style!)).toBe("plain");
    expect(captionEdgeDrawn(saved.style!)).toBe("plain");
    expect(personalizeNote(p.changes)).toBe("SOCIA used the editing choices confirmed for this brand: the soft shadow removed from the text lines and the captions (text background None, caption edge None).");
  });

  it("no shadow with no background stated: the shadow goes whatever the background is", async () => {
    const { saved } = await personalised({ shadow: false });
    expect(saved.style).toMatchObject({ textBox: "plain", captions: { textBox: "plain" } });
    expect(lineDrawn(saved.style!)).toBe("plain");
  });

  it("a box with no shadow, which the editor supports: the dark box stays and draws no shadow; the captions lose theirs", async () => {
    const { saved } = await personalised({ background: { kind: "box", color: "#000000", opacity: 0.72 }, shadow: false });
    expect(saved.style!.textBox).toBe("dark");
    expect(lineDrawn(saved.style!)).toBe("fill");
    expect(presetInStyle(presetForLine("opening", "the morning dish"), saved.style!.font, saved.style!.textBox, saved.style!.accent).box.shadow).toBeUndefined();
    expect(captionEdgeDrawn(saved.style!)).toBe("plain");
  });

  it("captions on a box with no shadow: the caption box stays (it draws no shadow)", async () => {
    const { saved } = await personalised({ shadow: false }, cut({ ...DEFAULT_STYLE, captions: { ...DEFAULT_STYLE.captions, box: true } }));
    expect(captionEdgeDrawn(saved.style!)).toBe("box");
    expect(saved.style!.captions.box).toBe(true);
  });

  it("an outline with no shadow: the outline stays (it draws no soft shadow)", async () => {
    const { saved } = await personalised({ shadow: false }, cut({ ...DEFAULT_STYLE, textBox: "outline", captions: { ...DEFAULT_STYLE.captions, textBox: "outline" } }));
    expect(saved.style).toMatchObject({ textBox: "outline", captions: { textBox: "outline" } });
    expect(lineDrawn(saved.style!)).toBe("outline");
  });

  it("a shadow asked for behind a filled box: the editor cannot, so it is skipped with the reason", async () => {
    const { p, saved } = await personalised({ background: { kind: "box", color: "#000000", opacity: 0.72 }, shadow: true });
    expect(saved.style!.textBox).toBe("dark");
    expect(p.skipped.find((s) => s.path === "typography.shadow")!.reason).toMatch(/no setting for a soft shadow behind a filled text box/);
  });
});

// A brand's stored "no key words" and the person's own words (Noah, 2026-12-01: explicit customer instructions override
// ordinary saved preferences; the model reads words, the engine executes structured decisions; no keyword detectors).
describe("the brand's 'no key words' against the person's words", () => {
  it("who decides is read from the brief's parts only: typed or accepted text means the model, none means the editor", () => {
    expect(keyWordsRule({ prompt: "highlight the word morning" })).toBe("stated");
    expect(keyWordsRule({ prompt: null, expanded: "SOCIA's fuller version the person accepted" })).toBe("stated");
    // Chosen settings and SOCIA's guide are not the person's words for this video: nothing explicit to override.
    expect(keyWordsRule({ prompt: " ", expanded: "", chosen: "TEST ready-made style", guide: "TEST guide" } as never)).toBe("enforced");
    expect(keyWordsRule(null)).toBe("enforced");
  });

  async function withMarks(keyWords?: "stated" | "enforced") {
    const p0 = pref(WS_A, { ...stated, category: "captions", name: "TEST Brand A no key words", value: { captions: { highlight: { mode: "none" } } } });
    const pkg = await retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" } }, deps({ prefs: [p0] }));
    const edl = cut(); edl.emphasis = ["morning"];
    return personalizeEdl(edl, pkg, keyWords ? { keyWords } : {});
  }

  it("stated: the model's marks stay, nothing is claimed, and the record says it was stated to the model", async () => {
    const p = await withMarks("stated");
    expect(p.edl.emphasis).toEqual(["morning"]);
    expect(p.changes).toEqual([]);
    expect(personalizeNote(p.changes)).toBe("");
    expect(p.keyWords).toBe("stated");
    expect(p.skipped.find((s) => s.path === "captions.highlight")!.reason).toBe(KEY_WORDS_STATED);
  });

  it("enforced (and the default): the cut's key words are removed, and the note says so", async () => {
    for (const p of [await withMarks("enforced"), await withMarks()]) {
      expect(p.edl.emphasis).toBeUndefined();
      expect(p.keyWords).toBe("enforced");
      expect(personalizeNote(p.changes)).toBe("SOCIA used the editing choices confirmed for this brand: no key words highlighted.");
    }
  });
});

// The caption edge the person saved in the brand video style is applied to the cut's captions, at that style's rank,
// recorded with its source; where it draws nothing it is recorded as not applied, and why (review of 8a55d6b3).
describe("the saved caption edge", () => {
  async function withSaved(captions: Record<string, unknown>, from: Edl = cut(), lines = "none") {
    const pkg = await retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" } }, deps({ detail: { video: { brand: { style: { font: "montserrat", textBox: lines, captions }, width: 1080, height: 1920 } } } }));
    const p = personalizeEdl(from, pkg);
    return { p, saved: revalidateEdl(p.edl, forEdl).edl };
  }
  const noKeep = (p: Awaited<ReturnType<typeof withSaved>>["p"]) => [...p.skipped.map((s) => s.reason), ...p.changes.map((c) => c.what)].every((t) => !/\bkeeps?\b/.test(t));

  it("Outline and None are applied, recorded as changes with their source and rank", async () => {
    for (const [value, label] of [["outline", "Outline"], ["plain", "None"]] as const) {
      const { p, saved } = await withSaved({ textBox: value });
      expect(captionEdgeDrawn(saved.style!)).toBe(value);
      expect(p.changes.filter((c) => c.path === CAPTION_EDGE_STEP)).toEqual([expect.objectContaining({ field: "style.captions.textBox", to: value, rank: "confirmed_preference", provenance: expect.objectContaining({ library: "brand", entryId: BRAND_CAPTION_EDGE_ID, confidence: "confirmed" }), what: `caption edge ${label}` })]);
      expect(noKeep(p)).toBe(true);
    }
  });

  it("Soft shadow on a cut already drawing it: applied, nothing to name; on a cut drawing None it is a change", async () => {
    const a = await withSaved({ textBox: "none" });
    expect(captionEdgeDrawn(a.saved.style!)).toBe("shadow");
    expect(a.p.changes.filter((c) => c.path === CAPTION_EDGE_STEP)).toEqual([]);
    const b = await withSaved({ textBox: "none" }, cut({ ...DEFAULT_STYLE, captions: { ...DEFAULT_STYLE.captions, textBox: "plain" } }));
    expect(captionEdgeDrawn(b.saved.style!)).toBe("shadow");
    expect(b.p.changes.find((c) => c.path === CAPTION_EDGE_STEP)!.what).toBe("caption edge Soft shadow");
  });

  it("a caption style that draws its own edge: recorded as not applied, and why", async () => {
    const { p } = await withSaved({ textBox: "outline" }, cut({ ...DEFAULT_STYLE, captions: { ...DEFAULT_STYLE.captions, preset: "editorial" } }));
    expect(p.skipped.find((s) => s.path === CAPTION_EDGE_STEP)!.reason).toMatch(/^Not applied: the caption style Editorial Highlight draws its own edge/);
    expect(p.changes.some((c) => c.path === CAPTION_EDGE_STEP)).toBe(false);
    expect(noKeep(p)).toBe(true);
  });

  it("the caption box on: recorded as not applied (the box draws the same whatever the edge)", async () => {
    const { p, saved } = await withSaved({ textBox: "outline" }, cut({ ...DEFAULT_STYLE, captions: { ...DEFAULT_STYLE.captions, box: true } }));
    expect(captionEdgeDrawn(saved.style!)).toBe("box");
    expect(p.skipped.find((s) => s.path === CAPTION_EDGE_STEP)!.reason).toMatch(/^Not applied: the caption box is on/);
  });

  it("lines None with a saved caption edge: the lines' no-shadow is recorded as not applied to the captions, never as 'keeps'", async () => {
    const { p, saved } = await withSaved({ textBox: "outline" }, cut(), "plain");
    expect(saved.style!.textBox).toBe("plain");
    expect(captionEdgeDrawn(saved.style!)).toBe("outline");
    expect(noKeep(p)).toBe(true);
    expect(personalizeNote(p.changes)).toBe("SOCIA used the editing choices confirmed for this brand: caption edge Outline; the soft shadow removed from the text lines (text background None).");
  });
});

describe("a rejection sets nothing", () => {
  const outline = { color: "#000000", widthFrac: 0.1 };
  const noBackground = () => pref(WS_A, { ...stated, category: "typography", name: "TEST no text background", value: { typography: { background: { kind: "none" } } } });
  const observedOutline = () => pref(WS_A, { kind: "observed", confidence: "high", category: "typography", name: "TEST outline seen", value: { typography: { outline } }, source: "TEST scan", observations: 9, isSynthetic: true });
  const rejectedOutline = () => pref(WS_A, { ...stated, kind: "rejected", category: "typography", name: "TEST no outline", value: { typography: { outline } } });
  const boxOf = async (prefs: ReturnType<typeof pref>[]) => {
    const pkg = await retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" } }, deps({ prefs }));
    const p = personalizeEdl(cut({ ...DEFAULT_STYLE, textBox: "dark" }), pkg);
    return { box: p.edl.style!.textBox, p, pkg };
  };

  it("an outline the customer rejected is not read as an outline they confirmed: 'no text background' stays the soft shadow", async () => {
    // What the customer stated outright does turn the outline on.
    expect((await boxOf([noBackground(), pref(WS_A, { ...stated, category: "typography", name: "TEST outline stated", value: { typography: { outline } } })])).box).toBe("outline");
    expect((await boxOf([noBackground()])).box).toBe("none");
    expect((await boxOf([noBackground(), observedOutline()])).box).toBe("none");
    // The rejection strikes the observed outline and is all that is left at the path. It is not an outline to use.
    const struck = await boxOf([noBackground(), observedOutline(), rejectedOutline()]);
    expect(struck.pkg.decisions.find((d) => d.path === "typography.outline")!.winner).toMatchObject({ rank: "confirmed_preference", value: { avoid: outline } });
    expect(struck.box).toBe("none");
    expect(struck.p.changes.map((c) => [c.path, c.to])).toEqual([["typography.background", "none"]]);
    expect(struck.p.skipped.filter((s) => s.path === "typography.outline").map((s) => s.reason)).toEqual(["The customer rejected this, so nothing is set from it; the model is told to avoid it."]);
    expect((await boxOf([noBackground(), rejectedOutline()])).box).toBe("none");
  });

  it("a rejected value at a path a rule sets is skipped with that reason, not handed to the rule as a value", async () => {
    const font = { category: "serif" as const, weight: 700, match: "exact" as const, supportedFontId: "playfair" as const };
    const prefs = [
      pref(WS_A, { kind: "observed", confidence: "high", category: "typography", name: "TEST serif seen", value: { typography: { font } }, source: "TEST scan", observations: 9, isSynthetic: true }),
      pref(WS_A, { ...stated, kind: "rejected", category: "typography", name: "TEST no serif", value: { typography: { font } } }),
    ];
    const { p } = await boxOf(prefs);
    expect(p.changes).toEqual([]);
    expect(p.skipped.map((s) => [s.path, s.reason])).toEqual([["typography.font", "The customer rejected this, so nothing is set from it; the model is told to avoid it."]]);
  });
});
