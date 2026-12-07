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
//     N of M, sentence, confidence and videos, exactly as it was counted. No
//     part's count is used for another part or for the whole: the parts were
//     counted over different videos. The whole has a count of its own, worked
//     out from the videos themselves (below).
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
//   - The answer AS A WHOLE is counted by the same rule as any one pattern
//     (./patterns.ts PATTERN_RULE). Each part is usual over the videos it
//     was counted in, and those differ from part to part (a typeface's name
//     is read in fewer videos than its kind; one video tells the colour grade
//     and not the strength of colour). Left at that, a value could hold
//     "sans serif" beside the name of a serif face that no video has, and a
//     look called consistent could be one that two videos in ten have. So
//     for a set of parts: M is the videos that tell EVERY part of it, N the
//     videos that agree on every part of it, and the set stands only with M
//     at least PATTERN_RULE.minVideos and N at least PATTERN_RULE.usualShare
//     of M. Its confidence word is PATTERN_RULE's, from that N and M.
//   - Which parts: first the parts that belong to nothing, then the colours
//     that belong to something (an outline's, a background's, a
//     highlight's), each group with the part most videos agree on first and
//     ties in the parts' own order. A part is added when the set with it
//     still stands and has not gone from "five videos or more" to fewer (a
//     part told in three videos is not allowed to turn a look counted over
//     eight into one counted over three). A part not added is left out and
//     says why. This order is simple, not best: another choice can keep more
//     parts over as many videos, and nothing here looks for it.
//   - This is about which videos agree, not about what the words mean: where
//     a model says two things of one video that sit oddly together, both are
//     what it said of that video, and they are kept.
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
//   - `count` and `together` are that M and N for the kept parts. `count` is
//     what an answer keeps as how many videos stood behind it, as a measured
//     pattern's M is.
// Which parts are the customer's style (seenChoice, below): an answer of "that
// is my style" can hold all the kept parts or some of them. Some of them are
// counted by the same rule as the whole (M, N, stands), so a set of parts that
// too few videos have together is refused, and a colour that belongs to
// something is refused without that thing. All the kept parts give exactly the
// finding's own value, count and line. A "no" is always to the whole finding.
//
// What was HEARD in the brand's videos and how they are told (./toldPatterns.ts, heard step 2b) is appended to the
// nine as four more findings (seenFindingsFrom's third argument). They are counted there, by the same whole-finding
// rule (choose, below, is the one both use), and every field of theirs is final here. `from` says what each was
// found in. They are answered whole only: seenChoice refuses parts of one (docs/editing-knowledge/PERSONAL-DNA.md,
// "Heard in a brand's videos: counted and shown").
//
// What a confirmed finding does on a cut: for eight of the nine, nothing. The
// editor has no operation that takes a description in a look's words
// (lib/editingKnowledge/capabilities.ts look_as_seen), so it is kept in the
// profile, the customer is told it is "Learned and saved, but not yet
// supported by the editor", and nothing of it reaches a cut: what a
// preference says at these places is taken out before a cut's knowledge is put
// together (lib/editingKnowledge/retrieve.ts, conflicts.ts withoutSeen). The
// ninth is the captions: three of their parts name a choice the editor has a
// rule for, and those are carried over into the editor's own places where a
// cut's knowledge is put together (conflicts.ts SEEN_IN_EDITOR_TERMS,
// carriedFrom); the rest of the captions as seen reaches no cut either.

import { leaves, same } from "@/lib/editingKnowledge/conflicts";
import { SEEN_LEAVES, isFoundPath, styleSpec, type FoundFrom, type StyleSpec } from "@/lib/editingKnowledge/style";
import { PATTERN_RULE, confidenceOf, type PatternConfidence } from "./patterns";
import { ROLE_WORDS, TEXT_PROPERTIES, valueWords, type TextPattern, type TextPatterns } from "./textPatterns";
import { COLOR_PROPERTIES, COMPOSITION_PROPERTIES, KIND_WORDS, SEEN, TECHNIQUES_PROPERTIES, visualValueWords, type VisualPattern, type VisualPatterns } from "./visualPatterns";
import type { ToldOf, ToldPatterns } from "./toldPatterns";
import { SEEN_CHOICE, SEEN_NOTHING_KEPT } from "./words";

export type SeenOf = (typeof SEEN_LEAVES)[string]["of"];
/** The place each thing is kept at ("caption" → "captions.seen"). */
export const SEEN_PATH = Object.fromEntries(Object.entries(SEEN_LEAVES).map(([path, v]) => [v.of, path])) as Record<SeenOf, string>;
const TEXT_OF: readonly SeenOf[] = ["caption", "headline", "supporting", "label", "call_to_action", "end_card"];
/**
 * A place answered from what was found in the brand's videos, seen or heard (style.ts FOUND_LEAVES): made by answering
 * a finding, never written by hand, answered with yes or no. The four places for what was heard are held to exactly
 * what the nine are, so one test serves both.
 */
export const isSeenPath = (path: string): boolean => isFoundPath(path);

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
  /** For a colour that belongs to something (an outline's, a background's, a highlight's): the property it belongs to ("outline"). It can be in an answer only with that one. Null for every other part. */
  owner: string | null;
};

export type SeenFinding = {
  /** The place an answer is kept at: "captions.seen". */
  path: string;
  /** What it is about: one of the nine things a look sees, or one of the four found in what was heard (./toldPatterns.ts). */
  of: SeenOf | ToldOf;
  /** What it was found in (style.ts FOUND_LEAVES): "look" for the nine; "transcript" or "both" for the four from what was heard. */
  from: FoundFrom;
  /** The finding's name, and the name of the preference an answer makes. */
  what: string;
  /** Observed, and not confirmed by anyone: it reaches no cut. */
  status: "observed";
  /** At least one part is kept, so there is something to say yes or no to. */
  usual: boolean;
  /** The preference a yes would save: the kept parts, in the look's own words. Null when no part is kept. */
  value: StyleSpec | null;
  parts: SeenPart[];
  /** M of the whole: the videos that tell every kept part; 0 when none is kept. */
  count: number;
  /** N of the whole: the videos that agree on every kept part; 0 when none is kept. At least three in five of `count` for a finding that can be answered. */
  together: number;
  /** The confidence word of the whole, by PATTERN_RULE from `together` and `count`; "low" when none is kept. */
  confidence: PatternConfidence;
  /** What that confidence word rests on (SEEN_CONFIDENCE). */
  rule: string;
  /** The kept parts with their counts in one line, at most SEEN_SAYS_MAX characters; where nothing is kept, that is said. */
  says: string;
};

export type SeenFindings = {
  /** The brand's own videos that count and were looked at: for the text on screen, and for composition, techniques or colour. */
  looked: { text: number; visual: number };
  /** The nine from what a look saw, then (where `heard` is given) the four from what was heard, each with its `from`. */
  findings: SeenFinding[];
  /** What has no pattern and why, and what the counts rest on, in the counting modules' own words. A look's only. */
  notes: string[];
  /**
   * What was heard, where it was counted (./toldPatterns.ts): the brand's own videos that count and have a transcript
   * (`videos`), of those the ones whose words are taken as said (`said`) and those with a reading of how they are told
   * that is counted (`told`), and that count's own notes. Absent where it was not counted (a kind's findings).
   */
  heard?: { videos: number; said: number; told: number; notes: string[] };
};


type Words = { what: string; words?: Readonly<Record<string, string>> };

/**
 * What a finding's confidence word rests on. It is the word of the whole answer, by the rule every pattern has
 * (./patterns.ts confidenceOf), from the videos that tell every kept part and those that agree on all of them. A
 * finding that can be answered has at least three in five agreeing, so "low" is only ever "fewer than five videos".
 * These are counts of what a model said it saw, so none says "measured".
 */
export const SEEN_CONFIDENCE: Record<PatternConfidence, string> = {
  high: `At least ${PATTERN_RULE.high.videos} of the brand's own videos tell every part in the answer, and at least three in four of them agree on all of it.`,
  medium: `At least ${PATTERN_RULE.medium.videos} of the brand's own videos tell every part in the answer, and at least three in five of them agree on all of it.`,
  low: `Fewer than ${PATTERN_RULE.medium.videos} of the brand's own videos tell every part in the answer.`,
};

type Counted = Pick<TextPattern | VisualPattern, "property" | "usual" | "value" | "seen" | "of" | "confidence" | "says" | "agreeing" | "differing" | "recent" | "counts">;
/** The usual colour stands for a group of colours close to one another: fewer videos have that very colour than are counted as agreeing. */
const isClose = (p: Counted): boolean => p.usual && p.value != null && /^#[0-9a-fA-F]{6}$/.test(p.value) && (p.counts.find((c) => c.value.toLowerCase() === p.value!.toLowerCase())?.videos ?? p.seen) < p.seen;
const part = (p: Counted, label: string, words: string | null, kept: boolean, why: string | null = null): SeenPart => ({
  property: p.property, label, usual: p.usual, value: p.value, words: words != null && isClose(p) ? `close to ${words}` : words, close: isClose(p), seen: p.seen, of: p.of, confidence: p.confidence, says: p.says,
  agreeing: p.agreeing, differing: p.differing, recent: p.recent, kept, why: kept ? null : why, owner: Object.hasOwn(NEEDS, p.property) ? NEEDS[p.property].parent : null,
});

/** Why a part with a usual value is not in the answer, as the row says it. */
export const SEEN_WHY = {
  notTogether: "Left out of the answer: too few videos have it together with the parts that are in it.",
  noOwner: (owner: string) => `Left out of the answer: it is the colour of ${owner}, which is not in the answer with a value that has a colour.`,
  refused: "Left out of the answer: the value could not be kept in the form SOCIA keeps what was seen.",
} as const;

/** A colour that belongs to something: the property it belongs to, the values of that property that have a colour, and what it is called. */
const NEEDS: Record<string, { parent: string; when: readonly string[]; owner: string }> = {
  outlineColor: { parent: "outline", when: ["thin", "thick"], owner: "an outline" },
  backgroundColor: { parent: "background", when: ["box", "pill", "band", "per_line"], owner: "a background" },
  highlightColor: { parent: "highlight", when: ["color", "background"], owner: "a highlight" },
};

type Candidate = { key: string; value: string; agreeing: readonly string[]; told: readonly string[] };
type Whole = { told: string[]; agree: string[] };
/** The whole of a set with one more part: the videos that tell every part, and those that agree on every part. */
const withPart = (w: Whole | null, c: Candidate): Whole => (w === null
  ? { told: Array.from(new Set(c.told)), agree: Array.from(new Set(c.agreeing)) }
  : { told: w.told.filter((id) => c.told.includes(id)), agree: w.agree.filter((id) => c.agreeing.includes(id)) });
/** Whether a whole stands by the rule every pattern has: enough videos tell all of it, and enough of those agree on all of it. */
export const stands = (w: Whole): boolean => w.told.length >= PATTERN_RULE.minVideos && w.agree.length / w.told.length >= PATTERN_RULE.usualShare;
/** The whole's confidence word, by the rule every pattern has. */
export const wholeConfidence = (told: number, agree: number): PatternConfidence => (told > 0 ? confidenceOf(told, agree / told) : "low");

/**
 * Which of the parts that have a usual value are kept, and the whole they make (see the header). Parts that belong
 * to nothing first, then the colours that belong to something (each only where its owner was kept with a value that
 * has a colour); in each group the part most videos agree on first, ties in the order given. Deterministic. The one rule
 * for a whole finding, from a look or from what was heard (./toldPatterns.ts calls it too; none of its parts belongs to
 * anything, so for it only the first group is ever met).
 */
export function choose(cands: Candidate[]): { kept: Set<string>; why: Map<string, string>; whole: Whole } {
  const kept = new Set<string>();
  const why = new Map<string, string>();
  const valueOf = new Map(cands.map((c) => [c.key, c.value]));
  let whole: Whole | null = null;
  const order = (xs: Candidate[]) => xs.map((c, i) => ({ c, i })).sort((a, b) => b.c.agreeing.length - a.c.agreeing.length || a.i - b.i).map((x) => x.c);
  const take = (c: Candidate) => {
    const next = withPart(whole, c);
    // With it the whole must still stand, and must not go from five videos or more to fewer: a part told in three
    // videos does not turn a look counted over eight into one counted over three.
    const thinner = whole !== null && whole.told.length >= PATTERN_RULE.medium.videos && next.told.length < PATTERN_RULE.medium.videos;
    if (!stands(next) || thinner) { why.set(c.key, SEEN_WHY.notTogether); return; }
    kept.add(c.key);
    whole = next;
  };
  for (const c of order(cands.filter((x) => !NEEDS[x.key]))) take(c);
  for (const c of order(cands.filter((x) => NEEDS[x.key]))) {
    const need = NEEDS[c.key];
    if (!kept.has(need.parent) || !need.when.includes(valueOf.get(need.parent) ?? "")) { why.set(c.key, SEEN_WHY.noOwner(need.owner)); continue; }
    take(c);
  }
  return { kept, why, whole: whole ?? { told: [], agree: [] } };
}

type Built = { parts: SeenPart[]; inner: Record<string, unknown>; told: number; together: number };

/** The graphics: each is a property of its own ("graphics.logo_or_watermark"), kept in the value as one list. */
const SIGHTINGS: ReadonlySet<string> = new Set(TECHNIQUES_PROPERTIES.filter((p) => (p as { sighting?: boolean }).sighting).map((p) => p.key));
/**
 * The value of some parts as the schema's place holds it, in the parts' own order: a typeface's kind, width and name
 * inside `font`, each graphic seen in `graphics`, the main colour as `mainColor`, every other part under its own key.
 * One builder for the finding's kept parts and for any parts the customer keeps of them (seenChoice), so the two
 * cannot be put together differently.
 */
function innerOf(parts: readonly Pick<SeenPart, "property" | "value">[]): Record<string, unknown> {
  const inner: Record<string, unknown> = {};
  const font: Record<string, string> = {};
  const graphics: string[] = [];
  for (const { property, value } of parts) {
    if (value == null) continue;
    if (property.startsWith("font.")) font[property.slice(5)] = value;
    else if (SIGHTINGS.has(property)) graphics.push(property.slice("graphics.".length));
    else if (property === "palette.main") inner.mainColor = value;
    else inner[property] = value;
  }
  if (Object.keys(font).length) inner.font = font;
  if (graphics.length) inner.graphics = graphics;
  return inner;
}
/** The value at a place, checked by the schema: null where it is empty or the schema would refuse it. Shared with ./toldPatterns.ts. */
export function valueAt(path: string, inner: Record<string, unknown>): StyleSpec | null {
  if (!Object.keys(inner).length) return null;
  const [section, leaf] = path.split(".");
  const parsed = styleSpec.safeParse({ [section]: { [leaf]: inner } });
  return parsed.success ? parsed.data : null;
}

/** One kind of text: its parts, and the value of the kept ones as the schema's place holds it. */
function textFinding(of: SeenOf, patterns: TextPattern[]): Built {
  const found = TEXT_PROPERTIES.flatMap((prop) => { const p = patterns.find((x) => x.property === prop.key); return p ? [{ prop, p }] : []; });
  const chosen = choose(found.filter(({ p }) => p.usual && p.value != null).map(({ prop, p }) => ({ key: prop.key, value: p.value!, agreeing: p.agreeing, told: [...p.agreeing, ...p.differing] })));
  const parts: SeenPart[] = found.map(({ prop, p }) => {
    const has = p.usual && p.value != null;
    return part(p, prop.what, has ? valueWords(p.value!, prop) : null, chosen.kept.has(prop.key), chosen.why.get(prop.key) ?? null);
  });
  return { parts, inner: innerOf(parts.filter((p) => p.kept)), told: chosen.whole.told.length, together: chosen.whole.agree.length };
}

/** One of the three things a look says of the picture. */
function visualFinding(kind: "composition" | "techniques" | "color", patterns: VisualPattern[]): Built {
  const props: readonly (Words & { key: string; sighting?: boolean })[] = kind === "composition" ? COMPOSITION_PROPERTIES : kind === "techniques" ? TECHNIQUES_PROPERTIES : COLOR_PROPERTIES;
  const found = props.flatMap((prop) => { const p = patterns.find((x) => x.property === prop.key); return p ? [{ prop, p }] : []; });
  // A graphic's usual value is "seen" or nothing (./visualPatterns.ts): it can be kept only where it was seen.
  const chosen = choose(found.filter(({ prop, p }) => p.usual && p.value != null && (!prop.sighting || p.value === SEEN)).map(({ prop, p }) => ({ key: prop.key, value: p.value!, agreeing: p.agreeing, told: [...p.agreeing, ...p.differing] })));
  const parts: SeenPart[] = found.map(({ prop, p }) => part(p, prop.what, p.usual && p.value != null ? visualValueWords(p.value, prop) : null, chosen.kept.has(prop.key), chosen.why.get(prop.key) ?? null));
  return { parts, inner: innerOf(parts.filter((p) => p.kept)), told: chosen.whole.told.length, together: chosen.whole.agree.length };
}

/** "the weight is bold (5 of 6 videos)"; a graphic: "a logo or watermark was seen (3 of 4 videos)". */
const partLine = (p: SeenPart): string => `${p.label} ${p.value === SEEN ? "was" : "is"} ${p.words} (${p.seen} of ${p.of} videos)`;

/**
 * The kept parts in one line, never longer than SEEN_SAYS_MAX: parts are added whole while they fit, and where some
 * do not, how many were left out of the line is said (they are still in the value). With `whole`, and more than one
 * part, the line ends with the whole's own count.
 */
export function seenSays(name: string, kept: SeenPart[], whole?: { together: number; count: number }): string {
  if (!kept.length) return `${name}: ${SEEN_NOTHING_KEPT.charAt(0).toLowerCase()}${SEEN_NOTHING_KEPT.slice(1)}`;
  const lead = `${name}: `;
  const lines = kept.map(partLine);
  const tail = whole && kept.length > 1 ? ` ${whole.together} of the ${whole.count} videos that tell all of these agree on all of them.` : "";
  let n = lines.length;
  const text = (k: number) => `${lead}${lines.slice(0, k).join("; ")}${k < lines.length ? `; and ${lines.length - k} more, counted the same way` : ""}.${tail}`;
  while (n > 1 && text(n).length > SEEN_SAYS_MAX) n--;
  return text(n);
}

function finding(of: SeenOf, built: Built): SeenFinding | null {
  if (!built.parts.length) return null;
  const path = SEEN_PATH[of];
  // The schema has the last word: a value it would refuse is no value, and then nothing can be answered.
  const value = valueAt(path, built.inner);
  // Not reachable from what the counting gives (every value is from the look's own lists, which the schema's places
  // are made of); if it ever were, each part that would have been kept says that it was refused.
  const parts = value ? built.parts : built.parts.map((p) => ({ ...p, kept: false, why: p.kept ? SEEN_WHY.refused : p.why }));
  const [count, together] = value ? [built.told, built.together] : [0, 0];
  const kept = parts.filter((p) => p.kept);
  const confidence = kept.length ? wholeConfidence(count, together) : "low";
  return {
    path, of, from: "look", what: SEEN_NAMES[of], status: "observed", usual: kept.length > 0, value, parts,
    count, together, confidence, rule: SEEN_CONFIDENCE[confidence],
    says: seenSays(SEEN_NAMES[of], kept, { together, count }),
  };
}

const ROLE_OF: Record<string, SeenOf> = { caption: "caption", headline: "headline", supporting: "supporting", label: "label", call_to_action: "call_to_action", end_card: "end_card" };

/**
 * The findings from the patterns as they were counted. Pure; never throws. A kind of text or of picture with no
 * counted pattern has no finding: the counting modules' notes say why (too few videos, the model unsure).
 * `told`: what was heard, counted (./toldPatterns.ts). Its four findings are appended as they are (every field is
 * final), its counts and notes go in `heard`; none of it changes the nine.
 */
export function seenFindingsFrom(text: TextPatterns, visual: VisualPatterns, told?: ToldPatterns): SeenFindings {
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
  if (!told) return { looked: { text: text.looked, visual: visual.looked }, findings, notes };
  findings.push(...told.findings);
  return { looked: { text: text.looked, visual: visual.looked }, findings, notes, heard: { videos: told.heard, said: told.said, told: told.told, notes: told.notes } };
}

// --- Which parts are the customer's style ---------------------------------------------------------------------------

/** Some of a finding's kept parts, as an answer would keep them: the same fields a finding has for its whole. */
export type SeenChosen = { value: StyleSpec; parts: SeenPart[]; count: number; together: number; confidence: PatternConfidence; rule: string; says: string };
export type SeenChoice = ({ ok: true } & SeenChosen) | { ok: false; error: string };

/**
 * The parts the customer says are their style, of the finding as it stands. Pure.
 *   - at least one, each once, and each a part the finding keeps now (one it no longer keeps, or never had, means what
 *     was shown has changed: SEEN_CHOICE.moved);
 *   - a colour that belongs to something only together with that thing, with a value that has a colour;
 *   - the set is counted as the whole is (M the videos that tell every chosen part, N those that agree on all of them)
 *     and must stand by the same rule. A set of fewer parts can fail where the whole stands (fewer videos told, but
 *     a smaller share agreeing), and is then refused: it is not a look SOCIA found;
 *   - the value holds exactly the chosen parts, in the finding's order, put together by the finding's own builder and
 *     checked by the schema.
 * Every kept part gives exactly the finding's own value, count, together, confidence, rule and line.
 * A finding from what was heard (`from` not "look") is answered whole only: any choice of its parts is refused
 * (SEEN_CHOICE.wholeOnly). Its value is put together by ./toldPatterns.ts, not by the builder here.
 */
export function seenChoice(f: SeenFinding, properties: readonly string[]): SeenChoice {
  if (f.from !== "look") return { ok: false, error: SEEN_CHOICE.wholeOnly };
  if (!properties.length) return { ok: false, error: SEEN_CHOICE.none };
  if (new Set(properties).size !== properties.length) return { ok: false, error: SEEN_CHOICE.twice };
  const kept = f.parts.filter((p) => p.kept);
  if (properties.some((x) => !kept.some((p) => p.property === x))) return { ok: false, error: SEEN_CHOICE.moved };
  const parts = kept.filter((p) => properties.includes(p.property));
  for (const p of parts) {
    if (!p.owner) continue;
    const owner = parts.find((x) => x.property === p.owner);
    if (!owner || !NEEDS[p.property].when.includes(owner.value ?? "")) return { ok: false, error: SEEN_CHOICE.noOwner(p.property) };
  }
  let whole: Whole | null = null;
  for (const p of parts) whole = withPart(whole, { key: p.property, value: p.value ?? "", agreeing: p.agreeing, told: [...p.agreeing, ...p.differing] });
  if (!whole || !stands(whole)) return { ok: false, error: SEEN_CHOICE.notTogether };
  const value = valueAt(f.path, innerOf(parts));
  if (!value) return { ok: false, error: SEEN_CHOICE.refused };
  const [count, together] = [whole.told.length, whole.agree.length];
  const confidence = wholeConfidence(count, together);
  return { ok: true, value, parts, count, together, confidence, rule: SEEN_CONFIDENCE[confidence], says: seenSays(f.what, parts, { together, count }) };
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
/**
 * The parts a stored value at the finding's place holds, as the finding's property keys ("font.category",
 * "graphics.logo_or_watermark", "palette.main"), in the value's own order. Null where the value says nothing at that
 * place. A key the finding does not know is given back as it is (choosing it again is then refused). Pure.
 */
export function seenAnswerParts(f: Pick<SeenFinding, "path">, value: StyleSpec | null | undefined): string[] | null {
  const inner = leaves(value).get(f.path);
  if (!isRecord(inner)) return null;
  const out: string[] = [];
  for (const [k, v] of Object.entries(inner)) {
    if (k === "font" && isRecord(v)) out.push(...Object.keys(v).map((x) => `font.${x}`));
    else if (k === "graphics" && Array.isArray(v)) out.push(...v.map((g) => `graphics.${String(g)}`));
    else if (k === "mainColor") out.push("palette.main");
    else out.push(k);
  }
  return out;
}

/**
 * Whether a "that is my style" kept for this finding is still about it: its parts, chosen again from the finding as
 * it stands, give the very value it holds. An answer to all the parts the finding had then is the special case.
 * (A "no" is about the whole finding: ./answers.ts answerTo compares it with the whole value only.) Pure.
 */
export function seenStillGives(f: SeenFinding, value: StyleSpec | null | undefined): boolean {
  // Answered whole only: about the finding while it holds the very value.
  if (f.from !== "look") return f.usual && f.value != null && same(f.value, value);
  const parts = seenAnswerParts(f, value);
  if (!parts || !f.usual) return false;
  const again = seenChoice(f, parts);
  return again.ok && same(again.value, value);
}

/** How a kind is named in a sentence about it: "Captions", "Editing techniques". */
export const seenKindWords = (of: SeenOf): string => (of === "composition" || of === "techniques" || of === "color" ? KIND_WORDS[of] : ROLE_WORDS[of]);
