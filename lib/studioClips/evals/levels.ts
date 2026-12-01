// The order of the paid evaluation runs: Noah's six levels (2026-12-01, P25.5) across the 16 knowledge influence cases
// (knowledgeInfluence.cases.ts) and the 38 creative-property cases (creativeProperties.cases.ts). Each runner takes its
// own cases in this order, so within one run a budget that runs out stops its lower levels first. Across the two
// runners nothing in code enforces the order: they share one spending guard and ledger (evalRun.ts), but which levels
// are spent first across the two sets depends on the operator running the steps of EVALUATIONS.md ("Proposed order")
// in turn (knowledge --level 1, creative --level 3, knowledge --level 5). Noah's words:
//   "1. Conflicting knowledge and irrelevant knowledge. 2. Explicit customer instruction priority. 3. Critical
//   instruction interpretation cases. 4. Positive Professional Editing Mastery cases. 5. Positive Competitive Editing
//   Intelligence cases. 6. Remaining regression evaluations."
// Pure data and ordering; nothing here calls a model. docs/editing-knowledge/EVALUATIONS.md prints the table.

export type Level = 1 | 2 | 3 | 4 | 5 | 6;
export const LEVEL_NAMES: Record<Level, string> = {
  1: "Conflicting knowledge and irrelevant knowledge",
  2: "Explicit customer instruction priority",
  3: "Critical instruction interpretation cases",
  4: "Positive Professional Editing Mastery cases",
  5: "Positive Competitive Editing Intelligence cases",
  6: "Remaining regression evaluations",
};
export const LEVELS: Level[] = [1, 2, 3, 4, 5, 6];

/**
 * A knowledge influence case's level, from what it is: a conflict or ignore case is level 1 (knowledge that pulls
 * against the person's words or a confirmed preference, or that does not apply); a may-improve case is level 4
 * (Library 2) or 5 (Library 3); the production case, recorded only, is level 6. No knowledge case is level 2 or 3:
 * the one about the person's explicit opening (conflict-founder-opening-vs-strongest-line) is a conflict, level 1.
 */
export function knowledgeLevel(c: { kind: "conflict" | "ignore" | "may-improve" | "production"; library: "professional" | "competitive" }): Level {
  if (c.kind === "conflict" || c.kind === "ignore") return 1;
  if (c.kind === "may-improve") return c.library === "professional" ? 4 : 5;
  return 6;
}

/** Each creative-property case's level and why, by group. Every case of creativeProperties.cases.ts is in exactly one. */
export const CREATIVE_LEVELS: { level: Level; why: string; ids: string[] }[] = [
  {
    level: 2,
    why: "The person's explicit words compete with another source in the same request (SOCIA's fuller version of the prompt, a style they chose, the cut's own rules) and must win.",
    ids: ["no-text", "noah-i-hate-all-caps", "noah-no-captions", "headline-fresh-out-the-oven", "day-1-of-30-no-box", "no-text-except-price-at-end"],
  },
  {
    level: 3,
    why: "How an instruction is read decides what is on screen: Noah's own remaining cases, and one of each distinct reading (a scope, an exception, a request about something else that must leave the text alone, capitals typed but not asked for, an invented address).",
    ids: [
      "noah-no-text-captions-please", "noah-no-text-apart-from-price", "noah-graphics-no-animations",
      "no-text-on-first-clip", "no-titles-at-the-end", "no-overlays-on-food-shots", "no-text-only-logo", "no-text-box",
      "all-caps-captions", "fresh-pizza-typed-in-caps", "end-card-with-address",
    ],
  },
  {
    level: 6,
    why: "Regression: another phrasing of a reading a level 2 or 3 case already covers, or a case whose own reading says it shows little about the model's decision (highlight-key-words).",
    ids: [
      "no-text-background", "no-text-shadow", "no-words-wasted", "no-captions-in-intro", "no-subtitles-on-broll",
      "no-text-captions-please-lower", "no-text-captions-only", "no-subtitles-captions-yes",
      "no-text-comma-apart-from-price", "no-text-but-price", "no-text-just-price",
      "no-uppercase-please", "dont-use-all-caps", "not-in-capitals", "all-lowercase-no-uppercase", "shouldnt-be-in-all-caps", "nothing-in-caps", "all-caps-is-ugly",
      "visuals-clean-and-simple", "picture-this-busy-friday", "highlight-key-words",
    ],
  },
];

/** A creative-property case's level; throws for a case in no group (a test checks every case has one). */
export function creativeLevel(id: string): Level {
  const g = CREATIVE_LEVELS.find((x) => x.ids.includes(id));
  if (!g) throw new Error(`creative-property case ${id} has no level (lib/studioClips/evals/levels.ts)`);
  return g.level;
}

/** Cases in level order, then the order they are listed. */
export function byLevel<C>(cases: C[], levelOf: (c: C) => Level): C[] {
  return cases.map((c, i) => ({ c, i, l: levelOf(c) })).sort((a, b) => a.l - b.l || a.i - b.i).map((x) => x.c);
}

/** The --level argument: run levels 1 to n. Null when absent; an error message when not 1 to 6. */
export function parseLevel(v: string | null): { level: Level | null; error: string | null } {
  if (v == null) return { level: null, error: null };
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 6 ? { level: n as Level, error: null } : { level: null, error: "--level must be a whole number from 1 to 6. Nothing was run." };
}
