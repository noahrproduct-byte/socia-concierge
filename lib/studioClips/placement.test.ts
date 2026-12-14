// Noah's founder ad (run a9ffaff4, 2026-12-13): the captions sat across his face for the first 20 s. Measured on his
// own clip in the browser (lookAtCut, the face finder SOCIA uses): his head fills about 28 to 57% of the frame while he
// is on camera, and the finder "sees" a head near the top of the frame in the notebook footage SOCIA covers. Those
// false heads, and samples spent on the covered graphics, outvoted the real face in the one place the captions took
// for the whole video. These pin the fix: covered footage is never looked at, every shot is, and each caption on a
// shot where it would still cross the face sits below the chin, or at the top when the face is low.
import { describe, expect, it } from "vitest";
import { captionBand, headFromRows, headOf, placeClear, placeOf, samplesFor, type Look } from "./placement";
import { captionPages } from "./timeline";
import { captionStyle } from "./style";
import type { Edl, TranscriptWord } from "./types";

const W: TranscriptWord[] = Array.from({ length: 120 }, (_, i) => ({ text: `w${i}`, startMs: i * 500, endMs: i * 500 + 400, confidence: 1 }));
const words = { c1: W };
const edl = (extra: Partial<Edl> = {}): Edl => ({ version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 5, max: 70 }, segments: [{ id: "s1", clipId: "c1", in: 0, out: 20, role: "opener", note: "" }, { id: "s2", clipId: "c1", in: 20, out: 36, role: "body", note: "" }, { id: "s3", clipId: "c1", in: 36, out: 60, role: "ending", note: "" }], text: [], captions: { source: "transcript" }, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [], style: { font: "montserrat", accent: "#ffffff", textBox: "outline", captions: { position: "middle", size: "l", box: false, uppercase: false, preset: "classic" } }, covers: [{ id: "cover-1", clipId: "c1", start: 36, end: 60, why: "you asked not to show the notebook" }], ...extra }) as Edl;
// What the finder gave on the founder clip (rounded): the face on camera, and false heads under the notebook.
const FACE = { top: 0.28, bottom: 0.57 };
const looks: Look[] = [
  { sec: 1, head: FACE }, { sec: 10, head: FACE }, { sec: 24, head: FACE },
  ...[38, 40, 42, 44, 46, 48, 50, 52, 54, 56, 58].map((sec) => ({ sec, head: { top: 0.05, bottom: 0.18 } })),
];
const overlaps = (a: { top: number; bottom: number }, b: { top: number; bottom: number }) => Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.02;

describe("captions keep off the face", () => {
  it("covered footage is never looked at, and every shot the viewer sees is", () => {
    const s = samplesFor(edl(), words);
    expect(s.every((x) => x.sec < 36)).toBe(true);
    expect(s.some((x) => x.sec < 20) && s.some((x) => x.sec >= 20 && x.sec < 36)).toBe(true);
  });
  it("false heads in covered footage don't outvote the face: no caption on a shot with the face crosses it", () => {
    const out = placeClear(edl(), looks, words).edl;
    const spec = captionStyle("classic");
    const track = out.style!.captions.position;
    for (const p of captionPages(out, words, 30, spec.pageMs, spec.maxWords).filter((x) => x.from / 30 < 36)) {
      const pos = (out.captionPlaces?.from === track ? out.captionPlaces.at[p.key] : undefined) ?? track;
      expect(overlaps(captionBand(pos, "l"), FACE), `caption at ${(p.from / 30).toFixed(1)}s in ${pos}`).toBe(false);
    }
  });
  it("placed shot by shot: where a later shot has the face low, its captions go to the top", () => {
    const low = { top: 0.6, bottom: 0.85 };
    const out = placeClear(edl({ covers: undefined, style: { ...edl().style!, captions: { ...edl().style!.captions, position: "lower" } } }), [{ sec: 5, head: { top: 0.2, bottom: 0.45 } }, { sec: 28, head: low }], words).edl;
    const spec = captionStyle("classic");
    const pages = captionPages(out, words, 30, spec.pageMs, spec.maxWords);
    const at = (sec: number) => pages.find((p) => p.from / 30 >= sec)!;
    expect(out.captionPlaces?.at[at(5).key]).toBeUndefined();
    expect(out.captionPlaces?.at[at(25).key]).toBe("top");
    expect(out.captionPlaces?.from).toBe(out.style!.captions.position);
  });
  it("the bands are where the renderer draws (style.ts captionLayout): large lower captions reach the founder's chin, bottom ones clear it", () => {
    expect(overlaps(captionBand("lower", "l"), FACE)).toBe(true);
    expect(overlaps(captionBand("bottom", "l"), FACE)).toBe(false);
  });
  it("on the founder clip the captions end up below his chin, where Noah's own edit has them", () => {
    const out = placeClear(edl(), looks, words).edl;
    expect(out.style!.captions.position).toBe("bottom");
  });
  it("placed against the track's place: once it changes (the Position control, a request), the moved ones are set aside", () => {
    const e = edl({ covers: undefined, style: { ...edl().style!, captions: { ...edl().style!.captions, position: "lower" } } });
    const out = placeClear(e, [{ sec: 5, head: { top: 0.2, bottom: 0.45 } }, { sec: 28, head: { top: 0.6, bottom: 0.85 } }], words).edl;
    const key = Object.keys(out.captionPlaces!.at)[0];
    expect(placeOf(out, key)).toBe("top");
    expect(placeOf({ ...out, style: { ...out.style!, captions: { ...out.style!.captions, position: "bottom" } } }, key)).toBeUndefined();
  });
  it("never moved up to the top while a graphic is on screen", () => {
    const e = edl({ covers: undefined, scenes: [{ id: "g1", kind: "line", key: "", atSec: 20, dur: 15, text: "One platform" }] as Edl["scenes"] });
    const out = placeClear(e, [{ sec: 28, head: { top: 0.6, bottom: 0.85 } }], words).edl;
    expect(Object.values(out.captionPlaces?.at ?? {})).not.toContain("top");
  });
  it("no face found: nothing moves", () => {
    const e = edl();
    expect(placeClear(e, [{ sec: 2, head: null }], words).edl).toBe(e);
  });
});

describe("the head read from the person's outline (founder ad, 2026-12-13: captions on his mouth)", () => {
  it("a close framing: the head is the narrow part above the shoulders, not the top third", () => {
    // 100 rows: nothing to row 20, a head 25% wide to row 58, shoulders 80% wide to the bottom.
    const widths = Array.from({ length: 100 }, (_, y) => (y < 20 ? 0 : y < 58 ? 0.25 : 0.8));
    const head = headFromRows(widths)!;
    expect(head.top).toBeCloseTo(0.19, 2);
    expect(head.bottom).toBeCloseTo(0.6, 2);
    // The top third of the outline would have ended at about 0.47, above his chin.
    expect(headOf({ top: 0.2, bottom: 1 }).bottom).toBeLessThan(0.5);
  });
  it("a tight close-up, the face the widest part: nothing read", () => {
    // The face fills the frame from the top edge, widening to the jaw; no shoulders below.
    expect(headFromRows(Array.from({ length: 100 }, (_, y) => Math.min(0.75, 0.4 + y * 0.012)))).toBeNull();
    // A big face from the top edge, the hair widening over the top tenth: too short to be a head over shoulders.
    expect(headFromRows(Array.from({ length: 100 }, (_, y) => Math.min(0.6, 0.05 + y * 0.055)), 0.06)).toBeNull();
  });
  it("no shoulders in the outline: nothing read (the top third is used)", () => {
    expect(headFromRows(Array.from({ length: 100 }, (_, y) => (y < 20 ? 0 : 0.3)))).toBeNull();
    expect(headFromRows(new Array(100).fill(0))).toBeNull();
  });
});
