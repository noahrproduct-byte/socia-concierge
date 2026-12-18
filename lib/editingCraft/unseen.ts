// What must not be seen in a video, and what they have asked to see again (STUDIO_CRAFT). Whether a sentence asks for that
// is for a model to say: the one that makes the cut (read.ts `hide` and `show`), or, when the make screen makes a video
// again, the one that already reads the person's words there (instructModel.ts). Word rules got it wrong in five reviews
// running ("take out the bread and slice it" hid the bread). What is left of them here is one plain way of asking,
// "don't show the dough", so it is never lost when no model answered. Pure.

/** Words that never name a thing in the picture. */
const NOT_A_THING = new Set("the a an my our your his her their that this these those some us no so to any all part parts bit bits section it there camera phone footage shot shots clip clips video videos i me we he she they um ums uh uhs pause pauses silence silences filler fillers word words music sound audio voice background mistake mistakes take takes everyone everybody people someone anyone person".split(" "));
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
function listed(rest: string, most: number): string[][] {
  const out: string[][] = [];
  const said = rest.split(/[.;:!?]|\s(?:but|instead|because|so|then|since)\b|\s-\s/)[0];
  const items = said.split(/\s*,\s*(?:(?:and|or|nor)\s+)?|\s+(?:and|or|nor)\s+/);
  for (const [i, raw] of items.entries()) {
    let item = raw.trim().replace(/\b[a-z]+(?:'s|s')\s+(?=[a-z])/g, "");
    while (TAIL.test(item)) item = item.replace(TAIL, "");
    item = item.replace(/\b(?:front|back|inside|outside|side|top|bottom|rest|state|clips?|shots?|footage|parts?) of (?=the |my |our |your |any )/, "");
    const det = DET.test(`${item} `), bare = item.replace(DET, "").trim(), words = bare.split(/\s+/).filter(Boolean);
    // After the first, a thing has its own "the", or is one word before a last "or": "the dough, add music" lists one thing.
    if (!words.length || words.length > most || /[^a-z\s-]/.test(bare) || NOT_PLAIN.test(bare) || (i > 0 && !det && (words.length > 1 || !/\b(?:and|or|nor)\b/.test(said)))) break;
    out.push(words);
  }
  return out;
}
const isThing = (w: string) => w.length >= 2 && !NOT_A_THING.has(w) && !NOT_FILMED.test(w);

/** Plainly about what the video shows, and nothing else. */
const DONT = /\b(?:(?:don't|do not|never)\s+(?:ever\s+)?(?:show|film|feature)|(?:don't|do not)\s+want\s+(?:to\s+(?:see|show)|(?:people|anyone|viewers|them)\s+to\s+see)|(?:don't|do not|never)\s+let\s+(?:people|anyone|anybody|them|viewers)\s+see|no\s+(?:shots?|footage|clips?|videos?|pictures?)\s+of|without\s+(?:showing|(?:any\s+)?shots?\s+of))\s+/g;
const SHOW = /\b(?:show|bring\s+back|put\s+back|unhide|stop\s+hiding)\s+/g;
/** A question asks nothing of the video: "how come you never show the dough?" */
const asks = (p: string, i: number) => /^[^.;!?]*\?/.test(p.slice(i));

/** What their words plainly say, in the order they say it: the last word on a thing counts. */
function plainly(typed: string | null | undefined): { thing: string; whole: string; hide: boolean }[] {
  const p = plainTyped(typed).toLowerCase();
  const at = (re: RegExp, hide: boolean) => [...p.matchAll(re)].filter((m) => !asks(p, m.index) && (hide || !/\b(?:don't|do not|never|not|without|why|did)\s+(?:\S+\s+){0,3}$/.test(p.slice(0, m.index)))).map((m) => ({ i: m.index, hide, list: listed(p.slice(m.index + m[0].length), hide ? 1 : 3) }));
  return [...at(DONT, true), ...at(SHOW, false)].sort((a, b) => a.i - b.i).flatMap((x) => x.list.flatMap((w) => { const t = w.at(-1)!; return isThing(t) ? [{ thing: single(t), whole: w.map(single).join(" "), hide: x.hide }] : []; }));
}
/** The things a request plainly asks not to show, each named in one word: what "the cake half finished" or "the red truck" means is not for a rule to say. */
export function askedToHide(typed: string | null | undefined): string[] {
  const last = new Map(plainly(typed).map((x) => [x.thing, x.hide]));
  return [...last].filter(([, hide]) => hide).map(([t]) => t).slice(0, 6);
}

const same = (t: string) => t.split(" ").map(single).sort().join(" ");
const noun = (t: string) => single(t.split(" ").at(-1)!);
/** What is hidden on a cut, and what was and they asked to see since: its first request never hides that again. */
export type Seen = { hides: string[]; shows: string[] };
/** A model's answer about what was typed: what to hide, and which of what is hidden now to show again, by its name on that list. */
export type Told = { hide: string[]; show: string[] };
/**
 * What is hidden after they typed something. Only what is named is changed: a thing is shown again only by its own name
 * on the list ("pizza dough" never uncovers "pizza box"), and everything else stays as it was. `rereads`:
 * the model read the older words too, so a thing they asked to see since is hidden once more only when it says so ("again
 * notebook", as it is told to: analysis.ts), or when the new words say its name; never because the first request did.
 */
export function hidingAfter(before: Seen, typed: string | null | undefined, told?: Told, rereads = false): Seen {
  const said = new Set(plainTyped(typed).toLowerCase().split(/[^\p{L}]+/u).map(single)), bare = (t: string) => t.replace(/^again (?=.)/, "");
  const last = new Map(plainly(typed).map((x) => [x.thing, x]));
  const show = new Set([...(told?.show ?? []), ...(told ? [] : [...last.values()].filter((x) => !x.hide).map((x) => x.whole))].map(same));
  const back = (t: string) => rereads && t === bare(t) && !said.has(noun(t)) && before.shows.some((x) => noun(x) === noun(t));
  // Where a model answered, its answer is the whole of it: the plain words are only for when none did.
  const hide = told ? told.hide.filter((t) => !back(t)).map(bare) : [...last.values()].filter((x) => x.hide).map((x) => x.thing);
  const kept = before.hides.filter((t) => !show.has(same(t)));
  const hides = [...kept, ...hide].filter((t, i, all) => all.findIndex((x) => same(x) === same(t)) === i).slice(0, 12);
  return { hides, shows: [...new Set([...before.shows, ...before.hides])].filter((t) => !hides.some((h) => same(h) === same(t))).slice(0, 12) };
}
