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

// ------------------------------------------------------------------ the footage ----

const FOOTAGE = String.raw`(?:video|reel|footage|film|movie|clips?|shots?|picture|scenes?|ad|edit|b-?roll|everything|whole thing)`;
const LETTERING = String.raw`(?:captions?|subtitles?|text|titles?|graphics?|animations?|cards?|fonts?|letters|lettering|words|type|logo|icons?|overlays?|lower thirds?|stickers?|counter|backgrounds?)`;
/** Looks that are about the picture. A palette, a colour scheme, a theme or a design can be the graphics' alone. */
const PICTURE_LOOK = String.raw`(?:look|style|feel|aesthetic|vibe|mood|tone|treatment|grade|grading|colou?r grad(?:e|ing)|filter|effect|editing|version|${FOOTAGE})`;
const ADJ = String.raw`(?:,? ?(?:and |with )?(?:a |an )?(?:clean|minimal|modern|bold|simple|sleek|high[- ]contrast|cinematic|vintage|retro|moody|classic|noir|film|timeless) )*`;
/** "black and white" as the end of what is asked, not the start of a thing ("in black and white packaging"). */
const ENDS = String.raw`(?=\s*$|\s+(?:please|with|and|for|throughout|like|so|but|too|the|from|to|all)\b)`;
const re = (source: string) => new RegExp(source, "i");

/**
 * Whether the person asked for the FOOTAGE in black and white ("a clean black and white look", "make the video black
 * and white"), read clause by clause from their words. Narrower than asksMonochrome, and not the same question: words
 * that only name the text or the graphics ("black and white captions"), that keep any of the picture in colour, or
 * that ask for it in one part of the video ("the intro in black and white") leave the footage as it was filmed. When
 * the words could mean either, the footage is left alone.
 */
export function asksGreyFootage(prompt: string | null | undefined): boolean {
  const p = (prompt ?? "").replace(new RegExp(String.raw`\b(?:no|not|never|without|don'?t|do not|avoid)\b[^.,;!?]{0,30}?${BW}[^.,;!?]*`, "gi"), " ");
  if (!re(BW).test(p)) return false;
  // Any of the picture kept in colour: "the footage in full colour", "keep my colours", "only the product in color".
  if (/(?<!\b(?:not|never|isn'?t) )\bin (?:(?:full|its|their|natural|original|normal|real|true|the original) )*colou?rs?\b(?! (?:scheme|palette))/i.test(p)) return false;
  if (/\b(?:keep|leave|keeping|leaving)\b(?: \w+)? (?:natural |original |real |full )?colou?rs?\b/i.test(p)) return false;
  if (re(String.raw`\b(?:full|natural|original|true|real)[- ]colou?r(?:ed|s)?\b|\bcolou?r(?:ed|ful)? (?:video|footage|clips?|shots?|film)\b`).test(p)) return false;
  if (re(String.raw`\b${FOOTAGE}(?: \w+)? colou?red\b|\b(?:keep|leave|don'?t (?:change|touch|edit|grade)|do not (?:change|touch|edit|grade)) (?:the |my |our )?${FOOTAGE}(?: \w+)?(?: (?:as (?:it|they) (?:is|are|was|were)|alone|natural|normal|untouched|unchanged)\b|\s*(?:$|[.,;!?]))`).test(p)) return false;
  // "black and white, minimal look" is one thing asked for; other commas end a clause.
  const joined = p.replace(re(String.raw`(${BW}),(?=${ADJ.replace(",? ?", " ?")}${PICTURE_LOOK}\b)`), "$1");
  const clauses = joined.split(/[.,;:!?\n]+|\s[-–—]\s|\bbut\b|\b(?:and|then)\s+(?=(?:make|turn|keep|give|use|render|go|put|add|show|convert|set)\b)/i);
  return clauses.some((c) => greyClause(c.trim()));
}

function greyClause(clause: string): boolean {
  const at = re(BW).exec(clause);
  if (!at) return false;
  // Something filmed or worn, or only a part of the video.
  if (/\b(?:dressed|wearing|worn|wears|painted|printed|wrapped|outfits?|clothes|shirts?|suits?|photos?|photographs?)\b/i.test(clause)) return false;
  if (/\b(?:intro|opening|opener|hook|first|last|start|beginning|middle|end|ending|outro|flashbacks?|half|part|parts|some|one|(?:clip|scene|shot) \d+|\d+ ?(?:s|secs?|seconds?))\b/i.test(clause)) return false;
  const asked = [
    String.raw`\b${BW} ?${ADJ}${PICTURE_LOOK}\b`,
    String.raw`\b(?:in|make (?:it|this|everything)|turn (?:it|this|everything)(?: to| into)?|convert (?:it|this|everything)?(?: to| into)?|go|going|all|fully|completely|entirely) (?:all |fully |completely |entirely )?${BW}${ENDS}`,
    String.raw`\b${FOOTAGE}(?: from colou?r)?(?: (?:is|are|be|should be|to be|in|to|into|all|fully|completely|entirely))* ${BW}${ENDS}`,
    String.raw`^(?:all |fully |completely |clean |just |only )?${BW}(?: (?:please|throughout))?$`,
  ].some((s) => re(s).test(clause));
  if (!asked) return false;
  // "the text on my video" is about the text: where it sits is not what is asked to change.
  const said = clause.replace(re(String.raw`\b(?:in|on|over|across|throughout|of|for|to) (?:the |my |our |this )?(?:whole |entire )?${FOOTAGE}\b`), " ");
  const bw = re(BW).exec(said);
  if (!bw) return true;
  const before = said.slice(0, bw.index), after = said.slice(bw.index + bw[0].length);
  // "a black and white look for the captions", "a black and white style text".
  if (re(String.raw`^ ?${ADJ}(?:${PICTURE_LOOK} )?(?:(?:for|on|in|to) )?(?:the |my |our |all )*(?:the )?${LETTERING}\b`).test(after)) return false;
  // "captions in black and white"; not "motion graphics and a black and white look", where the look is its own ask.
  const named = [...before.matchAll(new RegExp(String.raw`\b${LETTERING}\b`, "gi"))].at(-1);
  if (named && !re(String.raw`\b${FOOTAGE}\b`).test(before) && !/(?:\band\b|&|\+|\bplus\b)/i.test(before.slice(named.index! + named[0].length))) return false;
  return true;
}

/** A model note saying the footage can't be made black and white, beside a cut whose footage is. */
const NO_GREY = /\b(?:no|not|can'?t|cannot|without|isn'?t|doesn'?t)\b[^.]*\b(?:desaturat\w*|black[- ]and[- ]white|gr[ae]yscale)\b/i;

/** The note for footage turned grey: what was done and where the person changes it. */
export const GREY_NOTE = "the footage is black and white, as you asked. To bring its colour back, raise the Colour slider in the editor's effects";

/**
 * The footage in black and white, on the theme's own grade (so the preview and the export both draw it, and the
 * editor's Colour slider undoes it): no colour, and no warmth or colour split, which would tint the grey. Nothing else
 * of the look changes. Null when it already is, or the cut has no theme to carry a grade.
 */
export function greyFootage(edl: Edl): Edl | null {
  const g = resolveTheme(edl)?.color.grade;
  if (!g || (g.saturation === 0 && g.warmth === 0 && g.chroma === 0)) return null;
  // Only the theme is taken: setThemeOverride also draws the caption style again from the theme.
  const { theme } = setThemeOverride(edl, { color: { grade: { saturation: 0, warmth: 0, chroma: 0 } } });
  const notes = edl.notes?.map((n) => (NO_GREY.test(n) ? n.split(/(?<=\.)\s+/).filter((s) => !NO_GREY.test(s)).join(" ") : n)).filter(Boolean);
  return { ...edl, theme, ...(notes ? { notes } : {}) };
}
