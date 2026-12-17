// Noah, 2026-12-16: captions hold one place through a shot, stay off the face, and stay right after zooms, cuts and
// joins; Make and the test bench place them with the same step. The readings here are of the raw footage, as stored.
import { describe, expect, it } from "vitest";
import { revalidateEdl } from "./edl";
import { cleanHeads, headAtClip, headByShot, headNote, headSpans, headsOf, headsText, headToChin, looksFrom, shownAt, unmeasured, type ClipHead, type HeadClip } from "./heads";
import { captionBand, placeOf } from "./placement";
import { THEMES } from "./themes";
import { captionsHold } from "./evals/captionsHold";
import { applyOps, describeCut } from "./instruct";
import { askedPlace, toldPlace, captionBands, clearOfCards, crossed, heldPlaces, linesHideCaptions, offFaceMeasured } from "./placeShots";
import { pictureWindow, skinOf } from "./splitSkins";
import { applyTheme, resetToTheme, setThemeOverride } from "./themes/apply";
import { autoPlace, CAPTION_STYLES, captionStyle, captionStyleOf, CLEAN_STYLE, ownPlace, withCaptionStyle, type CaptionPosition } from "./style";
import { captionPages, FPS, timeline } from "./timeline";
import type { ClipCard, ClipFacts, Edl, EdlSegment, TranscriptWord } from "./types";

const said = (n: number, step = 400): TranscriptWord[] => Array.from({ length: n }, (_, i) => ({ text: `w${i}`, startMs: i * step, endMs: i * step + step - 60, confidence: 1 }));
const still = (top: number, bottom: number, sec = 60, step = 1.5): ClipHead[] => Array.from({ length: Math.min(40, Math.ceil(sec / step) + 1) }, (_, i) => ({ t: i * step, head: { top, bottom } }));
const seg = (id: string, from: number, to: number, x: Partial<EdlSegment> = {}): EdlSegment => ({ id, clipId: "c1", in: from, out: to, role: "body", note: "", ...x });
const cut = (segments: EdlSegment[], position: CaptionPosition = "lower", x: Partial<Edl> = {}): Edl => ({
  version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 5, max: 70 }, segments, text: [], enhance: [], audio: [], music: "", notes: [], captions: { source: "transcript" },
  style: { ...CLEAN_STYLE, captions: { ...CLEAN_STYLE.captions, position, size: "m" } }, ...x,
} as unknown as Edl);
const clip = (heads: ClipHead[] | undefined, x: Partial<HeadClip> = {}): HeadClip & { words: TranscriptWord[] } => ({ clipId: "c1", width: 1080, height: 1920, heads, words: said(150), ...x });
const pagesOf = (e: Edl, words: TranscriptWord[]) => { const spec = captionStyle(e.style!.captions.preset); return captionPages(e, { c1: words }, FPS, spec.pageMs, spec.maxWords); };
const placed = (e: Edl, c: ReturnType<typeof clip>) => clearOfCards(pagesOf(e, c.words), e, { c1: c.words }, heldPlaces(e, [c], { c1: c.words }));
/** The places captions take in each shot, by shot, as the renderer gets them. */
const placesByShot = (e: Edl, c: ReturnType<typeof clip>) => {
  const tl = timeline(e);
  return tl.segments.map((s, i) => new Set(placed(e, c).filter((p) => p.from >= s.startFrame && p.from < (tl.segments[i + 1]?.startFrame ?? tl.durationFrames)).map((p) => p.place ?? placeOf(e, p.key) ?? e.style!.captions.position)));
};
const save = (e: Edl, c: ReturnType<typeof clip>) => revalidateEdl(e, [{ id: "c1", position: 0, durationSec: 60, words: c.words, silences: null } as never]).edl!;
/** Captions that cover the head at some moment they are up. */
const onFace = (e: Edl, c: ReturnType<typeof clip>) => { const looks = looksFrom(e, [c])!, bands = captionBands(e); return placed(e, c).filter((p) => crossed(bands[p.place ?? e.style!.captions.position], looks.filter((l) => l.sec * FPS >= p.from && l.sec * FPS < p.from + p.durationInFrames)) > 0).length; };

describe("a reading of the footage becomes what the viewer sees", () => {
  const s = (x: Partial<EdlSegment>) => timeline(cut([seg("s1", 0, 10, x)])).segments[0];
  const head = { top: 0.3, bottom: 0.5 }, size = { width: 1080, height: 1920 };
  it("as filmed, when nothing moves it", () => expect(shownAt(head, s({}), 0, 10, size, size)).toEqual(head));
  it("a slow move in makes the head bigger by the end of the shot", () => {
    const z = s({ motion: { zoom: { from: 1, to: 1.5, x: 0.5, y: 0.4, ease: "linear" } } });
    expect(shownAt(head, z, 0, 0, size, size)).toEqual(head);
    const end = shownAt(head, z, 0, z.durationFrames - 1, size, size);
    expect(end.top).toBeCloseTo(0.25, 2); expect(end.bottom).toBeCloseTo(0.55, 2);
  });
  it("a punch-in makes it bigger only while it is in", () => {
    const p = s({ punches: [4, 7] });
    expect(shownAt(head, p, 0, 30, size, size)).toEqual(head);
    expect(shownAt(head, p, 0, 150, size, size).top).toBeLessThan(0.3);
    expect(shownAt(head, p, 0, 240, size, size)).toEqual(head);
  });
  it("a reframe and footage of another shape are cropped the way the video crops them", () => {
    expect(shownAt(head, s({ frame: { zoom: 2, x: 0.5, y: 0.5 } }), 0, 0, size, size).top).toBeCloseTo(0.1, 2);
    // Square footage in a tall frame fills its height; tall footage in a square frame loses its top and bottom.
    expect(shownAt(head, s({}), 0, 0, { width: 1000, height: 1000 }, size).top).toBeCloseTo(0.3, 2);
    expect(shownAt(head, s({}), 0, 0, size, { width: 1080, height: 1080 }).top).toBeCloseTo(0.5 - 0.2 * (1920 / 1080), 2);
  });
  it("the readings either side of a moment are taken together, and a gap is not guessed", () => {
    const heads: ClipHead[] = [{ t: 0, head: { top: 0.2, bottom: 0.4 } }, { t: 2, head: { top: 0.3, bottom: 0.5 } }, { t: 20, head: null }];
    expect(headAtClip(heads, 1)).toEqual({ top: 0.2, bottom: 0.5 });
    expect(headAtClip(heads, 12)).toBeUndefined();
    // Footage the cut leaves out says where the head is only where it is nearer than the shot's own.
    const cutAway: ClipHead[] = [{ t: 4, head: { top: 0.3, bottom: 0.6 } }, { t: 6, head: { top: 0, bottom: 0.1 } }];
    expect(headAtClip(cutAway, 4.6, { from: 0, to: 4.7 })).toEqual({ top: 0.3, bottom: 0.6 });
    expect(headAtClip(cutAway, 5.5, { from: 0, to: 5.6 })).toEqual({ top: 0, bottom: 0.6 });
    expect(headAtClip(cutAway, 4.6)).toEqual({ top: 0, bottom: 0.6 });
    // What SOCIA is told leaves the gap out; only where things are drawn takes the nearest reading, after Make has measured what it shows (unmeasured).
    const e = cut([seg("s1", 0, 20)]), told = looksFrom(e, [clip(heads)])!;
    expect(told.some((l) => l.sec > 5 && l.sec < 17)).toBe(false);
    expect(looksFrom(e, [clip(heads)], true)!.filter((l) => l.sec > 5 && l.sec < 17).every((l) => l.head)).toBe(true);
    const missing = unmeasured(e, [clip(heads)]).get("c1")!;
    expect(missing.length).toBeGreaterThan(3);
    expect(unmeasured(e, [clip([...heads, ...missing.map((t) => ({ t, head: null }))])]).size).toBe(0);
  });
});

describe("the chin, from the person's outline", () => {
  // Rows of the real founder footage at 20.5 s and 0.4 s, 50 to the frame (chin seen at 59% and 62%).
  const rows = (from: number, w: number[]) => [...Array(from).fill(0), ...w.map((x) => x / 100)];
  it("is the narrowest row between the face and the shoulders", () => {
    const late = headToChin(rows(15, [6, 23, 33, 39, 41, 41, 42, 41, 39, 36, 34, 31, 28, 26, 23, 25, 40, 50, 72, 80, 86, 89, 90, 91, 92, 94, 95, 95, 96, 96, 97, 97, 98, 98, 98]))!;
    expect(late.top).toBeCloseTo(0.29, 2); expect(late.bottom).toBeGreaterThan(0.59); expect(late.bottom).toBeLessThan(0.63);
    const early = headToChin(rows(18, [20, 29, 35, 37, 39, 39, 38, 35, 34, 32, 28, 26, 23, 22, 24, 47, 61, 80, 85, 87, 93, 96, 95, 98, 98, 98, 98, 98, 98, 98, 98, 98]))!;
    expect(early.bottom).toBeGreaterThan(0.62); expect(early.bottom).toBeLessThan(0.68);
  });
  it("nothing is claimed where there is no neck to see", () => {
    expect(headToChin(Array(50).fill(0))).toBeNull();
    expect(headToChin(rows(5, Array.from({ length: 45 }, (_, i) => Math.min(95, 20 + i * 3))))).toBeNull();
    expect(headToChin(rows(5, Array(45).fill(80)))).toBeNull();
  });
});

describe("what is stored is checked", () => {
  it("keeps readings inside the clip and the frame, in order, 240 at most", () => {
    expect(cleanHeads([{ t: 3, head: null }, { t: 1, head: { top: 0.1, bottom: 0.4 } }, { t: 99, head: null }, { t: 2, head: { top: 0.5, bottom: 1.4 } }, { t: "1", head: null }, null, { t: 1 }], 10)).toEqual([{ t: 1, head: { top: 0.1, bottom: 0.4 } }, { t: 3, head: null }]);
    expect(cleanHeads(Array.from({ length: 300 }, (_, i) => ({ t: i / 30, head: null })), 10)).toHaveLength(240);
    expect(cleanHeads("x", 10)).toBeUndefined();
  });
  it("in a clip SOCIA saw nobody in, nothing found there is a head", () => {
    const row = { facts: { heads: still(0.1, 0.3, 10) } as unknown as ClipFacts, card: { people: "none" } as ClipCard, duration_s: 10 };
    expect(looksFrom(cut([seg("s1", 0, 10)]), [clip(headsOf(row))])!.every((l) => l.head === null)).toBe(true);
    expect(headsOf({ ...row, card: { people: "one" } as ClipCard })).toHaveLength(8);
  });
});

describe("captions hold one place through each shot and stay off the face", () => {
  it("changes place only where the shot changes", () => {
    // High in the first twenty seconds of the clip, low after.
    const heads: ClipHead[] = Array.from({ length: 30 }, (_, i) => ({ t: i * 1.4, head: i * 1.4 < 20 ? { top: 0.15, bottom: 0.4 } : { top: 0.5, bottom: 0.78 } }));
    const c = clip(heads), e = offFaceMeasured(cut([seg("s1", 0, 17), seg("s2", 24, 38)]), [c])!.edl;
    const places = placesByShot(e, c);
    expect(places.map((p) => p.size)).toEqual([1, 1]);
    expect([...places[0]][0]).not.toBe("top");
    expect([...places[1]][0]).toBe("top");
  });
  it("a shot that zooms until the chin reaches the captions has them clear from its first word", () => {
    const c = clip(still(0.2, 0.49)), z = { motion: { zoom: { from: 1, to: 1.35, x: 0.5, y: 0.2, ease: "linear" as const } } };
    expect(crossed(captionBand("lower", "m"), looksFrom(cut([seg("s1", 0, 12)]), [c])!)).toBe(0);
    const e = offFaceMeasured(cut([seg("s1", 0, 12, z), seg("s2", 12, 40)]), [c])!.edl, places = placesByShot(e, c);
    expect([...places[0]]).toEqual(["bottom"]);
    expect([...places[1]]).toEqual(["lower"]);
  });
  it("is kept by a save, and by a change of caption style that pages the words differently", () => {
    const c = clip(still(0.2, 0.49)), z = { motion: { zoom: { from: 1, to: 1.35, x: 0.5, y: 0.2, ease: "linear" as const } } };
    const e = offFaceMeasured(cut([seg("s1", 0.2, 12.3, z), seg("s2", 14, 40)]), [c])!.edl;
    const kept = revalidateEdl(e, [{ id: "c1", position: 0, durationSec: 60, words: c.words } as never]).edl!;
    const restyled = { ...kept, style: { ...kept.style!, captions: { ...kept.style!.captions, preset: "pop" as never } } };
    for (const x of [kept, restyled]) expect(placesByShot(x, c).map((p) => [...p])).toEqual([["bottom"], ["lower"]]);
  });
  it.each([0, 1, 2, 3])("stays right after an edit: a shot made longer, a zoom added, a shot moved, another theme (part %i of 4)", (part) => {
    const c = clip(still(0.2, 0.5)), z = { motion: { zoom: { from: 1, to: 1.35, x: 0.5, y: 0.2, ease: "linear" as const } } };
    const made = save(offFaceMeasured(cut([seg("s1", 0, 12, z), seg("s2", 20, 40)]), [c])!.edl, c);
    const edits: Edl[] = [
      applyOps(made, [{ op: "trim_cut", index: 1, startSec: 0, endSec: 16 }] as never, [{ id: "c1", position: 0, durationSec: 60, words: c.words, moments: [] }] as never).edl,
      { ...made, segments: made.segments.map((s) => ({ ...s, ...z })) }, { ...made, segments: [...made.segments].reverse() },
      ...THEMES.map((t) => applyTheme(made, t, { words: { c1: c.words } })),
      // A colour, a font, a size or the theme as shipped, on a cut whose theme puts captions where SOCIA moved them from.
      ...THEMES.flatMap((t) => {
        const themed = save(offFaceMeasured(applyTheme(cut([seg("s1", 0, 12, z), seg("s2", 20, 40)]), t), [c])!.edl, c);
        return [{ typography: { highlight: "#00ff00" } }, { color: { accent: "#ff0000" } }, { typography: { captionFont: "inter" } }, { typography: { captionSize: "s" } }].map((p) => setThemeOverride(themed, p)).concat(resetToTheme(themed));
      }),
    ];
    expect(edits[0].segments[0].out).toBeGreaterThan(15);
    for (const [i, x] of edits.entries()) if (i % 4 === part) for (const e of [x, save(x, c)]) {
      for (const p of placesByShot(e, c)) expect(p.size, `edit ${i}`).toBeLessThanOrEqual(1);
      expect(e.captionPlaces, `edit ${i}`).toMatchObject({ held: true });
      expect(onFace(e, c), `edit ${i}`).toBe(0);
    }
  });
  it("one word at a time is one line: a chin above the letters leaves the place free", () => {
    const pop = { ...CLEAN_STYLE, captions: { ...CLEAN_STYLE.captions, preset: "pop" as never, size: "l" as const, position: "bottom" as const, box: false } };
    const e = { ...cut([seg("s1", 0, 12)], "bottom"), style: pop }, at = captionBands(e).bottom;
    expect(at.bottom).toBeCloseTo(0.73, 3);
    expect(at.top).toBeGreaterThan(0.655);
    // Boxed, the box is what shows; a word that can break takes two lines.
    expect(captionBands({ ...e, style: { ...pop, captions: { ...pop.captions, box: true } } }).bottom.top).toBeCloseTo(0.73 - (1.2 * 99 + 20) / 1920, 3);
    // A word that can break takes two lines only where it doesn't fit on one, and only in the shot that says it.
    for (const w of ["follow-up", "step-by-step", "high-quality", "24/7", "\uc548\ub155\ud558\uc138\uc694"]) expect(captionBands(e, [w]).bottom.top, w).toBe(at.top);
    expect(captionBands(e, ["behind-the-scenes"]).bottom.top).toBeLessThan(at.top - 0.05);
    const face = at.top - 0.002, c = { ...clip(still(0.3, face)), words: said(150).map((w) => (w.startMs > 30000 && w.startMs < 30500 ? { ...w, text: "behind-the-scenes" } : w)) };
    const two = { ...e, segments: [seg("s1", 0, 12), seg("s2", 25, 40)] };
    expect(heldPlaces(offFaceMeasured(two, [c])!.edl, [c], { c1: c.words })).toEqual([undefined, expect.stringMatching(/top|lower/)]);
  });
  it("a word in capitals that breaks in three takes three lines, and marks over a capital stand above the line", () => {
    const pop = withCaptionStyle(CLEAN_STYLE, "pop"), e = { ...cut([seg("s1", 0, 12)], "bottom"), style: { ...pop, font: "montserrat" as const, captions: { ...pop.captions, font: "montserrat" as const, position: "bottom" as const } } };
    const tall = (w: string) => { const b = captionBands(e, [w]).bottom; return b.bottom - b.top; };
    const line = tall("behind-the-scenes") - tall("word");
    expect(line).toBeGreaterThan(0.05);
    expect(tall("three-hundred-thousand") - tall("word")).toBeCloseTo(2 * line, 5);
    for (const w of ["\u00c9clair", "\u00e5ngstr\u00f6m", "\u0928\u092e\u0938\u094d\u0924\u0947"]) expect(tall(w), w).toBeGreaterThan(tall("word") + 0.01);
  });
  it("a caption with a style of its own stays in its shot's place, and the place has room for it", () => {
    // Drawn in the one function the renderer uses: the cut's place, the style's look. Off a placed cut, as it always was.
    for (const { id } of CAPTION_STYLES) for (const position of ["top", "lower", "bottom"] as const) {
      const track = { ...CLEAN_STYLE, captions: { ...CLEAN_STYLE.captions, position } };
      expect(captionStyleOf(track, id, true).captions.position, id).toBe(position);
      expect(captionStyleOf(track, id, false), id).toEqual(id === "classic" ? track : withCaptionStyle(track, id));
    }
    const c = clip(still(0.35, 0.58)), e = offFaceMeasured(cut([seg("s1", 0, 12), seg("s2", 20, 32)], "bottom"), [c])!.edl;
    expect(heldPlaces(e, [c], { c1: c.words })).toEqual([undefined, undefined]);
    const key = pagesOf(e, c.words)[1].key, withOwn = (preset: string, x = c) => heldPlaces({ ...e, captionOverrides: { [key]: { preset: preset as never } } }, [x], { c1: x.words });
    // One big caption in the first shot: the chin is in its way there, and only there.
    const low = clip(still(0.35, captionBands(e).bottom.top - 0.005), { words: said(150).map((w) => ({ ...w, text: "something" })) } as never);
    expect(heldPlaces(e, [low], { c1: low.words })).toEqual([undefined, undefined]);
    expect(withOwn("pop", low)).toEqual([expect.stringMatching(/top|lower/), undefined]);
    // A title card fills the frame wherever it is: it asks for nothing.
    expect(withOwn("titlecard", low)).toEqual([undefined, undefined]);
  });
  it("footage used twice: each shot has its own place", () => {
    const c = clip(still(0.2, 0.49)), z = { motion: { zoom: { from: 1.35, to: 1.35, x: 0.5, y: 0.2, ease: "linear" as const } } };
    const e = save(offFaceMeasured(cut([seg("s1", 20, 24, z), seg("s2", 0, 40)]), [c])!.edl, c);
    expect(placesByShot(e, c).map((p) => [...p])).toEqual([["bottom"], ["lower"]]);
  });
  it("the person's own choice of place is theirs, the one it already had included, until they hand it back", () => {
    const c = clip(still(0.2, 0.6)), words = { words: { c1: c.words } };
    const e = save(offFaceMeasured(applyTheme(cut([seg("s1", 0, 12)], "lower"), THEMES[0]), [c])!.edl, c);
    for (const position of ["top", "middle", "lower", "bottom"] as const) {
      const theirs = save(setThemeOverride(ownPlace(e, position), { typography: { captionPosition: position } }, words), c);
      for (const x of [theirs, setThemeOverride(theirs, { color: { accent: "#ff0000" } }, words), offFaceMeasured(theirs, [c])!.edl]) expect([...placesByShot(x, c)[0]]).toEqual([position]);
      expect(placesByShot(autoPlace(theirs), c)).toEqual(placesByShot({ ...theirs, captionPlaces: e.captionPlaces }, c));
    }
    expect(ownPlace(cut([seg("s1", 0, 12)]), "top")).not.toHaveProperty("captionPlaces");
    // Through every other look: a theme, the theme as shipped, each caption style, SOCIA's own corrections. Only the person moves them.
    const theirs = save(ownPlace(e, "bottom"), c), inst = [{ id: "c1", position: 0, durationSec: 60, words: c.words, moments: [] }] as never;
    const move = [{ op: "caption_style", position: "lower" }] as never;
    for (const x of [...THEMES.flatMap((t) => [applyTheme(theirs, t, words), applyOps(theirs, [{ op: "theme", id: t.id }] as never, inst).edl]), resetToTheme(theirs, words), applyOps(theirs, move, inst).edl, offFaceMeasured(theirs, [c])!.edl,
      ...CAPTION_STYLES.map((k) => setThemeOverride(theirs, { typography: { captionPreset: k.id, captionPosition: withCaptionStyle(e.style!, k.id).captions.position } })), { ...theirs, style: withCaptionStyle(theirs.style!, "pop") }]) {
      const why = `${x.theme?.id} ${x.style!.captions.preset}`;
      // A look without captions keeps their place for when they come back.
      for (const at of [x, save(x, c)]) expect(at.captions ? [...placesByShot(at, c)[0]] : [at.style!.captions.position], why).toEqual(["bottom"]);
    }
    expect(applyOps(theirs, move, inst).skipped).toHaveLength(1);
    expect([...placesByShot(applyOps(theirs, move, inst, { person: "captions lower please" }).edl, c)[0]]).toEqual(["lower"]);
    // Told only that they cover the face, SOCIA places them again; told something else, they stay.
    expect(applyOps(theirs, move, inst, { person: "the captions cover my face" }).edl.captionPlaces).toMatchObject({ held: true });
    expect(applyOps(theirs, move, inst, { person: "make the captions easier to read" }).edl.captionPlaces).toMatchObject({ own: true, from: "bottom" });
    for (const [said, at, is] of [["Captions should not be on top of my face", "lower", "clear"], ["move the captions to the bottom, they cover my face", "bottom", "theirs"], ["put them higher", "top", "theirs"], ["the captions cover my logo, put them at the top", "top", "theirs"], ["Move the captions up, they cover the product", "top", "theirs"], ["move them down, they cover my face", "lower", "clear"], ["Captions should keep up with my voice", "lower", null]] as const) expect(toldPlace(said, at), said).toBe(is);
  });
  it("a place asked for in the request is tried first in every shot, through a change of look, and is never put on the face", () => {
    const c = clip(still(0.2, 0.6)), brief = { prompt: "Make me an ad. Captions at the bottom.", asked: "Make me an ad. Captions at the bottom." } as unknown as Edl["brief"];
    const e = offFaceMeasured({ ...applyTheme(cut([seg("s1", 0, 12)], "lower"), THEMES[0]), brief }, [c])!.edl;
    const words = { words: { c1: c.words } };
    for (const x of [e, save(e, c), setThemeOverride(e, { color: { accent: "#ff0000" } }), ...THEMES.map((t) => applyTheme(e, t, words)).filter((t) => t.captions)]) expect([...placesByShot(x, c)[0]], x.theme!.id).toEqual(["bottom"]);
    // Just under the chin, inside the margin a head is read with, is still where they asked for them.
    const chin = clip(still(0.2, captionBands(e).bottom.top + 0.01));
    expect([...placesByShot(offFaceMeasured({ ...cut([seg("s1", 0, 12)], "lower"), brief }, [chin])!.edl, chin)[0]]).toEqual(["bottom"]);
    expect([...placesByShot(offFaceMeasured(cut([seg("s1", 0, 12)], "bottom"), [chin])!.edl, chin)[0]]).not.toEqual(["bottom"]);
    // A graphic there for part of the shot: they step aside for it and keep the place, and placing again changes nothing.
    for (const dur of [1, 3, 6, 7.5]) {
      const b = { prompt: "Captions at the top.", asked: "Captions at the top." } as unknown as Edl["brief"], low = clip(still(0.3, 0.55)), scenes = [{ id: "g1", kind: "line", text: "One thing", key: "", atSec: 3, dur }] as unknown as Edl["scenes"];
      const g = offFaceMeasured({ ...cut([seg("s1", 0, 12)], "lower", { scenes }), brief: b }, [low])!.edl, pinned = offFaceMeasured({ ...g, scenes: g.scenes!.map((x) => ({ ...x, place: "top" as const })) , captionPlaces: g.captionPlaces }, [low])!.edl;
      expect([...placesByShot(g, low)[0]], `${dur}`).toEqual(["top"]);
      expect([...placesByShot({ ...g, scenes: scenes!.map((x) => ({ ...x, place: "top" as const })) }, low)[0]], `${dur}`).toEqual(["top"]);
      expect(offFaceMeasured(g, [low])!.edl, `${dur}`).toEqual(g);
      expect(pinned.captionPlaces).toEqual(g.captionPlaces);
    }
    // SOCIA's own corrections leave it; the steps that carry out the request may read it better.
    const inst = [{ id: "c1", position: 0, durationSec: 60, words: c.words, moments: [] }] as never, move = [{ op: "caption_style", position: "lower" }] as never;
    expect(applyOps(e, move, inst).edl.captionPlaces).toEqual(e.captionPlaces);
    expect(applyOps(e, move, inst, { request: true }).edl.captionPlaces).toMatchObject({ from: "lower", held: true, asked: true });
    expect(applyOps(e, move, inst, { person: "captions lower please" }).edl.captionPlaces).toMatchObject({ from: "lower", own: true });
    // The face is there: the captions are not, whatever the request was read as.
    for (const asked of ["Captions at the top.", "The thing with captions at the top is they look cheap. Captions at the top, ugh"]) {
      const high = clip(still(0.1, 0.4)), cutUp = cut([seg("s1", 0, 6), seg("s2", 10, 16), seg("s3", 20, 26)], "lower", { brief: { prompt: asked, asked } as unknown as Edl["brief"] }), f = offFaceMeasured(cutUp, [high])!.edl;
      expect(onFace(f, high), asked).toBe(0);
      expect(onFace(save(setThemeOverride(f, { typography: { captionPreset: "pop" } }, words), high), high), asked).toBe(0);
    }
    const said = { top: ["Captions at the top", "put the captions up top", "top captions please", "add subtitles near the top of the screen"], lower: ["captions on the lower third"], middle: ["put the subtitles in the middle", "captions in the center, big and bold"],
      bottom: ["captions at the bottom of the video", "Captions at the bottom and don't cover my face", "put captions at the bottom, not over my face", "captions: bottom", "bottom-center captions", "Make it fast. Captions should always sit at the bottom please", "Make it fast, captions at the bottom, music on", "Can you put the captions at the bottom of the screen?", "move the captions down to the bottom", "I want the captions at the bottom", "Make an ad for my app with captions at the bottom", "Captions at the bottom, start with the hook", "Edit this with the captions at the bottom", "Keep captions at the bottom of the screen the whole video"] };
    for (const [place, asks] of Object.entries(said)) for (const ask of asks) expect(askedPlace(ask), ask).toBe(place);
    for (const no of ["don't put captions at the bottom", "captions that start in the middle of the video", "add captions", "I sit at the top of the stairs", "Add captions to the top 5 tips", "caption the bit where I'm at the top of the hill", "captions for the scene at the top of the mountain",
      "show captions when I'm at the bottom of the stairs", "make captions for the part in the middle", "use bigger captions in the middle part", "captions in the middle of the video", "make the bottom captions bigger", "captions at the top, then captions at the bottom", "captions on top of the video",
      "My clip already has captions at the bottom, don't cover them", "There are already subtitles at the bottom of the screen", "Most people put captions at the bottom, I want mine at the top", "Last time you put captions at the bottom and they covered my product", "The reference has captions at the top. Make mine different",
      "Remove captions at the bottom", "Remove bottom captions", "I hate captions at the bottom", "captions at the bottom? no thanks", "Captions at the bottom. I hate that", "Center captions on the key words", "Write the caption at the top with a hook", "Put captions at the top for the intro", "Put captions at the top until I show the product",
      "My clip has a logo, captions at the bottom and a watermark", "Captions at the bottom are hard to read", "Use the captions at the bottom", "Use the clip with captions at the top", "Someone put captions at the top", "If you add text, put captions at the top",
      "Make a tutorial on how to edit a video with captions at the top",
      "Make it punchy. For the last clip, put the captions at the top", "In the second clip, put the captions at the top", "At the start, put captions at the top", "On the product shots, put captions at the top", "Cut the pauses and add captions on top", "Things to avoid:\ncaptions at the top\nfast cuts", "Things I don't like:\nCaptions at the bottom\nLoud music", null]) expect(askedPlace(no), String(no)).toBeNull();
  });
  it("a long clip, and one of two clips never measured: still one place a shot", () => {
    const sparse: ClipHead[] = Array.from({ length: 40 }, (_, i) => ({ t: i * 15, head: { top: 0.2, bottom: 0.5 } }));
    const c = clip(sparse), e = offFaceMeasured(cut([seg("s1", 3, 12), seg("s2", 33, 41)]), [c])!.edl;
    expect(e.captionPlaces).toMatchObject({ held: true });
    expect(placesByShot(e, c).map((p) => p.size)).toEqual([1, 1]);
    const two = offFaceMeasured(cut([seg("s1", 0, 12), { ...seg("s2", 0, 5), clipId: "c2" }]), [clip(still(0.2, 0.5)), { clipId: "c2", width: 1080, height: 1920 }])!.edl;
    expect(two.captionPlaces).toMatchObject({ held: true });
  });
  it("a face in b-roll counts while the b-roll is up", () => {
    const c = clip(still(0.1, 0.35)), b: HeadClip = { clipId: "c2", width: 1080, height: 1920, heads: [0, 2, 4].map((t) => ({ t, head: { top: 0.5, bottom: 0.7 } })) };
    const broll = [{ id: "b1", clipId: "c2", in: 0, out: 4, at: 4 }], e = cut([seg("s1", 0, 12)], "lower", { broll });
    const looks = looksFrom(e, [c, b])!;
    expect(looks.filter((l) => l.sec > 4 && l.sec < 8).every((l) => l.head!.top === 0.5)).toBe(true);
    expect(looks.filter((l) => l.sec < 4).every((l) => l.head!.top === 0.1)).toBe(true);
    expect(heldPlaces(offFaceMeasured(e, [c, b])!.edl, [c, b], { c1: c.words })).not.toEqual([undefined]);
  });
  it("the middle, when it is the only place off the face", () => {
    const heads: ClipHead[] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((t) => ({ t, head: t < 4 ? { top: 0.05, bottom: 0.3 } : t < 7 ? null : { top: 0.58, bottom: 0.9 } })), c = clip(heads), e = offFaceMeasured(cut([seg("s1", 0, 12)], "lower"), [c])!.edl;
    const shot = [...placesByShot(e, c)[0]];
    expect(shot).toEqual(["middle"]);
    expect(onFace(e, c)).toBe(0);
  });
  it("a word cut in two doesn't carry its caption into a shot that has them elsewhere", () => {
    const z = { motion: { zoom: { from: 1.35, to: 1.35, x: 0.5, y: 0.2, ease: "linear" as const } } }, c = clip(still(0.2, 0.49));
    for (let i = 0; i < 40; i++) {
      const at = 24 + i * 0.05, e = offFaceMeasured(cut([seg("s1", 20, at, z), seg("s2", 0, 12)]), [c])!.edl, next = timeline(e).segments[1].startFrame;
      expect(placesByShot(e, c).map((p) => [...p]), `${at}`).toEqual([["bottom"], ["lower"]]);
      for (const p of placed(e, c)) expect(p.from >= next || p.from + p.durationInFrames <= next, `${at}`).toBe(true);
    }
  });
  it("the model is told where the captions are drawn, not where the track has them", () => {
    const c = clip(still(0.45, 0.8)), e = offFaceMeasured(cut([seg("s1", 0, 12)], "lower"), [c])!.edl, inst = (heads?: ClipHead[]) => [{ id: "c1", position: 0, durationSec: 60, words: c.words, moments: [], width: 1080, height: 1920, heads }] as never;
    expect(describeCut(e, inst(c.heads))).toContain("placed by SOCIA in each cut to stay off the face (cut 1 top)");
    expect(describeCut(e, inst())).toContain("placed by SOCIA in each cut to stay off the face,");
    expect(describeCut(ownPlace(e, "bottom"), inst(c.heads))).toContain("bottom, where the person put them");
  });
  it("placing a placed cut again changes nothing and says nothing", () => {
    const c = clip(still(0.2, 0.6)), once = offFaceMeasured(cut([seg("s1", 0, 12)], "lower"), [c])!, twice = offFaceMeasured(once.edl, [c])!;
    expect(once.notes).toHaveLength(1);
    expect(twice).toEqual({ edl: once.edl, notes: [] });
  });
  it("a name bar lifts captions at the bottom: they are judged where they are drawn", () => {
    const c = clip(still(0.25, 0.58)), theme = THEMES.find((t) => t.layout.lowerThird !== "none")!;
    const e = cut([seg("s1", 0, 12)], "lower", { theme: { id: theme.id } as Edl["theme"], lowerThird: { name: "Noah", line: "SOCIA" } });
    expect(captionBands(e).bottom.bottom).toBeCloseTo(0.625, 2);
    expect([...placesByShot(offFaceMeasured(e, [c])!.edl, c)[0]]).not.toContain("bottom");
  });
  it("a split screen is judged in the window the viewer sees", () => {
    const c = clip(still(0.3, 0.58)), scenes = [{ id: "g1", kind: "line", text: "One thing", key: "", atSec: 1, dur: 10 }] as unknown as Edl["scenes"];
    const e = offFaceMeasured(cut([seg("s1", 0, 12)], "bottom", { scenes, scenesSplit: true }), [c])!.edl;
    const win = pictureWindow(skinOf(undefined), 1, 1080, 1920, e.scenesFocus), y = (v: number) => (win.box.top + win.inner.top + v * 1920) / 1920;
    const head = { top: y(0.3), bottom: y(0.58) }, cost = (p: CaptionPosition) => crossed(captionBands(e)[p], [{ sec: 5, head }]);
    const at = [...placesByShot(e, c)[0]];
    expect(at).toHaveLength(1);
    expect(cost(at[0])).toBe(Math.min(cost("lower"), cost("bottom")));
  });
  it("a graphic at the top for a moment doesn't push the captions onto the chin: they hold the top and step aside for it", () => {
    const c = clip(still(0.45, 0.8)), card = (dur: number) => [{ id: "g1", kind: "line", text: "One thing", key: "", atSec: 3, dur, place: "top" }] as unknown as Edl["scenes"];
    const brief = offFaceMeasured(cut([seg("s1", 0, 12)], "lower", { scenes: card(1.5) }), [c])!.edl;
    expect([...placesByShot(brief, c)[0]]).toEqual(["top"]);
    const drawn = placed(brief, c);
    expect(drawn.some((p) => p.from < 4.5 * FPS && p.from + p.durationInFrames > 3 * FPS)).toBe(false);
    expect(drawn.some((p) => p.from / FPS >= 4.5)).toBe(true);
    // However long the graphic is up: they are never drawn across the face while a place is clear of it.
    const long = offFaceMeasured(cut([seg("s1", 0, 12)], "lower", { scenes: card(6) }), [c])!.edl;
    expect([...placesByShot(long, c)[0]]).toEqual(["top"]);
    expect(onFace(long, c)).toBe(0);
    // Up for nearly the whole shot it would leave no captions at all, so then they go where they cover least.
    expect([...placesByShot(offFaceMeasured(cut([seg("s1", 0, 12)], "lower", { scenes: card(9) }), [c])!.edl, c)[0]]).toEqual(["lower"]);
    // A cut not placed this way is drawn as it always was.
    const plain = cut([seg("s1", 0, 12)], "top", { scenes: card(1.5) });
    expect(placed(plain, c)).toEqual(pagesOf(plain, c.words));
  });
  it("in a theme whose captions stay up with its title lines, they are not moved onto a line", () => {
    const c = clip(still(0.28, 0.6)), text = [{ id: "t1", text: "Your entire team", at: 2, end: 9, role: "hook" }] as unknown as Edl["text"];
    const theme = THEMES.find((t) => t.typography.titleAnimation === "letters")!;
    const e = cut([seg("s1", 0, 14)], "lower", { text, theme: { id: theme.id } as Edl["theme"] });
    expect(linesHideCaptions(e)).toBe(false);
    expect([...placesByShot(offFaceMeasured(e, [c])!.edl, c)[0]]).toEqual(["bottom"]);
  });
  it("a list goes where it covers hair rather than the mouth, and only as tall as its rows", () => {
    const c = clip(still(0.26, 0.61)), items = ["What to post", "What to say", "How to film it"].map((text, i) => ({ key: `c1@${4000 + i * 400}`, text }));
    const scenes = [{ id: "g1", kind: "sequence", text: "", key: "c1@4000", dur: 3, items }] as unknown as Edl["scenes"];
    const e = offFaceMeasured(cut([seg("s1", 0, 14)], "bottom", { scenes }), [c])!.edl;
    expect(e.scenes![0].place).toBe("top");
  });
  it("a line is moved for the whole time it is up, not where the head was when it came on", () => {
    const heads: ClipHead[] = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((t) => ({ t, head: t < 3 ? { top: 0.3, bottom: 0.55 } : { top: 0.08, bottom: 0.36 } }));
    const e = cut([seg("s1", 0, 8)], "bottom", { text: [{ id: "t1", text: "Hello", at: 0.5, end: 7, role: "hook", slot: "top" }] as unknown as Edl["text"] });
    expect(offFaceMeasured(e, [clip(heads)])!.edl.text[0].slot).not.toBe("top");
  });
  it("covered footage is not counted, and without readings nothing is touched", () => {
    const e = cut([seg("s1", 0, 20)]), covers = [{ id: "v1", clipId: "c1", start: 0, end: 20, why: "" }];
    expect(looksFrom({ ...e, covers } as Edl, [clip(still(0.4, 0.7))])).toEqual([]);
    expect(offFaceMeasured(e, [clip(undefined)])).toBeNull();
  });
  it.each([7, 1009, 20261, 777767])("on 100 made-up cuts (%i): one place a shot, and clear of the face wherever any place is", (from) => {
    let seed = from; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let clear = 0;
    for (let n = 0; n < 100; n++) {
      let top = 0.1 + rnd() * 0.3; const tall = 0.15 + rnd() * 0.2;
      const heads = Array.from({ length: 40 }, (_, i) => { if (rnd() < 0.08) top = 0.05 + rnd() * 0.5; return { t: i * 1.5, head: rnd() < 0.05 ? null : { top, bottom: Math.min(1, top + tall) } }; });
      const c = clip(heads), segs: EdlSegment[] = []; let t = rnd() * 2;
      while (t < 52 && segs.length < 8) {
        const long = 2 + rnd() * 7, at = Math.round(t * 100) / 100;
        segs.push(seg(`s${segs.length + 1}`, at, Math.round(Math.min(58, t + long) * 100) / 100, {
          ...(rnd() < 0.4 ? { motion: { zoom: { from: 1, to: 1 + rnd() * 0.4, x: 0.5, y: 0.4, ease: "linear" as const } } } : {}),
          ...(rnd() < 0.3 ? { frame: { zoom: 1 + rnd(), x: 0.5, y: rnd() } } : {}), ...(segs.length && rnd() < 0.3 ? { transition: "fade" as const } : {}), ...(long > 4 && rnd() < 0.4 ? { punches: [at + 1, at + 2.5] } : {}) }));
        t += long + rnd() * 2;
      }
      const e = offFaceMeasured(cut(segs, (["lower", "bottom", "top"] as const)[n % 3]), [c])!.edl, looks = looksFrom(e, [c])!, tl = timeline(e);
      placesByShot(e, c).forEach((places, i) => {
        if (!places.size) return;
        expect(places.size, `cut ${n}, shot ${i + 1}`).toBe(1);
        const own = looks.filter((l) => l.sec >= tl.segments[i].startSec && l.sec < (tl.segments[i + 1]?.startSec ?? tl.durationSec));
        const cost = (p: CaptionPosition) => crossed(captionBand(p, "m"), own), least = Math.min(...(["lower", "bottom", "top"] as const).map(cost));
        // Clear of the head for the whole shot, but for the margin read under the chin, wherever any place is; the least there is where none is.
        const clearOf = (p: CaptionPosition) => own.every((l) => !l.head || Math.min(captionBand(p, "m").bottom, l.head.bottom) - Math.max(captionBand(p, "m").top, l.head.top) <= 0.015 + 1e-9);
        const at = [...places][0];
        if ((["lower", "bottom", "top"] as const).some(clearOf)) expect(clearOf(at), `cut ${n}, shot ${i + 1}`).toBe(true);
        else expect(cost(at), `cut ${n}, shot ${i + 1}`).toBeLessThanOrEqual(least + 1e-9);
        if (least === 0) clear += 1;
      });
    }
    expect(clear).toBeGreaterThan(250);
  });
});

describe("the other steps are told the same thing", () => {
  it("each shot's head for the designed moments, and room round it in words for the cut and the graphics", () => {
    const c = clip(still(0.3, 0.48)), e = cut([seg("s1", 0, 5), seg("s2", 8, 12, { frame: { zoom: 2, x: 0.5, y: 0.5 } })]);
    expect(headSpans(e, [c])!.map((h) => [h.at, h.end])).toEqual([[0, 5], [5, 9]]);
    expect(headSpans(e, [c])![1].head.top).toBeCloseTo(0.1, 2);
    expect(headNote(e, [c])).toContain("0.0s to 5.0s head 30% to 48% down the frame, room for a card over it, room for a card under it");
    expect(headNote(e, [c])).toContain("no room over it");
    expect(headsText(c.heads)).toBe("0.0–58.5s head 30% to 48% down the frame, room for a card over it, room for a card under it");
    expect(headNote(e, [clip(undefined)])).toBe("");
    expect(headsText(undefined)).toBe("");
    // Only what was measured: stills far apart are told one by one, and a shot read at one moment is told for that moment.
    const far = clip([0, 15, 30].map((t) => ({ t, head: { top: 0.2, bottom: 0.5 } })));
    expect(headsText(far.heads).split("; ")).toHaveLength(3);
    const spans = headSpans(cut([seg("s1", 0, 12)]), [far])!;
    expect(spans).toHaveLength(1);
    expect(spans[0].end).toBeLessThan(3);
    expect(headByShot(cut([seg("s1", 0, 12)]), [far])).toEqual([null]);
  });
});

describe("the bench's check", () => {
  const c = clip(still(0.2, 0.49)), e = offFaceMeasured(cut([seg("s1", 0, 12)], "lower"), [c])!.edl, secs = Array.from({ length: 40 }, (_, i) => i * 0.3);
  const head = { top: 0.2, bottom: 0.49 }, face = secs.map((sec) => ({ sec, head })), at = captionBands(e), here = at.lower;
  const drawn = (band: (i: number) => { top: number; bottom: number } | null) => secs.map((sec, i) => ({ sec, band: band(i) }));
  it("passes a cut that is clear, on the captions as drawn", () => {
    const r = captionsHold(e, face, [c], drawn(() => here));
    expect([r.failed, r.faced, r.shots[0].seen, r.shots[0].places]).toEqual([[], 40, 40, ["lower"]]);
  });
  it("fails on the picture whatever the cut says: on the face, hopping, or somewhere else", () => {
    expect(captionsHold(e, face, [c], drawn(() => ({ top: 0.4, bottom: 0.5 }))).failed.join()).toContain("on the face");
    expect(captionsHold(e, face, [c], drawn((i) => (i % 2 ? at.top : here))).failed.join()).toContain("change place");
    expect(captionsHold(e, face, [c], drawn(() => at.bottom)).failed.join()).toContain("not drawn where the cut says");
  });
  it("fails when it saw too little: no face, no captions, or only a few of either", () => {
    const few = (n: number) => secs.map((sec, i) => ({ sec, head: i < n ? head : null }));
    for (const f of [[], few(0), few(1), few(8)]) expect(captionsHold(e, f, [c], drawn(() => here)).failed.length).toBeGreaterThan(0);
    for (const n of [0, 1, 8, 20]) expect(captionsHold(e, face, [c], drawn((i) => (i < n ? here : null))).failed.length).toBeGreaterThan(0);
  });
});
