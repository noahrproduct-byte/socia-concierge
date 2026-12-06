// What a look at a brand's own videos saw, as findings a customer can answer
// (Phase 3, workstream B item B3). Pure: nothing is read or stored here and no
// model is called.
//
// The counting is done already, property by property: the text on screen
// (./textPatterns.ts) and the composition, editing techniques and colour
// (./visualPatterns.ts). This file changes no count and adds none. It groups
// those patterns into the nine things a customer can say yes or no to, one
// for each place the style schema keeps what was seen
// (lib/editingKnowledge/style.ts SEEN_LEAVES): each kind of text, the framing,
// the treatment, the colour.
//
// One finding, and its parts:
//   - Every counted pattern of the kind is a PART of the finding, with its own
//     N of M, sentence, confidence and videos, exactly as it was counted. A
//     finding never gives one count for the whole: its parts were counted over
//     different videos, and one number for all of them would be made up.
//   - A part is KEPT in the value an answer would save only when it has a
//     usual value (at least three in five of the videos counted for it). A
//     part with no usual value is shown and is in no value. "More than one
//     treatment" is never a usual value, so it is never kept.
//   - A colour that belongs to something is kept only with that thing: an
//     outline's colour only where the usual outline is thin or thick, a
//     background's only where the usual background is not "none", a
//     highlight's only where key words usually stand out by a colour or a
//     background. Without that, a value could say "no outline" and name an
//     outline colour, each counted over different videos.
//   - A typeface's name is kept only where every video that agrees on the
//     name also agrees on the usual kind and width of typeface, where those
//     are kept. A name is read in fewer videos than a kind is (a model gives
//     one only when it is sure), so without this a value could name a serif
//     face beside "sans serif", each usual over different videos.
//   - Two parts that cannot both describe a video are both left out
//     (CANNOT_BOTH): a frame mainly of a person beside "no one can be seen",
//     black and white beside vivid colour. Each can be usual over different
//     videos, as a name and a kind can; neither is picked over the other.
//     Other parts are not tied to each other: each is usual over the videos
//     it was counted in and says its own count.
//   - A colour counted as a group of colours close to one another (the
//     counting's own rule) is said as "close to" that colour wherever it is
//     stated, never as that colour in every one of those videos. The value
//     an answer keeps is the group's most common colour.
//   - A graphic (a sticker, a logo, a progress bar) is kept only where it was
//     SEEN in at least three in five of the videos counted. A graphic that
//     was not seen is never kept: "not seen in the frames looked at" is not a
//     wish to leave it out.
//   - The finding can be answered when at least one part is kept. Its value
//     holds the kept parts, in the look's own words, and is checked against
//     the style schema here: a value the schema would refuse is no value.
//   - `of`, the number kept with an answer as how many videos stood behind
//     it, is the FEWEST videos any kept part was counted in, so it never
//     overstates. The confidence word is the weakest of the kept parts'.
// The answer is all the kept parts or none: there is no form yet for keeping
// some and changing others (workstream C, item C4).
//
// What a confirmed finding does: nothing on a cut, today. The editor has no
// operation that takes a description in a look's words
// (lib/editingKnowledge/capabilities.ts look_as_seen), so it is kept in the
// profile, said to be "saved, not yet used", and its value is not given to
// the editing model (lib/editingKnowledge/contextBlock.ts cannotText).

import { SEEN_LEAVES, styleSpec, type StyleSpec } from "@/lib/editingKnowledge/style";
import { PATTERN_RULE, type PatternConfidence } from "./patterns";
import { ROLE_WORDS, TEXT_PROPERTIES, valueWords, type TextPattern, type TextPatterns } from "./textPatterns";
import { COLOR_PROPERTIES, COMPOSITION_PROPERTIES, KIND_WORDS, SEEN, TECHNIQUES_PROPERTIES, visualValueWords, type VisualPattern, type VisualPatterns } from "./visualPatterns";
import { SEEN_NOTHING_KEPT } from "./words";

export type SeenOf = (typeof SEEN_LEAVES)[string]["of"];
/** The place each thing is kept at ("caption" → "captions.seen"). */
export const SEEN_PATH = Object.fromEntries(Object.entries(SEEN_LEAVES).map(([path, v]) => [v.of, path])) as Record<SeenOf, string>;
const TEXT_OF: readonly SeenOf[] = ["caption", "headline", "supporting", "label", "call_to_action", "end_card"];
export const isSeenPath = (path: string): boolean => Object.hasOwn(SEEN_LEAVES, path);

/** What each finding is called. It becomes the name of the preference an answer makes. */
export const SEEN_NAMES: Record<SeenOf, string> = {
  caption: "Captions, as seen in this brand's videos",
  headline: "Headlines, as seen in this brand's videos",
  supporting: "Supporting text, as seen in this brand's videos",
  label: "Labels, as seen in this brand's videos",
  call_to_action: "Calls to action, as seen in this brand's videos",
  end_card: "End cards, as seen in this brand's videos",
  composition: "Framing, as seen in this brand's videos",
  techniques: "Editing techniques, as seen in this brand's videos",
  color: "Colour, as seen in this brand's videos",
};

/** The longest a finding's one-line account may be: it is kept as an answer's evidence, which has room for 500 characters with what is added after it. */
export const SEEN_SAYS_MAX = 440;

export type SeenPart = {
  /** The pattern's own key ("weight", "font.category", "graphics.logo_or_watermark", "palette.main"). */
  property: string;
  /** What it is, in words, lower case: "the weight", "a logo or watermark". */
  label: string;
  usual: boolean;
  /** The usual value as it was counted; null when there is none. */
  value: string | null;
  /** The usual value in words ("bold", "close to #FFFFFF", "seen"); null when there is none. */
  words: string | null;
  /** A colour stated for a group of colours close to one another, not the same colour in each of the `seen` videos. */
  close: boolean;
  /** N of M, the pattern's own. */
  seen: number;
  of: number;
  confidence: PatternConfidence;
  /** The pattern's own sentence. */
  says: string;
  agreeing: string[];
  differing: string[];
  recent: { seen: number; of: number } | null;
  /** In the value an answer would save (see the header). */
  kept: boolean;
};

export type SeenFinding = {
  /** The place an answer is kept at: "captions.seen". */
  path: string;
  of: SeenOf;
  /** The finding's name, and the name of the preference an answer makes. */
  what: string;
  /** Observed, and not confirmed by anyone: it reaches no cut. */
  status: "observed";
  /** At least one part is kept, so there is something to say yes or no to. */
  usual: boolean;
  /** The preference a yes would save: the kept parts, in the look's own words. Null when no part is kept. */
  value: StyleSpec | null;
  parts: SeenPart[];
  /** The fewest videos any kept part was counted in; 0 when none is kept. */
  count: number;
  /** The weakest confidence among the kept parts; "low" when none is kept. */
  confidence: PatternConfidence;
  /** What that confidence word rests on, for the kept parts (SEEN_CONFIDENCE). */
  rule: string;
  /** The kept parts with their counts in one line, at most SEEN_SAYS_MAX characters; where nothing is kept, that is said. */
  says: string;
};

export type SeenFindings = {
  /** The brand's own videos that count and were looked at: for the text on screen, and for composition, techniques or colour. */
  looked: { text: number; visual: number };
  findings: SeenFinding[];
  /** What has no pattern and why, and what the counts rest on, in the counting modules' own words. */
  notes: string[];
};

const ORDER: readonly PatternConfidence[] = ["high", "medium", "low"];
const weakest = (cs: PatternConfidence[]): PatternConfidence => (cs.length ? ORDER[Math.max(...cs.map((c) => ORDER.indexOf(c)))] : "low");

type Words = { what: string; words?: Readonly<Record<string, string>> };

/**
 * What a finding's confidence word rests on. A finding's word is the weakest of its kept parts', and a kept part has
 * a usual value, so: high, every kept part is high; medium, every kept part was counted in at least
 * PATTERN_RULE.medium.videos; low, at least one was counted in fewer. These are counts of what a model said it saw,
 * so none says "measured".
 */
export const SEEN_CONFIDENCE: Record<PatternConfidence, string> = {
  high: `Every part in the answer was counted in at least ${PATTERN_RULE.high.videos} of the brand's own videos, with at least three in four of them agreeing.`,
  medium: `Every part in the answer was counted in at least ${PATTERN_RULE.medium.videos} of the brand's own videos, with at least three in five of them agreeing.`,
  low: `At least one part in the answer was counted in fewer than ${PATTERN_RULE.medium.videos} of the brand's own videos.`,
};

type Counted = Pick<TextPattern | VisualPattern, "property" | "usual" | "value" | "seen" | "of" | "confidence" | "says" | "agreeing" | "differing" | "recent" | "counts">;
/** The usual colour stands for a group of colours close to one another: fewer videos have that very colour than are counted as agreeing. */
const isClose = (p: Counted): boolean => p.usual && p.value != null && /^#[0-9a-fA-F]{6}$/.test(p.value) && (p.counts.find((c) => c.value.toLowerCase() === p.value!.toLowerCase())?.videos ?? p.seen) < p.seen;
const part = (p: Counted, label: string, words: string | null, kept: boolean): SeenPart => ({
  property: p.property, label, usual: p.usual, value: p.value, words: words != null && isClose(p) ? `close to ${words}` : words, close: isClose(p), seen: p.seen, of: p.of, confidence: p.confidence, says: p.says,
  agreeing: p.agreeing, differing: p.differing, recent: p.recent, kept,
});

/** A colour that belongs to something: the property it belongs to, and the values of that property that have a colour. */
const NEEDS: Record<string, { parent: string; when: readonly string[] }> = {
  outlineColor: { parent: "outline", when: ["thin", "thick"] },
  backgroundColor: { parent: "background", when: ["box", "pill", "band", "per_line"] },
  highlightColor: { parent: "highlight", when: ["color", "background"] },
};

/** One kind of text: its parts, and the value of the kept ones as the schema's place holds it. */
function textFinding(of: SeenOf, patterns: TextPattern[]): { parts: SeenPart[]; inner: Record<string, unknown> } {
  const usualOf = new Map(patterns.filter((p) => p.usual && p.value != null).map((p) => [p.property, p.value as string]));
  const parts: SeenPart[] = [];
  const inner: Record<string, unknown> = {};
  const font: Record<string, string> = {};
  for (const prop of TEXT_PROPERTIES) {
    const p = patterns.find((x) => x.property === prop.key);
    if (!p) continue;
    const has = p.usual && p.value != null;
    const need = NEEDS[prop.key];
    // A name stands beside the usual kind and width only where the videos that agree on the name all agree on those.
    const named = prop.key !== "font.name" || ["font.category", "font.width"].every((k) => { const other = patterns.find((x) => x.property === k); return !other?.usual || other.value == null || p.agreeing.every((id) => other.agreeing.includes(id)); });
    const kept = has && named && (!need || need.when.includes(usualOf.get(need.parent) ?? ""));
    parts.push(part(p, prop.what, has ? valueWords(p.value!, prop) : null, kept));
    if (!kept) continue;
    if (prop.key.startsWith("font.")) font[prop.key.slice(5)] = p.value!;
    else inner[prop.key] = p.value!;
  }
  if (Object.keys(font).length) inner.font = font;
  return { parts, inner };
}

/**
 * Pairs of the picture's parts that cannot both describe a video. Where both would be kept, neither is: they were
 * usual over different videos (or the model contradicted itself), and nothing says which is the brand's.
 */
export const CANNOT_BOTH: readonly { a: { key: string; values: readonly string[] }; b: { key: string; values: readonly string[] } }[] = [
  { a: { key: "subject", values: ["person_to_camera", "person_not_to_camera"] }, b: { key: "people", values: ["none"] } },
  { a: { key: "grade", values: ["black_and_white"] }, b: { key: "saturation", values: ["vivid"] } },
];

/** One of the three things a look says of the picture. */
function visualFinding(kind: "composition" | "techniques" | "color", patterns: VisualPattern[]): { parts: SeenPart[]; inner: Record<string, unknown> } {
  const props: readonly (Words & { key: string; sighting?: boolean })[] = kind === "composition" ? COMPOSITION_PROPERTIES : kind === "techniques" ? TECHNIQUES_PROPERTIES : COLOR_PROPERTIES;
  const parts: SeenPart[] = [];
  const inner: Record<string, unknown> = {};
  const graphics: string[] = [];
  const usualAt = (key: string) => { const x = patterns.find((y) => y.property === key); return x?.usual && x.value != null ? x.value : null; };
  // The parts held back because their usual value cannot stand beside another part's.
  const clash = new Set(CANNOT_BOTH.filter((c) => c.a.values.includes(usualAt(c.a.key) ?? "") && c.b.values.includes(usualAt(c.b.key) ?? "")).flatMap((c) => [c.a.key, c.b.key]));
  for (const prop of props) {
    const p = patterns.find((x) => x.property === prop.key);
    if (!p) continue;
    // A graphic's usual value is "seen" or nothing (./visualPatterns.ts): it is kept only where it was seen.
    const kept = p.usual && p.value != null && (!prop.sighting || p.value === SEEN) && !clash.has(prop.key);
    parts.push(part(p, prop.what, p.usual && p.value != null ? visualValueWords(p.value, prop) : null, kept));
    if (!kept) continue;
    if (prop.sighting) graphics.push(prop.key.slice("graphics.".length));
    else if (prop.key === "palette.main") inner.mainColor = p.value!;
    else inner[prop.key] = p.value!;
  }
  if (graphics.length) inner.graphics = graphics;
  return { parts, inner };
}

/** "the weight is bold (5 of 6 videos)"; a graphic: "a logo or watermark was seen (3 of 4 videos)". */
const partLine = (p: SeenPart): string => `${p.label} ${p.value === SEEN ? "was" : "is"} ${p.words} (${p.seen} of ${p.of} videos)`;

/**
 * The kept parts in one line, never longer than SEEN_SAYS_MAX: parts are added whole while they fit, and where some
 * do not, how many were left out of the line is said (they are still in the value).
 */
export function seenSays(name: string, kept: SeenPart[]): string {
  if (!kept.length) return `${name}: ${SEEN_NOTHING_KEPT.charAt(0).toLowerCase()}${SEEN_NOTHING_KEPT.slice(1)}`;
  const lead = `${name}: `;
  const lines = kept.map(partLine);
  let n = lines.length;
  const text = (k: number) => `${lead}${lines.slice(0, k).join("; ")}${k < lines.length ? `; and ${lines.length - k} more, counted the same way` : ""}.`;
  while (n > 1 && text(n).length > SEEN_SAYS_MAX) n--;
  return text(n);
}

function finding(of: SeenOf, built: { parts: SeenPart[]; inner: Record<string, unknown> }): SeenFinding | null {
  if (!built.parts.length) return null;
  const path = SEEN_PATH[of];
  const [section, leaf] = path.split(".");
  // The schema has the last word: a value it would refuse is no value, and then nothing can be answered.
  const parsed = Object.keys(built.inner).length ? styleSpec.safeParse({ [section]: { [leaf]: built.inner } }) : null;
  const value = parsed?.success ? parsed.data : null;
  const parts = value ? built.parts : built.parts.map((p) => ({ ...p, kept: false }));
  const kept = parts.filter((p) => p.kept);
  return {
    path, of, what: SEEN_NAMES[of], status: "observed", usual: kept.length > 0, value, parts,
    count: kept.length ? Math.min(...kept.map((p) => p.of)) : 0, confidence: weakest(kept.map((p) => p.confidence)), rule: SEEN_CONFIDENCE[weakest(kept.map((p) => p.confidence))],
    says: seenSays(SEEN_NAMES[of], kept),
  };
}

const ROLE_OF: Record<string, SeenOf> = { caption: "caption", headline: "headline", supporting: "supporting", label: "label", call_to_action: "call_to_action", end_card: "end_card" };

/**
 * The findings from the patterns as they were counted. Pure; never throws. A kind of text or of picture with no
 * counted pattern has no finding: the counting modules' notes say why (too few videos, the model unsure).
 */
export function seenFindingsFrom(text: TextPatterns, visual: VisualPatterns): SeenFindings {
  const findings: SeenFinding[] = [];
  for (const of of TEXT_OF) {
    const f = finding(of, textFinding(of, text.patterns.filter((p) => ROLE_OF[p.role] === of)));
    if (f) findings.push(f);
  }
  for (const kind of ["composition", "techniques", "color"] as const) {
    const f = finding(kind, visualFinding(kind, visual.patterns.filter((p) => p.kind === kind)));
    if (f) findings.push(f);
  }
  // Each module's notes are its own words; one said by both is said once.
  const notes = Array.from(new Set([...text.notes, ...visual.notes]));
  return { looked: { text: text.looked, visual: visual.looked }, findings, notes };
}

/** How a kind is named in a sentence about it: "Captions", "Editing techniques". */
export const seenKindWords = (of: SeenOf): string => (of === "composition" || of === "techniques" || of === "color" ? KIND_WORDS[of] : ROLE_WORDS[of]);
