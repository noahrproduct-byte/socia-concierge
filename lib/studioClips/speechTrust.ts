// Speech SOCIA can trust (Noah, 2026-12-11, the Dough to box test). Speech-to-text guesses each clip's language and
// writes words over plain kitchen noise: a 9.3 s pizza clip with nobody talking came back as one Japanese "word",
// 三五時なんで。, from 0.0 to 9.3 s. SOCIA counted that as speech, cut the video as talking to camera, and put the
// line on screen as a caption for nine seconds.
//
// A word is dropped when no one could have said it: one word held for seconds, a word the provider itself was
// unsure of, or a clip whose few words are in a language the rest of the project is not in. The stored transcript is
// untouched; every cut, caption and style choice reads the trusted words through clipRows. Pure.

import type { Transcript, TranscriptWord } from "@/lib/transcribe/types";

/** The longest a single spoken word lasts (a drawn-out "sooo" is about 1.5 s). */
export const WORD_MAX_MS = 2000;
/** Below this provider confidence a word is noise read as speech. */
export const WORD_MIN_CONFIDENCE = 0.4;
/**
 * A clip whose only speech is fewer words than this, each shorter than BLIP_MS, has none. Speech-to-text writes "you"
 * over a quiet clip (the Dough to box stretch shot came back as "you" and "it?", 70 ms each, "you" at 0.99 confidence,
 * with nobody talking), so a confident word is not enough on its own. A real lone word ("Wow!", about 300 ms) and
 * "Okay, okay." are kept.
 */
export const SPARSE_MAX_WORDS = 3;
export const BLIP_MS = 150;
/**
 * Below this, the provider was guessing the language: a clip that came back as a language it was this unsure of keeps
 * its words only when there are enough of them to be real speech (ODD_LANGUAGE_MIN_WORDS). Noah's 2026-12-12 brief:
 * "unrelated Japanese writing appearing in videos that contain no relevant Japanese speech" happens when every clip is
 * kitchen noise, so the project's main language is the noise's guess and the rule above can't catch it.
 */
export const LANGUAGE_MIN_CONFIDENCE = 0.5;
/** Measured at upload: a clip with sound in less than this share of its 100 ms windows has no one talking in it. */
export const AUDIBLE_MIN_RATIO = 0.08;
/** A clip in another language than the project's speech keeps its words only when it has at least this many. */
const ODD_LANGUAGE_MIN_WORDS = 6;

/** Whether one word could really have been said. */
export function wordTrusted(w: TranscriptWord): boolean {
  if (!w.text?.trim()) return false;
  if (w.endMs - w.startMs > WORD_MAX_MS) return false;
  if (typeof w.confidence === "number" && w.confidence < WORD_MIN_CONFIDENCE) return false;
  return true;
}

const lang = (t: Transcript | null | undefined) => (t?.language ?? "").toLowerCase().split(/[-_]/)[0] || null;
const spokenMs = (words: TranscriptWord[]) => words.reduce((a, w) => a + Math.max(0, w.endMs - w.startMs), 0);

/** One clip's words that could have been said: each word trusted, and not just a blip or two over a quiet clip. */
export function trustedWords<W extends TranscriptWord>(words: W[] | null | undefined): W[] {
  const kept = (words ?? []).filter(wordTrusted);
  if (kept.length && kept.length < SPARSE_MAX_WORDS && kept.every((w) => w.endMs - w.startMs < BLIP_MS)) return [];
  return kept;
}

/**
 * One clip's trusted words, also read against the clip itself: none when the clip measured silent (words over silence
 * are the provider's guess), and none when the provider was unsure of the language and there are only a few words.
 */
export function clipWords<W extends TranscriptWord>(t: { words: W[]; languageConfidence?: number | null }, audio?: { level?: string; audibleRatio?: number | null } | null): W[] {
  const words = trustedWords(t.words);
  if (!words.length) return words;
  if (audio && (audio.level === "silent" || (typeof audio.audibleRatio === "number" && audio.audibleRatio < AUDIBLE_MIN_RATIO))) return [];
  if (typeof t.languageConfidence === "number" && t.languageConfidence < LANGUAGE_MIN_CONFIDENCE && words.length < ODD_LANGUAGE_MIN_WORDS) return [];
  return words;
}

/**
 * Each transcript with only the words that could have been said. The project's language is the one with the most
 * trusted speech; a clip detected in another language with only a handful of words has none (real speech in a second
 * language, six words or more, is kept). A transcript with no words left keeps its object, so it is never sent again.
 */
export function trustedTranscripts<T extends { transcript: Transcript | null; facts?: { audio?: { level?: string; audibleRatio?: number | null } | null } | null }>(rows: T[]): T[] {
  const kept = rows.map((r) => (r.transcript ? clipWords(r.transcript, r.facts?.audio) : null));
  const byLang = new Map<string, number>();
  rows.forEach((r, i) => { const l = lang(r.transcript); if (l && kept[i]?.length) byLang.set(l, (byLang.get(l) ?? 0) + spokenMs(kept[i]!)); });
  const main = [...byLang.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  return rows.map((r, i) => {
    const t = r.transcript;
    if (!t) return r;
    let words = kept[i]!;
    const l = lang(t);
    if (main && l && l !== main && words.length < ODD_LANGUAGE_MIN_WORDS) words = [];
    if (words.length === t.words.length) return r;
    return { ...r, transcript: { ...t, words, text: words.map((w) => w.text).join(" ") } };
  });
}
