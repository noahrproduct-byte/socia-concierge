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

/** A line that only asks for the pauses to come out ("Cut every pause longer than 0.1 seconds."). */
const PAUSE_LINE = /^cut every pause\b[^\n]*$/i;

/**
 * Whether a brief is answered by the whole video, finished (wholeFromBrief), given everything the person chose for
 * it. A finishing-only prompt keeps the whole video only when nothing they chose needs a cut: a length, a pace or a
 * direction they set, or a ready-made style they picked, makes it a cut, with those settings followed. The one
 * choice the whole video can follow is "cut every pause" (ticked on the screen, or on the approved style sheet):
 * it is kept, with the pauses out. Until 2026-11-29 the screens joined their settings onto the prompt, so a
 * finishing-only prompt from them was never read as one; read apart, "add captions" with a 15 second length set
 * would have dropped the length without a word. Pure.
 */
export function wholeAsk(a: { prompt: string | null | undefined; chosen?: string | null; hasReference?: boolean; pickedStyle?: boolean; sheetCutsPauses?: boolean }): BriefIntent {
  const intent = briefIntent(a.prompt, a.hasReference);
  if (!intent.keepWhole) return intent;
  const lines = (a.chosen ?? "").split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const pauses = lines.filter((l) => PAUSE_LINE.test(l));
  if (a.pickedStyle || pauses.length !== lines.length) return { ...intent, keepWhole: false };
  return { ...intent, tighten: intent.tighten || pauses.length > 0 || a.sheetCutsPauses === true };
}
