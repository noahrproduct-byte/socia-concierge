// The colours a request names (founder ad rerun, 2026-12-14: "Clean black and white look" came out with a yellow
// accent on the cards, the counter, the highlighted words and the ending). Pure, unit-tested.
import { resolveTheme, setThemeOverride } from "./themes/apply";
import type { Edl } from "./types";

/** Whether the person asked for a black and white (monochrome, greyscale) look. */
export function asksMonochrome(prompt: string | null | undefined): boolean {
  return /\b(black[- ]and[- ]white|black ?& ?white|b ?& ?w|b\/w|monochrome|monochromatic|grayscale|greyscale)\b/i.test(prompt ?? "");
}

/** A colour with no hue to speak of (white, black or a grey). Anything that isn't a hex colour counts as coloured. */
export function neutral(hex: string | null | undefined): boolean {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec((hex ?? "").trim());
  if (!m) return false;
  const h = m[1].length === 3 ? m[1].split("").map((c) => c + c).join("") : m[1];
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return Math.max(r, g, b) - Math.min(r, g, b) <= 24;
}

/** The coloured accents a cut draws with: the graphics' accent (the theme's, else the cut's) and the caption highlight. */
export function colourAccents(edl: Edl): string[] {
  const theme = resolveTheme(edl);
  const used = [theme?.color.accent ?? edl.style?.accent, edl.style?.accent, edl.style?.captions.highlight, theme?.typography.highlight];
  return Array.from(new Set(used.filter((c): c is string => typeof c === "string" && !neutral(c)).map((c) => c.toLowerCase())));
}

const WHITE = "#ffffff";

/** The cut drawn in white on the picture: the theme's accent and highlight (by override, so the theme stays) and the
 *  cut's own accent and caption highlight. Only colours change. */
export function monochrome(edl: Edl): Edl {
  let out = edl;
  if (resolveTheme(out)) out = setThemeOverride(out, { color: { accent: WHITE }, typography: { highlight: WHITE } });
  if (out.style) out = { ...out, style: { ...out.style, accent: WHITE, captions: { ...out.style.captions, highlight: WHITE } } };
  return out;
}
