// The "highlight" caption style draws the spoken word a touch bigger. It used to scale that word's own span, and the
// span held the space before it, so a word of four or more capitals grew wider than the space on both sides and
// covered it: "SOCIABELOW", "OWNERWHO'S TRYING" in the founder ad of 2026-12-20 and both OpenAI benchmark videos.
// Punch Captions did the same to its key word once it had jumped. These tests draw the real CaptionPage and check
// the layout rule that keeps every space visible, whatever the word's width: no word at rest is drawn bigger than
// the box it is laid out in, and no space sits inside a word's box.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Thumbnail } from "@remotion/player";
import type { TikTokPage } from "@remotion/captions";
import { CaptionPage } from "./ClipComposition";
import { resolveTheme } from "@/lib/studioClips/themes/apply";
import { DEFAULT_STYLE, withCaptionStyle, type EdlStyle } from "@/lib/studioClips/style";

const FPS = 30;
// The founder ad's caption settings (evals/out/openai-bench/stage2/run-A/final-build.json).
const FOUNDER: EdlStyle = { font: "montserrat", accent: "#ffffff", textBox: "none", captions: { position: "bottom", size: "l", box: false, uppercase: true, preset: "highlight", highlight: "#ffffff", animation: "none" } };
const founderTheme = resolveTheme({ theme: { id: "clean", overrides: { typography: { highlight: "#ffffff", sizeScale: 1.2, transform: "upper", captionPreset: "highlight" } } } } as never);

/** A page as the timeline makes it: each word after the first carries the space before it (timeline.ts captionsForEdl). */
const pageOf = (words: [string, number, number][]): TikTokPage => {
  const tokens = words.map(([w, fromMs, toMs], i) => ({ text: i ? ` ${w}` : w, fromMs, toMs }));
  return { text: tokens.map((t) => t.text).join(""), startMs: tokens[0].fromMs, durationMs: tokens[tokens.length - 1].toMs - tokens[0].fromMs, tokens };
};

/** The page drawn at the moment `atMs`. */
function draw(page: TikTokPage, atMs: number, style: EdlStyle = FOUNDER, theme = founderTheme): string {
  const frame = Math.round(((atMs - page.startMs) / 1000) * FPS);
  const Page = () => createElement(CaptionPage, { page, style, theme, fontFamily: "Montserrat", durationInFrames: 60 });
  return renderToStaticMarkup(createElement(Thumbnail, { component: Page, compositionWidth: 1080, compositionHeight: 1920, durationInFrames: 60, fps: FPS, frameToDisplay: frame } as never));
}

type Word = { text: string; scale: number };
/** The caption's line box (font size and line height, in pixels), its words with the scale each is drawn at, and the text between them. */
function read(html: string) {
  const line = html.match(/<span style="display:inline-block;font-family:[^"]*font-size:(\d+(?:\.\d+)?)px;line-height:([\d.]+)[^"]*">(.*)<\/span><\/div><\/div>/);
  if (!line) throw new Error(`no caption line in ${html}`);
  const [, size, lh, inner] = line;
  const words: Word[] = [], between: string[] = [];
  let rest = inner, gap = "";
  for (;;) {
    const m = rest.match(/^([^<]*)<span style="([^"]*)">([^<]*)<\/span>/);
    if (!m) break;
    gap += m[1];
    if (words.length) between.push(gap);
    gap = "";
    const scale = m[2].match(/transform:scale\(([\d.]+)\)/);
    words.push({ text: m[3], scale: scale ? Number(scale[1]) : 1 });
    rest = rest.slice(m[0].length);
  }
  return { fontSize: Number(size), linePx: Number(size) * Number(lh), words, between };
}

describe("CaptionPage, the highlight style", () => {
  const sociaBelow = pageOf([["socia", 4400, 4800], ["below", 4800, 5300]]);
  const toCreateContent = pageOf([["to", 3000, 3200], ["create", 3200, 3600], ["content", 3600, 4100]]);

  it("keeps the space between words when the spoken word grows (\"SOCIABELOW\")", () => {
    const { words, between } = read(draw(sociaBelow, 4900));
    expect(words.map((w) => w.text)).toEqual(["socia", "below"]);
    // The space is laid out between the two word boxes, never inside one, so nothing drawn in a box can reach it.
    expect(between).toEqual([" "]);
    // No word is drawn bigger than its box, so the spoken one cannot cover the space beside it, however wide it is.
    for (const w of words) expect(w.scale).toBeLessThanOrEqual(1);
  });

  it("holds for every word of a page as each one is spoken", () => {
    for (const at of [3100, 3400, 3800]) {
      const { words, between } = read(draw(toCreateContent, at));
      expect(words.map((w) => w.text).join(" ")).toBe("to create content");
      expect(between).toEqual([" ", " "]);
      for (const w of words) expect(w.scale).toBeLessThanOrEqual(1);
    }
  });

  it("still draws the spoken word 12% bigger than the others, and the others at the style's size", () => {
    const plain = draw(sociaBelow, 4900, FOUNDER, null);
    const { fontSize, words } = read(plain);
    const [socia, below] = words.map((w) => fontSize * w.scale);
    expect(below / socia).toBeCloseTo(1.12, 2);
    // size "l" is 66 px on a 1080-wide frame (style.ts captionLayout); the founder theme scales it by 1.2.
    expect(socia).toBeCloseTo(66, 0);
    const themed = read(draw(sociaBelow, 4900));
    expect(themed.fontSize * themed.words[0].scale).toBeCloseTo(79, 0);
  });

  it("keeps the line pitch it had, so where captions sit on the frame does not move", () => {
    // 1.2 line height at the style's size (79 px with the founder theme), as before the spoken word got its room.
    expect(read(draw(sociaBelow, 4900)).linePx).toBeCloseTo(79 * 1.2, 0);
  });
});

/** Punch's line: its font size, line height and outline, its words with the scale each is drawn at, and the text between them. */
function readPunch(html: string) {
  const line = html.match(/<span style="font-family:[^;"]*;font-size:([\d.]+)px;text-transform:uppercase;line-height:([\d.]+);[^"]*-webkit-text-stroke:([\d.]+)px[^"]*">(.*?)<\/span><\/div>/);
  if (!line) throw new Error(`no Punch line in ${html}`);
  const [, size, lh, stroke, inner] = line;
  const words: Word[] = [], between: string[] = [];
  for (const m of inner.matchAll(/([^<]*)<span style="([^"]*)">([^<]*)<\/span>/g)) {
    if (words.length) between.push(m[1]);
    const scale = m[2].match(/transform:scale\(([\d.]+)\)/);
    words.push({ text: m[3], scale: scale ? Number(scale[1]) : 1 });
  }
  return { fontSize: Number(size), linePx: Number(size) * Number(lh), strokePx: Number(stroke), words, between };
}

describe("CaptionPage, Punch Captions", () => {
  const PUNCH = withCaptionStyle(DEFAULT_STYLE, "punch");
  // "penny" is the key word (the last word that carries the line); it jumps when it is said, at 800 ms.
  const page = pageOf([["worth", 0, 400], ["every", 400, 800], ["penny", 800, 1500]]);
  const drawn = (w: Word, fontSize: number) => fontSize * w.scale;

  it("keeps the spaces once the key word has jumped and settled", () => {
    const { words, between } = readPunch(draw(page, 1330, PUNCH, null));
    expect(words.map((w) => w.text)).toEqual(["worth", "every", "penny"]);
    expect(between).toEqual([" ", " "]);
    for (const w of words) expect(w.scale).toBeLessThanOrEqual(1);
  });

  it("draws every word at the size it had, and the settled key word 12% bigger", () => {
    // Before the jump: all three at the style's size (76 px for size l), as before.
    const before = readPunch(draw(page, 330, PUNCH, null));
    for (const w of before.words) expect(drawn(w, before.fontSize)).toBeCloseTo(76, 0);
    const after = readPunch(draw(page, 1330, PUNCH, null));
    expect(drawn(after.words[0], after.fontSize)).toBeCloseTo(76, 0);
    expect(drawn(after.words[2], after.fontSize) / drawn(after.words[0], after.fontSize)).toBeCloseTo(1.12, 2);
    // The jump itself still overshoots past the settled size for a moment: the pop is kept.
    const jumping = readPunch(draw(page, 830, PUNCH, null));
    expect(drawn(jumping.words[2], jumping.fontSize)).toBeGreaterThan(76 * 1.12);
  });

  it("keeps the line pitch and the outline the words had", () => {
    const { linePx, strokePx, words, fontSize } = readPunch(draw(page, 1330, PUNCH, null));
    expect(linePx).toBeCloseTo(76 * 1.1, 0);
    // The outline is drawn at the words' scale, so an unstressed word keeps its 11 px outline.
    expect(strokePx * words[0].scale).toBeCloseTo(11, 0);
    expect(fontSize).toBeGreaterThan(76);
  });
});
