// The word in each caption line that gets the highlight (Noah's editing
// playbook, 2026-11-10, phase 5: "highlight meaningful words, not random
// words"). Restraint first: at most one word a line, about one for every six
// spoken in the cut, and never a filler like "the", "your" or "but". In order:
//   1. the words the editing model marked as the point of a line, when they
//      were really said in the cut;
//   2. numbers: digits, prices, percentages and number words ("twenty");
//   3. names: a capitalised word in the middle of a sentence ("Nashville").
// The caption renderer colours the first listed word of each line
// (lib/clipper/emphasis.ts emphasisIndex). Pure, unit-tested.
//
// New cuts colour no key word by themselves (Noah, 2026-11-30: "Clean. Modern.
// White. Transparent background. Without automatic yellow keyword
// highlighting."). A cut SOCIA builds keeps no emphasis unless the person's
// own words asked for it (the editing model returns [] otherwise; see
// lib/studioClips/server.ts shaped). Highlighting stays one request away: the
// "Highlight the key words" switch, a caption style or theme whose look is a
// coloured word, the highlight colour, or Tell SOCIA (withAskedKeyWords).
// A stored cut keeps the emphasis it was saved with and draws as before.
import { checkEmphasis, emphasisIndex } from "@/lib/clipper/emphasis";
import { captionsForEdl } from "./timeline";
import { captionStyle, type CaptionMark, type CaptionStyleId } from "./style";
import { effectiveStyle } from "./themes/apply";
import type { Edl, TranscriptWord } from "./types";

/** One highlight for about this many spoken words. */
export const WORDS_PER_HIGHLIGHT = 6;

// "one", "first" and "second" are left out: they are as often "this one", "first of all", "wait a second".
const NUMBER_WORDS = new Set(["two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "fifteen", "twenty", "thirty", "forty", "fifty", "hundred", "thousand", "million", "billion", "half", "double", "triple", "dozen"]);
/** Never highlighted, however they were marked. */
const NEVER = new Set(["the", "a", "an", "and", "but", "or", "so", "this", "that", "these", "those", "it", "its", "your", "you", "my", "our", "we", "i", "they", "is", "are", "was", "be", "to", "of", "in", "on", "for", "with", "really", "very", "just", "like", "um", "uh", "okay", "ok", "yeah", "reel", "reels", "post", "posts", "story", "stories", "video", "videos"]);

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}$%]/gu, "");
const isNumber = (raw: string) => /\d/.test(raw) || NUMBER_WORDS.has(norm(raw));
const SENTENCE_END = /[.!?…]["')\]]?$/;

/**
 * The words to highlight in this cut's captions, normalised the way the
 * renderer matches them. `marked`: the editing model's picks (checked against
 * what was said). [] when the cut has no captions.
 */
export function pickEmphasis(edl: Edl, words: Record<string, TranscriptWord[] | null | undefined>, marked: unknown = []): string[] {
  const said = captionsForEdl({ ...edl, captions: edl.captions ?? { source: "transcript" } }, words);
  if (!said.length) return [];
  const tokens = said.map((c) => c.text.trim());
  const budget = Math.max(1, Math.round(tokens.length / WORDS_PER_HIGHLIGHT));
  const out: string[] = [];
  const add = (w: string) => { const n = norm(w); if (n && !NEVER.has(n) && !out.includes(n) && out.length < budget) out.push(n); };
  for (const w of checkEmphasis(marked, tokens)) add(w);
  for (const t of tokens) if (isNumber(t)) add(t);
  tokens.forEach((t, i) => {
    // A capital in the middle of a sentence is a name (not "I", not the first word after a full stop).
    if (i && /^\p{Lu}/u.test(t) && t.length > 1 && !SENTENCE_END.test(tokens[i - 1]) && norm(t) !== "i") add(t);
  });
  return out;
}

/** The words a person sees listed under the switch, as said (first spelling in the cut). */
export function emphasisLabels(edl: Edl, words: Record<string, TranscriptWord[] | null | undefined>, list: string[]): string[] {
  const said = captionsForEdl({ ...edl, captions: edl.captions ?? { source: "transcript" } }, words).map((c) => c.text.trim().replace(/[.,!?;:…"')\]]+$/, ""));
  return list.map((n) => said.find((t) => norm(t) === n) ?? n);
}

/** Words that never carry a line: the key word of a "script" caption page is the last word that is not one of these. */
const SMALL_WORDS = new Set(["the", "a", "an", "and", "or", "but", "so", "to", "of", "in", "on", "at", "for", "with", "by", "from", "is", "are", "was", "were", "be", "been", "it", "its", "it's", "this", "that", "these", "those", "i", "you", "we", "they", "he", "she", "me", "my", "your", "our", "us", "them", "his", "her", "if", "as", "than", "then", "just", "very", "really", "here", "there", "do", "does", "did", "have", "has", "had", "can", "could", "would", "should", "will", "not", "no", "yes", "up", "out", "how", "what", "huh", "um", "uh", "like"]);
/** The key word of a "script" caption page: the last word that carries the line. */
export function keyWordOf(words: string[]): number {
  const clean = words.map((w) => w.toLowerCase().replace(/[^\p{L}\p{N}'$%]/gu, ""));
  for (let i = clean.length - 1; i >= 0; i--) if (clean[i].length >= 3 && !SMALL_WORDS.has(clean[i])) return i;
  return clean.length ? clean.length - 1 : -1;
}

/**
 * The word of a caption page the renderer draws in the highlight colour the whole time the page is up, or -1 (every
 * word white): a marked word (else a number) when the cut has emphasis; with none, only the "script" style, whose
 * look is a key word, picks one. Read by components/studio/remotion/ClipComposition.tsx CaptionPage. Pure.
 */
export function captionKeyWord(tokens: string[], emphasis: string[] | null | undefined, mark: CaptionMark): number {
  if (emphasis?.length) return emphasisIndex(tokens, emphasis);
  return mark === "script" ? keyWordOf(tokens) : -1;
}

/** A caption style whose look is a word in the highlight colour (everything but Classic, Word pop and Subtitle). */
export function marksKeyWords(preset: CaptionStyleId): boolean {
  const m = captionStyle(preset).mark;
  return m !== "bright" && m !== "none";
}

/**
 * A change that asks for coloured key words, on a cut built with the clean default (textLook "clean") that has
 * none: the key words are picked (pickEmphasis) and the cut comes back with them. A request is a caption style or
 * theme whose look is a coloured word, or a new highlight colour on the same theme (a theme change brings its own
 * colour, which is not a request). Anything else, and every stored cut, comes back as it was (the same object).
 * `before` is the cut before the change. Pure.
 */
export function withAskedKeyWords(before: Edl, after: Edl, words: Record<string, TranscriptWord[] | null | undefined>): Edl {
  if (after.textLook !== "clean" || after.emphasis?.length) return after;
  const a = effectiveStyle(before).captions, b = effectiveStyle(after).captions;
  const style = b.preset !== a.preset && marksKeyWords(b.preset);
  const colour = b.highlight !== a.highlight && before.theme?.id === after.theme?.id;
  if (!style && !colour) return after;
  const list = pickEmphasis(after, words);
  return list.length ? { ...after, emphasis: list } : after;
}
