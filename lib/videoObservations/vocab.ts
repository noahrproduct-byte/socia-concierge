// The words a look at a video's frames can say about the text on screen
// (./typography.ts). Pure lists and nothing else: no schema, no import, so
// the shared style schema (lib/editingKnowledge/style.ts) can hold what was
// seen in these same words without reading how a look is asked for or kept.
// "cannot_tell" is not one of them: it is an answer, not a thing that was seen.

export const TEXT_ROLES = ["caption", "headline", "supporting", "label", "call_to_action", "end_card"] as const;
export type TextRole = (typeof TEXT_ROLES)[number];
export const FONT_CATEGORIES = ["sans", "serif", "slab", "script", "mono", "display", "condensed", "rounded"] as const;
export const FONT_WIDTHS = ["condensed", "normal", "wide"] as const;
export const WEIGHTS = ["thin", "light", "regular", "medium", "bold", "heavy"] as const;
/** Against the frame: small is fine print, very_large fills much of the width. */
export const SIZES = ["small", "medium", "large", "very_large"] as const;
export const LETTER_CASES = ["upper", "lower", "mixed"] as const;
export const ALIGNS = ["left", "center", "right"] as const;
export const POSITIONS = ["top", "upper_middle", "middle", "lower_middle", "bottom"] as const;
export const LINE_SPACINGS = ["tight", "normal", "loose"] as const;
export const SHADOWS = ["none", "soft", "hard"] as const;
export const OUTLINES = ["none", "thin", "thick"] as const;
export const TEXT_BACKGROUNDS = ["none", "box", "pill", "band", "per_line"] as const;
/** How some words are made to stand out from the rest of the same line. */
export const HIGHLIGHTS = ["none", "color", "background", "weight", "size"] as const;
/** For captions: how many words are on screen together. */
export const GROUPINGS = ["one_word", "two_or_three_words", "one_line", "two_lines", "more"] as const;
