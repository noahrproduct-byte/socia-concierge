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
//   - The kept parts are all true TOGETHER of real videos. Each part is usual
//     over the videos it was counted in, and those differ from part to part
//     (a typeface's name is read in fewer videos than its kind; one video
//     tells the colour grade and not the strength of colour). Left at that, a
//     value could hold "sans serif" beside the name of a serif face, or
//     "black and white" beside "vivid", that no video has. So parts are taken
//     in order of how many videos agree on them (most first; ties in the
//     parts' own order), and a part is kept only while at least
//     SEEN_RULE.together videos agree on it AND on every part kept before it.
//     A part that would leave fewer is left out, and says so. The finding
//     says how many videos have every kept part (`together`). This is about
//     which videos agree, not about what the words mean: where a model says
//     two things of one video that sit oddly together, both are what it said
//     of that video, and they are kept.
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
//   - `count`, the number kept with an answer as how many videos stood
//     behind it, is the FEWEST videos any kept part was counted in, so it
//     never overstates. The confidence word is the weakest of the kept
//     parts'.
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
  /** For a part with a usual value that is not kept: why, in a sentence. Null for a kept part and for one with no usual value. */
  why: string | null;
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
  /** How many videos agree with every kept part at once; 0 when none is kept. Never under SEEN_RULE.together for a finding that can be answered. */
  together: number;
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
const part = (p: Counted, label: string, words: string | null, kept: boolean, why: string | null = null): SeenPart => ({
  property: p.property, label, usual: p.usual, value: p.value, words: words != null && isClose(p) ? `close to ${words}` : words, close: isClose(p), seen: p.seen, of: p.of, confidence: p.confidence, says: p.says,
  agreeing: p.agreeing, differing: p.differing, recent: p.recent, kept, why: kept ? null : why,
});

export const SEEN_RULE = {
  /** The fewest videos that must agree with every kept part at once. One video's look is one observation, not a pattern. */
  together: 2,
} as const;

/** Why a part with a usual value is not in the answer, as the row says it. */
export const SEEN_WHY = {
  notTogether: `Left out of the answer: fewer than ${SEEN_RULE.together} videos have it together with the parts that are in it.`,
  noOwner: (owner: string) => `Left out of the answer: it is the colour of ${owner}, which is not in the answer with a value that has a colour.`,
} as const;

/** A colour that belongs to something: the property it belongs to, the values of that property that have a colour, and what it is called. */
const NEEDS: Record<string, { parent: string; when: readonly string[]; owner: string }> = {
  outlineColor: { parent: "outline", when: ["thin", "thick"], owner: "an outline" },
  backgroundColor: { parent: "background", when: ["box", "pill", "band", "per_line"], owner: "a background" },
  highlightColor: { parent: "highlight", when: ["color", "background"], owner: "a highlight" },
};

type Candidate = { key: string; value: string; agreeing: readonly string[] };
/**
 * Which of the parts that have a usual value are kept, and the videos that agree with all of them (see the header).
 * Parts that belong to nothing first, most agreeing videos first; then the colours that belong to something, each
 * only where its owner was kept with a value that has a colour. Deterministic: ties keep the order given.
 */
function choose(cands: Candidate[]): { kept: Set<string>; why: Map<string, string>; together: string[] } {
  const kept = new Set<string>();
  const why = new Map<string, string>();
  const valueOf = new Map(cands.map((c) => [c.key, c.value]));
  let together: string[] | null = null;
  const order = (xs: Candidate[]) => xs.map((c, i) => ({ c, i })).sort((a, b) => b.c.agreeing.length - a.c.agreeing.length || a.i - b.i).map((x) => x.c);
  const take = (c: Candidate) => {
    const both: string[] = together === null ? Array.from(new Set(c.agreeing)) : together.filter((id) => c.agreeing.includes(id));
    if (both.length < SEEN_RULE.together) { why.set(c.key, SEEN_WHY.notTogether); return; }
    kept.add(c.key);
    together = both;
  };
  for (const c of order(cands.filter((x) => !NEEDS[x.key]))) take(c);
  for (const c of order(cands.filter((x) => NEEDS[x.key]))) {
    const need = NEEDS[c.key];
    if (!kept.has(need.parent) || !need.when.includes(valueOf.get(need.parent) ?? "")) { why.set(c.key, SEEN_WHY.noOwner(need.owner)); continue; }
    take(c);
  }
  return { kept, why, together: together ?? [] };
}

type Built = { parts: SeenPart[]; inner: Record<string, unknown>; together: number };

/** One kind of text: its parts, and the value of the kept ones as the schema's place holds it. */
function textFinding(of: SeenOf, patterns: TextPattern[]): Built {
  const found = TEXT_PROPERTIES.flatMap((prop) => { const p = patterns.find((x) => x.property === prop.key); return p ? [{ prop, p }] : []; });
  const chosen = choose(found.filter(({ p }) => p.usual && p.value != null).map(({ prop, p }) => ({ key: prop.key, value: p.value!, agreeing: p.agreeing })));
  const parts: SeenPart[] = [];
  const inner: Record<string, unknown> = {};
  const font: Record<string, string> = {};
  for (const { prop, p } of found) {
    const has = p.usual && p.value != null;
    const kept = chosen.kept.has(prop.key);
    parts.push(part(p, prop.what, has ? valueWords(p.value!, prop) : null, kept, chosen.why.get(prop.key) ?? null));
    if (!kept) continue;
    if (prop.key.startsWith("font.")) font[prop.key.slice(5)] = p.value!;
    else inner[prop.key] = p.value!;
  }
  if (Object.keys(font).length) inner.font = font;
  return { parts, inner, together: chosen.together.length };
}

/** One of the three things a look says of the picture. */
function visualFinding(kind: "composition" | "techniques" | "color", patterns: VisualPattern[]): Built {
  const props: readonly (Words & { key: string; sighting?: boolean })[] = kind === "composition" ? COMPOSITION_PROPERTIES : kind === "techniques" ? TECHNIQUES_PROPERTIES : COLOR_PROPERTIES;
  const found = props.flatMap((prop) => { const p = patterns.find((x) => x.property === prop.key); return p ? [{ prop, p }] : []; });
  // A graphic's usual value is "seen" or nothing (./visualPatterns.ts): it can be kept only where it was seen.
  const chosen = choose(found.filter(({ prop, p }) => p.usual && p.value != null && (!prop.sighting || p.value === SEEN)).map(({ prop, p }) => ({ key: prop.key, value: p.value!, agreeing: p.agreeing })));
  const parts: SeenPart[] = [];
  const inner: Record<string, unknown> = {};
  const graphics: string[] = [];
  for (const { prop, p } of found) {
    const kept = chosen.kept.has(prop.key);
    parts.push(part(p, prop.what, p.usual && p.value != null ? visualValueWords(p.value, prop) : null, kept, chosen.why.get(prop.key) ?? null));
    if (!kept) continue;
    if (prop.sighting) graphics.push(prop.key.slice("graphics.".length));
    else if (prop.key === "palette.main") inner.mainColor = p.value!;
    else inner[prop.key] = p.value!;
  }
  if (graphics.length) inner.graphics = graphics;
  return { parts, inner, together: chosen.together.length };
}

/** "the weight is bold (5 of 6 videos)"; a graphic: "a logo or watermark was seen (3 of 4 videos)". */
const partLine = (p: SeenPart): string => `${p.label} ${p.value === SEEN ? "was" : "is"} ${p.words} (${p.seen} of ${p.of} videos)`;

/**
 * The kept parts in one line, never longer than SEEN_SAYS_MAX: parts are added whole while they fit, and where some
 * do not, how many were left out of the line is said (they are still in the value). With `together`, the line ends
 * with how many videos have every kept part at once.
 */
export function seenSays(name: string, kept: SeenPart[], together?: number): string {
  if (!kept.length) return `${name}: ${SEEN_NOTHING_KEPT.charAt(0).toLowerCase()}${SEEN_NOTHING_KEPT.slice(1)}`;
  const lead = `${name}: `;
  const lines = kept.map(partLine);
  const tail = together != null && kept.length > 1 ? ` ${together} videos agree on all of these.` : "";
  let n = lines.length;
  const text = (k: number) => `${lead}${lines.slice(0, k).join("; ")}${k < lines.length ? `; and ${lines.length - k} more, counted the same way` : ""}.${tail}`;
  while (n > 1 && text(n).length > SEEN_SAYS_MAX) n--;
  return text(n);
}

function finding(of: SeenOf, built: Built): SeenFinding | null {
  if (!built.parts.length) return null;
  const path = SEEN_PATH[of];
  const [section, leaf] = path.split(".");
  // The schema has the last word: a value it would refuse is no value, and then nothing can be answered.
  const parsed = Object.keys(built.inner).length ? styleSpec.safeParse({ [section]: { [leaf]: built.inner } }) : null;
  const value = parsed?.success ? parsed.data : null;
  const parts = value ? built.parts : built.parts.map((p) => ({ ...p, kept: false }));
  const together = value ? built.together : 0;
  const kept = parts.filter((p) => p.kept);
  return {
    path, of, what: SEEN_NAMES[of], status: "observed", usual: kept.length > 0, value, parts,
    count: kept.length ? Math.min(...kept.map((p) => p.of)) : 0, together, confidence: weakest(kept.map((p) => p.confidence)), rule: SEEN_CONFIDENCE[weakest(kept.map((p) => p.confidence))],
    says: seenSays(SEEN_NAMES[of], kept, together),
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
