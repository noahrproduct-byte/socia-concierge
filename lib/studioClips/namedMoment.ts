import type { SaidWord } from "./visualsModel";

// "Add an animation when I say fresh dough": the moment the person named by its words, found in what is said in the cut,
// so the graphic lands there and not where SOCIA would have put it. Pure.

// Marks are letters too: Hindi and Thai are written with them, and an accent may come as one.
const plain = (s: string) => s.normalize("NFC").toLowerCase().replace(/[’‘]/g, "'").replace(/[^\p{L}\p{M}\p{N}'\s]/gu, " ").split(/\s+/).map((w) => w.replace(/^'+|'+$/g, "")).filter(Boolean);
const SMALL = new Set(["the", "and", "you", "our", "your", "this", "that", "its", "for", "with", "how", "what", "about", "then", "they"]);
const SAYS = /\b(?:when(?:ever)?|where|as|after|once|while)\s+(?:i|we|he|she|they|it|you|someone|the\s+\w+)(?:'(?:m|re|s))?\s+(?:(?:am|is|are|was|were)\s+)?(?:say|says|said|saying|mention|mentions|mentioned|mentioning|talk\s+about|talks\s+about|talked\s+about|talking\s+about)\s+(.+)/iu;

// "on the word oven", "at the part about the oven"; "when the oven is mentioned".
const ON = /\b(?:on|at|over|during|with|for)\s+(?:the\s+)?(?:words?|lines?|phrase|part|bit|moment|section|point|place)\s+(?:(?:about|where|when|of|with)\s+)?(.+)/iu;
const SAID = /\b(?:when|where|as|while)\s+(.{2,60}?)\s+(?:is|are|gets?)\s+(?:being\s+)?(?:mentioned|said|named|brought\s+up|talked\s+about)\b/iu;

/** The second of the video the person named ("at 5 seconds", "at 0:05", "3 seconds in"), or null. Pure. */
export function namedSecond(typed: string): number | null {
  const clock = typed.match(/\b(?:at|from|around|by)\s+(?:the\s+)?(\d{1,2}):([0-5]\d)\b/i);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]);
  const s = typed.match(/\b(?:at|from|around)\s+(?:the\s+)?(?:about\s+)?(\d{1,3}(?:\.\d+)?)(?:st|nd|rd|th)?[\s-]*(?:s|secs?|seconds?)\b/i) ?? typed.match(/\b(?:at|from|around)\s+(?:the\s+)?second\s+(\d{1,3}(?:\.\d+)?)\b/i) ?? typed.match(/\b(\d{1,3}(?:\.\d+)?)\s*(?:s|secs?|seconds?)\s+in\b(?!\s+(?:length|total))/i);
  return s ? Number(s[1]) : null;
}

/** The first word of the moment named, or null when none was named or its words aren't said in the cut. */
export function namedMoment(typed: string, said: SaidWord[]): SaidWord | null {
  const line = typed.replace(/[’‘]/g, "'"), tail = line.match(SAYS)?.[1] ?? line.match(SAID)?.[1] ?? line.match(ON)?.[1];
  if (!tail) return null;
  const quoted = tail.match(/^["“„«]\s*([^"“”»]+?)\s*["“”»]/)?.[1] ?? tail.match(/^'(.+?)'(?=\W|$)/u)?.[1];
  const all = plain(quoted ?? tail.split(/[,.;:!?\n]/)[0]).slice(0, 8);
  // One word said may be several here ("ten-minute").
  const have = said.flatMap((w) => plain(w.text).map((t) => ({ t, w })));
  // Without quotes the sentence may run on past the words said ("when I say pizza make it spin"): the longest start that is said.
  // "the oven" is found as "oven" where only that is said.
  const bare = quoted ? all : all.slice(all.findIndex((w) => !SMALL.has(w) && w !== "a" && w !== "an"));
  for (const want of bare.length < all.length ? [all, bare] : [all]) for (let n = want.length; n >= (quoted ? want.length : 1); n--) {
    const part = want.slice(0, n);
    // One small word alone ("the") marks no moment.
    if (n === 1 && !quoted && (part[0].length < 3 || SMALL.has(part[0]))) continue;
    const i = have.findIndex((_, k) => part.every((w, j) => have[k + j]?.t === w));
    if (i >= 0) return have[i].w;
  }
  return null;
}
