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
import { personalizeEdl, personalizeNote } from "./personalize";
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
    expect(personalizeNote(p.changes)).toBe("SOCIA used the editing choices confirmed for this brand: no shadow behind the text and captions (text background None, caption edge None).");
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
    expect(p.skipped.find((s) => s.path === "typography.shadow")!.reason).toMatch(/no shadow behind a filled text box/);
  });
});
