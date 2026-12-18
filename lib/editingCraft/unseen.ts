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
function listed(rest: string, needsDet = false): string[][] {
  const out: string[][] = [];
  const said = rest.split(/[.;:!?]|\s(?:but|instead|because|so|then|since)\b|\s-\s/)[0];
  const items = said.split(/\s*,\s*(?:(?:and|or|nor)\s+)?|\s+(?:and|or|nor)\s+/);
  for (const [i, raw] of items.entries()) {
    let item = raw.trim().replace(/\b[a-z]+(?:'s|s')\s+(?=[a-z])/g, "");
    while (TAIL.test(item)) item = item.replace(TAIL, "");
    item = item.replace(/\b(?:front|back|inside|outside|side|top|bottom|rest|state|clips?|shots?|footage|parts?) of (?=the |my |our |your |any )/, "");
    const det = DET.test(`${item} `), bare = item.replace(DET, "").trim(), words = bare.split(/\s+/).filter(Boolean);
    // After the first, a thing has its own "the", or is one word: "the dough, add music" lists one thing.
    if (!words.length || words.length > 3 || /[^a-z\s-]/.test(bare) || NOT_PLAIN.test(bare) || (i === 0 ? needsDet && !det : !det && words.length > 1)) break;
    out.push(words);
  }
  return out;
}
const isThing = (w: string) => w.length >= 3 && !NOT_A_THING.has(w) && !NOT_FILMED.test(w);
const things = (words: string[]) => words.filter(isThing).map(single);

const REFUSED = /(?:\b(?:don't|do not|never|not|without|can't|shouldn't|didn't)|\bno need to)\s+(?:ever\s+|please\s+)?$/;
const AGAINST = /\b(?:(?:don't|do not|never)\s+(?:ever\s+)?(?:show|use|include|film|feature)|(?:don't|do not)\s+want\s+(?:to\s+(?:see|show)|(?:people|anyone|viewers|them)\s+to\s+see)|no\s+(?:shots?|footage|clips?|videos?|pictures?)\s+of|without\s+(?:showing|(?:any\s+)?shots?\s+of)|but\s+not)\s+/g;
const DROP = /\b(hide|leave\s+out|keep\s+out|cut\s+out|take\s+out|remove|skip|without)\s+/g;
const SPLIT_DROP = /\b(?:leave|keep|take|cut)\s+((?:the|my|our|any|all)\s+[a-z' ]{3,30}?)\s+out\b(?:\s+of\s+(?:it|this|(?:the|this|my)\s+(?:video|reel|edit|cut))\b)?(?=\s*(?:$|[,.;:!?]|please\b|and\b|or\b|but\b|so\b|because\b))/g;
const FOR = /\b(?:show|include|use|feature|keep|add|put\s+back|bring\s+back|add\s+back)\s+(?:back\s+)?(?:more\s+(?:of\s+)?)?/g;

/** What the words plainly say: things not to show, and things to show (every word of them, to match one hidden before). */
function read(typed: string | null | undefined): { hide: string[]; show: string[] } {
  const p = plainTyped(typed).toLowerCase(), hide = new Set<string>(), show = new Set<string>();
  // The thing itself is the last word of its name: "the red truck" hides trucks, never everything
  // red, and "the wind noise" hides nothing.
  const no = (list: string[][]) => list.forEach((w) => { const t = w.at(-1)!; if (isThing(t)) hide.add(single(t)); });
  const yes = (list: string[][]) => list.forEach((w) => things(w).forEach((t) => show.add(t)));
  const refused = (i: number) => REFUSED.test(p.slice(0, i));
  for (const m of p.matchAll(AGAINST)) no(listed(p.slice(m.index + m[0].length)));
  for (const m of p.matchAll(DROP)) (refused(m.index) ? yes : no)(listed(p.slice(m.index + m[0].length), m[1] !== "hide"));
  for (const m of p.matchAll(SPLIT_DROP)) (refused(m.index) ? yes : no)(listed(m[1]));
  for (const m of p.matchAll(FOR)) if (!refused(m.index)) yes(listed(p.slice(m.index + m[0].length)));
  // "The camera points at my notebook, so don't show that part": the thing is named before the ask.
  if (/\b(?:(?:don't|do not|never) (?:show|use)|hide|cut out|leave out|take out|skip) (?:that|this|it)\b/.test(p))
    for (const m of p.matchAll(/\b(?:camera|phone|lens)\b[a-z ]{0,20}?\b(?:points?|pointing|pointed|aimed|turns?|turned) (?:at|to|towards?|down at)\s+([a-z ]{3,40}?)(?=[,.;!]|\bso\b|\band\b|$)/g)) no(listed(m[1]));
  return { hide: [...hide].slice(0, 6), show: [...show].filter((t) => !hide.has(t)) };
}
export const askedToHide = (typed: string | null | undefined): string[] => read(typed).hide;

const among = (term: string, words: string[]) => term.split(" ").some((w) => words.includes(single(w)));
/** What is hidden once they have typed something more: new things join, and one they now ask to see is no longer hidden.
 *  `also`: what the model read in the same words, knowing what was hidden; it never hides what they plainly ask to see,
 *  and a thing they speak of that it no longer names is seen again ("it's fine if the dough is in it"). */
export function hidesAfter(before: string[], typed: string | null | undefined, also?: string[]): string[] {
  const { hide, show } = read(typed), said = plainTyped(typed).toLowerCase().split(/[^a-z]+/).map(single);
  const kept = also ? before.filter((t) => !among(t, said) || also.some((a) => among(a, t.split(" ").map(single)))) : before;
  return [...new Set([...[...kept, ...(also ?? [])].filter((t) => !among(t, show)), ...hide])].slice(0, 12);
}
