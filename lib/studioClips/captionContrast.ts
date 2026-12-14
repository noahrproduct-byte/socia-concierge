// The boxed caption draws the spoken word in white on a box of the highlight colour (ClipComposition.tsx, pinned).
// A light highlight makes that a blank box: the word can't be read (Noah's founder re-run, 2026-12-13: a white box on
// every caption in the black and white look). Such a cut keeps its colour and gets a treatment that can carry it.
import type { Edl } from "./types";

/** Relative luminance of a #rgb or #rrggbb colour (0 dark to 1 white); null when it isn't one. */
export function luminance(hex: string | null | undefined): number | null {
  const m = (hex ?? "").trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split("").map((c) => c + c).join("") : m[1];
  const [r, g, b] = [0, 2, 4].map((i) => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Whether a colour has no hue to speak of (white, greys). */
function grey(hex: string): boolean {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
  return Math.max(r, g, b) - Math.min(r, g, b) < 24;
}

/** White text on the box needs a box at least this dark (contrast about 3:1 with white). */
const LIGHT = 0.3;

/** Whether the cut's boxed captions would show the spoken word as a blank box. */
export function boxUnreadable(edl: Pick<Edl, "style" | "captions" | "captionOverrides">): boolean {
  if (!edl.captions || !edl.style) return false;
  const l = luminance(edl.style.captions.highlight);
  if (l == null || l < LIGHT) return false;
  return edl.style.captions.preset === "boxed" || Object.values(edl.captionOverrides ?? {}).some((c) => c.preset === "boxed");
}

/**
 * The same captions, readable: with a white or grey highlight (a black and white look) the spoken word brightens
 * ("classic"); with a light colour, the spoken word is set in that colour ("highlight"). Font, size, place, case and
 * colour stay. Null when nothing needs changing.
 */
export function readableBox(edl: Edl): Edl | null {
  if (!boxUnreadable(edl) || !edl.style) return null;
  const to = grey(edl.style.captions.highlight ?? "#fff") ? ("classic" as const) : ("highlight" as const);
  const overrides = edl.captionOverrides
    ? Object.fromEntries(Object.entries(edl.captionOverrides).map(([k, c]) => [k, c.preset === "boxed" ? { ...c, preset: to } : c]))
    : undefined;
  return {
    ...edl,
    style: { ...edl.style, captions: { ...edl.style.captions, ...(edl.style.captions.preset === "boxed" ? { preset: to } : {}) } },
    ...(overrides ? { captionOverrides: overrides } : {}),
  };
}
