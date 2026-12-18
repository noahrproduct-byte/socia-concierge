// What somebody types about things that must not be seen, read strictly (STUDIO_CRAFT). The cut model reads the request
// and names them (read.ts `hide`); this is for a save that calls no model, and so that a plain "don't show the dough"
// is never lost. Only a plain ask counts: a verb, then things with nothing after them. "Don't show the dough for too
// long", "skip straight to the dough" and "don't cut out the dough" all name the dough and none of them hides it (third
// review, 2026-12-18: each did, and the footage was gone for good). Anything less plain is left to the model. Pure.

/** Words that never name a thing in the picture. */
const NOT_A_THING = new Set("the a an my our your his her their that this these those some any all part parts bit bits section it there camera phone footage shot shots clip clips video videos i me we he she they um ums uh uhs pause pauses silence silences filler fillers word words music sound audio voice background mistake mistakes take takes everyone everybody people someone anyone person".split(" "));
/** Parts of an edit, never of the picture: "without captions" hides nothing that was filmed. */
const NOT_FILMED = /^(caption|subtitle|text|title|line|graphic|animation|effect|transition|zoom|cut|voiceover|narration|song|beat|hashtag|emoji|logo|filter|fade|talking|intro|outro|stumble|retake|gap|dead|air|anything|everything|nothing|boring|slow|fast|faster|quick|stuff|thing|moment|scene|second|minute|time|noise|order|story|good|best|bad|hook|call|action|ending|beginning|opening|edit|fancy|motion|speed|black|white|color|colour|shaky|blurry|dark|style|template|sticker|border|frame|one|two|three|four|five|six|ten|first|last|shorter|longer)s?$/;
/** A thing with one of these in it has a condition, an amount or a place to it: not a plain ask. */
const NOT_PLAIN = /\b(for|in|on|at|of|to|from|with|without|over|under|before|after|about|until|till|unless|when|while|where|if|as|than|too|so|much|many|more|less|most|long|straight|ahead|coming|out|up|down|off|away|except|only|yet|every|each|other|same|twice|once|early|late|being|is|are|was|were|not|just|right|close|next|between|during|through|behind|first|last|hidden|covered|private|secret|unseen|blurred|blurry)\b/;
/** Said after a plain ask without changing it. */
const TAIL = /\s+(?:please|pls|thanks|again|now|anymore|any more|at all|this time|in (?:the|this|my) (?:video|reel|edit|cut|clip)|in it|clips?|footage|shots?|parts?|bits?|scenes?)$/;
const DET = /^(?:the|a|an|my|our|your|his|her|their|that|this|these|those|any|all|some)\s+(?:the\s+|my\s+|our\s+)?/;

export const plainTyped = (typed: string | null | undefined): string => (typed ?? "").replace(/[\u2018\u2019\u02bc]/g, "'").replace(/\bdont\b/gi, "don't").replace(/\s*\n+\s*/g, ". ");
const single = (w: string) => (w.length > 3 && !w.endsWith("ss") ? w.replace(/s$/, "") : w);

/** The things listed at the start of `rest`, each as its words; nothing from the first one that is not plainly a thing. */
function listed(rest: string): string[][] {
  const out: string[][] = [];
  const said = rest.split(/[.;:!?]|\s(?:but|instead|because|so|then|since)\b|\s-\s/)[0];
  const items = said.split(/\s*,\s*(?:(?:and|or|nor)\s+)?|\s+(?:and|or|nor)\s+/);
  for (const [i, raw] of items.entries()) {
    let item = raw.trim().replace(/\b[a-z]+(?:'s|s')\s+(?=[a-z])/g, "");
    while (TAIL.test(item)) item = item.replace(TAIL, "");
    item = item.replace(/\b(?:front|back|inside|outside|side|top|bottom|rest|state|clips?|shots?|footage|parts?) of (?=the |my |our |your |any )/, "");
    const det = DET.test(`${item} `), bare = item.replace(DET, "").trim(), words = bare.split(/\s+/).filter(Boolean);
    // After the first, a thing has its own "the", or is one word: "the dough, add music" lists one thing.
    if (!words.length || words.length > 3 || /[^a-z\s-]/.test(bare) || NOT_PLAIN.test(bare) || (i > 0 && !det && words.length > 1)) break;
    out.push(words);
  }
  return out;
}
const isThing = (w: string) => w.length >= 3 && !NOT_A_THING.has(w) && !NOT_FILMED.test(w);
const things = (words: string[]) => words.filter(isThing).map(single);

const REFUSED = /(?:\b(?:don't|do not|never|not|without|can't|shouldn't|didn't)(?:\s+(?:want|need|let|like)(?:\s+(?:me|us|them|people|anyone|anybody|viewers|the viewers?))?(?:\s+to)?)?|\bno need to)\s+(?:ever\s+|please\s+)?$/;
const THE = "(?:the|my|our|any|all)\\s+[a-z' ]{2,40}?";
/** The finished video named: "take the dough out of the video", "remove the dog from my reel". */
const OF_VIDEO = "(?:the|this|my|our)\\s+(?:video|reel|edit|cut|clip|footage)s?\\b";
const A_CLIP = "(?:clips?|shots?|footage|scenes?|parts?|bits?)\\b";
/** Only ever said about what the video shows. */
const PLAINLY = [
  /\b(?:(?:don't|do not|never)\s+(?:ever\s+)?(?:show|film|feature)|(?:don't|do not)\s+want\s+(?:to\s+(?:see|show)|(?:people|anyone|viewers|them)\s+to\s+see)|(?:don't|do not|never)\s+let\s+(?:people|anyone|anybody|them|viewers)\s+see|no\s+(?:shots?|footage|clips?|videos?|pictures?)\s+of|without\s+(?:showing|(?:any\s+)?shots?\s+of))\s+/g,
];
const FROM_VIDEO = new RegExp(`\\b(?:leave|keep|take|cut|edit|crop|remove|delete)\\s+(${THE})\\s+(?:out\\s+of|from)\\s+${OF_VIDEO}`, "g");
const CLIP_OUT = new RegExp(`\\b(?:don't use|do not use|never use|cut out|take out|leave out|remove|delete|skip|lose|drop)\\s+(?:(?:the|my|our|any|all)\\s+)?(?:${A_CLIP}\\s+of\\s+(${THE})(?=\\s*(?:$|[,.;:!?]|and\\b|please\\b))|((?:the|my|our)\\s+[a-z' ]{2,30}?)\\s+${A_CLIP}(?=\\s*(?:$|[,.;:!?]|and\\b|please\\b|or\\b|but\\b)))`, "g");
/** Said of the video when somebody changes one, but also of what is done in it: "take out the bread and slice it",
 *  "hide the eggs". Read only in what was typed for a change, and only where it opens a clause. */
const START = "(?:^|[.;:!?,]\\s*|\\b(?:and|but|please|also|now|ok|okay|(?:can|could|would|will)\\s+you|you\\s+(?:can|should))\\s+)";
const CHANGE = new RegExp(`(?<=${START})(?:hide|leave\\s+out|keep\\s+out)\\s+|\\b(?:don't|do not|never)\\s+include\\s+|\\bbut\\s+not\\s+(?=the |my |our |any )|\\bwithout\\s+(?=the |my |our |any )`, "g");
const CHANGE_SPLIT = new RegExp(`(?<=${START})(?:leave|keep)\\s+(${THE})\\s+out\\b(?:\\s+of\\s+(?:it|this)\\b)?(?=\\s*(?:$|[,.;:!?]|please\\b|and\\b|or\\b|but\\b|so\\b|because\\b))`, "g");
/** Keeping it out is refused: "don't cut out the dough". */
const SPARED = /\b(?:hide|hiding|leave\s+out|keep\s+out|cut\s+out|take\s+out|cut|remove|delete|skip|lose|drop)\s+/g;
const SPARED_SPLIT = new RegExp(`\\b(?:leave|keep|take|cut)\\s+(${THE})\\s+out\\b`, "g");
const FOR = /\b(?:show(?:\s+(?:me|us|them|people))?|see|include|use|feature|keep|add|put\s+back|bring\s+back|add\s+back|unhide|uncover|stop\s+hiding)\s+(?:back\s+)?(?:more\s+(?:of\s+)?)?/g;
const BACK = new RegExp(`\\b(?:put|bring|add)\\s+(${THE})\\s+back\\b`, "g");
const ALLOWED = new RegExp(`\\b(${THE})\\s+(?:(?:can|should|could|may)\\s+(?:now\\s+|also\\s+)?(?:be\\s+(?:in|shown|seen|visible|back|there|included)|stay|come\\s+back|go\\s+back|show)\\b|is\\s+(?:fine|ok|okay|allowed)\\b)`, "g");

/** What the words plainly say: things not to show, and things to show (every word of them, to match one hidden before).
 *  `change`: typed to change a video that was made, not the request it was made from. */
function read(typed: string | null | undefined, change: boolean): { hide: string[]; show: string[] } {
  const p = plainTyped(typed).toLowerCase(), hide = new Set<string>(), show = new Set<string>();
  // The thing itself is the last word of its name: "the red truck" hides trucks, never everything red.
  const no = (list: string[][]) => list.forEach((w) => { const t = w.at(-1)!; if (isThing(t)) hide.add(single(t)); });
  const yes = (list: string[][]) => list.forEach((w) => things(w).forEach((t) => show.add(t)));
  const refused = (i: number) => REFUSED.test(p.slice(0, i)), after = (m: RegExpMatchArray) => p.slice(m.index! + m[0].length);
  for (const re of PLAINLY) for (const m of p.matchAll(re)) no(listed(after(m)));
  for (const m of p.matchAll(FROM_VIDEO)) if (!refused(m.index)) no(listed(m[1]));
  for (const m of p.matchAll(CLIP_OUT)) if (!refused(m.index)) no(listed(m[1] ?? m[2]));
  if (change) {
    for (const m of p.matchAll(CHANGE)) if (!refused(m.index)) no(listed(after(m)));
    for (const m of p.matchAll(CHANGE_SPLIT)) if (!refused(m.index)) no(listed(m[1]));
  }
  for (const m of p.matchAll(SPARED)) if (refused(m.index)) yes(listed(after(m)));
  for (const m of p.matchAll(SPARED_SPLIT)) if (refused(m.index)) yes(listed(m[1]));
  for (const m of p.matchAll(FOR)) if (!refused(m.index)) yes(listed(after(m)));
  for (const re of [BACK, ALLOWED]) for (const m of p.matchAll(re)) if (!refused(m.index)) yes(listed(m[1]));
  // "The camera points at my notebook, so don't show that part": the thing is named before the ask.
  if (/\b(?:(?:don't|do not|never) (?:show|use)|hide|cut out|leave out|take out|skip) (?:that|this|it)\b/.test(p))
    for (const m of p.matchAll(/\b(?:camera|phone|lens)\b[a-z ]{0,20}?\b(?:points?|pointing|pointed|aimed|turns?|turned) (?:at|to|towards?|down at)\s+([a-z ]{3,40}?)(?=[,.;!]|\bso\b|\band\b|$)/g)) no(listed(m[1]));
  return { hide: [...hide].slice(0, 6), show: [...show].filter((t) => !hide.has(t)) };
}
/** `change` false: the request a video is made from, where a step in it ("take out the bread") is never an ask to hide. */
export const askedToHide = (typed: string | null | undefined, change = true): string[] => read(typed, change).hide;

const among = (term: string, words: string[]) => term.split(" ").some((w) => words.includes(single(w)));
/** What is hidden on a cut, and what was and they asked to see since: its first request never hides that again. */
export type Seen = { hides: string[]; shows: string[] };
/**
 * What is hidden once they have typed something more: new things join, and one they now ask to see is no longer hidden.
 * `also`: what the model read in the same words, knowing what was hidden; it never hides what they plainly ask to see,
 * and a thing they speak of that it no longer names is seen again ("it's fine if the dough is in it"). It reads the
 * first request again too, so what they asked to see since stays seen unless they speak of it now.
 */
export function hidingAfter(before: Seen, typed: string | null | undefined, also?: string[], change = !also): Seen {
  const { hide, show } = read(typed, change), said = plainTyped(typed).toLowerCase().split(/[^a-z]+/).map(single), words = (t: string) => t.split(" ").map(single);
  const kept = also ? before.hides.filter((t) => !among(t, said) || also.some((a) => among(a, words(t)))) : before.hides;
  const told = (also ?? []).filter((t) => among(t, said) || !before.shows.some((x) => among(t, words(x))));
  const hides = [...new Set([...[...kept, ...told].filter((t) => !among(t, show)), ...hide])].slice(0, 12);
  return { hides, shows: [...new Set([...before.shows, ...before.hides])].filter((t) => !hides.some((h) => among(h, words(t)))).slice(0, 12) };
}
export const hidesAfter = (before: string[], typed: string | null | undefined, also?: string[]): string[] => hidingAfter({ hides: before, shows: [] }, typed, also).hides;
