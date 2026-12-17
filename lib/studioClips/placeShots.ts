// The one step that keeps graphics, lines and captions off the person's face once SOCIA has measured where the head is
// through the whole cut (heads.ts looksFrom): the same for a cut made on the server, on the make screen and on the test
// bench. Unlike placement.ts placeClear, which looks at single moments, everything here is judged over all the time it is
// on screen, and the captions hold ONE place through a shot: the place that clears the face for the whole of it, zooms
// and punch-ins included. They only change place where the shot changes. Pure.
import { storedAskedOf } from "./briefParts";
import { clearLines, linePlace } from "./lineClear";
import { looksFrom, looksOf, type HeadClip } from "./heads";
import { captionBand, CARD, placeNote, SLOT, type Band, type Look } from "./placement";
import { sceneSpans, type EdlScene } from "./scenes";
import { pictureWindow, skinOf } from "./splitSkins";
import { captionEdgeDrawn, captionFontOf, captionLayout, captionStyle, captionStyleOf, keepOwn, LEGACY_STYLE, type CaptionPosition, type FontId } from "./style";
import { themeById } from "./themes";
import { resolveTheme } from "./themes/apply";
import { captionPages, captionsForEdl, FPS, timeline, type CaptionPageSpan } from "./timeline";
import type { Edl, EdlText, TranscriptWord } from "./types";

type Words = Record<string, TranscriptWord[] | null | undefined>;
/** Where captions may go, the ones under the chin first; the top first when the face is low in the frame. */
const PLACES: CaptionPosition[] = ["lower", "bottom", "top"], PLACES_LOW: CaptionPosition[] = ["top", "lower", "bottom"];
/** Touching by less than this share of the frame is not crossing. */
const TOUCH = 0.005;
/** A head is read with about this much under the chin (heads.ts headToChin): captions this far in are under it, not on it. */
const UNDER_CHIN = 0.015;

/** The top of a head is hair and forehead: covering it counts for this much of covering the eyes, the mouth or the chin. */
const HAIR = 0.25;
const browOf = (h: Band) => h.top + (h.bottom - h.top) * HAIR;
const over = (band: Band, top: number, bottom: number) => Math.max(0, Math.min(band.bottom, bottom) - Math.max(band.top, top));

/** How much of the head a band covers over these looks, added up: 0 when it stays clear throughout. */
export const crossed = (band: Band, looks: Look[]): number => looks.reduce((n, l) => {
  if (!l.head || over(band, l.head.top, l.head.bottom) <= TOUCH) return n;
  const brow = browOf(l.head);
  return n + over(band, brow, l.head.bottom) + HAIR * over(band, l.head.top, brow);
}, 0);

/**
 * The band a card fills at each place, as SceneLayer.tsx draws it: from the place's top edge, as tall as its rows make
 * it (measured on the finished picture: a line 10% of the frame, three rows 18%). Other kinds keep the most a card takes.
 */
function cardAt(sc: EdlScene): typeof CARD {
  const rowsOf = (t: string) => Math.max(1, Math.ceil(t.length / 24));
  const rows = sc.kind === "line" ? rowsOf(sc.text) : (sc.kind === "sequence" || sc.kind === "steps") && sc.items?.length ? sc.items.reduce((n, i) => n + rowsOf(i.text), 0) : null;
  const tall = rows == null ? Infinity : 0.055 + 0.043 * rows;
  return Object.fromEntries(Object.entries(CARD).map(([k, b]) => [k, { top: b.top, bottom: Math.min(b.bottom, b.top + tall) }])) as typeof CARD;
}

/** Captions step aside while a title line is up, except in the themes whose captions are meant to sit under their lines (ClipComposition.tsx linesClearCaptions). */
export function linesHideCaptions(edl: Edl): boolean {
  const type = resolveTheme(edl)?.typography;
  return type?.titleAnimation !== "letters" && type?.captionPreset !== "vox";
}

/** Caption styles drawn taller than two lines of their size (CaptionMotion.tsx): the serif key word is set at twice the size under its line. */
const TALL: Record<string, number> = { serif: 1.65 };

/** How wide each face sets a capital and a small letter at its heaviest, in ems (measured from public/fonts/editor, 2026-12-16; a word's width comes out within a tenth). */
const WIDE: Record<FontId, [number, number]> = {
  inter: [0.71, 0.61], montserrat: [0.75, 0.66], tiktok: [0.72, 0.62], anton: [0.47, 0.49], poppins: [0.7, 0.65], playfair: [0.69, 0.56], bebas: [0.4, 0.4],
  serif: [0.49, 0.41], nunito: [0.7, 0.57], spacemono: [0.62, 0.62], instrument: [0.71, 0.59], intertight: [0.69, 0.59], kaushan: [0.67, 0.47],
};
/** Letters that break anywhere (Thai, Lao, Burmese, Khmer, Chinese, Japanese, Korean). */
const ANYWHERE = /[\u0e00-\u0eff\u1000-\u109f\u1780-\u17ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff]/;
const wideOf = (t: string, font: FontId) => [...t].reduce((n, c) => {
  const [big, small] = WIDE[font];
  if (ANYWHERE.test(c)) return n + (c < "\u2e80" ? 0.6 : 1);
  if (font === "spacemono") return n + big;
  if (/[-\u2010-\u2012'\u2019.,!:;|/]/.test(c)) return n + 0.45;
  const cap = c !== c.toLowerCase() || !/\p{L}/u.test(c);
  return n + (cap ? big * (/[IJL]/.test(c) ? 0.68 : /[MW]/.test(c) ? 1.3 : 1) : small * (/[fijlrt]/.test(c) ? 0.58 : /[mw]/.test(c) ? 1.5 : 1));
}, 0);
/** The lines words take, filled as a browser fills them: broken at a space, after a hyphen, a dash or a slash, or in letters that break anywhere. */
function rowsOf(t: string, font: FontId, line: number): number {
  let rows = 1, used = 0;
  for (const part of t.split(/\s+|(?<=\S[-\u2010-\u2015/])(?=\S)/).filter(Boolean)) {
    const wide = wideOf(part, font), gap = used ? 0.28 : 0;
    if (used && used + gap + wide > line) { rows += 1; used = 0; }
    if (ANYWHERE.test(part) && wide > line) rows += Math.ceil(wide / line) - 1;
    used += (used ? gap : 0) + wide;
  }
  return rows;
}
/** Marks drawn over a capital, or over the letters of Hindi, Thai and their neighbours: they stand above the line. */
const tallMarks = (t: string, upper: boolean) => (upper ? /\p{M}/u : /\p{Lu}\p{M}|[\u0900-\u0eff\u1000-\u109f\u1780-\u17ff]/u).test((upper ? t.toUpperCase() : t).normalize("NFD"));

/** The band captions fill at each place on this cut, as they are drawn: in the theme's size, and lifted over a name bar (ClipComposition.tsx CaptionPage). `said`: the words they say there, for a style that shows one at a time. */
export function captionBands(edl: Edl, said: string[] = []): Record<CaptionPosition, Band> {
  const { captions } = edl.style ?? LEGACY_STYLE, theme = resolveTheme(edl);
  const grow = Math.max(1, theme?.typography.sizeScale ?? 1) * (TALL[captions.preset] ?? 1);
  const lift = theme && theme.layout.lowerThird !== "none" && (edl.lowerThird?.name || edl.lowerThird?.line) ? 0.11 : 0;
  // One word at a time is one line, half again as big, and without a box what shows starts under the space its line
  // leaves over the letters (drawn at 65.8% of the frame where the line starts at 63.3%: founder footage, 2026-12-16).
  const single = captionStyle(captions.preset).maxWords === 1;
  const size = (captionLayout(captions).fontSize * 1.5 * (theme?.typography.sizeScale ?? 1) * edl.width) / 1080, edge = captionEdgeDrawn(edl.style ?? LEGACY_STYLE);
  // The theme's alignment and letter spacing are drawn only on its own caption style.
  const own = theme && (themeById(theme.id)?.typography.captionPreset ?? captions.preset) === captions.preset ? theme.typography : null, left = own?.align === "left";
  const line = (edl.width * (left ? 0.78 : 0.88) - 36) * 0.95 / size, font = captionFontOf(edl.style ?? LEGACY_STYLE);
  const rows = single ? Math.max(1, ...said.map((t) => { const w = captions.uppercase ? t.trim().toUpperCase() : t.trim(); return rowsOf(w, font, line - (own?.letterSpacing ?? 0) * w.length); })) : 1;
  const one = (rows * (left ? 1.35 : 1.2) * size + 20) / edl.height, blank = edge === "box" ? 0 : said.some((t) => tallMarks(t, captions.uppercase)) ? (-0.28 * size) / edl.height : (10 + (edge === "outline" ? 0.06 : 0.15) * size) / edl.height;
  const at = (p: CaptionPosition): Band => {
    if (single) {
      const l = captionLayout({ position: p, size: captions.size }), top = l.top ? parseFloat(l.top) / 100 : 1 - parseFloat(l.bottom ?? "27") / 100 - lift - one;
      return { top: top + blank, bottom: top + one };
    }
    const b = captionBand(p, captions.size, edl), tall = (b.bottom - b.top) * grow;
    return p === "bottom" ? { top: b.bottom - lift - tall, bottom: b.bottom - lift } : { top: b.top, bottom: b.top + tall };
  };
  return { top: at("top"), middle: at("middle"), lower: at("lower"), bottom: at("bottom") };
}

/** The same for these captions, the ones with a style of their own by that style: wide enough for each. A title card fills the frame whatever its place. */
function bandsOf(edl: Edl, said: { text: string; key?: string }[]): Record<CaptionPosition, Band> {
  const st = edl.style ?? LEGACY_STYLE, ownOf = (c: { key?: string }) => (c.key ? edl.captionOverrides?.[c.key]?.preset : undefined);
  const drawn = said.map((c) => ({ ...c, st: captionStyleOf(st, ownOf(c), true) }));
  const plain = drawn.filter((c) => c.st === st), own = drawn.filter((c) => c.st !== st && c.st.captions.preset !== "titlecard");
  return [...(plain.length || !own.length ? [captionBands(edl, plain.map((c) => c.text))] : []), ...own.map((c) => captionBands({ ...edl, style: c.st }, [c.text]))].reduce((a, b) => {
    const both = (p: CaptionPosition) => ({ top: Math.min(a[p].top, b[p].top), bottom: Math.max(a[p].bottom, b[p].bottom) });
    return { top: both("top"), middle: both("middle"), lower: both("lower"), bottom: both("bottom") };
  });
}
/** The pages of a cut with captions of their own style; null without any: then the words alone say enough. */
function ownPages(edl: Edl, words: Words): CaptionPageSpan[] | null {
  if (!Object.values(edl.captionOverrides ?? {}).some((o) => o.preset)) return null;
  const spec = captionStyle((edl.style ?? LEGACY_STYLE).captions.preset);
  return captionPages(edl, words, FPS, spec.pageMs, spec.maxWords);
}

type Slot = keyof typeof SLOT;
const isSlot = (v: unknown): v is Slot => v === "top" || v === "middle" || v === "bottom";
/** The band a title line fills in each slot: taller with every row its words wrap to (two rows end at 29% of the finished picture, one at 24%). */
function lineAt(t: EdlText): Record<Slot, Band> {
  const more = 0.05 * Math.min(2, Math.ceil(t.text.trim().length / 22) - 1);
  return { top: { top: SLOT.top.top, bottom: SLOT.top.bottom + more }, middle: { top: SLOT.middle.top - more / 2, bottom: SLOT.middle.bottom + more / 2 }, bottom: { top: SLOT.bottom.top - more, bottom: SLOT.bottom.bottom } };
}

/**
 * What is already in the frame and when, in output seconds: each graphic card (effects fill the frame and are not cards;
 * a split screen's field has the top), and the title lines in a theme that keeps its captions up with them.
 */
function cardBands(edl: Edl, words: Words): { at: number; end: number; band: Band }[] {
  const usual = (edl.style ?? LEGACY_STYLE).captions.position === "top" ? "upper" : "top";
  const slotOf = linePlace(edl, true);
  const lines = linesHideCaptions(edl) ? [] : edl.text.filter((t) => t.text.trim()).flatMap((t) => { const slot = slotOf(t); return isSlot(slot) ? [{ at: t.at, end: t.end, band: lineAt(t)[slot] }] : []; });
  return lines.concat(sceneSpans(edl, words).filter((sp) => sp.scene.kind !== "effect").map((sp) => ({ at: sp.from / FPS, end: (sp.from + sp.durationInFrames) / FPS, band: edl.scenesSplit ? { top: 0, bottom: skinOf(edl.scenesSkin).panel } : cardAt(sp.scene)[sp.scene.place ?? usual] })));
}
const onBand = (a: Band, b: Band) => Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > TOUCH;

/** The looks with the picture where a split screen puts it: while a graphic holds the top, the face is seen in the window under it (ClipComposition.tsx PictureShift). As it comes and goes the face is taken to be in both. */
function inWindow<L extends Look>(edl: Edl, looks: L[], words: Words): L[] {
  if (!edl.scenesSplit || !edl.scenes?.length) return looks;
  const { box, inner } = pictureWindow(skinOf(edl.scenesSkin), 1, edl.width, edl.height, edl.scenesFocus), h = edl.height;
  const y = (v: number) => Math.min(box.top + box.height, Math.max(box.top, box.top + inner.top + v * h)) / h;
  const on = sceneSpans(edl, words).filter((sp) => sp.scene.kind !== "effect").map((sp) => ({ at: sp.from / FPS, end: (sp.from + sp.durationInFrames) / FPS }));
  return looks.map((l) => {
    const c = l.head && on.find((x) => l.sec >= x.at && l.sec < x.end);
    if (!c || !l.head) return l;
    const low = { top: y(l.head.top), bottom: y(l.head.bottom) }, moving = l.sec - c.at < 0.4 || c.end - l.sec < 0.4;
    return { ...l, head: moving ? { top: Math.min(low.top, l.head.top), bottom: Math.max(low.bottom, l.head.bottom) } : low };
  });
}

/**
 * Where the captions sit in each shot of the cut, in the order of the cut: one place a shot, the one that clears the
 * face for the whole of it. undefined: the track's own place. Worked out from the readings every time the cut is drawn
 * and never stored, so it is right after any edit, for footage used twice, and for a voiceover added later.
 */
export function shotPlaces(edl: Edl, looks: Look[], words: Words): (CaptionPosition | undefined)[] {
  const tl = timeline(edl), track = (edl.style ?? LEGACY_STYLE).captions.position, usual = captionBands(edl);
  const said = captionsForEdl(edl, words), cards = cardBands(edl, words), seen = inWindow(edl, looks, words), pages = ownPages(edl, words);
  const during = (from: number, to: number) => seen.filter((l) => l.sec >= from && l.sec < to);
  return tl.segments.map((s, i) => {
    const from = s.startSec, to = tl.segments[i + 1]?.startSec ?? tl.durationSec;
    // By the frame it comes on, as it is drawn: a word a few milliseconds before the cut is first seen on the shot after it.
    const on = (c: { startMs: number }) => Math.round((c.startMs / 1000) * FPS);
    const spoken = said.filter((c) => on(c) >= s.startFrame && on(c) < (tl.segments[i + 1]?.startFrame ?? Infinity));
    const bands = pages ? bandsOf(edl, pages.filter((p) => p.from >= s.startFrame && p.from < (tl.segments[i + 1]?.startFrame ?? Infinity)).map((p) => ({ text: p.page.text, key: p.key }))) : captionBands(edl, spoken.map((c) => c.text));
    const until = Math.max(to, ...spoken.map((c) => c.endMs / 1000));
    const own = during(from, to), beside = during(to, until);
    if (!own.some((l) => l.head)) return undefined;
    // How long a graphic covers each place in this shot: its captions step aside then (clearOfCards), each by its own size, so one long word does not count for the rest.
    const busy = (p: CaptionPosition) => {
      let n = 0, done = from;
      for (const c of cards.filter((c) => onBand(usual[p], c.band)).sort((a, b) => a.at - b.at)) { const a = Math.max(c.at, done), z = Math.min(c.end, until); if (z > a) { n += z - a; done = z; } }
      return n;
    };
    if (crossed(bands[track], [...own, ...beside]) === 0 && busy(track) === 0) return undefined;
    const low = own.some((l) => l.head && l.head.bottom > 0.7);
    const order = [track, ...(low ? PLACES_LOW : PLACES).filter((p) => p !== track)];
    const onFace = (p: CaptionPosition, seen: Look[]) => (seen.every((l) => !l.head || over(bands[p], l.head.top, l.head.bottom) <= UNDER_CHIN + 1e-9) ? 0 : crossed(bands[p], seen));
    // A place clear of the face comes first, even where the captions then step aside for a graphic, as long as they are
    // still up for a third of the shot: captions nobody sees are not clear of anything. A split screen's field is never
    // theirs. With none clear, a place a graphic has for more than a third of the shot is none while there is another.
    const third = (until - from) / 3, free = order.filter((p) => busy(p) <= third);
    const clear = order.filter((p) => onFace(p, own) === 0 && busy(p) <= (edl.scenesSplit ? third : 2 * third));
    // The place the request asked for stands wherever it is clear, also beside a graphic or just under the chin.
    if (edl.captionPlaces?.asked && clear.includes(track)) return undefined;
    // The middle is nobody's first choice, but better than the face when it is all there is.
    if (!clear.length && track !== "middle" && onFace("middle", own) === 0 && busy("middle") <= third) return "middle";
    const cost = (clear.length ? clear : free.length ? free : order).map((p) => ({ p, by: [onFace(p, own), onFace(p, beside), busy(p), crossed(bands[p], own), crossed(bands[p], beside)] }));
    const less = (a: number[], b: number[]) => { const k = a.findIndex((x, j) => Math.abs(x - b[j]) > 1e-9); return k >= 0 && a[k] < b[k]; };
    const next = cost.reduce((b, c) => (less(c.by, b.by) ? c : b)).p;
    return next === track ? undefined : next;
  });
}

/** Each shot's place on a cut SOCIA places the captions of, from its clips' readings (shotPlaces), whatever look the cut takes; the person's own place in every shot once they gave one. Null for any other cut. */
export function heldPlaces(edl: Edl, clips: HeadClip[], words: Words): (CaptionPosition | undefined)[] | null {
  const at = edl.captionPlaces;
  if (at?.own) return edl.segments.map(() => at.from);
  return at?.held ? shotPlaces(edl, looksOf(edl, clips.map((c) => ({ ...c, heads: c.heads ?? c.drawHeads })), true), words) : null;
}

// People ask in more ways than any pattern knows, so what is read here is only the place SOCIA tries first (style.ts
// preferPlace): it never puts captions on a face. It is read from a plain instruction that says nothing else: the whole
// clause has to be one. Only the person's own hand on the finished cut pins a place (ownPlace).
const CAPS = "(?:(?:all|big|bold|large|small|short|simple|clean|white|yellow|animated|some)\\s+)*(?:captions|subtitles|subs)";
const AT = "(?:(?:at|on|in|to|near|along|towards?)\\s+)?(?:the\\s+)?(?:very\\s+)?(?<at>top|bottom|middle|cent(?:er|re)|lower third)(?:[- ]cent(?:er|re)(?:ed)?)?";
const START = "^(?:(?:please|also|and|just|so|can you|could you|i want|i'd like|i would like|i need|with)\\s+)*";
const END = "(?:\\s+(?:of|on|in)\\s+(?:the\\s+|my\\s+)?(?:screen|frame|picture|image|video|clip|reel))?(?:,?\\s+(?:please|throughout|always|instead|(?:for )?the whole (?:time|video)|at all times|in every shot))*$";
const GO = "(?:\\s*:|(?:\\s+(?:all|always|should|must|to|be|go|sit|stay|placed|positioned|shown|right|down|up|over))*)\\s+";
/** With a verb, an instruction wherever it comes in the sentence. */
const DO = [
  new RegExp(`${START}(?:put|place|set|position|have|keep)\\s+(?:(?:the|my)\\s+)?${CAPS}${GO}${AT}${END}`),
  new RegExp(`${START}(?:add|use|show|include|give me)\\s+${CAPS}${GO}${AT}${END}`),
  new RegExp(`${START}move\\s+(?:the\\s+)?${CAPS}\\s+(?:(?:down|up|over)\\s+)?to\\s+(?:the\\s+)?(?:very\\s+)?(?<at>top|bottom|middle|cent(?:er|re)|lower third)${END}`),
  new RegExp(`${START}(?:put|add|use|show|include|give me)\\s+(?<at>top|bottom|middle|cent(?:er|re))(?:[- ]cent(?:er|re)(?:ed)?)?\\s+(?:captions|subtitles)${END}`),
];
/** The whole video asked for with them there ("make an ad with captions at the top"). */
const WITH = [
  new RegExp(`^(?:please\\s+)?(?:i want|i'd like|i would like|i need)\\s+(?:the\\s+)?${CAPS}${GO}${AT}${END}`),
  new RegExp(`^(?:please\\s+|can you\\s+|could you\\s+)*(?:make|create|edit|cut|build|turn)\\s+(?:me\\s+)?(?:a|an|this|my|the|it|these)\\b(?!.*\\b(?:how|explaining|teaching)\\b.*\\bwith\\b).*\\bwith\\s+(?:the\\s+)?${CAPS}${GO}${AT}${END}`),
];
/** Without one ("captions at the bottom"), only at the head of the sentence or in a list of instructions. */
const BARE = [new RegExp(`${START}${CAPS}${GO}${AT}${END}`), new RegExp(`${START}(?<at>top|bottom|middle|cent(?:er|re))(?:[- ]cent(?:er|re)(?:ed)?)?\\s+(?:captions|subtitles)${END}`)];
const VERB = "(?:please\\s+)?(?:put|place|set|position|have|keep|add|use|show|include|give|move|make|edit|cut|create|turn)\\b";
/** The request talks about captions that are there already, somewhere else, or not wanted. */
const ABOUT = /\b(?:already|existing|burn(?:ed|t)|baked|last time|used to|reference|original|most people|everyone|hates?|hated|dislike|avoid|don't like|do not like|don't do|do not do|ugly|annoying|remove|delete|hide|get rid)\b/;
/** For part of the video, or on a condition: not a place for all of it. */
const PART = /\b(?:if|when|whenever|unless|until|while|only|then|after|before|during|first|second|(?<!lower )third|last|start(?! (?:with|on)\b)|end|seconds|scenes?|shots?|later|except|intro|(?<!\b(?:with|on) (?:the |a |my )?)hook|opening|ending|outro)\b/;
/** Where the person asked for the captions, in their own words ("captions at the bottom"); null when they didn't plainly say, or said two places. */
export function askedPlace(asked: string | null): CaptionPosition | null {
  const all = (asked ?? "").toLowerCase().replace(/’/g, "'").replace(/\bon top\b(?: of\b)?/g, "over"), said = new Set<CaptionPosition>();
  if (ABOUT.test(all)) return null;
  for (const [, sentence, end] of all.matchAll(/([^.!?;\n]+)([.!?;\n]*)/g)) {
    if (PART.test(sentence) || (end.includes("?") && !/^\s*(?:please\s+)?(?:can|could) you\b/.test(sentence))) continue;
    const clauses = sentence.split(new RegExp(`,|\\bbut\\b|\\band\\s+(?=(?:don't|do not|not|never|no)\\b|${VERB})`)).map((c) => c.trim()).filter(Boolean);
    const told = new RegExp(`^${VERB}`).test(clauses[0] ?? "");
    clauses.forEach((c, i) => {
      const at = [...DO, ...WITH, ...(i === 0 || told ? BARE : [])].map((r) => c.match(r)?.groups?.at).find(Boolean);
      // "The middle of the video" is a time.
      if (!at || (/^(?:middle|cent)/.test(at) && /\b(?:video|clip|reel)$/.test(c))) return;
      said.add(at === "top" || at === "bottom" ? at : at === "lower third" ? "lower" : "middle");
    });
  }
  return said.size === 1 ? [...said][0] : null;
}

const SPOT: Record<CaptionPosition, RegExp> = { top: /\btop\b/, middle: /\b(?:middle|cent(?:er|re))\b/, lower: /\blower third\b/, bottom: /\bbottom\b/ };
const WAY: Record<CaptionPosition, RegExp> = { top: /\b(?:up|upper|higher|above)\b/, middle: /\b(?:up|down|higher|lower)\b/, lower: /\b(?:lower|down)\b/, bottom: /\b(?:down|lower)\b/ };
/** In Tell SOCIA, whether `said` is the person choosing this place ("put them lower"), or only asking for the captions off the face ("move them down, they cover my face"), which SOCIA does by placing them shot by shot. */
export function toldPlace(said: string, at: CaptionPosition): "theirs" | "clear" | null {
  const words = said.toLowerCase().replace(/\bon top\b(?: of\b)?/g, "over");
  if (SPOT[at].test(words)) return "theirs";
  if (/\b(?:face|faces|mouth|eyes?|chin|head)\b/.test(words)) return "clear";
  return WAY[at].test(words) ? "theirs" : null;
}

/**
 * The captions that are drawn on a cut SOCIA places, each with its shot's place: one that would sit on a graphic
 * steps aside while the graphic is up (one text at a time), instead of changing place in the middle of its shot. Any
 * other cut: as they were.
 */
export function clearOfCards(pages: CaptionPageSpan[], edl: Edl, words: Words, places: (CaptionPosition | undefined)[] | null): (CaptionPageSpan & { place?: CaptionPosition })[] {
  if (edl.captionPlaces?.own) return pages.map((p) => ({ ...p, place: edl.captionPlaces!.from }));
  if (!edl.captionPlaces?.held) return pages;
  const track = (edl.style ?? LEGACY_STYLE).captions.position, cards = cardBands(edl, words), starts = timeline(edl).segments.map((s) => s.startFrame);
  return pages.flatMap((p) => {
    const shot = starts.findLastIndex((f) => f <= p.from), place = places?.[shot], cut = starts[shot + 1] ?? Infinity, after = places?.[shot + 1];
    // A word cut in two runs on into the next shot: where that one has its captions elsewhere, the caption ends at the cut, or starts at it when it had hardly come on.
    const end = p.from + p.durationInFrames, over = end > cut && (after ?? track) !== (place ?? track);
    if (over && cut - p.from < 0.3 * FPS) p = { ...p, from: cut, durationInFrames: end - cut };
    else if (over) p = { ...p, durationInFrames: cut - p.from };
    const own = over && p.from === cut ? after : place, to = own ? { ...p, place: own } : p;
    const band = cards.length ? bandsOf(edl, [{ text: p.page.text, key: p.key }])[own ?? track] : null, on = !band ? [] : cards.filter((c) => onBand(band, c.band) && c.at * FPS < p.from + p.durationInFrames && c.end * FPS > p.from).map((c) => Math.round(c.at * FPS));
    if (!on.length) return [to];
    const left = Math.min(...on) - p.from;
    return left >= 0.3 * FPS ? [{ ...to, durationInFrames: left }] : [];
  });
}

/** The first of `order` that covers least of the head. */
function best<K extends string>(bands: Record<K, Band>, order: K[], looks: Look[]): K {
  const cost = order.map((k) => ({ k, n: crossed(bands[k], looks) }));
  return cost.reduce((b, c) => (c.n < b.n - 1e-9 ? c : b)).k;
}

/** The cut with everything moved clear of the face for as long as it is on screen, and how many things moved. */
export function placeShots(given: Edl, looks: Look[], words: Words): { edl: Edl; moved: { scenes: number; lines: number; captions: boolean } } {
  const edl = keepOwn(given);
  const moved = { scenes: 0, lines: 0, captions: false };
  const { captionPlaces: _before, ...bare } = edl;
  void _before;
  // The captions are the person's to place when they put them somewhere on the cut. A place named in the request is tried first in every shot.
  const asked = edl.captionPlaces?.own || edl.captionPlaces?.held ? null : askedPlace(edl.brief ? storedAskedOf(edl.brief) : null);
  const own = Boolean(edl.captionPlaces?.own), first = Boolean(asked || edl.captionPlaces?.asked);
  const placedBy = (e: Edl): Edl => ({ ...e, captionPlaces: { from: (e.style ?? LEGACY_STYLE).captions.position, at: {}, ...(own ? { own: true as const } : { held: true as const, ...(first ? { asked: true as const } : {}) }) } });
  let out: Edl = bare;
  if (asked) {
    const st = edl.style ?? LEGACY_STYLE, over = edl.theme?.overrides as { typography?: Record<string, unknown> } | undefined;
    // On the theme too, so the next change of look keeps it.
    out = { ...out, style: { ...st, captions: { ...st.captions, position: asked } }, ...(edl.theme ? { theme: { ...edl.theme, overrides: { ...over, typography: { ...over?.typography, captionPosition: asked } } } } : {}) };
  }
  if (!looks.some((l) => l.head)) return { edl: placedBy(out), moved };
  const during = (from: number, to: number) => looks.filter((l) => l.sec >= from && l.sec < to);
  // A split screen keeps the face in the window under the field (as placement.ts placeClear does).
  if (edl.scenesSplit && edl.scenes?.length) {
    const mids = looks.flatMap((l) => (l.head ? [(l.head.top + l.head.bottom) / 2] : [])).sort((a, b) => a - b);
    out = { ...out, scenesFocus: Math.round(Math.min(0.85, Math.max(0.15, mids[Math.floor(mids.length / 2)] + 0.04)) * 100) / 100 };
  }
  // The track's own place: changed for the whole video when it crosses the face most of the time and another does less. Before anything is placed beside them.
  const style = out.style ?? LEGACY_STYLE, bands = captionBands(out), inIt = inWindow(out, looks, words);
  const heads = inIt.filter((l) => l.head), hits = (p: CaptionPosition) => heads.filter((l) => crossed(bands[p], [l]) > 0).length;
  const track = style.captions.position;
  if (!own && !first && hits(track) > heads.length / 2) {
    const next = (["lower", "bottom"] as const).reduce((b, p) => (hits(p) < hits(b) ? p : b));
    if (hits(next) < hits(track)) { moved.captions = true; out = { ...out, style: { ...style, captions: { ...style.captions, position: next } } }; }
  }
  if (edl.scenes?.length && !edl.scenesSplit && !edl.scenesBehind) {
    const spans = sceneSpans(out, words), low = (out.style ?? LEGACY_STYLE).captions.position === "top";
    out = { ...out, scenes: edl.scenes.map((sc) => {
      const sp = spans.find((x) => x.scene.id === sc.id);
      const seen = sp ? during(sp.from / FPS, (sp.from + sp.durationInFrames) / FPS) : [];
      if (!seen.some((l) => l.head)) return sc;
      const place = best(cardAt(sc), low ? ["upper", "lower", "top"] : ["top", "upper", "lower"], seen);
      if (place !== (sc.place ?? (low ? "upper" : "top"))) moved.scenes += 1;
      return { ...sc, place };
    }) };
  }
  const slotOf = linePlace(out, Boolean(out.captions));
  const text = out.text.map((t) => {
    const slot = slotOf(t), seen = t.text.trim() ? during(t.at, t.end) : [];
    // A title over the hair is where titles go; over the eyes, the mouth or the chin it moves.
    if (!isSlot(slot) || !seen.some((l) => l.head && over(lineAt(t)[slot], browOf(l.head), l.head.bottom) > TOUCH)) return t;
    const next = best(lineAt(t), [slot, ...(["top", "bottom", "middle"] as const).filter((x) => x !== slot)], seen);
    if (next === slot) return t;
    moved.lines += 1;
    return { ...t, slot: next };
  });
  if (moved.lines) out = { ...out, text };

  // Then one place a shot, worked out again whenever the cut is drawn (shotPlaces): the cut only says that SOCIA places them.
  if (!own && out.captions && !edl.captionPlaces?.held && shotPlaces(out, looks, words).some(Boolean)) moved.captions = true;
  return { edl: placedBy(out), moved };
}

/** The whole step: placed clear of the face, then any lines that now sit on each other cleared, with what was done in words. */
export function offFace(edl: Edl, looks: Look[], words: Words): { edl: Edl; notes: string[] } {
  const placed = placeShots(edl, looks, words), clear = clearLines(placed.edl, words);
  return { edl: clear.edl, notes: [placeNote(placed.moved), clear.note].filter((n): n is string => Boolean(n)) };
}

/** The step for a cut whose clips were measured; null when they were not, and nothing is done. */
export function offFaceMeasured(edl: Edl, clips: (HeadClip & { words?: TranscriptWord[] | null })[]): { edl: Edl; notes: string[] } | null {
  const looks = looksFrom(edl, clips, true);
  return looks && offFace(edl, looks, Object.fromEntries(clips.map((c) => [c.clipId, c.words])));
}
