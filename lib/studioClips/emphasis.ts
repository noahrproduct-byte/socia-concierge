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
// highlighting."). The editing model's marks are only a suggestion: a new cut
// keeps no emphasis unless the person chose key words (lib/studioClips/server.ts
// withBriefKeyWords). Highlighting stays one request away: the
// "Highlight the key words" switch, a caption style whose look is a coloured
// word, the highlight colour, or Tell SOCIA (commitKeyWords). Once the person
// chooses, on or off, the cut records it (Edl.keyWords) and every later change
// and "Make it again" (carryKeyWords) keeps it. A stored cut keeps the emphasis
// it was saved with and draws as before.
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

type Words = Record<string, TranscriptWord[] | null | undefined>;
type Marker = NonNullable<Edl["keyWords"]>;

const sameList = (a: string[] | undefined, b: string[] | undefined) => (a ?? []).length === (b ?? []).length && (a ?? []).every((w, i) => w === b![i]);
/** The cut with this key-word choice and these key words; the same object when nothing changes. */
function withKeyWords(edl: Edl, marker: Marker | undefined, list: string[] | undefined): Edl {
  if (edl.keyWords === marker && sameList(edl.emphasis, list)) return edl;
  const { emphasis: _e, keyWords: _k, ...rest } = edl; void _e; void _k;
  return { ...rest, ...(list?.length ? { emphasis: list } : {}), ...(marker ? { keyWords: marker } : {}) } as Edl;
}

/**
 * What a change asks of the key words, read from the cut before and after it. `choice`: an explicit ask, on the same
 * theme: a caption style whose look is a coloured word, or a new highlight colour. `theme`: a new theme whose captions
 * are a coloured word (a theme brings its own colour, which is not an ask).
 */
function asksForKeyWords(before: Edl, after: Edl): { choice: boolean; theme: boolean } {
  const a = effectiveStyle(before).captions, b = effectiveStyle(after).captions;
  const sameTheme = before.theme?.id === after.theme?.id;
  const style = b.preset !== a.preset && marksKeyWords(b.preset);
  return { choice: (style && sameTheme) || (b.highlight !== a.highlight && sameTheme), theme: style && !sameTheme };
}

/**
 * The key words of a cut after one change in the editor (ClipBuilder commit) or in Tell SOCIA (applyOps): the one
 * place the choice is decided. The cut's `keyWords` is the record; nothing re-derives it from the words. `before` is
 * the cut before the change, `after` the cut the change made. In order:
 *  - the change set `keyWords` itself (the "Highlight the key words" switch, Tell SOCIA): "off" clears the key words,
 *    "on" keeps the ones there or picks them (pickEmphasis);
 *  - a stored cut with no choice comes back as it was (the same object): it is never given key words by a change;
 *  - an explicit ask (a highlight caption style, a new highlight colour) turns them on, even after "off"; on a new cut
 *    with no choice yet, a theme whose captions are a coloured word does too (as before);
 *  - otherwise the choice holds: "off" stays without key words, "on" keeps them (or picks them when none are left).
 * `decided`: the change comes whole from a step that already decided this (Tell SOCIA's answer, Make it again, a
 * restored draft); it is taken as it is. Pure.
 */
export function commitKeyWords(before: Edl | null | undefined, after: Edl, words: Words, opts: { decided?: boolean } = {}): Edl {
  if (!before || opts.decided) return after;
  const marker = after.keyWords ?? before.keyWords;
  const turned = after.keyWords !== before.keyWords ? after.keyWords : undefined;
  const fill = (): string[] => (after.emphasis?.length ? after.emphasis : before.emphasis?.length ? before.emphasis : pickEmphasis(after, words));
  if (turned === "off") return withKeyWords(after, "off", undefined);
  if (turned === "on") return withKeyWords(after, "on", fill());
  if (!marker && after.textLook !== "clean") return after;
  const ask = asksForKeyWords(before, after);
  if (ask.choice || (ask.theme && !marker)) {
    const list = fill();
    return list.length || marker ? withKeyWords(after, "on", list) : after;
  }
  if (marker === "off") return withKeyWords(after, "off", undefined);
  if (marker === "on") return withKeyWords(after, "on", fill());
  return after;
}

/**
 * "Make it again": the new version keeps the key-word choice of the cut it replaces, whatever the editing model marked.
 * "off": no key words. "on": the old key words still said in the new cut, topped up by pickEmphasis. No choice (every
 * stored cut, and a new cut nobody has touched): a cut that had key words keeps the ones still said; otherwise the new
 * version comes back as it was made (the same object). Pure.
 */
export function carryKeyWords(previous: Edl, next: Edl, words: Words): Edl {
  const marker = previous.keyWords;
  if (marker === "off") return withKeyWords(next, "off", undefined);
  const said = new Set(captionsForEdl({ ...next, captions: next.captions ?? { source: "transcript" } }, words).map((c) => norm(c.text.trim())));
  const kept = (previous.emphasis ?? []).filter((w) => said.has(norm(w)));
  if (marker === "on") {
    const picked = pickEmphasis(next, words, kept);
    return withKeyWords(next, "on", [...kept, ...picked.filter((w) => !kept.includes(w))].slice(0, Math.max(kept.length, picked.length)));
  }
  if (kept.length) return withKeyWords(next, undefined, kept);
  // A clean cut nobody chose key words for stays without them: the model's new marks are only a suggestion.
  return previous.textLook === "clean" ? withKeyWords(next, undefined, undefined) : next;
}
