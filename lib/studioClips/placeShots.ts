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
import { captionStyle, keepOwn, LEGACY_STYLE, type CaptionPosition } from "./style";
import { resolveTheme } from "./themes/apply";
import { captionsForEdl, FPS, timeline, type CaptionPageSpan } from "./timeline";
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

/** The band captions fill at each place on this cut, as they are drawn: in the theme's size, and lifted over a name bar (ClipComposition.tsx CaptionPage). */
export function captionBands(edl: Edl): Record<CaptionPosition, Band> {
  const { captions } = edl.style ?? LEGACY_STYLE, theme = resolveTheme(edl);
  const grow = Math.max(1, (captionStyle(captions.preset).maxWords === 1 ? 0.75 : 1) * (theme?.typography.sizeScale ?? 1)) * (TALL[captions.preset] ?? 1);
  const lift = theme && theme.layout.lowerThird !== "none" && (edl.lowerThird?.name || edl.lowerThird?.line) ? 0.11 : 0;
  const at = (p: CaptionPosition): Band => {
    const b = captionBand(p, captions.size, edl), tall = (b.bottom - b.top) * grow;
    return p === "bottom" ? { top: b.bottom - lift - tall, bottom: b.bottom - lift } : { top: b.top, bottom: b.top + tall };
  };
  return { top: at("top"), middle: at("middle"), lower: at("lower"), bottom: at("bottom") };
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
  const tl = timeline(edl), track = (edl.style ?? LEGACY_STYLE).captions.position, bands = captionBands(edl);
  const said = captionsForEdl(edl, words), cards = cardBands(edl, words), seen = inWindow(edl, looks, words);
  const during = (from: number, to: number) => seen.filter((l) => l.sec >= from && l.sec < to);
  return tl.segments.map((s, i) => {
    const from = s.startSec, to = tl.segments[i + 1]?.startSec ?? tl.durationSec;
    // By the frame it comes on, as it is drawn: a word a few milliseconds before the cut is first seen on the shot after it.
    const on = (c: { startMs: number }) => Math.round((c.startMs / 1000) * FPS);
    const spoken = said.filter((c) => on(c) >= s.startFrame && on(c) < (tl.segments[i + 1]?.startFrame ?? Infinity));
    const until = Math.max(to, ...spoken.map((c) => c.endMs / 1000));
    const own = during(from, to), beside = during(to, until);
    if (!own.some((l) => l.head)) return undefined;
    // How long a graphic covers each place in this shot: its captions step aside then (clearOfCards).
    const busy = (p: CaptionPosition) => cards.filter((c) => onBand(bands[p], c.band)).reduce((n, c) => n + Math.max(0, Math.min(c.end, until) - Math.max(c.at, from)), 0);
    if (crossed(bands[track], [...own, ...beside]) === 0 && busy(track) === 0) return undefined;
    const low = own.some((l) => l.head && l.head.bottom > 0.7);
    const order = [track, ...(low ? PLACES_LOW : PLACES).filter((p) => p !== track)];
    const onFace = (p: CaptionPosition, seen: Look[]) => (seen.every((l) => !l.head || over(bands[p], l.head.top, l.head.bottom) <= UNDER_CHIN) ? 0 : crossed(bands[p], seen));
    // A place clear of the face comes first, even where the captions then step aside for a graphic, as long as they are
    // still up for a third of the shot: captions nobody sees are not clear of anything. A split screen's field is never
    // theirs. With none clear, a place a graphic has for more than a third of the shot is none while there is another.
    const third = (until - from) / 3, free = order.filter((p) => busy(p) <= third);
    const clear = order.filter((p) => onFace(p, own) === 0 && busy(p) <= (edl.scenesSplit ? third : 2 * third));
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

const PLACE = "(top|bottom|middle|cent(?:er|re)|lower third)";
/** What may follow the place: the end, the frame it is of, or the rest of the sentence; not a noun it belongs to ("the top 5 tips", "the middle part"). */
const AFTER = "(?=\\s*$|\\s+of\\s+(?:the\\s+|my\\s+)?(?:screen|frame|picture|image)\\b|\\s+(?:and|so|but|not|please|in|with|for|throughout|always|rather|instead|because|where|since|this time)\\b)";
const CAPTIONS = "\\b(?:captions|subtitles|subs|the caption)\\b";
const ASKS = [
  // "captions at the bottom", "put the subtitles in the middle", "captions should sit near the top", "captions: bottom"
  new RegExp(`${CAPTIONS}\\s*:?\\s*(?:(?:all|always|should|must|to|be|are|go|going|sit|sitting|stay|placed|positioned|shown|right|down|up|over|them|text|on screen)\\s+)*(?:(?:at|on|in|to|near|along|towards?)\\s+)?(?:the\\s+)?(?:very\\s+)?${PLACE}(?:[- ]cent(?:er|re)(?:ed)?)?${AFTER}`),
  // "bottom captions", "bottom-center captions"; "the top captions" are ones that are there already
  new RegExp(`(?<!\\bthe\\s)\\b${PLACE}(?:[- ]cent(?:er|re)(?:ed)?)?\\s+(?:captions|subtitles)\\b`),
];
/** Where the person asked for the captions, in their own words ("captions at the bottom"); null when they didn't clearly say, or said two places. */
export function askedPlace(asked: string | null): CaptionPosition | null {
  const said = new Set<CaptionPosition>();
  for (const part of (asked ?? "").toLowerCase().split(/[.!?;,\n]+|\b(?:and|but|then)\b/)) {
    // Of the video, the top and the bottom are places; the middle is a time.
    const text = part.trim().replace(/\bon top of\b/g, "over").replace(/\b(top|bottom) of (?:the |my )?(?:video|clip|reel|shot)\b/, "$1");
    for (const ask of ASKS) {
      const m = text.match(ask);
      if (!m || /\b(?:not|no|never|avoid|without|don['’]?t|instead of|stop)\b/.test(text.slice(0, m.index))) continue;
      said.add(m[1] === "top" || m[1] === "bottom" ? m[1] : m[1] === "lower third" ? "lower" : "middle");
      break;
    }
  }
  return said.size === 1 ? [...said][0] : null;
}

/**
 * The captions that are drawn on a cut SOCIA places, each with its shot's place: one that would sit on a graphic
 * steps aside while the graphic is up (one text at a time), instead of changing place in the middle of its shot. Any
 * other cut: as they were.
 */
export function clearOfCards(pages: CaptionPageSpan[], edl: Edl, words: Words, places: (CaptionPosition | undefined)[] | null): (CaptionPageSpan & { place?: CaptionPosition })[] {
  if (edl.captionPlaces?.own) return pages.map((p) => ({ ...p, place: edl.captionPlaces!.from }));
  if (!edl.captionPlaces?.held) return pages;
  const track = (edl.style ?? LEGACY_STYLE).captions.position, cards = cardBands(edl, words), bands = captionBands(edl), starts = timeline(edl).segments.map((s) => s.startFrame);
  return pages.flatMap((p) => {
    const place = places?.[starts.findLastIndex((f) => f <= p.from)], to = place ? { ...p, place } : p;
    const on = cards.filter((c) => onBand(bands[place ?? track], c.band) && c.at * FPS < p.from + p.durationInFrames && c.end * FPS > p.from).map((c) => Math.round(c.at * FPS));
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
  // The captions are the person's to place when they said where, in the request or on the cut since.
  const asked = edl.captionPlaces?.own ? null : askedPlace(edl.brief ? storedAskedOf(edl.brief) : null);
  const own = Boolean(edl.captionPlaces?.own || asked);
  const placedBy = (e: Edl): Edl => ({ ...e, captionPlaces: { from: (e.style ?? LEGACY_STYLE).captions.position, at: {}, ...(own ? { own: true as const } : { held: true as const }) } });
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
  if (edl.scenes?.length && !edl.scenesSplit && !edl.scenesBehind) {
    const spans = sceneSpans(edl, words), low = (edl.style ?? LEGACY_STYLE).captions.position === "top";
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

  // The track's own place: changed for the whole video when it crosses the face most of the time and another does less.
  const style = out.style ?? LEGACY_STYLE, bands = captionBands(out), inIt = inWindow(out, looks, words);
  const heads = inIt.filter((l) => l.head), hits = (p: CaptionPosition) => heads.filter((l) => crossed(bands[p], [l]) > 0).length;
  const track = style.captions.position;
  if (!own && hits(track) > heads.length / 2) {
    const next = (["lower", "bottom"] as const).reduce((b, p) => (hits(p) < hits(b) ? p : b));
    if (hits(next) < hits(track)) { moved.captions = true; out = { ...out, style: { ...style, captions: { ...style.captions, position: next } } }; }
  }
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
