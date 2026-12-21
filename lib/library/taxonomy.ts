// One vocabulary for what a video is and how it is made (research plan R1.5, section 7.1). Pure, imports nothing.
//
// SOCIA grew a dozen lists that name the same things differently: the niche scan's REEL_FORMATS, the editing-craft
// kinds, Ask's creative styles, Discover's styles, idea styles, edit styles, the house genres, the editing
// knowledge formats, and the trend watch's free text. None is deleted. Each old label maps here to one library
// format, or to none when it names a subject or a mood and not a format ("restaurant", "calm"); the old label is
// always kept as `raw`, so nothing is lost and nothing is guessed.
//
// Two axes:
//   format     what the video is (LIBRARY_FORMATS)
//   technique  how it is made: "<category>.<slug>", the category from the editing knowledge style categories
// A pattern is one format with one technique: patternKey().

/** What a video is. The niche scan's 14 formats are kept as they are; the rest come from the editing-craft kinds. */
export const LIBRARY_FORMATS = [
  "one_action", "process", "pov", "share_bait", "tag_a_friend", "experiment", "list", "reaction", "before_after",
  "talking", "behind_the_scenes", "taste_test", "comparison", "other",
  "skit", "conversation", "story", "day", "review", "tutorial", "screen_demo", "product", "founder_ad", "place",
  "montage", "animated",
] as const;
export type LibraryFormat = (typeof LIBRARY_FORMATS)[number];
export const isLibraryFormat = (v: unknown): v is LibraryFormat => typeof v === "string" && (LIBRARY_FORMATS as readonly string[]).includes(v);

/** The old lists, by where they live. */
export const FORMAT_SOURCES = ["reel_formats", "craft_kinds", "creative_styles", "discover_styles", "idea_styles", "edit_styles", "house_genres", "knowledge_formats", "free_text"] as const;
export type FormatSource = (typeof FORMAT_SOURCES)[number];

const same = <T extends string>(xs: readonly T[]) => Object.fromEntries(xs.map((x) => [x, x])) as Record<T, T>;

/** Each old label and the library format it means; null where it names a subject, a mood or a production method. */
export const FORMAT_MAPS: Record<Exclude<FormatSource, "free_text">, Record<string, LibraryFormat | null>> = {
  // lib/nicheScan/playbook.ts REEL_FORMATS
  reel_formats: same(["one_action", "process", "pov", "share_bait", "tag_a_friend", "experiment", "list", "reaction", "before_after", "talking", "behind_the_scenes", "taste_test", "comparison", "other"] as const),
  // lib/editingCraft/kinds.ts KINDS
  craft_kinds: {
    advice: "talking", founder_ad: "founder_ad", tutorial: "tutorial", screen_demo: "screen_demo", product: "product", review: "review",
    conversation: "conversation", story: "story", food: null, process: "process", before_after: "before_after", place: "place",
    skit: "skit", day: "day", energy: "montage", mood: "montage",
  },
  // lib/research/direction.ts CREATIVE_STYLES
  creative_styles: {
    talking_head_story: "story", talking_head_graphics: "talking", product_demo: "product", fast_explainer: "talking",
    screen_recording: "screen_demo", pov_sketch: "pov", tutorial: "tutorial", montage: "montage", animated: "animated",
  },
  // lib/discoverStyle.ts STYLES
  discover_styles: { animated: "animated", talking: "talking", screen: "screen_demo", filmed: null, skit: "skit", slides: null },
  // lib/ideas/videoIdeas.ts IDEA_STYLES
  idea_styles: { face: "talking", in_person: null, animation: "animated" },
  // lib/studioClips/profiles.ts EDIT_STYLES
  edit_styles: { process: "process", talking: "talking", demo: "product", energetic: "montage", calm: null },
  // lib/studioClips/houseStyle.ts HOUSE_GENRES
  house_genres: {
    one_take_skit: "skit", before_after_match: "before_after", sports_montage: "montage", food_reel: null, food_reel_text_led: "list",
    product_ab: "comparison", talking_head_reel: "talking", saas_demo: "screen_demo",
  },
  // lib/editingKnowledge/style.ts FORMATS
  knowledge_formats: {
    talking_head: "talking", cinematic: null, educational: "tutorial", product_demo: "product", restaurant: null,
    behind_the_scenes: "behind_the_scenes", pov: "pov", ugc: null, documentary: "story", promotional: null,
  },
};

/** Words that name a format in free text (the trend watch's labels), most specific first. */
const FREE_TEXT: [RegExp, LibraryFormat][] = [
  [/\bbefore\b.*\bafter\b|transformation|glow.?up|makeover/, "before_after"],
  [/taste.?test|trying|first bite/, "taste_test"],
  [/\bpov\b|point of view/, "pov"],
  [/skit|sketch|acted|comedy bit/, "skit"],
  [/tag (a|your) friend/, "tag_a_friend"],
  [/send (this|it) to|share.?bait/, "share_bait"],
  [/behind the scenes|\bbts\b/, "behind_the_scenes"],
  [/day in (the|my|a) life|a day (at|in|with)/, "day"],
  [/screen (recording|demo|share)|walkthrough|app demo/, "screen_demo"],
  [/tutorial|how.?to|step.?by.?step|recipe/, "tutorial"],
  [/\bvs\.?\b|versus|compar/, "comparison"],
  [/review|unboxing|honest opinion/, "review"],
  [/react(ion|s|ing)?\b|duet|stitch/, "reaction"],
  [/experiment|what happens (if|when)|challenge/, "experiment"],
  [/top \d+|\d+ (things|ways|tips|reasons|places|mistakes)|listicle|\blist\b/, "list"],
  [/interview|conversation|podcast|street questions/, "conversation"],
  [/story.?time|\bstory\b/, "story"],
  [/process|making of|how (it'?s|we) made|from scratch/, "process"],
  [/montage|b.?roll|cinematic|set to music/, "montage"],
  [/animat|motion graphic|kinetic/, "animated"],
  [/founder|owner (talks|explains)|why (i|we) (started|built)/, "founder_ad"],
  [/tour|walk.?through of|inside (our|the)/, "place"],
  [/product (demo|shot|showcase)|in use/, "product"],
  [/talking.?head|to camera|advice|explainer/, "talking"],
  [/one (action|shot|take)|satisfying/, "one_action"],
];

/** The library format a free-text label names, or null. Pure. */
export function classifyFormatText(text: string | null | undefined): LibraryFormat | null {
  const t = (text ?? "").toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  if (!t) return null;
  if (isLibraryFormat(t.replace(/ /g, "_"))) return t.replace(/ /g, "_") as LibraryFormat;
  for (const [re, f] of FREE_TEXT) if (re.test(t)) return f;
  return null;
}

export type FormatRef = { format: LibraryFormat | null; raw: string; source: FormatSource };

/** An old label in the library's words. The old label is always kept; an unknown one has no format. Pure. */
export function toLibraryFormat(source: FormatSource, label: string | null | undefined): FormatRef {
  const raw = (label ?? "").trim().slice(0, 80);
  if (source === "free_text") return { format: classifyFormatText(raw), raw, source };
  const map = FORMAT_MAPS[source];
  const key = raw.toLowerCase();
  return { format: Object.prototype.hasOwnProperty.call(map, key) ? map[key] : null, raw, source };
}

// ---- techniques ---------------------------------------------------------------------------------------------------

/** How a video is made, by part. The same list as lib/editingKnowledge/style.ts STYLE_CATEGORIES (a test holds them together). */
export const TECHNIQUE_CATEGORIES = ["typography", "captions", "pacing", "shots", "composition", "transitions", "audio", "color", "animation", "storytelling", "hooks", "cta"] as const;
export type TechniqueCategory = (typeof TECHNIQUE_CATEGORIES)[number];

const SLUG = /^[a-z][a-z0-9_]{1,40}$/;

/** "<category>.<slug>", or null when either part isn't well formed. Pure. */
export function techniqueId(category: string, slug: string): string | null {
  const s = slug.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  return (TECHNIQUE_CATEGORIES as readonly string[]).includes(category) && SLUG.test(s) ? `${category}.${s}` : null;
}
export function parseTechniqueId(id: unknown): { category: TechniqueCategory; slug: string } | null {
  if (typeof id !== "string") return null;
  const i = id.indexOf(".");
  const category = id.slice(0, i), slug = id.slice(i + 1);
  return i > 0 && (TECHNIQUE_CATEGORIES as readonly string[]).includes(category) && SLUG.test(slug) ? { category: category as TechniqueCategory, slug } : null;
}
export const isTechniqueId = (id: unknown): id is string => parseTechniqueId(id) !== null;

/** The hook devices (lib/videoObservations/vocab.ts HOOK_ANGLES) as technique ids: "hooks.curiosity". */
export const hookTechnique = (angle: string): string | null => techniqueId("hooks", angle);

/** The examples in the plan (section 7.1), kept as the first named techniques. */
export const NAMED_TECHNIQUES = {
  result_first: "storytelling.result_first",
  delayed_reveal: "storytelling.delayed_reveal",
  step_rhythm: "pacing.step_rhythm",
  match_cut: "transitions.match_cut",
  person_enters: "shots.person_enters",
} as const;

/** One pattern is one format with one technique: the same pair is the same pattern, merged and never inserted twice. Pure. */
export function patternKey(format: LibraryFormat, technique: string): string | null {
  return isLibraryFormat(format) && isTechniqueId(technique) ? `${format}|${technique}` : null;
}
export function parsePatternKey(key: unknown): { format: LibraryFormat; technique: string } | null {
  if (typeof key !== "string") return null;
  const [format, technique, ...rest] = key.split("|");
  return !rest.length && isLibraryFormat(format) && isTechniqueId(technique) ? { format, technique } : null;
}
