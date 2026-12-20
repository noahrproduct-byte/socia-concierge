// White captions get a dark edge where the picture behind them is bright (a white hoodie, 2026-12-18), and only there.
import { describe, expect, it } from "vitest";
import { brightShare, bareWhite, edgedForLight, lightSamples } from "./captionLight";
import { BRAND_CAPTION_EDGE_ID } from "@/lib/editingKnowledge/existingStyle";
import { savedSoftEdge } from "@/lib/editingKnowledge/personalize";
import { asNewCut } from "./newCut";
import { withDefaultTheme } from "./server";
import { captionEdgeDrawn, captionStyle, CLEAN_STYLE } from "./style";
import { heldPlaces } from "./placeShots";
import { captionPages, FPS } from "./timeline";
import type { Edl, TranscriptWord } from "./types";

const words: TranscriptWord[] = Array.from({ length: 40 }, (_, i) => ({ text: i % 8 === 7 ? "word." : "word", startMs: i * 400, endMs: i * 400 + 350, confidence: 1 }));
const cut = (x: object = {}, style = CLEAN_STYLE) => ({ version: 1, fps: 30, width: 1080, height: 1920, captions: true, segments: [{ id: "s1", clipId: "a", in: 2, out: 14, role: "opener", note: "" }], text: [], audio: [], notes: [], broll: [], scenes: [], emphasis: [], style, read: { kind: "advice", carrier: "words", aim: "", why: "" }, ...x }) as unknown as Edl;
const pixels = (...rgb: [number, number, number][]) => rgb.flatMap((p) => [...p, 255]);

describe("white captions on a bright picture", () => {
  it("get the dark edge for the whole video when enough of them are hard to read", () => {
    const out = edgedForLight(cut(), [0.9, 0.6, 0, 0, 0, 0, 0, 0])!;
    expect(captionEdgeDrawn(cut().style!)).toBe("shadow");
    expect(captionEdgeDrawn(out.style!)).toBe("outline");
    expect({ ...out, style: null }).toEqual({ ...cut(), style: null });
  });
  it("stay as they are on a dark picture, for one bright moment, or when nothing was seen", () => {
    for (const shares of [[], [0, 0.1, 0.2], [1], [1, 0, 0, 0], [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0]]) expect([shares, edgedForLight(cut(), shares)]).toEqual([shares, null]);
  });
  it("leaves captions that have an edge or a box, a chosen plain look, no captions, and a cut whose kind was not read", () => {
    const st = (c: object) => ({ ...CLEAN_STYLE, captions: { ...CLEAN_STYLE.captions, ...c } }) as typeof CLEAN_STYLE;
    for (const e of [cut({}, st({ textBox: "outline" })), cut({}, st({ box: true })), cut({}, st({ textBox: "plain" })), cut({ edgeChosen: true }), cut({ captions: null })]) expect([bareWhite(e), edgedForLight(e, [1, 1, 1]), lightSamples(e, { a: words })]).toEqual([false, null, []]);
    expect([edgedForLight(cut({ read: undefined }), [1, 1, 1]), lightSamples(cut({ read: undefined }), { a: words })]).toEqual([null, []]);
  });
  it("works on a cut as SOCIA makes it, whose captions carry the default edge", () => {
    const e = asNewCut(withDefaultTheme(cut({ targetSec: { min: 10, max: 20 } }), [], null));
    expect([e.style!.captions.textBox, bareWhite(e), captionEdgeDrawn(edgedForLight(e, [1, 1, 1])!.style!)]).toEqual(["none", true, "outline"]);
  });
  it("knows a soft shadow the brand saved from SOCIA's own default", () => {
    const pkg = (value?: string) => ({ decisions: [], filtered: { items: value ? [{ entryId: BRAND_CAPTION_EDGE_ID, kind: "confirmed", rank: "saved_brand_preference", editorValue: { field: "style.captions.textBox", value } }] : [] } }) as never;
    expect([savedSoftEdge(pkg("none")), savedSoftEdge(pkg("outline")), savedSoftEdge(pkg())]).toEqual([true, false, false]);
  });
  it("counts what white words are lost on: a white shirt, a pale wall, never skin or a street", () => {
    expect(brightShare(pixels([245, 245, 245], [200, 195, 185], [190, 140, 115], [90, 95, 100]))).toBe(0.5);
    expect(brightShare([])).toBe(0);
  });
  it("looks in the footage at the second that plays behind a caption, never under a cover or a graphic", () => {
    const at = lightSamples(cut(), { a: words });
    expect(at.length).toBeGreaterThan(3);
    expect(at.length).toBeLessThanOrEqual(10);
    expect(at.every((s) => s.clipId === "a" && s.clipSec >= 2 && s.clipSec <= 14)).toBe(true);
    // The wall of clips over the opening hides it too.
    expect(lightSamples(cut({ broll: [], grid: { cols: 2, rows: 1, sec: 3, tiles: [] } }), { a: words }).every((x) => x.clipSec >= 3)).toBe(true);
    const under = lightSamples(cut({ broll: [], covers: [{ id: "c", clipId: "a", start: 2, end: 8, why: "x" }] }), { a: words });
    expect(under.length).toBeGreaterThan(0);
    expect(under.every((s) => s.clipSec >= 8)).toBe(true);
  });
  it("looks where each caption is drawn: the place SOCIA moved it to, not the track's", () => {
    const track = cut().style!.captions.position, places = (e: Edl, heads?: Parameters<typeof lightSamples>[2]) => [...new Set(lightSamples(e, { a: words }, heads).map((s) => s.place))];
    expect(places(cut())).toEqual([track]);
    const keys = captionPages(cut(), { a: words }, FPS, captionStyle(cut().style!.captions.preset).pageMs, captionStyle(cut().style!.captions.preset).maxWords).map((p) => p.key);
    expect(places(cut({ captionPlaces: { from: track, at: Object.fromEntries(keys.map((k) => [k, "top"])) } }))).toEqual(["top"]);
    expect(places(cut({ captionPlaces: { from: "top", at: {}, own: true } }))).toEqual(["top"]);
    // Placed shot by shot: the place is worked out from the head in the clip, as the video draws it.
    const held = cut({ captionPlaces: { from: track, at: {}, held: true } }), head = [{ clipId: "a", width: 1080, height: 1920, heads: [2, 5, 8, 11, 14].map((t) => ({ t, top: 0.5, bottom: 0.85 })) }] as never;
    expect(places(held, head)).toEqual([...new Set(heldPlaces(held, head, { a: words })!.map((x) => x ?? track))]);
  });
});
