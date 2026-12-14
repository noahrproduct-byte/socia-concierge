// The boxed caption draws the spoken word in white on a box of the highlight colour (ClipComposition.tsx, pinned).
// A white or light grey highlight makes that a blank box: the word can't be read (Noah's founder re-run, 2026-12-13:
// a white box on every caption in the black and white look). The box turns black and the preset stays, so the pages,
// the person's changes to single captions and SOCIA's caption places all still line up.
import type { Edl } from "./types";

/** Relative luminance of a #rgb or #rrggbb colour (0 dark to 1 white); null when it isn't one. */
export function luminance(hex: string | null | undefined): number | null {
  const m = (hex ?? "").trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split("").map((c) => c + c).join("") : m[1];
  const [r, g, b] = [0, 2, 4].map((i) => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** White or a light grey: white text on it is a blank box. A colour (the stock yellow, a brand pink) is not. */
export function whiteish(hex: string | null | undefined): boolean {
  const l = luminance(hex);
  if (l == null || l < 0.75) return false;
  const h = hex!.trim().replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
  return Math.max(r, g, b) - Math.min(r, g, b) < 24;
}

/** Whether the cut's boxed captions show the spoken word as a blank white box. */
export function boxUnreadable(edl: Pick<Edl, "style" | "captions" | "captionOverrides">): boolean {
  if (!edl.captions || !edl.style || !whiteish(edl.style.captions.highlight)) return false;
  return edl.style.captions.preset === "boxed" || Object.values(edl.captionOverrides ?? {}).some((c) => c.preset === "boxed");
}

/**
 * The same captions with a black box under the white word. Only when every caption is boxed (the highlight is the
 * track's, so a caption in another style would turn its coloured word black); the emphasised word, which the box
 * style sets in the highlight colour and was white like the rest, goes back to plain. Null when nothing can change.
 */
export function readableBox(edl: Edl): Edl | null {
  if (!boxUnreadable(edl) || !edl.style || edl.style.captions.preset !== "boxed") return null;
  if (Object.values(edl.captionOverrides ?? {}).some((c) => c.preset && c.preset !== "boxed")) return null;
  const overrides = edl.captionOverrides
    ? Object.fromEntries(Object.entries(edl.captionOverrides).map(([k, c]) => [k, c.emphasis ? { ...c, emphasis: null } : c]))
    : undefined;
  return {
    ...edl,
    style: { ...edl.style, captions: { ...edl.style.captions, highlight: "#000000" } },
    ...(edl.emphasis ? { emphasis: [] } : {}),
    ...(overrides ? { captionOverrides: overrides } : {}),
  };
}
