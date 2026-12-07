// The visual previews on My editing style (./Previews.tsx), as the server first draws them, from made-up previews:
// every sentence, label and position is the preview's own, agreeing and differing marks differ by shape, a band is
// shaded or outlined or absent, a row or a sample that is not drawn says why, and a key with nothing at it draws
// nothing. The caption frames are a stand-in here (the Remotion player is never drawn in a test): what is checked is
// what the sample hands them.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Previews } from "@/lib/editingDna/previews";
import { DEFAULT_STYLE, type EdlStyle } from "@/lib/studioClips/style";

// next/dynamic stands in for the caption frame: it draws its props, so the wiring can be read from the markup.
vi.mock("next/dynamic", () => ({
  default: () => (props: Record<string, unknown>) => createElement("i", { "data-frame": JSON.stringify(props) }),
}));

const { Preview, PreviewsProvider } = await import("./Previews");

const AFTER: EdlStyle = { ...DEFAULT_STYLE, captions: { ...DEFAULT_STYLE.captions, position: "middle", uppercase: true } };

const PREVIEWS: Previews = {
  "pattern:pacing.durationSec": {
    kind: "bar", of: "pattern",
    ends: { min: { value: 12, label: "TEST 12" }, max: { value: 40, label: "TEST 40" } },
    marks: [
      { id: "v1", label: null, value: 12, at: 0, agrees: true },
      { id: "v2", label: null, value: 20, at: 0.2857, agrees: true },
      { id: "v3", label: null, value: 40, at: 1, agrees: false },
    ],
    band: { min: 14, max: 24, from: 0.0714, to: 0.4286 },
    label: "TEST bar label",
    says: "TEST bar says",
  },
  "pattern:pacing.cutsPerMin": {
    kind: "bar", of: "pattern",
    ends: { min: { value: 1, label: "TEST 1" }, max: { value: 2, label: "TEST 2" } },
    marks: [{ id: "v1", label: null, value: 1, at: 0, agrees: false }, { id: "v2", label: null, value: 2, at: 1, agrees: false }],
    band: null,
    label: "TEST no band label",
    says: "TEST no band says",
  },
  "pref:p1": {
    kind: "bar", of: "preference",
    ends: { min: { value: 10, label: "TEST 10" }, max: { value: 30, label: "TEST 30" } },
    marks: [{ id: "v1", label: null, value: 12, at: 0.1, agrees: true }],
    band: { min: 10, max: 20, from: 0, to: 0.5 },
    label: "TEST pref label",
    says: "TEST pref says",
  },
  "shots:pacing.shotSpread": {
    kind: "shots",
    rows: [{ id: "v1", agrees: true }, { id: "v2", agrees: false }],
    says: "TEST shots says",
  },
  strips: {
    kind: "strips",
    of: {
      v1: { id: "v1", label: "TEST First video", drawn: true, blocks: [{ start: 0, width: 0.25 }, { start: 0.25, width: 0.75 }], span: 0.5, aria: "TEST 2 shots aria" },
      v2: { id: "v2", label: null, drawn: false, says: "TEST not drawn says" },
    },
  },
  "seen:captions.seen": {
    kind: "caption", drawn: true, words: "TEST sample line",
    before: DEFAULT_STYLE, after: AFTER,
    emphasis: { before: ["sample"], after: [] },
    sets: ["captions in the middle"],
    says: "TEST caption says",
  },
  "pref:p2": { kind: "caption", drawn: false, says: "TEST nothing to draw" },
};

const draw = (at: string, nameOf?: (id: string) => string) =>
  renderToStaticMarkup(createElement(PreviewsProvider, { previews: PREVIEWS, nameOf }, createElement(Preview, { at })));
const count = (html: string, re: RegExp) => (html.match(re) ?? []).length;

describe("visual previews", () => {
  it("draws nothing for a key with no preview, and nothing at all without previews", () => {
    expect(draw("pattern:pacing.nothing")).toBe("");
    expect(draw("shots:pacing.durationSec")).toBe("");
    expect(renderToStaticMarkup(createElement(PreviewsProvider, { previews: undefined }, createElement(Preview, { at: "pattern:pacing.durationSec" })))).toBe("");
  });

  it("a finding's range bar: an image labelled by the preview, a tick per agreeing video and an open circle per differing one, a shaded band, the ends and the sentence as text", () => {
    const html = draw("pattern:pacing.durationSec");
    expect(html).toContain('role="img" aria-label="TEST bar label"');
    expect(count(html, /<line class="es-pv-mark es-pv-mark--agrees" data-agrees=""/g)).toBe(2);
    expect(count(html, /<circle class="es-pv-mark es-pv-mark--differs" data-differs=""/g)).toBe(1);
    // Marks sit at their own positions; the band runs from `from` to `to`.
    expect(html).toContain('x1="0%" x2="0%"');
    expect(html).toContain('cx="100%"');
    expect(html).toMatch(/<line class="es-pv-band" x1="7\.1\d*%" x2="42\.8\d*%"/);
    expect(html).not.toContain("es-pv-range");
    // No text inside the drawing: the ends and the sentence are HTML under it.
    expect(html).not.toMatch(/<svg[^]*<text[^]*<\/svg>/);
    expect(html).toMatch(/<\/svg><\/div><div class="es-pv-ends"><span>TEST 12<\/span><span>TEST 40<\/span><\/div><p class="es-note es-pv-says">TEST bar says<\/p>/);
    expect(html).not.toContain("tabindex");
  });

  it("a finding with no band draws no band", () => {
    const html = draw("pattern:pacing.cutsPerMin");
    expect(html).toContain('aria-label="TEST no band label"');
    expect(html).not.toContain("es-pv-band");
    expect(html).not.toContain("es-pv-range");
    expect(count(html, /<circle /g)).toBe(2);
    expect(html).toContain("TEST no band says");
  });

  it("the customer's own range is outlined, not shaded", () => {
    const html = draw("pref:p1");
    expect(html).toContain('aria-label="TEST pref label"');
    expect(html).not.toContain("es-pv-band");
    expect(html).toContain('<g class="es-pv-range">');
    expect(count(html, /<g class="es-pv-range">(?:<line [^>]*>(?:<\/line>)?){4}<\/g>/g)).toBe(1);
    expect(html).toContain("<span>TEST 10</span><span>TEST 30</span>");
    expect(html).toContain("TEST pref says");
  });

  it("shot rows: the sentence once above, a labelled strip with one block a shot, and a row that is not drawn says why", () => {
    const html = draw("shots:pacing.shotSpread");
    expect(count(html, /TEST shots says/g)).toBe(1);
    expect(html.indexOf("TEST shots says")).toBeLessThan(html.indexOf("es-pv-row"));
    expect(html).toContain('role="img" aria-label="TEST 2 shots aria"');
    expect(count(html, /<rect class="es-pv-shot"/g)).toBe(2);
    expect(html).toContain('x="25%" width="75%"');
    // The strip is as wide as the video is long against the longest drawn (span 0.5: half the row).
    expect(html).toMatch(/<svg class="es-pv-svg es-pv-svg--strip" role="img" aria-label="TEST 2 shots aria" style="width:50%"/);
    expect(html).toContain('<span class="es-pv-row-name">TEST First video</span>');
    expect(html).toContain('<span class="es-pv-row-says">TEST not drawn says</span>');
    expect(count(html, /<svg /g)).toBe(1);
    // Agreeing rows under the page's own label for them, then the differing ones.
    expect(html.indexOf("Videos that agree")).toBeLessThan(html.indexOf("TEST First video"));
    expect(html.indexOf("Videos that differ")).toBeLessThan(html.indexOf("TEST not drawn says"));
    expect(html).toContain("Untitled video");
    // The page's own names for the videos, where it hands them in.
    expect(draw("shots:pacing.shotSpread", (id) => `TEST name ${id}`)).toContain('<span class="es-pv-row-name">TEST name v2</span>');
  });

  it("a caption sample: a figure, both frames handed the editor's own style objects and the same key words, the sentence as its caption", () => {
    const html = draw("seen:captions.seen");
    expect(html).toMatch(/^<figure class="es-pv es-pv-caption"><div class="es-pv-frames" aria-hidden="true">/);
    expect(html).toMatch(/<figcaption class="es-note es-pv-says">TEST caption says<\/figcaption><\/figure>$/);
    const frames = Array.from(html.matchAll(/data-frame="([^"]*)"/g)).map((m) => JSON.parse(m[1].replace(/&quot;/g, '"')));
    expect(frames).toEqual([
      { words: "TEST sample line", style: DEFAULT_STYLE, emphasis: ["sample"], keys: ["sample"] },
      { words: "TEST sample line", style: AFTER, emphasis: [], keys: ["sample"] },
    ]);
  });

  it("a caption sample that is not drawn shows only its sentence", () => {
    expect(draw("pref:p2")).toBe('<p class="es-note es-pv-says">TEST nothing to draw</p>');
  });
});
