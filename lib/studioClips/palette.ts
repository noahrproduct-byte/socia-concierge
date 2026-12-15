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
const LETTERING = String.raw`(?:captions?|subtitles?|text|titles?|headlines?|headings?|typography|typefaces?|callouts?|quotes?|graphics?|animations?|cards?|fonts?|letters|lettering|words|type|logo|icons?|overlays?|lower thirds?|stickers?|counter|backgrounds?)`;
/** Looks that are about the picture. A palette, a colour scheme, a theme or a design can be the graphics' alone. */
const PICTURE_LOOK = String.raw`(?:look|style|feel|aesthetic|vibe|mood|tone|treatment|grade|grading|colou?r grad(?:e|ing)|filter|effect|editing|version|${FOOTAGE})`;
const TONE = "(?:clean|minimal(?:ist)?|modern|bold|simple|sleek|high[- ]contrast|cinematic|vintage|retro|moody|dramatic|gritty|grainy|soft|elegant|classic|noir|film|timeless|old)";
const ADJ = String.raw`(?:,? ?(?:and |with )?(?:a |an )?${TONE} )*`;
/** "black and white" as the end of what is asked, not the start of a thing ("in black and white packaging"). */
const ENDS = String.raw`(?=\s*$|\s+(?:please|with|and|for|throughout|like|so|but|too|only|from|to|all|about|of|showing|that)\b)`;
/** A look or the video named, not a thing called after it ("black and white film festival"). */
const LOOK_ENDS = String.raw`(?=\s*(?:$|[,(])|\s+(?:please|with|and|for|throughout|like|so|but|too|from|to|all|about|of|showing|that|where|which|only|just|on|in|across|over|at|is|as|effect|filter)\b)`;
const VERBS = "make|change|turn|keep|give|use|render|go|put|add|show|convert|set|end|start|finish|open|close";
const re = (source: string) => new RegExp(source, "i");
/** Where something sits or applies ("text on my video"): not what is asked to change. */
const onFootage = (t: string) => t.replace(new RegExp(String.raw`\b(?:in|on|over|across|throughout|of|for|to) (?:the |my |our |this )?(?:whole |entire )?${FOOTAGE}\b`, "gi"), " ");
const lettering = (t: string) => re(String.raw`\b${LETTERING}\b`).test(t);
const footage = (t: string) => re(String.raw`\b${FOOTAGE}\b`).test(t);

/**
 * Whether the person asked for the FOOTAGE in black and white ("a clean black and white look", "make the video black
 * and white"), read clause by clause from their words. Narrower than asksMonochrome, and not the same question: words
 * that name only the text or the graphics, that want any colour in the picture, that ask for one part of the video, or
 * that describe something already black and white leave the footage as it was filmed. Grey footage nobody asked for is
 * the worse mistake, so words it can't place leave it alone too.
 */
export function asksGreyFootage(prompt: string | null | undefined): boolean {
  const p = (prompt ?? "").replace(new RegExp(String.raw`\b(?:no|not|never|without|don'?t|do not|isn'?t|aren'?t|used to|avoid|nothing)\b[^.,;!?]{0,30}?${BW}[^.,;!?]*`, "gi"), " ");
  if (!re(BW).test(p) || wantsColour(p)) return false;
  // "black and white, minimal look" is one thing asked for; other commas end a clause.
  const joined = p.replace(new RegExp(String.raw`(${BW}),(?=${ADJ.replace(",? ?", " ?")}${PICTURE_LOOK}\b)`, "gi"), "$1");
  const clauses = joined.split(new RegExp(String.raw`[.,;:!?\n]+|\s[-–—]\s|\bbut\b|\b(?:and|then)\s+(?=(?:${VERBS})\b)`, "i")).map((c) => c.trim()).filter(Boolean);
  return clauses.some((c, i) => greyClause(c, onFootage(clauses[i - 1] ?? "")));
}

/** Any colour wanted in the picture: the footage in colour, warm or natural, one thing in colour, a pop of red. */
function wantsColour(p: string): boolean {
  const rest = p
    .replace(/\b(?:no|not in|without|remove|removing|take out|taking out|drop|from)(?: (?:the|any|all))* colou?rs?\b/gi, " ")
    .replace(/\bcolou?r (?:scheme|palette|grad(?:e|ing))\b/gi, " ")
    .replace(/\bbrand colou?rs?\b/gi, " ")
    // Coloured words or graphics say nothing of the footage.
    .replace(new RegExp(String.raw`\bcolou?r(?:ful|ed)? (?:\w+ )?${LETTERING}\b|\b${LETTERING} (?:\w+ )?in (?:full )?colou?r\b|\baccent colou?r\b`, "gi"), " ");
  return /\bcolou?r(?:s|ed|ful)?\b/i.test(rest)
    || /\b(?:pop|splash|touch|hint|dash|flash) of (?:red|orange|yellow|green|blue|purple|pink|gold|teal|brown)\b/i.test(rest)
    || /\b(?:stays?|remains?|keep|leave)\b[^.,;!?\n]*\b(?:red|orange|yellow|green|blue|purple|pink|gold|teal|brown)\b/i.test(rest) && !re(String.raw`\b(?:stays?|remains?|keep|leave)\b[^.,;!?\n]*\b(?:accent|${LETTERING})\b`).test(rest)
    || /\bskin ?tones?\b/i.test(rest)
    || re(String.raw`\b(?:natural|original|warm|vibrant|vivid|golden)(?: \w+)? (?:${FOOTAGE}|light(?:ing)?|tones?|look)\b`).test(rest)
    || re(String.raw`\b${FOOTAGE}(?: \w+){0,2} (?:natural|normal|original|warm|vibrant|vivid|untouched|unchanged|alone|as (?:it|they) (?:is|are|was|were))\b`).test(rest)
    || re(String.raw`\b(?:don'?t|do not|never) (?:change|touch|edit|grade) (?:the |my |our )?${FOOTAGE}\b`).test(rest)
    || re(String.raw`${BW}[^.;!?\n]*\b(?:except|apart from|other than|besides)\b`).test(rest);
}

/** `before`: the clause ahead of this one, which says what "it" or a bare "black and white" is about. */
function greyClause(given: string, before: string): boolean {
  const clause = given.replace(/\b(?:from )?(?:the )?(?:start|beginning) to (?:the )?(?:finish|end)\b/gi, " ").trim();
  if (!re(BW).test(clause)) return false;
  // Something worn, printed, or that the video is about; something that is already so ("our black and white film").
  if (/\b(?:dressed|wearing|worn|wears|painted|printed|wrapped|outfits?|clothes|shirts?|suits?|photos?|photographs?|cameras?|how to|tips|tutorial|explain\w*|reviews?|compar\w+|versus|vs|before|after)\b/i.test(clause)) return false;
  if (re(String.raw`\babout (?:(?!in\b|with\b)\w+ ){0,3}${BW}`).test(clause)) return false;
  if (re(String.raw`\b(?:brand|branding|brand colou?rs?|outfit|check|dog|cat|shop|packaging)(?: \w+)? (?:is |are |all )*${BW}`).test(clause)) return false;
  if (re(String.raw`(?<!\bin )\b(?:the|our|my|your|their|his|her|its|this|that|these|those) (?:(?!in\b|to\b|into\b|all\b)\w+ )?${BW} ?${ADJ}\w`).test(clause) && !re(String.raw`\b(?:make|turn|convert|want|need|render)\b`).test(clause)) return false;
  if (!footage(clause) && !/\blook\b/i.test(clause) && /\b(?:brand|branding|outfit)\b/i.test(before)) return false;
  // Only a part of the video. How long the whole video is ("a 30 second ad with ...") is not a part of it.
  const own = clause.split(/\band (?=an? )/i).at(-1)!.replace(new RegExp(String.raw`(${BW}.*?) (?:with|from) (?:a |an |the |my )?(?:\w+ )?(?:hook|opener|opening|intro|ending|outro|first second)\b`, "i"), "$1").replace(/^use the \w+ clip as (?:the |a )?(?:hook|opener)\b/i, " ");
  if (/\b(?:intro|opening|opener|hook|first|last|start|beginning|middle|end|ending|outro|flashbacks?|half|part|parts|some|(?:the|my|our) old|one (?:clip|shot|scene|part)|(?:clip|scene|shot) \d+|(?:second|third|fourth|fifth|next|other|middle) (?:clip|shot|scene|part|half))\b/i.test(own)) return false;
  if (/\b(?:for|from|at|after|until|till|between|by) (?:the )?\d|\b\d+ ?(?:s|secs?|seconds?) (?:of|in|into)\b/i.test(own)) return false;

  const said = onFootage(clause).replace(/\s+/g, " ").trim();
  const bw = re(BW).exec(said);
  if (!bw) return false;
  const ahead = said.slice(0, bw.index), then = said.slice(bw.index + bw[0].length);
  const it = "(?:it|this|everything)";
  const all = "(?:all |fully |completely |entirely )?";
  const look = re(String.raw`\b${BW} ?${ADJ}${PICTURE_LOOK}${LOOK_ENDS}`).test(said);
  const named = re(String.raw`\b${FOOTAGE}(?: from colou?r)?(?: (?:should be|must be|to be|is|in|to|into|all|fully|completely|entirely))* ${BW}${ENDS}`).test(said);
  const them = footage(before) && !lettering(before) && re(String.raw`\b(?:make|turn|keep|put) them(?: all)? (?:in |into |to )?${BW}${ENDS}`).test(said);
  const open = them || [
    String.raw`\b(?:in|go|going|all|fully|completely|entirely) ${all}${BW}${ENDS}`,
    String.raw`\b(?:make|turn|convert|change|keep|render|want|need|like|prefer|can|could|should) ${it}(?: (?:to be|to|into|in|look|be))? ?${all}${BW}${ENDS}`,
    String.raw`\b(?:want|need) ${all}${BW}${ENDS}`,
    String.raw`^(?:it )?should (?:look|be) ${ADJ}${BW}${ENDS}`,
    String.raw`^(?:the |my )?(?:look|style|feel|vibe|aesthetic)(?: should be| is| to be)? ${ADJ}${BW}${ENDS}`,
    String.raw`^(?:(?:all|fully|completely|just|only|very|and|${TONE}) )*${BW}${ENDS}`,
  ].some((x) => re(x).test(said));
  if (!look && !named && !open) return false;

  // "a black and white look for the captions", "a black and white look only on the graphics", "black and white style text".
  if (!/^,? ?with\b/i.test(then) && re(String.raw`^ ?${ADJ}(?:${PICTURE_LOOK} )?(?:(?:only|just) )?(?:(?:for|on|in|to|across|over|throughout) )?(?:(?:the|my|our|all|any) )*(?:(?!with\b|and\b|plus\b|about\b)\w+ )?${LETTERING}\b`).test(then)) return false;
  // Lettering ahead of it: theirs, unless the look is its own ask ("bold captions and a black and white look").
  if (lettering(ahead) && !footage(ahead)) {
    const last = [...ahead.matchAll(new RegExp(String.raw`\b${LETTERING}\b`, "gi"))].at(-1)!;
    const apart = /(?:\band\b|&|\+|\bplus\b)/i.test(ahead.slice(last.index! + last[0].length));
    if (!look || !apart || re(String.raw`\b(?:the|my|our|all) (?:\w+ )?${LETTERING}\b`).test(ahead)) return false;
  }
  // "Bold captions, black and white", "Add text and make it black and white": about the lettering just named, or not;
  // and "Make the captions big, with a black and white look" is.
  if (lettering(before) && !footage(before) && !named && (!look || /^(?:with|in|using)\b/i.test(said))) return false;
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
