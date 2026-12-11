// Every sentence the learning work says to a customer (My editing style, "From your own edits"; and the answers of
// app/api/editing-dna/learned). Pure. Sentence case, plain verbs, no dashes as punctuation. A count always comes with
// the number it is out of; a result is always said as seen together, never as a cause.

import type { FeedbackKind } from "@/lib/editingDna/feedback";
import { fmtMultiplier } from "@/lib/multiplier";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const listed = (xs: readonly string[]): string => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const sentenceCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const LEARNED_WORDS = {
  title: "From your own edits",
  lead: "SOCIA counts the changes you make by hand to the cuts it makes. A change you make to the same value on at least 3 cuts, and on at least 3 in 5 of the cuts counted, is offered here. Nothing changes until you say yes, and a yes is used only once your editing style is confirmed.",
  yes: "Make it my style",
  no: "Do not offer this again",
  /** Said once a proposal is dismissed. */
  dismissed: "Dismissed. SOCIA will not offer this change again.",
  /** A proposal that is no longer offered when the answer arrives (the counts moved, or it was answered elsewhere). */
  gone: "This is no longer offered. Load the page again.",
  resultsTitle: "How your posts did",
  resultsLead: "Posts made from SOCIA's cuts, by what SOCIA decided on each cut, against this account's usual. These are things seen together on your posts. They do not show that a choice caused a result, and nothing here changes a cut.",
  why: "What these counts rest on",
} as const;

/**
 * Said on a proposal where a preference of the customer's own stands in the way: yes is not offered (the server would
 * refuse it), and their preference is named. Begins as lib/editingDna/answers.ts ALREADY_YOURS does (./words.test.ts).
 */
export const ownBlocks = (name: string): string => `You already have a preference of your own about this ("${name}"). Change or remove that one first if you want this instead.`;

/**
 * What a cut must have for a thing to be counted on it (./fromEdits.ts rule 2: lib/editingDna/feedback.ts
 * FEEDBACK_THINGS `read` is not empty), said after "that had". Every thing with a style path has one.
 */
export const HAD_WORDS: Partial<Record<FeedbackKind, string>> = {
  font: "a style set", text_background: "a style set", brand_colour: "a style set", caption_style: "a style set",
  caption_position: "a style set", caption_size: "a style set", caption_highlight: "a style set",
  caption_font: "a font set for the captions", caption_animation: "a way set for the captions to come in",
  transitions: "more than one shot", length: "at least one shot",
};

type Counted = { kind: FeedbackKind; thing: string; toWords: string; cuts: number; of: number; everyCut: boolean };
/** Which cuts were counted: the last ones changed by hand, or (where a newer one was left out for not having the thing) those that had it. */
const countedCuts = (p: Counted): string => `the last ${plural(p.of, "cut")} you changed by hand${p.everyCut ? "" : ` that had ${HAD_WORDS[p.kind] ?? "this"}`}`;

/**
 * "You changed where the captions sit to the top in 4 of the last 5 cuts you changed by hand.", or, where the counted
 * cuts are not simply the last ones changed by hand, "... in 3 of the last 3 cuts you changed by hand that had a style set."
 */
export const proposalSays = (p: Counted): string => `You changed ${p.thing} to ${p.toWords} in ${p.cuts} of ${countedCuts(p)}.`;

/** "SOCIA had set it to the bottom on 3 cuts and lower down on 1 cut." Values the cut did not have are said apart. */
export function proposalFrom(from: readonly { words: string | null; cuts: number }[]): string {
  const set = from.filter((f) => f.words !== null);
  const none = from.filter((f) => f.words === null).reduce((n, f) => n + f.cuts, 0);
  const parts = [set.length ? `SOCIA had set it to ${listed(set.map((f) => `${f.words} on ${plural(f.cuts, "cut")}`))}` : "", none ? `${plural(none, "cut")} had none set` : ""].filter(Boolean);
  return `${sentenceCase(parts.join("; "))}.`;
}

/**
 * The proposal's name once saved as a preference: what it is and the value chosen, then the counts it rests on. At
 * most 120 characters. The value is never cut to make room for the counts: the fullest true form of the counts that
 * fits beside the whole value is used (the sentence's own words; then "n of m cuts counted"; then none).
 */
export const proposalName = (p: Counted): string => {
  const head = `${sentenceCase(p.thing.replace(/^the /, ""))}: ${p.toWords}`;
  const tails = [` (${p.cuts} of ${countedCuts(p)})`, ` (${p.cuts} of ${p.of} cuts counted)`, ""];
  const tail = tails.find((t) => head.length + t.length <= 120) ?? "";
  return `${head.slice(0, 120 - tail.length)}${tail}`;
};

/** A remembered change's name: what it is, as the editor names it. */
export const rememberedName = (thing: string, words: string): string => `${sentenceCase(thing.replace(/^the /, ""))}: ${words}`.slice(0, 120);

/**
 * One finding from results, in words: both groups with their numbers and sizes, then how the posts that used it did
 * against the account's usual, then that this was seen together and does not show a cause.
 */
export function resultLine(e: { posts: number; median: number; rest: { posts: number; median: number }; sampleSize: number; direction: "better" | "worse" | "usual"; smallSample: boolean }): { counts: string; direction: string; caution: string } {
  return {
    counts: `${plural(e.posts, "post")} whose cut had this did ${fmtMultiplier(e.median)} your usual (the median), against ${fmtMultiplier(e.rest.median)} for the ${plural(e.rest.posts, "post")} whose cut did not. Out of ${plural(e.sampleSize, "settled post")} with a record of how their cut was decided.`,
    direction: e.direction === "better" ? "These posts did better than usual." : e.direction === "worse" ? "These posts did worse than usual." : "These posts did as well as usual.",
    caution: `Seen together on your posts; this does not show that the choice caused it.${e.smallSample ? " A small sample: read it as a hint." : ""}`,
  };
}

/** What the results rest on, and what was left out: never a zero for something that was not counted. */
export function resultsNotes(c: { published: number; settled: number; withRecord: number; noRecord: number }): string[] {
  const out = [`${plural(c.published, "post")} made from SOCIA's cuts ${c.published === 1 ? "has" : "have"} been published; ${c.settled} of them ${c.settled === 1 ? "has" : "have"} results that have settled (3 days after posting, against the account's own median).`];
  if (c.noRecord > 0) out.push(`${plural(c.noRecord, "settled post")} came from a cut with no record of how it was decided, so ${c.noRecord === 1 ? "it is" : "they are"} not counted.`);
  out.push("A choice is listed only where at least 2 posts had it and at least 2 did not, and one group's median is at least a quarter higher than the other's.");
  return out;
}

/** What "remember this" and the answers say when they refuse. */
export const REMEMBER_NOTES = {
  noPlace: (thing: string) => `SOCIA's editing style has no place for ${thing}, so it can't be remembered.`,
  noValue: (thing: string) => `This cut has no ${thing.replace(/^the /, "")} to remember.`,
  cannotKeep: (thing: string, words: string) => `SOCIA's editing style can't keep ${thing} as ${words} yet, so nothing was saved.`,
  noCut: "That cut is not part of this brand.",
  /** One project's instruction already says something about the same thing. Their own words are named back to them. */
  projectHas: (name: string) => `This project already has an instruction of your own about this ("${name}"). Remove that one first.`,
  savedBrand: "Saved as your style. It is in your preferences now.",
  savedProject: "Saved for this project only. It is in your preferences now.",
  projectOnly: "It is used for this project's videos only.",
  /** The cut as stored no longer has the value the prompt showed (a later save changed it): nothing is saved. */
  changed: (thing: string) => `${sentenceCase(thing.replace(/^the /, ""))} changed after you were asked, so nothing was saved. Save and choose again.`,
  /** Said beside the prompt while the cut has unsaved changes to the thing, or is being saved: what is remembered is the cut as saved. */
  saveFirst: "Save your changes first. What is remembered is the cut as saved.",
} as const;

/**
 * Proposals from the Reels the person chose as examples (./fromReferences.ts), shown as their own group under
 * "From your own edits". What they rest on is a model's reading of still frames, so that is said every time.
 */
export const REFERENCE_WORDS = {
  title: "From the Reels you chose",
  lead: "SOCIA looked at still frames of the Reels you chose as examples. Where at least 3 of them look the same way, it is offered here. This is a model's reading of still frames, not a measurement. Nothing changes until you say yes, and a yes is used only once your editing style is confirmed.",
  dismissed: "Dismissed. SOCIA will not offer this again.",
} as const;

type FromReels = { label: string; words: string; references: number; of: number };
const reelsCounted = (p: FromReels): string => `${p.references} of the ${plural(p.of, "Reel")} you chose that SOCIA could look at`;

/** "Where the captions sit: the top, in 3 of the 4 Reels you chose that SOCIA could look at." */
export const referenceSays = (p: FromReels): string => `${sentenceCase(p.label)}: ${p.words}, in ${reelsCounted(p)}.`;

/** Where it came from, with the lowest confidence the model gave among those Reels. */
export const referenceFrom = (confidence: string): string => `As a model saw them in still frames, not measured. The lowest confidence it gave among these Reels: ${confidence}.`;

/** The proposal's name once saved as a preference, at most 120 characters; the value is never cut for the counts. */
export const referenceName = (p: FromReels): string => {
  const head = `${sentenceCase(p.label)}: ${p.words}`;
  const tail = [` (${p.references} of ${p.of} Reels you chose)`, ""].find((t) => head.length + t.length <= 120) ?? "";
  return `${head.slice(0, 120 - tail.length)}${tail}`;
};
