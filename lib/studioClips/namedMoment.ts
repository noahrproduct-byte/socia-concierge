import type { SaidWord } from "./visualsModel";

// "Add an animation when I say fresh dough": the moment the person named by its words, found in what is said in the cut,
// so the graphic lands there and not where SOCIA would have put it. Pure.

// Marks are letters too: Hindi and Thai are written with them, and an accent may come as one.
const plain = (s: string) => s.normalize("NFC").toLowerCase().replace(/[’‘]/g, "'").replace(/[^\p{L}\p{M}\p{N}'\s]/gu, " ").split(/\s+/).map((w) => w.replace(/^'+|'+$/g, "")).filter(Boolean);
const SMALL = new Set(["the", "and", "you", "our", "your", "this", "that", "its", "for", "with", "how", "what", "about", "then", "they"]);
const SAYS = /\b(?:when(?:ever)?|where|as|after|once|while)\s+(?:i|we|he|she|they|it|you|someone|the\s+\w+)(?:'(?:m|re|s))?\s+(?:(?:am|is|are|was|were)\s+)?(?:say|says|said|saying|mention|mentions|mentioned|mentioning|talk\s+about|talks\s+about|talked\s+about|talking\s+about)\s+(.+)/iu;

// "on the word oven", "at the part about the oven"; "when the oven is mentioned".
const ON = /\b(?:on|at|over|during|for)\s+(?:the\s+)?(?:words?|lines?|phrase|part|bit|moment|section|point|place)\s+(?:(?:about|where|when|of|with|(?:that|which)\s+says?)\s+)?(.+)/iu;
const SAID = /\b(?:when|where|as|while)\s+(.{2,60}?)\s+(?:is|are|gets?)\s+(?:being\s+)?(?:mentioned|said|named|brought\s+up|talked\s+about)\b/iu;

// What the graphic should say is not where it goes: "saying we open at 9:00", "with the words fresh dough", "that says hot".
const WORDS_ON_IT = /(?:(?<!\b(?:part|bit|moment|section|point|place|line)\s+)\b(?:that|which)\s+(?:says?|reads?)|(?<!(?:'m|'re|\bam|\bis|\bare|\bwas|\bwere|\bwhile|\bwhen|\bas)\s+)\bsaying|\bwith\s+(?:(?:the|a|my|our)\s+)?(?:words?|text|title|line|phrase|message)|\b(?:titled|called|reading))\s*:?\s+(?:["“„«][^"“”»]*["”»]|[^,;!?\n]*?(?=\s+(?:when|where|while|as)\s|\s+(?:on|at|over|during)\s+(?:the\s+)?(?:words?|part|bit|moment)\s|\s+(?:at|around)\s+0?0:[0-5]\d\b|\s+(?:at|around)\s+(?:the\s+)?\d+(?:\.\d+)?[\s-]*s(?:ecs?|econds?)?\b|[,;!?\n]|$))/giu;
const placeOnly = (typed: string) => typed.replace(/[’‘]/g, "'").replace(WORDS_ON_IT, " ");

/** The second of the video the person named ("at 5 seconds", "at 0:05", "3 seconds in"), or null. Pure. */
export function namedSecond(whole: string, cutSec = Infinity): number | null {
  const typed = placeOnly(whole);
  // "A countdown from 10 seconds" counts from there; it isn't put there.
  const at = /\b(?:count(?:s|er|ing|down)?|timer)\b/i.test(typed) ? "at|around" : "at|from|around";
  const clock = typed.match(new RegExp(`\\b(?:${at})\\s+(?:the\\s+)?(\\d{1,2}):([0-5]\\d)\\b`, "i"));
  const time = clock ? Number(clock[1]) * 60 + Number(clock[2]) : null;
  // "11:00" in a video of seconds is an hour of the day.
  if (clock && time != null) return time > cutSec && Number(clock[1]) > 0 ? null : time;
  const s = typed.match(new RegExp(`\\b(?:${at})\\s+(?:the\\s+)?(?:about\\s+)?(\\d{1,3}(?:\\.\\d+)?)(?:st|nd|rd|th)?[\\s-]*(?:s|secs?|seconds?)\\b`, "i")) ?? typed.match(/\b(?:at|from|around)\s+(?:the\s+)?second\s+(\d{1,3}(?:\.\d+)?)\b/i) ?? typed.match(/\b(\d{1,3}(?:\.\d+)?)\s*(?:s|secs?|seconds?)\s+in\b(?!\s+(?:length|total))/i);
  // Longer than the video, after words for the graphic ("saying baked at 90 seconds"): more of its words.
  return s && !(Number(s[1]) > cutSec && typed !== whole.replace(/[’‘]/g, "'")) ? Number(s[1]) : null;
}

/** The first word of the moment named, or null when none was named or its words aren't said in the cut. */
export function namedMoment(typed: string, said: SaidWord[]): SaidWord | null {
  const line = placeOnly(typed), tail = line.match(SAYS)?.[1] ?? line.match(SAID)?.[1] ?? line.match(ON)?.[1];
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
