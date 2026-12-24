// One renderer for on-screen text: a preset, the words, the frame size → a
// transparent PNG the size of the frame. The Remotion composition draws that
// PNG in the Player and in the browser export, the Rate preview lays it over
// the <video>, and the preset picker shows it as a thumbnail, so what is seen
// is always what is made. Layout (wrapping, shrinking to fit, position in the
// safe zone) is pure and tested; only drawTextLayer() touches a canvas.
import { canvasFont, ensureTextFonts } from "./textFonts";
import type { SafeZoneId } from "./safeZones";
import { OUTLINE_MAX_PX, PAIR_LEAD_MAX, TEXT_PRESETS, frameScale, safeZoneFor, type SafeZone, type TextFont, type TextPreset, type TextSlot, presetInStyle } from "./textPresets";
import type { FontId } from "./studioClips/style";

/** Width of a string in a canvas font; the tests pass a fake, the renderer a 2D context. */
export type Measure = (text: string, font: string) => number;

export type LaidLine = { text: string; width: number; font: string; fontSize: number; lineHeight: number; color: string; broke?: boolean };

export type TextLayout = {
  fits: boolean;
  /** The first line or lines are the preset's lead (Big Stat's number, Hook Pair's bold line). */
  lead?: boolean;
  /** How many of `lines` are the lead (Hook Pair's lead wraps). */
  leadLines?: number;
  /** Why it doesn't fit: too many lines or too tall for the zone even at the smallest size, or nothing to draw. */
  reason: "ok" | "too_long" | "empty";
  frame: { width: number; height: number };
  zone: SafeZone;
  scale: number;
  /** The box the text sits in (the filled bar, or the text's own extent), in frame px. */
  box: { x: number; y: number; width: number; height: number };
  pad: { x: number; y: number };
  lines: LaidLine[];
  /** Main type size used, frame px. */
  fontSize: number;
  align: "center" | "left";
  rtl: boolean;
};

export type LayoutArgs = { preset: TextPreset; text: string; slot?: TextSlot | null; width: number; height: number; measure: Measure; /** the cut's safe zone (lib/safeZones.ts); absent = the editor's */ zone?: SafeZoneId };

const RTL = /[֐-ࣿיִ-﷿ﹰ-﻿]/;
/** Hebrew, Arabic and the scripts written right to left: the line is laid out that way. */
export const isRtl = (s: string): boolean => RTL.test(s);

/** Explicit line breaks stay; runs of other whitespace collapse; nothing leads or trails. */
export function normalizeText(s: string): string[] {
  const paras = s.replace(/\r\n?/g, "\n").split("\n").map((p) => p.replace(/[ \t\f\v]+/g, " ").trim());
  while (paras.length && !paras[0]) paras.shift();
  while (paras.length && !paras[paras.length - 1]) paras.pop();
  return paras;
}

const graphemes = (s: string): string[] => {
  const Seg = (Intl as unknown as { Segmenter?: new (locale: string, o: { granularity: string }) => { segment: (s: string) => Iterable<{ segment: string }> } }).Segmenter;
  if (Seg) return Array.from(new Seg("en", { granularity: "grapheme" }).segment(s), (x) => x.segment);
  return Array.from(s);
};

export type WrappedLine = { text: string; width: number; /** this line came from breaking a word that was wider than the box */ broke?: boolean };

/** Greedy word wrap; a word wider than the line is broken at characters so nothing ever sticks out. */
export function wrapParagraph(text: string, maxWidth: number, font: string, measure: Measure): WrappedLine[] {
  const out: WrappedLine[] = [];
  const pushChunks = (word: string) => {
    let cur = "";
    for (const g of graphemes(word)) {
      const next = cur + g;
      if (cur && measure(next, font) > maxWidth) { out.push({ text: cur, width: measure(cur, font), broke: true }); cur = g; } else cur = next;
    }
    if (cur) out.push({ text: cur, width: measure(cur, font), broke: true });
  };
  let line = "";
  for (const word of text.split(" ")) {
    if (!word) continue;
    const candidate = line ? `${line} ${word}` : word;
    if (measure(candidate, font) <= maxWidth) { line = candidate; continue; }
    if (line) { out.push({ text: line, width: measure(line, font) }); line = ""; }
    if (measure(word, font) <= maxWidth) { line = word; continue; }
    pushChunks(word);
    // The last chunk may take more words after it.
    const last = out.pop();
    if (last) line = last.text;
  }
  if (line) out.push({ text: line, width: measure(line, font) });
  return out;
}

/**
 * Wrapped into as few lines as the greedy wrap needs, but evened out, the way CSS text-wrap: balance does. On three
 * lines or more: of every way to set the words on that many lines inside the width, the one whose lines are closest
 * in length (least sum of squared widths). No line of one hanging word (Noah, 2026-11-25: "one creamy bite at a / time"),
 * on two lines or on three ("this Christmas, stop / scrolling." read as a mistake, 2026-12-23). A paragraph with
 * a word broken at characters stays as it was.
 */
export function wrapBalanced(text: string, maxWidth: number, font: string, measure: Measure): WrappedLine[] {
  const greedy = wrapParagraph(text, maxWidth, font, measure);
  if (greedy.length < 2 || greedy.some((l) => l.broke)) return greedy;
  if (greedy.length === 2) {
    // Two lines are set exactly as they always were: the narrowest width that still takes two lines.
    let lo = Math.max(...text.split(" ").filter(Boolean).map((w) => measure(w, font)));
    let hi = maxWidth, best = greedy;
    for (let i = 0; i < 12 && hi - lo > 1; i++) {
      const mid = (lo + hi) / 2;
      const tryLines = wrapParagraph(text, mid, font, measure);
      if (tryLines.length === greedy.length && !tryLines.some((l) => l.broke)) { best = tryLines; hi = mid; } else lo = mid;
    }
    return best;
  }
  const words = text.split(" ").filter(Boolean);
  const n = words.length, k = greedy.length;
  // spans[i]: every line that can start at word i, as [end (exclusive), width].
  const spans: [number, number][][] = words.map((_, i) => {
    const out: [number, number][] = [];
    for (let j = i + 1; j <= n; j++) {
      const w = measure(words.slice(i, j).join(" "), font);
      if (w > maxWidth && j > i + 1) break;
      out.push([j, w]);
      if (w > maxWidth) break;
    }
    return out;
  });
  // best[c][j]: the least cost of setting the first j words on c lines, and where its last line starts.
  const best: { cost: number; from: number; width: number }[][] = Array.from({ length: k + 1 }, () => Array.from({ length: n + 1 }, () => ({ cost: Infinity, from: -1, width: 0 })));
  best[0][0].cost = 0;
  for (let c = 1; c <= k; c++) {
    for (let i = 0; i < n; i++) {
      const before = best[c - 1][i].cost;
      if (before === Infinity) continue;
      for (const [j, w] of spans[i]) {
        const cost = before + w * w;
        if (cost < best[c][j].cost) best[c][j] = { cost, from: i, width: w };
      }
    }
  }
  if (best[k][n].cost === Infinity) return greedy;
  const out: WrappedLine[] = [];
  for (let c = k, j = n; c >= 1; c--) { const b = best[c][j]; out.unshift({ text: words.slice(b.from, j).join(" "), width: b.width }); j = b.from; }
  return out;
}

function wrapAt(paras: string[], font: TextFont, px: number, maxWidth: number, measure: Measure, color: string, lineHeight: number): LaidLine[] {
  const f = canvasFont(font, px);
  return paras.flatMap((p) => (p ? wrapBalanced(p, maxWidth, f, measure) : [{ text: "", width: 0 }]).map((l) => ({ ...l, font: f, fontSize: px, lineHeight, color })));
}

/**
 * Where the words go and how big. The type shrinks from the preset's largest
 * size to its smallest until the lines fit the box's width and the preset's
 * line limit; the box then sits in the chosen slot of the safe zone. Never
 * outside the zone: when it can't fit, `fits` is false and nothing should be
 * drawn or exported.
 */
export function layoutTextLayer({ preset, text, slot, width, height, measure, zone: zoneId }: LayoutArgs): TextLayout {
  const scale = frameScale(width, height);
  const zone = safeZoneFor(width, height, zoneId);
  const pad = { x: Math.round(preset.box.padding.x * scale), y: Math.round(preset.box.padding.y * scale) };
  const barW = preset.box.accentBar ? Math.round(10 * scale) : 0, barGap = preset.box.accentBar ? Math.round(18 * scale) : 0;
  // Centred words sit on the frame's own centre line, the way a creator sets them: the zone's wider side inset is
  // used on both sides (the zone is off centre, 60 against 140 at the reference, to clear the icon column). A
  // left-aligned look keeps the zone's own left edge.
  const side = preset.align === "center" ? Math.max(zone.x, width - zone.x - zone.width) : zone.x;
  const area = preset.align === "center" ? { x: side, width: Math.max(1, width - side * 2) } : { x: zone.x, width: zone.width };
  const boxW = Math.round(area.width * preset.widthPct);
  const innerW = Math.max(1, boxW - pad.x * 2 - barW - barGap);
  // Letter spacing is part of a line's width: the canvas adds it after every character when the line is drawn.
  const spaced = (px: number): Measure => (preset.letterSpacing ? (t, f) => measure(t, f) + preset.letterSpacing * px * graphemes(t).length : measure);
  const base: Omit<TextLayout, "fits" | "reason" | "box" | "lines" | "fontSize"> = { frame: { width, height }, zone, scale, pad, align: preset.align, rtl: isRtl(text) };
  const empty = (): TextLayout => ({ ...base, fits: false, reason: "empty", box: { x: zone.x, y: zone.y, width: boxW, height: 0 }, lines: [], fontSize: 0 });
  const raw = normalizeText(preset.uppercase ? text.toUpperCase() : text);
  if (!raw.some(Boolean)) return empty();

  const hasLead = !!preset.lead && !(preset.lead.needsBody && raw.filter(Boolean).length < 2);
  const lead = hasLead ? raw[0] : null;
  const body = hasLead ? raw.slice(1) : raw;

  // The lead shrinks on its own. Big Stat's number is one line; Hook Pair's bold lead wraps at whole words, on as
  // many lines as still leave the words under it the lines they need (three lead lines leave the key one line).
  const fitLead = (most: number, top: number): LaidLine[] | null => {
    const l = preset.lead!;
    for (let s = Math.min(l.size.max, top); s >= l.size.min; s -= 2) {
      const px = s * scale;
      const ls = wrapAt([lead!], l.font, px, innerW, spaced(px), l.color, l.lineHeight ?? 1.0);
      if (ls.length <= most && ls.every((x) => x.width <= innerW && !x.broke)) return ls;
    }
    return null;
  };
  // Shrink before breaking a word: a broken word is accepted only at the smallest size. With `fewest`, one line is
  // tried at every size first, then two, and so on up to the limit.
  // `above` is a size the words must stay over to take fewer lines than they may (the key words under a wrapped
  // lead stay clearly bigger than the lead: on one line when they can, else on two at a bigger size).
  const fitBody = (bodyMax: number, fewest: boolean, above = 0): { lines: LaidLine[]; px: number } | null => {
    const limits = fewest ? Array.from({ length: bodyMax }, (_, i) => i + 1) : [bodyMax];
    for (const most of limits) {
      for (let s = preset.size.max; s >= preset.size.min; s -= 2) {
        const px = s * scale;
        if (most < bodyMax && px < above) break;
        const ls = wrapAt(body, preset.font, px, innerW, spaced(px), preset.color, preset.lineHeight);
        const broke = ls.some((l) => l.broke);
        if (ls.length <= most && ls.every((l) => l.width <= innerW) && (!broke || s - 2 < preset.size.min)) return { lines: ls, px };
      }
    }
    return null;
  };

  let leadLines: LaidLine[] = [];
  let lines: LaidLine[] | null = null;
  let fontSize = preset.size.min * scale;
  if (lead) {
    // The lead is one line, as it always has been, when the words fit one. A longer lead wraps: on as many lines
    // as it may, at the biggest size that fits them (a full-sentence hook reads as a hook, not as small print),
    // held under the size of the key words below it.
    // One line is kept only while it is big enough to read as a hook (oneLineMin): squeezed onto one line a long
    // lead came out as small print over a huge key (landscape, 2026-12-23).
    // A short lead (the length a designed line always had, PAIR_LEAD_MAX) that fits one line stays on one, so a
    // stored hook keeps the shape it was saved with.
    const many = preset.lead!.maxLines ?? 1;
    const one = fitLead(1, Infinity);
    const asBefore = Boolean(one) && graphemes(lead ?? "").length <= PAIR_LEAD_MAX;
    const wrapped = many > 1 && !asBefore && (!one || one[0].fontSize < (preset.lead!.oneLineMin ?? 0) * scale) ? fitLead(many, preset.lead!.wrapMax ?? Infinity) : null;
    const ls = wrapped && (!one || wrapped[0].fontSize > one[0].fontSize) ? wrapped : one;
    if (!ls) return { ...empty(), reason: "too_long" };
    leadLines = ls;
    if (body.length) {
      // Under a lead that wrapped, the key words stay on one line when they can, so the block is not five lines tall.
      const got = fitBody(Math.max(1, Math.min(preset.maxLines - ls.length, preset.lead!.bodyMaxLines ?? preset.maxLines)), ls.length > 1, ls.length > 1 ? ls[0].fontSize * 1.2 : 0);
      if (!got) return { ...empty(), reason: "too_long" };
      lines = got.lines; fontSize = got.px;
    } else lines = [];
  } else if (body.length) {
    const got = fitBody(preset.maxLines, false);
    if (!got) return { ...empty(), reason: "too_long" };
    lines = got.lines; fontSize = got.px;
  } else lines = [];
  if (leadLines.length) lines = [...leadLines, ...lines];
  if (!lines.length) return empty();

  const leadGap = leadLines.length && lines.length > leadLines.length ? Math.round(preset.lead!.gap * scale) : 0;
  const textH = lines.reduce((a, l) => a + l.fontSize * l.lineHeight, 0) + leadGap;
  const widest = Math.max(...lines.map((l) => l.width));
  const bw = preset.box.fullWidth ? boxW : Math.min(boxW, Math.ceil(widest) + pad.x * 2 + barW + barGap);
  const bh = Math.ceil(textH + pad.y * 2);
  if (bh > zone.height) return { ...empty(), reason: "too_long" };
  const x = preset.align === "left" ? area.x : Math.round(area.x + (area.width - bw) / 2);
  const s = slot ?? preset.slot;
  const y = s === "top" ? zone.y : s === "middle" ? Math.round(zone.y + (zone.height - bh) / 2) : zone.y + zone.height - bh;
  return { ...base, fits: true, reason: "ok", lead: leadLines.length > 0, leadLines: leadLines.length, box: { x, y, width: bw, height: bh }, lines, fontSize };
}

/**
 * The plain Caption a line is drawn as when its words do not fit its look, on one run of words: first as the Caption
 * is, then (words too wide even for that: a line of capitals at its full length) smaller and on as many lines as it
 * takes, up to eight. `plain` is the Caption in the cut's own style. Pure.
 */
export function fallbackLayout(plain: TextPreset, args: Omit<Parameters<typeof layoutTextLayer>[0], "preset">): { preset: TextPreset; layout: TextLayout } {
  const text = args.text.replace(/\s*\n\s*/g, " ");
  const first = layoutTextLayer({ ...args, text, preset: plain });
  if (first.fits || first.reason !== "too_long") return { preset: plain, layout: first };
  const roomy: TextPreset = { ...plain, maxLines: 8, size: { min: Math.min(32, plain.size.min), max: plain.size.min } };
  return { preset: roomy, layout: layoutTextLayer({ ...args, text, preset: roomy }) };
}

/** A person-readable reason a line doesn't fit its preset. */
export function fitMessage(preset: TextPreset, layout: TextLayout): string | null {
  if (layout.fits || layout.reason === "empty") return null;
  // A look with a lead holds two parts of different sizes, so one character count would mislead.
  if (preset.lead) return `Too long for ${preset.label}. Use fewer or shorter words.`;
  return `Too long for ${preset.label}. Try ${preset.maxChars} characters or fewer, in ${preset.maxLines === 1 ? "one line" : `${preset.maxLines} lines`} at most.`;
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const roundRect = (ctx: Ctx, x: number, y: number, w: number, h: number, r: number) => {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
};

/** Draws a laid-out layer onto a context whose canvas is the frame's size. */
export function drawTextLayer(ctx: Ctx, preset: TextPreset, layout: TextLayout): void {
  if (!layout.fits) return;
  const { box, pad, scale, lines } = layout;
  const b = preset.box;
  ctx.save();
  if (b.kind === "fill" && b.fill) {
    ctx.save();
    if (b.shadow) { ctx.shadowColor = b.shadow.color; ctx.shadowBlur = b.shadow.blur * scale; ctx.shadowOffsetY = b.shadow.offsetY * scale; }
    ctx.fillStyle = b.fill;
    roundRect(ctx, box.x, box.y, box.width, box.height, b.radius * scale);
    ctx.fill();
    ctx.restore();
  }
  const barW = b.accentBar ? Math.round(10 * scale) : 0, barGap = b.accentBar ? Math.round(18 * scale) : 0;
  if (b.accentBar) {
    ctx.fillStyle = b.accentBar;
    const inset = Math.round(pad.y * 0.6);
    roundRect(ctx, layout.rtl ? box.x + box.width - pad.x - barW : box.x + pad.x, box.y + inset, barW, box.height - inset * 2, barW / 2);
    ctx.fill();
  }
  ctx.textBaseline = "alphabetic";
  const lsp = (ctx as unknown as { letterSpacing?: string });
  const leadCount = layout.lead ? layout.leadLines ?? 1 : 0;
  const leadGap = preset.lead && leadCount && lines.length > leadCount ? Math.round(preset.lead.gap * scale) : 0;
  let y = box.y + pad.y;
  lines.forEach((l, i) => {
    const lh = l.fontSize * l.lineHeight;
    // Baseline a little above the line's bottom, so descenders sit inside the line box.
    const baseline = y + lh - (lh - l.fontSize) / 2 - l.fontSize * 0.2;
    ctx.font = l.font;
    if ("letterSpacing" in ctx) lsp.letterSpacing = `${preset.letterSpacing * l.fontSize}px`;
    ctx.direction = layout.rtl ? "rtl" : "ltr";
    let x: number;
    if (layout.align === "left") {
      ctx.textAlign = layout.rtl ? "right" : "left";
      x = layout.rtl ? box.x + box.width - pad.x - barW - barGap : box.x + pad.x + barW + barGap;
    } else { ctx.textAlign = "center"; x = box.x + box.width / 2; }
    if (l.text) {
      if (b.kind === "outline" && b.strokeRatio) {
        ctx.save();
        if (b.shadow) { ctx.shadowColor = b.shadow.color; ctx.shadowBlur = b.shadow.blur * scale; ctx.shadowOffsetY = b.shadow.offsetY * scale; }
        ctx.lineJoin = "round"; ctx.miterLimit = 2;
        ctx.strokeStyle = b.strokeColor ?? "#000";
        // Thinner on a thin face, and capped on big type.
        const face = i < leadCount ? preset.lead!.font : preset.font;
        ctx.lineWidth = Math.max(2, Math.min(l.fontSize * b.strokeRatio * (face.weight < 600 ? 0.5 : 1), OUTLINE_MAX_PX * scale) * 2);
        ctx.strokeText(l.text, x, baseline);
        ctx.restore();
      } else if (b.kind === "shadow" && b.shadow) {
        ctx.shadowColor = b.shadow.color; ctx.shadowBlur = b.shadow.blur * scale; ctx.shadowOffsetY = b.shadow.offsetY * scale;
        if (b.halo) {
          // A tight dark halo first, so white letters stay readable on bright footage; the wide soft shadow goes on top.
          // Two passes: a tight one that outlines the letters and a wider one that darkens just around them.
          ctx.save();
          ctx.shadowOffsetY = 0; ctx.fillStyle = l.color; ctx.shadowColor = b.halo;
          ctx.shadowBlur = Math.max(2, l.fontSize * 0.05);
          ctx.fillText(l.text, x, baseline);
          ctx.shadowBlur = Math.max(3, l.fontSize * 0.14);
          ctx.fillText(l.text, x, baseline);
          ctx.restore();
        }
      }
      ctx.fillStyle = l.color;
      ctx.fillText(l.text, x, baseline);
      ctx.shadowColor = "transparent"; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    }
    y += lh + (i === leadCount - 1 ? leadGap : 0);
  });
  ctx.restore();
}

export type RenderArgs = { presetId: TextPreset["id"]; text: string; slot?: TextSlot | null; width: number; height: number; /** the video's font (its Style); the preset's own when absent */ font?: FontId | null; /** the video's text background (its Style): "outline", the clean shadow, or a dark, light or brand-coloured box */ textBox?: string | null; /** the brand colour, for the "accent" background */ accent?: string | null; /** the cut's safe zone; absent = the editor's */ zone?: SafeZoneId };
export type RenderedText = { url: string; width: number; height: number; layout: TextLayout };

const cache = new Map<string, Promise<RenderedText>>();
const CACHE_MAX = 48;
export const renderKey = (a: RenderArgs): string => JSON.stringify([a.presetId, a.text, a.slot ?? null, a.width, a.height, a.font ?? null, a.textBox ?? null, a.textBox === "accent" ? a.accent ?? null : null, ...(a.zone && a.zone !== "editor" ? [a.zone] : [])]);

let measureCtx: CanvasRenderingContext2D | null = null;
/** Text widths from a shared 2D context, for live fit checks in the UI. Null where there is no canvas. */
export function canvasMeasure(): Measure | null {
  if (typeof document === "undefined") return null;
  if (!measureCtx) measureCtx = document.createElement("canvas").getContext("2d");
  const ctx = measureCtx;
  if (!ctx) return null;
  return (text, font) => { ctx.font = font; return ctx.measureText(text).width; };
}

/** The fonts a preset draws with (both of them for Big Stat). */
export const presetFonts = (p: TextPreset): TextFont[] => (p.lead ? [p.font, p.lead.font] : [p.font]);

/**
 * The layer as a transparent PNG the size of the frame, drawn once the fonts
 * are really loaded. Cached by its inputs, so the preview, the thumbnails and
 * the export share one image for the same words.
 */
export function renderTextLayer(a: RenderArgs): Promise<RenderedText> {
  const key = renderKey(a);
  const hit = cache.get(key);
  if (hit) return hit;
  const p = (async () => {
    const preset = presetInStyle(TEXT_PRESETS[a.presetId], a.font, a.textBox, a.accent);
    await ensureTextFonts(presetFonts(preset));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(a.width)); canvas.height = Math.max(1, Math.round(a.height));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no canvas");
    const measure: Measure = (text, font) => { ctx.font = font; return ctx.measureText(text).width; };
    const layout = layoutTextLayer({ preset, text: a.text, slot: a.slot, width: canvas.width, height: canvas.height, measure, zone: a.zone });
    // A line never vanishes: words that do not fit their look (a designed line too long for its lead and key, a
    // stored Step Label or Label that fitted the wider column centred text had before 2026-12-23, a tall block on
    // a short frame, a Caption of capitals at its full length) are drawn as a plain Caption in the same place
    // (fallbackLayout).
    if (!layout.fits && layout.reason === "too_long") {
      const plain = presetInStyle(TEXT_PRESETS.caption_bar, a.font, a.textBox, a.accent);
      await ensureTextFonts(presetFonts(plain));
      const again = fallbackLayout(plain, { text: a.text, slot: a.slot ?? preset.slot, width: canvas.width, height: canvas.height, measure, zone: a.zone });
      drawTextLayer(ctx, again.preset, again.layout);
      return { url: canvas.toDataURL("image/png"), width: canvas.width, height: canvas.height, layout: again.layout };
    }
    drawTextLayer(ctx, preset, layout);
    return { url: canvas.toDataURL("image/png"), width: canvas.width, height: canvas.height, layout };
  })();
  p.catch(() => cache.delete(key));
  cache.set(key, p);
  if (cache.size > CACHE_MAX) { const first = cache.keys().next().value; if (first) cache.delete(first); }
  return p;
}

/** The rendered layer when it is already made, without starting a render. */
export function peekRendered(a: RenderArgs): Promise<RenderedText> | undefined {
  return cache.get(renderKey(a));
}
