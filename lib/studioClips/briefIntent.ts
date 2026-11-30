// What a prompt in the video editor asks for (Noah, 2026-11-09). "add captions"
// on an 86-second speech came back as a 26-second highlight cut with reaction
// text, music and an ending nobody asked for: every prompt went down the
// "make a short cut" path. A prompt that only asks to finish the footage
// (captions, music, sound, colour, vertical) keeps the whole video, in order,
// and only does that. Anything else (a length, a part to show, a cut, a hook,
// a style) is a cut SOCIA makes. When unsure, it is a cut, as before. Pure.

/** Words a finishing-only prompt is made of. A word outside this list means the person wants more than a finish. */
const FINISH_WORDS = new Set([
  "add", "put", "include", "turn", "on", "give", "with", "the", "a", "an", "to", "this", "that", "it", "its", "my", "our", "video", "clip", "clips",
  "and", "some", "please", "pls", "just", "only", "me", "in", "of", "for", "burn", "burned", "auto", "automatic", "word", "words", "spoken", "what", "i", "say", "said", "he", "she", "they", "says",
  "style", "nice", "good", "background", "low", "lower", "quiet", "quieter", "soft", "clean", "up", "out", "keep", "whole", "full", "entire", "everything", "same", "as", "is", "be", "can", "you",
  "make", "vertical", "crop", "reframe", "remove", "reduce", "fix", "improve", "better", "louder", "volume", "level", "levels",
  "caption", "captions", "captioned", "subtitle", "subtitles", "subs", "music", "song", "track", "sound", "audio", "noise", "hum", "echo",
  "colour", "color", "colours", "colors", "brighten", "brighter", "warmer", "grade", "look",
  "pause", "pauses", "silence", "silences", "gaps", "dead", "air", "um", "ums", "uh", "uhs", "filler", "fillers", "mistake", "mistakes", "retake", "retakes", "stumble", "stumbles", "tighten", "tight", "tighter", "cut", "take", "trim", "all", "any", "where", "long", "awkward", "bits", "parts"
]);
/** At least one of these: what the finish is. */
const FINISH_ASKS = /\b(captions?|captioned|subtitles?|subs|music|song|track|sound|audio|noise|hum|echo|colou?rs?|brighten|brighter|warmer|grade|vertical|crop|reframe|louder|volume|pauses?|silences?|gaps|ums?|uhs?|fillers?|mistakes?|retakes?|stumbles?|tighten|tighter)\b/i;
/** Asks to take the pauses and mistakes out of a talk, keeping everything else (lib/studioClips/speech.ts). */
const TIGHTEN = /\b(pauses?|silences?|gaps|dead air|ums?|uhs?|fillers?|mistakes?|retakes?|stumbles?|tighten|tighter)\b/i;

export type BriefIntent = { keepWhole: boolean; music: boolean; captions: boolean; tighten: boolean };

export function briefIntent(prompt: string | null | undefined, hasReference = false): BriefIntent {
  const p = (prompt ?? "").toLowerCase().replace(/\b9\s*:\s*16\b/g, "vertical");
  const music = /\b(music|song|track|beat)\b/.test(p);
  const captions = /\b(captions?|captioned|subtitles?|subs)\b/.test(p);
  const tighten = TIGHTEN.test(p);
  if (hasReference || !p.trim() || !FINISH_ASKS.test(p)) return { keepWhole: false, music, captions, tighten };
  const words = p.match(/[a-z]+/g) ?? [];
  return { keepWhole: words.every((w) => FINISH_WORDS.has(w)), music, captions, tighten };
}

/**
 * Whether a request is answered by the whole video, finished (wholeFromBrief): a finishing-only prompt that came
 * with no other text. A request that also carries SOCIA's version of the prompt, settings the person chose or
 * SOCIA's guidance is a cut, with all of those followed.
 *
 * This keeps the reach the whole-video path had before the brief was split into parts (2026-11-29), when the intent
 * was read over one joined text. The two screens that make a cut always send a guide or a direction; joined onto
 * the prompt, that text made every request from them a cut. Read apart, a finishing-only prompt from a screen would
 * have kept the whole video and dropped, without a word, the improved prompt, the length or the direction that came
 * with it. Whether "add captions" typed on those screens should keep the whole video is a product decision, not
 * made here. Pure.
 */
export function wholeAsk(a: { prompt: string | null | undefined; expanded?: string | null; chosen?: string | null; guide?: string | null; hasReference?: boolean }): BriefIntent {
  const intent = briefIntent(a.prompt, a.hasReference);
  const alone = !a.expanded?.trim() && !a.chosen?.trim() && !a.guide?.trim();
  return alone ? intent : { ...intent, keepWhole: false };
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A word: letters and digits, with an inner apostrophe ("don't", "Salvo's"). */
const WORD = /[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu;

export type BriefCase = "upper" | "lower" | "sentence";

// briefCase's phrases (docs/editor/CREATIVE_DECISIONS.md R7 and section 9: words matched only to recognise an explicit
// instruction in the person's own words). Every phrase that names a case, longest first. Bare "caps" and "capitals"
// are read only so that "no caps" and "without capitals" count as refusing capitals; on their own they ask for
// nothing ("caps lock off").
const CASE_TERM = /(?<![\w-])(all[- ]?caps|in caps|all capitals|in capitals|capital letters|capitals|caps|upper[- ]?case|all upper|all[- ]?lower(?:[- ]?case)?|lower[- ]?case|sentence[- ]?case)(?![\w-])/g;
/** Words that, a few words before a case phrase in the same clause, refuse it: "no uppercase", "don't use all caps", "not in capitals". */
const CASE_NEG = /^(?:no|not|never|without|avoid|don't|dont|doesn't|stop|none|nor)$/;
/** Where a clause ends: what came before it no longer negates what follows ("all lowercase, no uppercase"; "no text and all caps"). */
const CASE_CLAUSE = /[.,;:!?()\n]|\b(?:and|but|or|then|just|only|so)\b/g;
const caseOfTerm = (t: string): BriefCase => (/lower/.test(t) ? "lower" : /sentence/.test(t) ? "sentence" : "upper");

/**
 * The case the person asked the on-screen words to be in: "all caps", "uppercase", "in capitals", "capital letters"
 * (upper); "lowercase", "all lowercase" (lower); "sentence case". Read only from the person's own request (askedOf in
 * lib/studioClips/briefParts.ts), with the words they put in quotes left out (a quoted line is a line, not an
 * instruction).
 *
 * Only an explicit request that is not refused counts. A refused case asks for nothing: "no uppercase please", "don't
 * use all caps", "not in capitals", "never caps", "without capitals" are all null. When a request and a refusal both
 * appear, the request wins only when it is a different case ("all lowercase, no uppercase" is lower; "no uppercase,
 * all caps" is null). Two different cases asked for, or anything else unclear, is null: when not certain, nothing
 * changes. Pure.
 */
export function briefCase(brief: string | null | undefined): BriefCase | null {
  const b = (brief ?? "").replace(/["“][^"“”]{1,120}["”]/g, " ").replace(/[’']/g, "'").toLowerCase();
  const asked = new Set<BriefCase>();
  const refused = new Set<BriefCase>();
  for (const m of b.matchAll(CASE_TERM)) {
    const term = m[1];
    const before = b.slice(0, m.index).split(CASE_CLAUSE).pop() ?? "";
    const negated = before.trim().split(/\s+/).slice(-4).some((w) => CASE_NEG.test(w));
    if (negated) refused.add(caseOfTerm(term));
    else if (term !== "caps" && term !== "capitals") asked.add(caseOfTerm(term));
  }
  if (asked.size !== 1) return null;
  const [only] = asked;
  return refused.has(only) ? null : only;
}

/**
 * A word in the case asked for. Sentence case only puts a capital at the start of each sentence and otherwise keeps
 * the person's letters as they typed them: lowering the rest turned names into common words ("BEST PIZZA IN
 * NASHVILLE" came out "Best pizza in nashville"), and SOCIA can't tell a name from a word.
 */
const inCase = (w: string, c: BriefCase | null, starts: boolean): string => {
  if (c === "upper") return w.toUpperCase();
  if (c === "lower") return w.toLowerCase();
  if (c === "sentence") return starts ? w.charAt(0).toUpperCase() + w.slice(1) : w;
  return w;
};

/**
 * The person's own on-screen lines, as they wrote them (Noah's editor brief, 2026-11-29). A line whose words appear,
 * in order, inside a line the person put in quotes in their request ("Put "day 1 of 30" on screen") gets each word
 * back as they spelled it, whatever a later step did to it (its case changed, a two-line split), and in the case they
 * asked for when they asked for one (briefCase). Only words change: the line's punctuation and quote marks stay, no
 * word is added, removed or cut short, and a line break the person's line doesn't have between two words becomes a
 * space.
 *
 * A line SOCIA wrote is left exactly as it is, even when its words also appear unquoted in the request ("Make a
 * video about FRESH PIZZA" leaves SOCIA's "fresh pizza" alone): only quoted text is the person's line. `brief` is the
 * person's own request only (askedOf in lib/studioClips/briefParts.ts), never SOCIA's version of the prompt, its
 * guidance or the account's style lines. Pure.
 */
export function keepBriefWords<T extends { text: string }>(lines: T[], brief: string | null | undefined): T[] {
  const b = (brief ?? "").trim();
  if (!b || !lines.length) return lines;
  const quoted = briefQuotedLines(b);
  if (!quoted.length) return lines;
  const asked = briefCase(b);
  return lines.map((l) => {
    const words = l.text.match(WORD) ?? [];
    if (!words.length) return l;
    // The same words in one of the person's quoted lines, in order, with anything that is not a word between them, as whole words.
    const find = new RegExp(`(?<![\\p{L}\\p{N}])${words.map(escapeRe).join("[^\\p{L}\\p{N}]+")}(?![\\p{L}\\p{N}])`, "iu");
    const hit = quoted.map((q) => q.match(find)).find(Boolean);
    if (!hit) return l;
    const theirs = hit[0].match(WORD) ?? [];
    if (theirs.length !== words.length) return l;
    // What sits between the person's words: a line break there is their own.
    const gaps = hit[0].split(WORD).slice(1, -1);
    let k = 0;
    let starts = true;
    const parts = l.text.split(/([\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*)/u);
    const text = parts.map((p, i) => {
      if (i % 2 === 1) { const w = inCase(theirs[k++], asked, starts); starts = false; return w; }
      if (/[.!?]/.test(p)) starts = true;
      // A separator between two words: the line's own, except a line break the person's line doesn't have.
      const between = i > 0 && i < parts.length - 1;
      return between && /\n/.test(p) && !/\n/.test(gaps[(i - 2) / 2] ?? "") ? p.replace(/\s*\n\s*/g, " ") : p;
    }).join("");
    return text === l.text ? l : { ...l, text };
  });
}

// briefNoText's phrases (docs/editor/CREATIVE_DECISIONS.md section 9: words matched only to recognise an explicit
// instruction in the person's own words). What negates, the things it can name, what may follow and still be the
// whole video ("please", "at all"), and where the request must end (a stop, a comma, "and", "but", "just").
const NO_NEG = String.raw`(?<![\w-])(?:no|without(?: any)?|(?:don't|do not) (?:add|put|use|want|include)(?: any)?)`;
const NO_ITEM = String.raw`(?:on[- ]screen text|text|words on(?: the)? screen|captions|subtitles)`;
const NO_LIST = String.raw`${NO_ITEM}(?:(?:,? (?:or|and|nor) |, )(?:no |any )?${NO_ITEM})*`;
const NO_TAIL = String.raw`(?: (?:please|at all|whatsoever|anywhere|on(?: the)? screen|in (?:the|this) (?:video|cut|reel)|thanks|thank you))*`;
const NO_END = String.raw`(?=\s*(?:[.,;:!?)\n]|$|(?:and|but|or|just|only|so)(?![\w-])))`;
const NO_ASK = new RegExp(String.raw`${NO_NEG} (${NO_LIST})${NO_TAIL}${NO_END}|(?<![\w-])(text[- ]free)${NO_TAIL}${NO_END}`, "g");

/**
 * What a brief says about words on screen, read only from the person's own request (askedOf in
 * lib/studioClips/briefParts.ts: what they typed and the settings they chose). `text` when it asks for no text over the
 * whole video ("no text", "no on-screen text", "without any text", "no words on screen"), `captions` when it asks for
 * no captions ("no captions", "no subtitles"). A brief that asks for no text gets a cut with no text lines and no
 * advice to add one (Noah, 2026-11-29: "if the customer explicitly requests no text, respect that instruction").
 *
 * Only an explicit, unqualified, whole-video request counts. Anything that names a part or a thing after it does
 * nothing and leaves the call to the editing model: "no text box", "no text on the first clip", "no captions in the
 * intro", "no titles at the end", "no words wasted". A brief with a line in quotes never asks for no text: that line is
 * the person's and stays. Pure.
 */
export function briefNoText(brief: string | null | undefined): { text: boolean; captions: boolean } {
  const raw = (brief ?? "").replace(/[’']/g, "'");
  const quoted = briefQuotedLines(raw).length > 0;
  // What is in quotes is the person's line, not an instruction about lines.
  const b = raw.replace(/["“][^"“”]{1,120}["”]/g, " ").toLowerCase();
  let text = false;
  let captions = false;
  for (const m of b.matchAll(NO_ASK)) {
    const said = m[1] ?? m[2] ?? "";
    if (/\b(text|words)\b|text[- ]free/.test(said)) text = true;
    if (/\b(captions|subtitles)\b/.test(said)) captions = true;
  }
  return { text: text && !quoted, captions };
}

/** The lines the person wrote in the brief: the words they put in quotes, 1 to 120 characters each. Pure. */
export function briefQuotedLines(brief: string | null | undefined): string[] {
  const out: string[] = [];
  for (const m of (brief ?? "").matchAll(/["“]([^"“”]{1,120})["”]/g)) { const t = m[1].trim(); if (/[\p{L}\p{N}]/u.test(t)) out.push(t); }
  return out;
}
