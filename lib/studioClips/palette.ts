// The colours a request names (founder ad rerun, 2026-12-14: "Clean black and white look" came out with a yellow
// accent on the cards, the counter, the highlighted words and the ending). Pure, unit-tested.
import { resolveTheme, setThemeOverride } from "./themes/apply";
import type { Edl } from "./types";

const BW = String.raw`(?:black[- ]and[- ]white|black ?& ?white|b ?& ?w|b\/w|monochrome|monochromatic|gr[ae]yscale)`;
const LOOK = String.raw`(?:look|style|feel|aesthetic|vibe|theme|design|edit|editing|palette|colou?rs?|colou?r scheme|grade|grading|filter|captions?|subtitles|text|titles?|graphics?|motion graphics|animations?|cards?|font)`;

/**
 * Whether the person asked for a black and white (monochrome, greyscale) look: the words name the look ("a black and
 * white look", "black and white captions", "monochrome style", "in black and white", "make it black and white"), not
 * something filmed ("our black and white cookies", "black & white floor tiles"), which never changes a colour.
 */
export function asksMonochrome(prompt: string | null | undefined): boolean {
  // A refusal ("don't make it black and white", "no black and white look") or a colour kept ("keep my yellow accent",
  // "keep the colours") is never read as the look asked for (sentinel, 2026-12-14).
  const p = (prompt ?? "").replace(new RegExp(String.raw`\b(?:no|not|never|without|don'?t|do not|avoid)\b[^.,;!?]{0,30}?${BW}[^.,;!?]*`, "gi"), " ");
  if (/\bkeep(?:ing)? (?:my|our|the|its|their)? ?(?:\w+ )?(?:colou?rs?|accent)\b/i.test(p)) return false;
  if (new RegExp(String.raw`\b${BW}(?:,? (?:and |with )?(?:a |an )?(?:clean |minimal |modern |bold |simple |sleek |high[- ]contrast )*)${LOOK}\b`, "i").test(p)) return true;
  if (new RegExp(String.raw`\b(?:in|make (?:it|this|the video|everything)|keep (?:it|everything)|go|all|fully|only|just)( all)? ${BW}\b`, "i").test(p)) return true;
  return false;
}

/** A colour with no hue to speak of (white, black or a grey). Anything that isn't a hex colour counts as coloured. */
export function neutral(hex: string | null | undefined): boolean {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec((hex ?? "").trim());
  if (!m) return false;
  const h = m[1].length === 3 ? m[1].split("").map((c) => c + c).join("") : m[1];
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return Math.max(r, g, b) - Math.min(r, g, b) <= 24;
}

/** The parts of a cut's look drawn in a colour: the accent (graphics, counters, the ending's ask, a line's rule),
 *  the caption highlight, the caption box and the text colour. Empty when everything is white, black or grey. */
export type ColourPart = "accent" | "highlight" | "box" | "text";
export function colourParts(edl: Edl): ColourPart[] {
  const theme = resolveTheme(edl);
  const out: ColourPart[] = [];
  if ([theme?.color.accent, edl.style?.accent].some((c) => c != null && !neutral(c))) out.push("accent");
  if ([theme?.typography.highlight, edl.style?.captions.highlight].some((c) => c != null && !neutral(c))) out.push("highlight");
  if (theme && !neutral(theme.color.captionBg)) out.push("box");
  if (theme && !neutral(theme.color.text)) out.push("text");
  return out;
}

const WHITE = "#ffffff", BLACK = "#000000";

/** The cut without its colours: each coloured part white (a caption box black), the theme kept by override. Only the
 *  coloured parts change. */
export function monochrome(edl: Edl): Edl {
  const parts = new Set(colourParts(edl));
  if (!parts.size) return edl;
  let out = edl;
  if (resolveTheme(out)) {
    const color = { ...(parts.has("accent") ? { accent: WHITE } : {}), ...(parts.has("box") ? { captionBg: BLACK } : {}), ...(parts.has("text") ? { text: WHITE } : {}) };
    out = setThemeOverride(out, { ...(Object.keys(color).length ? { color } : {}), ...(parts.has("highlight") ? { typography: { highlight: WHITE } } : {}) });
  }
  if (out.style) out = { ...out, style: { ...out.style, ...(parts.has("accent") ? { accent: WHITE } : {}), captions: { ...out.style.captions, ...(parts.has("highlight") ? { highlight: WHITE } : {}) } } };
  return out;
}

/** What the change does to this video, in words: only what it has (graphics, highlighted words, an ending, a caption
 *  box), never what it doesn't. */
export function monochromeNote(edl: Edl, parts: ColourPart[]): string {
  const has = new Set(parts);
  const said: string[] = [];
  if (has.has("accent")) {
    if ((edl.scenes ?? []).length) said.push("the graphics");
    if (edl.endCard) said.push("the ending");
    if (!said.length) said.push("the accent colour");
  }
  if (has.has("highlight") && edl.captions) said.push("the highlighted words");
  if (has.has("text")) said.push("the text");
  const what = said.length > 1 ? `${said.slice(0, -1).join(", ")} and ${said.at(-1)}` : said[0];
  const box = has.has("box") && edl.captions ? "the caption box is black" : "";
  const parts2 = [what ? `${what} ${said.length > 1 || what.endsWith("s") ? "are" : "is"} white` : "", box].filter(Boolean);
  // Coloured settings with nothing in this video drawn in them (a highlight with the captions off): said plainly.
  return `${parts2.length ? parts2.join(" and ") : "its colour settings are black and white"}, for the black and white look you asked for`;
}
