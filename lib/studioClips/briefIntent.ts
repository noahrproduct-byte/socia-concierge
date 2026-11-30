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

/**
 * The case the brief asks the on-screen words to be in, when it asks for one: "in capitals", "all caps", "uppercase";
 * "all lowercase", "in lower case". null when it doesn't say.
 */
export function briefCase(brief: string | null | undefined): "upper" | "lower" | null {
  const b = (brief ?? "").toLowerCase();
  if (/\b(all[- ]?caps|in caps|capital letters|in capitals|all capitals|upper[- ]?case)\b/.test(b)) return "upper";
  if (/\b(lower[- ]?case|all lower|no capitals|no caps)\b/.test(b)) return "lower";
  return null;
}

/**
 * The brief's own on-screen words, as written (Noah's editor brief, 2026-11-29): a line whose words appear in the brief,
 * in order, gets each word back as the brief spells it, whatever a later step did to it (its case changed, a two-line
 * split). Only words change: the line's punctuation and quote marks stay, no word is added, removed or cut short, and
 * a line break the brief doesn't have between two words becomes a space. When the brief asks for a case ("in
 * capitals", "all lowercase") the words are set in that case. A line SOCIA wrote itself is left as it is. Pure.
 */
export function keepBriefWords<T extends { text: string }>(lines: T[], brief: string | null | undefined): T[] {
  const b = (brief ?? "").trim();
  if (!b || !lines.length) return lines;
  const asked = briefCase(b);
  return lines.map((l) => {
    const words = l.text.match(WORD) ?? [];
    if (!words.length) return l;
    // The same words in the brief, in order, with anything that is not a word between them, as whole words.
    const hit = b.match(new RegExp(`(?<![\\p{L}\\p{N}])${words.map(escapeRe).join("[^\\p{L}\\p{N}]+")}(?![\\p{L}\\p{N}])`, "iu"));
    if (!hit) return l;
    const theirs = hit[0].match(WORD) ?? [];
    if (theirs.length !== words.length) return l;
    // What sits between the brief's words: a line break there is the person's own.
    const gaps = hit[0].split(WORD).slice(1, -1);
    let k = 0;
    const cased = (w: string) => (asked === "upper" ? w.toUpperCase() : asked === "lower" ? w.toLowerCase() : w);
    const parts = l.text.split(/([\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*)/u);
    const text = parts.map((p, i) => {
      if (i % 2 === 1) return cased(theirs[k++]);
      // A separator between two words: the line's own, except a line break the brief doesn't have.
      const between = i > 0 && i < parts.length - 1;
      return between && /\n/.test(p) && !/\n/.test(gaps[(i - 2) / 2] ?? "") ? p.replace(/\s*\n\s*/g, " ") : p;
    }).join("");
    return text === l.text ? l : { ...l, text };
  });
}

/**
 * What a brief says about words on screen: `text` when it asks for none ("no text", "no words on screen", "no captions
 * or text", "without text"), `captions` when it asks for no captions too. A brief that asks for no text gets a cut
 * with no text lines and no advice to add one (Noah, 2026-11-29: "if the customer explicitly requests no text,
 * respect that instruction"). Pure.
 */
export function briefNoText(brief: string | null | undefined): { text: boolean; captions: boolean } {
  const b = (brief ?? "").toLowerCase().replace(/[’']/g, "'");
  const none = String.raw`(?:no|without(?: any)?|don't (?:add|put|use|want)(?: any)?|do not (?:add|put|use|want)(?: any)?|zero)`;
  const end = String.raw`(?![\w-])`;
  const text = new RegExp(String.raw`\b${none} (?:on[- ]screen )?(?:text|words|writing|titles?|text overlays?|overlays?|headlines?|hook text)${end}|\b${none} (?:captions|subtitles) (?:or|and|nor) (?:text|words)${end}|\btext[- ]free\b`).test(b);
  const captions = new RegExp(String.raw`\b${none} (?:captions?|subtitles?|subs)${end}|\b${none} (?:on[- ]screen )?(?:text|words) (?:or|and|nor) (?:captions|subtitles)${end}`).test(b);
  return { text, captions };
}

/** The lines the person wrote in the brief: the words they put in quotes, 1 to 120 characters each. Pure. */
export function briefQuotedLines(brief: string | null | undefined): string[] {
  const out: string[] = [];
  for (const m of (brief ?? "").matchAll(/["“]([^"“”]{1,120})["”]/g)) { const t = m[1].trim(); if (/[\p{L}\p{N}]/u.test(t)) out.push(t); }
  return out;
}
