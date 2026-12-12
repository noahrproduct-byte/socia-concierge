// Music by mood ("add something upbeat after the reveal", "a calmer song for the ending"). SOCIA stores no mood on a
// playlist track, so a track's mood is read only from what is known about it: its own name and file name (a song made
// with SOCIA's AI music is saved as "AI music: <the mood asked for>", lib/music/aiMusic.ts aiMusicName) and, when the
// editor has measured it, its tempo. A track with neither says nothing about mood and is never picked for one: no
// mood is guessed. Pure.

export type Mood = "upbeat" | "calm" | "warm" | "dramatic" | "playful" | "romantic" | "dark" | "epic";

/** The words each mood is asked for with, and the words a track's name shows it with. */
const WORDS: Record<Mood, string[]> = {
  upbeat: ["upbeat", "energetic", "energy", "happy", "bright", "fun", "party", "dance", "hype", "pumped", "lively", "fast", "groovy", "summer", "uplifting"],
  calm: ["calm", "chill", "relaxed", "relaxing", "soft", "ambient", "lofi", "lo-fi", "mellow", "peaceful", "gentle", "quiet", "slow", "dreamy"],
  warm: ["warm", "cozy", "cosy", "acoustic", "folk", "homey", "feel good", "feel-good", "sunny"],
  dramatic: ["dramatic", "tense", "suspense", "cinematic", "intense", "rising"],
  playful: ["playful", "quirky", "cute", "silly", "bouncy", "whimsical", "funny", "cheeky"],
  romantic: ["romantic", "love", "tender", "sweet", "sentimental"],
  dark: ["dark", "moody", "mysterious", "eerie", "noir", "brooding"],
  epic: ["epic", "trailer", "triumphant", "heroic", "anthem", "powerful"],
};

/** Every mood, in the order they are offered. */
export const MOODS = Object.keys(WORDS) as Mood[];

const norm = (s: string) => s.toLowerCase().replace(/[_]+/g, " ");
const esc = (w: string) => w.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&");
/** The word, or its comparative, superlative or adverb ("calmer", "happiest", "softly", "funnier"): people ask for more of a mood. */
const has = (text: string, w: string) => {
  const stem = /[a-z]y$/.test(w) ? `(?:${esc(w)}|${esc(w.slice(0, -1))}i(?:er|est|ly))` : `${esc(w)}(?:${/e$/.test(w) ? "r|st|ly" : "er|est|ly"})?`;
  return new RegExp(`(^|[^a-z])${stem}([^a-z]|$)`).test(text);
};

/** The moods named in what the person said, in the order the vocabulary lists them. */
export function moodsIn(words: string): Mood[] {
  const t = norm(words);
  return (Object.keys(WORDS) as Mood[]).filter((m) => WORDS[m].some((w) => has(t, w)));
}

/** What a track is known to be, from its names and (when measured) its tempo. Empty: nothing is known. */
export function trackMoods(t: { name: string; sourceName?: string | null; bpm?: number | null }): Mood[] {
  const named = moodsIn(`${t.name} ${t.sourceName ?? ""}`);
  if (named.length) return named;
  if (t.bpm != null && t.bpm >= 118) return ["upbeat"];
  if (t.bpm != null && t.bpm > 0 && t.bpm <= 88) return ["calm"];
  return [];
}

export type MoodPick<T> = { track: T; mood: Mood; by: "name" | "tempo" };

/**
 * The playlist's best track for a mood: one whose name says that mood (newest first, as the playlist lists them), else
 * one whose measured tempo fits it, skipping tracks already on the cut. Null when nothing is known to fit: the caller
 * says so, never picks another.
 */
export function pickByMood<T extends { id: string; name: string; sourceName?: string | null; bpm?: number | null }>(tracks: T[], asked: string, skip: ReadonlySet<string> = new Set()): MoodPick<T> | null {
  const wanted = moodsIn(asked);
  if (!wanted.length) return null;
  const open = tracks.filter((t) => !skip.has(t.id));
  for (const mood of wanted) {
    const named = open.find((t) => moodsIn(`${t.name} ${t.sourceName ?? ""}`).includes(mood));
    if (named) return { track: named, mood, by: "name" };
  }
  for (const mood of wanted) {
    const timed = open.find((t) => !moodsIn(`${t.name} ${t.sourceName ?? ""}`).length && trackMoods(t).includes(mood));
    if (timed) return { track: timed, mood, by: "tempo" };
  }
  return null;
}
