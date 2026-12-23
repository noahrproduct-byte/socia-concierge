// Words the customer reads, without the codes the model is given for its own bookkeeping: an experiment's id
// ("emw1c21u00", lib/strategy.ts newId) and the numbers of cited posts ("[P13]" for the account's own, "[R2]" for a
// niche Reel, lib/planEvidenceFormat.ts; "[F2]" for a stored finding, lib/intel/findingUse.ts). Seen live in real plans, 2026-12-20. A code beside words that already name
// the post is dropped; one standing for the post becomes the post's own words, or "an earlier post". Safe to run
// again on its own result. Pure and client-safe.
import type { Deliverable } from "./schema";
import type { OwnPostRef } from "./planEvidenceFormat";

const EXPERIMENT = "\\[?\\be[0-9a-z]{8}\\d{1,2}\\b\\]?";
const TESTS = new RegExp(`\\b(tests?|testing)\\s+(?:the\\s+)?(?:running\\s+)?experiment\\s+${EXPERIMENT}`, "gi");
const ALONE = new RegExp(`(?:\\b(?:the\\s+)?(?:running\\s+)?experiment\\s+)?${EXPERIMENT}`, "gi");
/** "a test in your strategy test 2 of 3": which post of the test it is, said once. */
const NTH = /\b(?:part of )?a test in your strategy[,:;]?\s*\(?((?:test|post) \d+ of \d+)\)?/gi;

const CODE = "[PR]\\d{1,2}";
// A stored finding's id ("[F2]", lib/intel/findingUse.ts) is a code only in brackets: "F1" alone may be a car or a lens.
const IN_BRACKETS = "[PRF]\\d{1,2}";
const JOIN = "\\s*(?:,\\s*(?:and\\s+)?|and\\s+|&\\s*|to\\s+|-\\s*)";
const BRACKETED = `\\[\\s*${IN_BRACKETS}(?:${JOIN}${IN_BRACKETS})*\\s*\\]`;
const seq = (unit: string) => `(?:${unit})(?:${JOIN}(?:${unit}))*`;
const PATTERNS = [BRACKETED, `${BRACKETED}|\\b${CODE}\\b`].map((unit) => ({
  inParens: new RegExp(`\\s*\\(\\s*${seq(unit)}\\s*\\)`, "g"),
  run: new RegExp(`(\\s*)(${seq(unit)})(\\s*)`, "g"),
}));

// Before a code: a word that doesn't name anything, so the code (or what follows it) has to.
const LEADS = /^(?:a|an|the|your|our|and|or|but|with|of|on|in|at|from|by|for|to|as|than|like|about|against|vs\.?|versus|near|after|before|around|over|under|between|beside|besides|beyond|above|below|into|onto|through|since|without|within|including|except|unlike|per|so|then|when|where|whether|if|that|because|while|both|see|only|was|is|are|were|shows?|beats?|matches|repeats?)$/i;
// After a code: the code was the subject, or stood alone.
const CARRIES_ON = /^(?:and|or|but|at|with|of|on|in|by|from|for|to|as|than|against|vs\.?|which|that|who|is|are|was|were|has|have|had|did|does|do|got|gets|reached|reaches|earned|drew|made|took|shows?|showed|names|named|ranks?|ranked|beat|beats|came|comes|kept|fell|sits|led|won|lost|pulled|brought|stands|stood|performed|outperformed|averaged|hit|ran|alone|also|still|already|both|all|each|repeats?)\b/i;

const clipTitle = (t: string) => (t.length <= 44 ? t : `${t.slice(0, 44).replace(/\s+\S*$/, "")}…`);

type Options = {
  /** Only codes in brackets are codes: for words that may name a product ("P30"). */
  bracketedOnly?: boolean;
  /** The account's own posts by code, so a code becomes the post's own words. */
  names?: ReadonlyMap<string, string>;
  /** Codes left as they are: the page lists these beside the text. */
  keep?: ReadonlySet<string>;
};

function named(ids: string[], names: Options["names"]): string {
  const own = ids.filter((i) => i[0] === "P"), learned = ids.filter((i) => i[0] === "F").length, niche = ids.length - own.length - learned;
  if (ids.length === 1) {
    const title = names?.get(ids[0]);
    return title ? `your post “${clipTitle(title)}”` : own.length ? "an earlier post" : learned ? "a pattern SOCIA found" : "a Reel in your niche";
  }
  return [own.length ? (own.length > 1 ? "earlier posts" : "an earlier post") : null, niche ? (niche > 1 ? "Reels in your niche" : "a Reel in your niche") : null, learned ? (learned > 1 ? "patterns SOCIA found" : "a pattern SOCIA found") : null].filter(Boolean).join(" and ");
}

const capital = (s: string) => s.replace(/^(\W*)([a-z])/, (_m, a: string, b: string) => a + b.toUpperCase());

function withoutCodes(text: string, o: Options): string {
  const { inParens, run } = PATTERNS[o.bracketedOnly ? 0 : 1];
  const idsOf = (s: string) => s.match(new RegExp(IN_BRACKETS, "g")) ?? [];
  const kept = (ids: string[]) => Boolean(o.keep && ids.every((i) => o.keep!.has(i)));
  let out = "", at = 0;
  const src = text.replace(inParens, (m) => (kept(idsOf(m)) ? m : ""));
  for (const m of src.matchAll(run)) {
    const ids = idsOf(m[2]);
    if (kept(ids)) continue;
    out += src.slice(at, m.index);
    at = m.index + m[0].length;
    const rest = src.slice(at);
    const starts = !out.trim() || /[.!?]["”’']?$/.test(out.trimEnd());
    const last = out.match(/([\p{L}\p{N}]+[.]?|["”’')%])$/u)?.[1];
    // "your catering Reel [P17] (12,997 views)": the words before it are the name.
    const namedBefore = Boolean(last) && !LEADS.test(last!) && !starts;
    // "[P13] 'Square pie. Cut fresh.' reached": the words after it are.
    const namedAfter = !namedBefore && /^["“‘'\p{L}]/u.test(rest) && !/^['’]s\b/.test(rest) && !CARRIES_ON.test(rest);
    if (namedBefore) { out += /^[\p{L}\p{N}"“‘'(]/u.test(rest) ? " " : ""; continue; }
    if (namedAfter) {
      out += m[1];
      if (starts) { const first = rest.match(/^\S+/)?.[0] ?? ""; out += capital(first); at += first.length; }
      continue;
    }
    let name = named(ids, o.names);
    // "the [P3]", "your [P3]": the word is there already.
    const article = out.match(/\b(a|an|the|your|our)$/i);
    if (article) {
      const own = name.startsWith("your post “");
      if (own || /^an?$/i.test(article[1])) out = out.slice(0, -article[1].length);
      else name = name.replace(/^an? /, "");
    }
    out += m[1] + (starts ? capital(name) : name) + (m[3] || (/^[\p{L}\p{N}(]/u.test(rest) ? " " : ""));
  }
  return out + src.slice(at);
}

/** The words anyone can read: every internal code dropped, or replaced by what it stands for. */
export function plainReason(text: string, opts: Options = {}): string {
  const t = text
    .replace(TESTS, (m) => (/^[A-Z]/.test(m) ? "Part of a test in your strategy" : "part of a test in your strategy"))
    .replace(ALONE, "a test in your strategy")
    .replace(NTH, "$1 in your strategy");
  return withoutCodes(t, opts);
}

/** The account's own posts by their code, for the words in their place. */
export function postNames(posts: readonly Pick<OwnPostRef, "id" | "title">[] | null | undefined): Map<string, string> {
  return new Map((posts ?? []).filter((p) => p.title.trim() && p.title !== "(no caption)").map((p) => [p.id, p.title.trim()]));
}

type Read = Pick<Deliverable, "auditSummary" | "strengths" | "problems" | "topFixes" | "competitorInsights">;

/** The week-level read (audit, fixes, competitors) in words anyone can read. */
export function plainRead<T extends Read>(d: T, names?: ReadonlyMap<string, string>): T {
  const p = (s: string) => (typeof s === "string" ? plainReason(s, { names }) : s);
  return {
    ...d,
    auditSummary: p(d.auditSummary),
    strengths: (d.strengths ?? []).map(p),
    problems: (d.problems ?? []).map((x) => ({ ...x, issue: p(x.issue), evidence: p(x.evidence), impact: p(x.impact) })),
    topFixes: (d.topFixes ?? []).map((x) => ({ ...x, fix: p(x.fix), why: p(x.why), expectedImpact: p(x.expectedImpact) })),
    competitorInsights: (d.competitorInsights ?? []).map((x) => ({ ...x, whatsWorking: p(x.whatsWorking), whyItWins: p(x.whyItWins), gap: p(x.gap) })),
  };
}
