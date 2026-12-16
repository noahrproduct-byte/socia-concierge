// The one step that keeps graphics, lines and captions off the person's face once SOCIA has measured where the head is
// through the whole cut (heads.ts looksFrom): the same for a cut made on the server, on the make screen and on the test
// bench. Unlike placement.ts placeClear, which looks at single moments, everything here is judged over all the time it is
// on screen, and the captions hold ONE place through a shot: the place that clears the face for the whole of it, zooms
// and punch-ins included. They only change place where the shot changes. Pure.
import { captionKey } from "./captionMotion";
import { clearLines, linePlace } from "./lineClear";
import { looksFrom, type HeadClip } from "./heads";
import { captionBand, CARD, placeNote, placeOf, SLOT, type Band, type Look } from "./placement";
import { sceneSpans, type EdlScene } from "./scenes";
import { LEGACY_STYLE, type CaptionPosition } from "./style";
import { resolveTheme } from "./themes/apply";
import { captionsForEdl, FPS, timeline, type CaptionPageSpan } from "./timeline";
import type { Edl, TranscriptWord } from "./types";

type Words = Record<string, TranscriptWord[] | null | undefined>;
/** Where captions may go, the ones under the chin first; the top first when the face is low in the frame. */
const PLACES: CaptionPosition[] = ["lower", "bottom", "top"], PLACES_LOW: CaptionPosition[] = ["top", "lower", "bottom"];
/** Touching by less than this share of the frame is not crossing. */
const TOUCH = 0.005;
/** A save moves a shot's end by less than this to keep a word whole. */
const EDGE_SEC = 0.6;

/** The top of a head is hair and forehead: covering it counts for this much of covering the eyes, the mouth or the chin. */
const HAIR = 0.25;
const over = (band: Band, top: number, bottom: number) => Math.max(0, Math.min(band.bottom, bottom) - Math.max(band.top, top));

/** How much of the head a band covers over these looks, added up: 0 when it stays clear throughout. */
export const crossed = (band: Band, looks: Look[]): number => looks.reduce((n, l) => {
  if (!l.head || over(band, l.head.top, l.head.bottom) <= TOUCH) return n;
  const brow = l.head.top + (l.head.bottom - l.head.top) * HAIR;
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

/**
 * What is already in the frame and when, in output seconds: each graphic card (effects fill the frame and are not cards;
 * a split screen's card has the top), and the title lines in a theme that keeps its captions up with them.
 */
function cardBands(edl: Edl, words: Words): { at: number; end: number; band: Band }[] {
  const usual = (edl.style ?? LEGACY_STYLE).captions.position === "top" ? "upper" : "top";
  const slotOf = linePlace(edl, true);
  const lines = linesHideCaptions(edl) ? [] : edl.text.filter((t) => t.text.trim()).flatMap((t) => { const band = SLOT[slotOf(t) as keyof typeof SLOT]; return band ? [{ at: t.at, end: t.end, band }] : []; });
  return lines.concat(sceneSpans(edl, words).filter((sp) => sp.scene.kind !== "effect").map((sp) => ({ at: sp.from / FPS, end: (sp.from + sp.durationInFrames) / FPS, band: edl.scenesSplit ? CARD.top : cardAt(sp.scene)[sp.scene.place ?? usual] })));
}
const onBand = (a: Band, b: Band) => Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > TOUCH;

/**
 * The captions that are drawn on a cut placed shot by shot: one that would sit on a graphic steps aside while the
 * graphic is up (one text at a time), instead of changing place in the middle of its shot. Any other cut: as they were.
 */
export function clearOfCards(pages: CaptionPageSpan[], edl: Edl, words: Words): CaptionPageSpan[] {
  if (!edl.captionPlaces?.held) return pages;
  const style = edl.style ?? LEGACY_STYLE, cards = cardBands(edl, words);
  return pages.flatMap((p) => {
    const band = captionBand(placeOf(edl, p.key) ?? style.captions.position, style.captions.size, edl);
    const on = cards.filter((c) => onBand(band, c.band) && c.at * FPS < p.from + p.durationInFrames && c.end * FPS > p.from).map((c) => Math.round(c.at * FPS));
    if (!on.length) return [p];
    const left = Math.min(...on) - p.from;
    return left >= 0.3 * FPS ? [{ ...p, durationInFrames: left }] : [];
  });
}

/** The first of `order` that covers least of the head. */
function best<K extends string>(bands: Record<K, Band>, order: K[], looks: Look[]): K {
  const cost = order.map((k) => ({ k, n: crossed(bands[k], looks) }));
  return cost.reduce((b, c) => (c.n < b.n - 1e-9 ? c : b)).k;
}

/** The cut with everything moved clear of the face for as long as it is on screen, and how many things moved. */
export function placeShots(edl: Edl, looks: Look[], words: Words): { edl: Edl; moved: { scenes: number; lines: number; captions: boolean } } {
  const moved = { scenes: 0, lines: 0, captions: false };
  const { captionPlaces: before, ...bare } = edl;
  if (!looks.some((l) => l.head)) return { edl, moved };
  let out: Edl = bare;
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
  const text = out.text.map((t) => {
    const slot = t.slot, seen = t.text.trim() ? during(t.at, t.end) : [];
    if (!seen.some((l) => l.head) || (slot !== "top" && slot !== "middle" && slot !== "bottom")) return t;
    const next = best(SLOT, [slot, ...(["top", "bottom", "middle"] as const).filter((s) => s !== slot)], seen);
    if (next === slot) return t;
    moved.lines += 1;
    return { ...t, slot: next };
  });
  if (moved.lines) out = { ...out, text };

  const style = out.style ?? LEGACY_STYLE, size = style.captions.size, frame = { width: out.width, height: out.height };
  const band = (p: CaptionPosition) => captionBand(p, size, frame);
  // The track's own place: changed for the whole video when it crosses the face most of the time and another does less.
  const heads = looks.filter((l) => l.head), hits = (p: CaptionPosition) => heads.filter((l) => crossed(band(p), [l]) > 0).length;
  let track = style.captions.position;
  if (hits(track) > heads.length / 2) {
    const next = (["lower", "bottom"] as const).reduce((b, p) => (hits(p) < hits(b) ? p : b));
    if (hits(next) < hits(track)) { track = next; moved.captions = true; out = { ...out, style: { ...style, captions: { ...style.captions, position: next } } }; }
  }
  if (!out.captions) return { edl: out, moved };
  // Then one place a shot. It is kept on every word of the shot, not only on the first of each caption, so the captions
  // stay together when a save or a change of style splits the words into captions differently.
  const tl = timeline(out), said = captionsForEdl(out, words), cards = cardBands(out, words), inCut = new Set(said.map((c) => c.key));
  const bands = { lower: band("lower"), bottom: band("bottom"), top: band("top"), middle: band("middle") };
  const at: Record<string, CaptionPosition> = {};
  tl.segments.forEach((s, i) => {
    const from = s.startSec, to = tl.segments[i + 1]?.startSec ?? tl.durationSec;
    // By the frame it comes on, as it is drawn: a word a few milliseconds before the cut is first seen on the shot after it.
    const on = (c: { startMs: number }) => Math.round((c.startMs / 1000) * FPS);
    const spoken = said.filter((c) => c.key && on(c) >= s.startFrame && on(c) < (tl.segments[i + 1]?.startFrame ?? Infinity));
    if (!spoken.length) return;
    const until = Math.max(to, ...spoken.map((c) => c.endMs / 1000));
    const own = during(from, to), beside = during(to, until);
    if (!own.some((l) => l.head)) return;
    // How long a graphic covers each place in this shot: its captions step aside then (clearOfCards), so a place a
    // graphic has for more than a third of the shot is no place for them while there is another.
    const busy = (p: CaptionPosition) => cards.filter((c) => onBand(bands[p], c.band)).reduce((n, c) => n + Math.max(0, Math.min(c.end, until) - Math.max(c.at, from)), 0);
    if (crossed(bands[track], [...own, ...beside]) === 0 && busy(track) === 0) return;
    const low = own.some((l) => l.head && l.head.bottom > 0.7);
    const order = [track, ...(low ? PLACES_LOW : PLACES).filter((p) => p !== track)];
    const free = order.filter((p) => busy(p) <= (until - from) / 3);
    const cost = (free.length ? free : order).map((p) => ({ p, by: [crossed(bands[p], own), busy(p), crossed(bands[p], beside)] }));
    const less = (a: number[], b: number[]) => { const k = a.findIndex((x, j) => Math.abs(x - b[j]) > 1e-9); return k >= 0 && a[k] < b[k]; };
    const next = cost.reduce((b, c) => (less(c.by, b.by) ? c : b)).p;
    if (next === track) return;
    for (const c of spoken) at[c.key!] = next;
    // And on the words just outside its ends that are not in the cut: a save may move an end to take one in.
    for (const w of words[s.clipId] ?? []) {
      const key = captionKey(s.clipId, w.startMs);
      if (!inCut.has(key) && ((w.endMs / 1000 > s.in - EDGE_SEC && w.startMs / 1000 < s.in) || (w.startMs / 1000 < s.out + EDGE_SEC && w.endMs / 1000 > s.out))) at[key] = next;
    }
  });
  if (Object.keys(at).length || cards.length) out = { ...out, captionPlaces: { from: track, at, held: true } };
  if (Object.keys(at).length && JSON.stringify(at) !== JSON.stringify(before?.at ?? null)) moved.captions = true;
  return { edl: out, moved };
}

/** The whole step: placed clear of the face, then any lines that now sit on each other cleared, with what was done in words. */
export function offFace(edl: Edl, looks: Look[], words: Words): { edl: Edl; notes: string[] } {
  const placed = placeShots(edl, looks, words), clear = clearLines(placed.edl, words);
  return { edl: clear.edl, notes: [placeNote(placed.moved), clear.note].filter((n): n is string => Boolean(n)) };
}

/** The step for a cut whose clips were measured; null when they were not, and nothing is done. */
export function offFaceMeasured(edl: Edl, clips: (HeadClip & { words?: TranscriptWord[] | null })[]): { edl: Edl; notes: string[] } | null {
  const looks = looksFrom(edl, clips);
  return looks && offFace(edl, looks, Object.fromEntries(clips.map((c) => [c.clipId, c.words])));
}
