import type { SaidWord } from "./visualsModel";

// "Add an animation when I say fresh dough": the moment the person named by its words, found in what is said in the cut,
// so the graphic lands there and not where SOCIA would have put it. Pure.

const plain = (s: string) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/[^\p{L}\p{N}'\s]/gu, " ").split(/\s+/).filter(Boolean);
const SMALL = new Set(["the", "and", "you", "our", "your", "this", "that", "its", "for", "with", "how", "what", "about", "then", "they"]);
const SAYS = /\b(?:when(?:ever)?|where|as|after|once|while)\s+(?:i|we|he|she|they|it|you|someone|the\s+\w+)(?:'(?:m|re|s))?\s+(?:(?:am|is|are|was|were)\s+)?(?:say|says|said|saying|mention|mentions|mentioned|mentioning|talk\s+about|talks\s+about|talked\s+about|talking\s+about)\s+(.+)/iu;

/** The first word of the moment named, or null when none was named or its words aren't said in the cut. */
export function namedMoment(typed: string, said: SaidWord[]): SaidWord | null {
  const tail = typed.replace(/[’‘]/g, "'").match(SAYS)?.[1];
  if (!tail) return null;
  const quoted = tail.match(/^["“]([^"”]+)["”]/)?.[1];
  const want = plain(quoted ?? tail.split(/[,.;:!?\n]/)[0]).slice(0, 8);
  const have = said.map((w) => plain(w.text).join(""));
  // Without quotes the sentence may run on past the words said ("when I say pizza make it spin"): the longest start that is said.
  for (let n = want.length; n >= (quoted ? want.length : 1); n--) {
    const part = want.slice(0, n);
    // One small word alone ("the") marks no moment.
    if (n === 1 && !quoted && (part[0].length < 3 || SMALL.has(part[0]))) return null;
    const i = have.findIndex((_, k) => part.every((w, j) => have[k + j] === w));
    if (i >= 0) return said[i];
  }
  return null;
}
