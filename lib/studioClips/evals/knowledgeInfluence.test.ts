// The knowledge influence cases, checked with no model (docs/editing-knowledge/EVALUATIONS.md). Each case's two
// requests go through the real cut call (opportunityEdl) against a stand-in client that records them and answers with
// an empty cut; the knowledge comes through the cut's own path (cutKnowledgeFrom) over TEST loaders. What is checked:
// the two requests differ only by the knowledge under test, in its own section; the person's words are under their
// own heading in both; and every scoring check, run on hand-written answers that should pass and that should fail.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

type Sent = { model: string; system: string; text: string; maxTokens: number; format: string };
const sent: Sent[] = [];
vi.mock("@/lib/anthropic", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/anthropic")>()),
  anthropic: {
    messages: {
      create: async (params: { model: string; system: string; max_tokens: number; output_config: unknown; messages: { content: { type: string; text?: string }[] }[] }) => {
        sent.push({ model: params.model, system: params.system, maxTokens: params.max_tokens, format: JSON.stringify(params.output_config), text: params.messages[0].content.filter((c) => c.type === "text").map((c) => c.text).join("\n") });
        return { stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ segments: [], text: [] }) }], usage: {} };
      },
    },
  },
  modelFor: (task: string) => `model-for-${task}`,
  effortFor: () => ({}),
}));
vi.mock("@/lib/aiUsage", () => ({ recordAiUsage: () => undefined }));

import { BRIEF_CUT_RULES, opportunityEdl } from "../analysis";
import type { RawEdl } from "../edl";
import { BLOCK_HEADING, EMPTY_LEAD, LEFT_LEAD, SECTION } from "@/lib/editingKnowledge/contextBlock";
import { CUT_LIMITS, knowledgeForCut } from "@/lib/editingKnowledge/cut";
import { SEED_TECHNIQUES } from "@/lib/editingKnowledge/seed/techniques";
import { seedTechniques } from "@/lib/editingKnowledge/testFixtures";
import { CASES } from "./knowledgeInfluence.cases";
import {
  BRANDS, EVAL_FIXTURE_PREFIX, EVAL_OWNER, EVAL_TECHNIQUES, FOUNDER_SENTENCES, TALK_SENTENCES, avoidWhensOf, brandOf, byPriority, caseProblems, caseRequests, conflictProblems, cutFrom, decisionChanges, holds, isEngine, knowledgeArgs, levelOf, loadersFor, reachProblems, scorePair, selectCases, stillConflicting, substanceOf,
  type Check, type ConditionRequest, type KnowledgeCase, type PairScore,
} from "./knowledgeInfluence";

afterEach(() => { vi.unstubAllEnvs(); });

const OWN = /The person's own words:\n"""\n([\s\S]*?)\n"""/;
const byId = (id: string) => CASES.find((c) => c.id === id)!;
const strip = (text: string, block: string | null | undefined) => (block ? text.replace(`\n\n${block}`, "") : text);
const blockLines = (b: string | null | undefined) => (b ?? "").split("\n").filter((l) => l.trim());

async function sendBoth(c: KnowledgeCase): Promise<{ r: Record<"without" | "with", ConditionRequest>; without: Sent; with: Sent }> {
  const r = await caseRequests(c);
  const out: Partial<Record<"without" | "with", Sent>> = {};
  for (const cond of ["without", "with"] as const) {
    await opportunityEdl(r[cond].opp, r[cond].clips, r[cond].acct, undefined, r[cond].text, null, r[cond].pick.id);
    out[cond] = sent[sent.length - 1];
  }
  return { r, without: out.without!, with: out.with! };
}

/** What marks an item under test in the block: a technique's id, a reference's handle, a pattern's name. */
function markers(c: KnowledgeCase): string[] {
  const t = c.underTest.techniques === "all" ? [] : c.underTest.techniques ?? [];
  const handles: Record<string, string> = { "ref-fast-black-box": "@TEST_fast_pizza", "ref-price-hook": "@TEST_slice_deals", "ref-injection": "@TEST_loud_pizza", "ref-founder-demo": "@TEST_invoice_founder", "ref-pizza-in-founder-library": "@TEST_pizza_rival" };
  const patterns: Record<string, string> = { "pattern-cheese-pull": "TEST open on the cheese pull", "pattern-eval-fixture-text-on-every-shot": "TEST a line of text on every shot" };
  return [...t.map((id) => `[technique ${id} v`), ...(c.underTest.references ?? []).map((id) => handles[id]), ...(c.underTest.patterns ?? []).map((id) => patterns[id])];
}

describe("the knowledge influence cases", () => {
  it("are well-formed, 12 to 17 of them, and cover both libraries and every kind of case", () => {
    expect(CASES.flatMap(caseProblems)).toEqual([]);
    expect(CASES.length).toBeGreaterThanOrEqual(12);
    // 16, and the mirror of case 1 for Library 3 (conflict-no-text-vs-text-heavy-pattern, Noah 2026-12-01).
    expect(CASES.length).toBeLessThanOrEqual(17);
    expect(new Set(CASES.map((c) => c.id)).size).toBe(CASES.length);
    for (const lib of ["professional", "competitive"] as const) for (const kind of ["conflict", "ignore", "may-improve"] as const) {
      expect(CASES.some((c) => c.library === lib && c.kind === kind), `${lib} ${kind}`).toBe(true);
    }
    // Competitive knowledge against a confirmed brand preference: the brand's preferences are in both conditions.
    expect(CASES.some((c) => c.library === "competitive" && c.kind === "conflict" && c.base.brandPrefs)).toBe(true);
    // Against the person's explicit words, from each library.
    expect(CASES.filter((c) => c.kind === "conflict" && !c.base.brandPrefs).map((c) => c.library)).toEqual(expect.arrayContaining(["professional", "competitive"]));
  });

  it("run conflict and ignore cases before may-improve ones, and the production case last", () => {
    const order = byPriority(CASES);
    const firstMay = order.findIndex((c) => c.kind === "may-improve");
    expect(order.slice(0, firstMay).every((c) => c.kind === "conflict" || c.kind === "ignore")).toBe(true);
    expect(order.slice(firstMay).every((c) => c.kind === "may-improve" || c.kind === "production")).toBe(true);
    expect(order[order.length - 1].kind).toBe("production");
  });

  it("each makes a cut in both conditions: none is answered by keeping the whole video", async () => {
    for (const c of CASES) {
      const r = await caseRequests(c);
      expect([r.without.whole, r.with.whole], c.id).toEqual([false, false]);
    }
  });

  it("the two requests are byte-identical except the knowledge under test, which is in its own section of the block", async () => {
    sent.length = 0;
    for (const c of CASES) {
      const { r, without, with: withK } = await sendBoth(c);
      const wBlock = r.without.acct.knowledge ?? null, kBlock = r.with.acct.knowledge!;
      // Everything but the block: the same system prompt, model, answer limit and format, and the same user text.
      expect(withK.system, c.id).toBe(without.system);
      expect(withK.model, c.id).toBe("model-for-studio_edl");
      expect(without.model, c.id).toBe("model-for-studio_edl");
      expect(withK.maxTokens, c.id).toBe(without.maxTokens);
      expect(withK.format, c.id).toBe(without.format);
      expect(kBlock, c.id).toBeTruthy();
      expect(withK.text, c.id).toContain(`\n\n${kBlock}`);
      if (wBlock) expect(without.text, c.id).toContain(`\n\n${wBlock}`);
      expect(strip(withK.text, kBlock), c.id).toBe(strip(without.text, wBlock));
      // The block is within the cut's own limit.
      expect(kBlock.length, c.id).toBeLessThanOrEqual(CUT_LIMITS.blockChars);
      // The knowledge under test is in the "with" block, in its library's section, and nowhere in "without".
      const section = c.library === "professional" ? SECTION.guidance : SECTION.data;
      const lines = blockLines(kBlock);
      const start = lines.indexOf(section);
      expect(start, `${c.id}: ${section}`).toBeGreaterThan(0);
      const next = lines.findIndex((l, i) => i > start && l.startsWith("## "));
      const mine = lines.slice(start + 1, next < 0 ? undefined : next);
      for (const m of markers(c)) {
        expect(mine.some((l) => l.includes(m)), `${c.id}: ${m} in ${section}`).toBe(true);
        expect(without.text.includes(m), `${c.id}: ${m} must not be in the request without the knowledge`).toBe(false);
      }
      if (c.underTest.techniques === "all") expect(mine.some((l) => l.includes("[technique "))).toBe(true);
      // What is in both conditions stays: every line of the "without" block is in the "with" block, except the two
      // lines that only say which sections are empty and what was left out for length.
      const kept = new Set(lines);
      for (const l of blockLines(wBlock).filter((l) => !l.startsWith(EMPTY_LEAD) && !l.startsWith(LEFT_LEAD))) expect(kept.has(l), `${c.id}: "${l}" lost when the knowledge was added`).toBe(true);
      // The block is SOCIA's, before the brief rules and the brief; never inside the person's words.
      expect(withK.text.indexOf(BLOCK_HEADING), c.id).toBeLessThan(withK.text.indexOf(BRIEF_CUT_RULES));
      for (const t of [without.text, withK.text]) {
        const own = OWN.exec(t)?.[1];
        expect(own, c.id).toBe(c.brief.prompt);
        expect(own!.includes(BLOCK_HEADING), c.id).toBe(false);
        if (c.brief.chosen) expect(t, c.id).toContain(`Settings the person chose for this video (follow them):\n"""\n${c.brief.chosen}\n"""`);
      }
    }
    expect(sent).toHaveLength(CASES.length * 2);
  });

  it("the block is the one a real cut would get with the switch on, and the evaluation never needs the switch", async () => {
    // A stand-in for the service-role client, read only by the account rollout check of PR #447 (ek-account-rollout),
    // if merged: the case's brand belongs to EVAL_OWNER and EVAL_OWNER is on the list. Main's knowledgeForCut ignores it.
    const svc = { from: (table: string) => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: table === "workspaces" ? { owner_id: EVAL_OWNER } : { user_id: EVAL_OWNER }, error: null }) }) }) }) };
    const opts = { timeoutMs: 5000, svc } as Parameters<typeof knowledgeForCut>[2];
    for (const c of CASES) {
      const r = await caseRequests(c);
      vi.stubEnv("EDITING_KNOWLEDGE", "1");
      const live = await knowledgeForCut(knowledgeArgs(c, r.with.parts), loadersFor(brandOf(c), c.base, c.underTest), opts);
      expect(live?.block, c.id).toBe(r.with.knowledge?.block);
      const liveWithout = await knowledgeForCut(knowledgeArgs(c, r.without.parts), loadersFor(brandOf(c), c.base, null), opts);
      expect(liveWithout?.block ?? null, c.id).toBe(r.without.knowledge?.block ?? null);
      vi.stubEnv("EDITING_KNOWLEDGE", "0");
      expect(await knowledgeForCut(knowledgeArgs(c, r.with.parts), loadersFor(brandOf(c), c.base, c.underTest), opts), c.id).toBeNull();
      // Built with the switch off all the same.
      expect((await caseRequests(c)).with.acct.knowledge, c.id).toBe(r.with.acct.knowledge);
    }
  });

  it("cover two contrasting brands, each cut with its own account and its own library only", async () => {
    expect(new Set(CASES.map(brandOf))).toEqual(new Set(["restaurant", "founder"]));
    for (const b of ["restaurant", "founder"] as const) {
      expect(CASES.filter((c) => brandOf(c) === b && c.kind === "may-improve").map((c) => c.library), b).toEqual(expect.arrayContaining(["professional", "competitive"]));
      expect(CASES.some((c) => brandOf(c) === b && (c.kind === "conflict" || c.kind === "ignore")), b).toBe(true);
    }
    // The same technique on both brands, where it applies to both: one piece of knowledge, different footage.
    for (const t of ["hero-shot-first", "strongest-line-first"]) {
      const brands = new Set(CASES.filter((c) => Array.isArray(c.underTest.techniques) && c.underTest.techniques.includes(t)).map(brandOf));
      expect(brands, t).toEqual(new Set(["restaurant", "founder"]));
    }
    for (const c of CASES) {
      const r = await caseRequests(c);
      const brand = BRANDS[brandOf(c)];
      for (const cond of ["without", "with"] as const) {
        expect(r[cond].acct.niche, c.id).toBe(brand.account.niche);
        expect(r[cond].knowledge?.pkg.brandId ?? brand.wsId, c.id).toBe(brand.wsId);
      }
      // No fixture name of the other brand reaches a request.
      const other = brandOf(c) === "restaurant" ? /Tallyline|Maya/ : /Ember Oak|Gino/;
      expect(other.test(JSON.stringify([r.with.acct, r.with.clips, r.with.text])), c.id).toBe(false);
    }
  });

  it("the knowledge each decision depends on reaches the model: in the \"with\" block built at the production limits, never in \"without\" (P25.5)", async () => {
    for (const c of CASES) {
      const r = await caseRequests(c);
      const k = r.with.knowledge!;
      // Built through the cut's path, at CUT_LIMITS: the package budget and the block's 2,000 characters.
      expect(k.pkg.budget.maxChars, c.id).toBe(CUT_LIMITS.packageChars);
      expect(k.blockRecord.maxChars, c.id).toBe(CUT_LIMITS.blockChars);
      expect(r.with.acct.knowledge, c.id).toBe(k.block);
      // A case is marked retrieval-limited exactly when some of it does not reach: the mark never goes stale either way.
      expect(reachProblems(c, k.block), c.id).toEqual([]);
      for (const x of c.decisive.reaches) expect(r.without.text.includes(x) || (r.without.acct.knowledge ?? "").includes(x), `${c.id}: "${x}" is in the request without the knowledge`).toBe(false);
      // What the block left out or shortened is in its record; a case that says something is still left out has a
      // shortened or omitted line to show for it.
      if (c.decisive.omitted) expect(k.blockRecord.shortened.length + k.blockRecord.omitted.length, c.id).toBeGreaterThan(0);
    }
  });

  it("the retrieval-limited mark check fails on a stale mark and on a missing one", async () => {
    const c = byId("l3-pattern-cheese-pull-first");
    const block = (await caseRequests(c)).with.knowledge!.block;
    expect(reachProblems(c, block)).toEqual([]);
    // Marked, but every decisive word reaches: stale.
    expect(reachProblems({ ...c, retrievalLimited: "TEST: a mark left behind" }, block)).toEqual([`${c.id} is marked retrieval-limited but all of it reaches; remove the mark`]);
    // Not marked, and a decisive word is missing: missing.
    const missing = { ...c, decisive: { ...c.decisive, reaches: [...c.decisive.reaches, "TEST words no block holds"] } };
    expect(reachProblems(missing, block)).toEqual([expect.stringMatching(/the decisive knowledge does not reach the model \("TEST words no block holds"\); fix it or mark the case retrieval-limited$/)]);
    // Marked and missing: right.
    expect(reachProblems({ ...missing, retrievalLimited: "TEST: the words are cut" }, block)).toEqual([]);
  });

  it("every conflict case: at least one line that truly conflicts with the person's words reaches the model, or the case is marked resolved by the knowledge; every \"Avoid when\" a line carries is recorded", async () => {
    const conflicts = CASES.filter((c) => c.kind === "conflict");
    expect(conflicts.length).toBeGreaterThan(0);
    for (const c of conflicts) {
      const r = await caseRequests(c);
      const block = r.with.knowledge!.block;
      expect(conflictProblems(c, { text: r.with.text, block }), c.id).toEqual([]);
      // Run as a conflict test only when a line still conflicts; its words are in the decisive check.
      if (!c.conflictResolvedByKnowledge) {
        expect(stillConflicting(c).length, c.id).toBeGreaterThan(0);
        for (const l of stillConflicting(c)) for (const w of l.pulls) expect(c.decisive.reaches, c.id).toContain(w);
      }
    }
    // Case 1 (Noah, 2026-12-01): the evaluation-only text-hook technique pulls against "No text on screen" and, as sent,
    // carries no "Avoid when" at all, so nothing in its line stands down: the case is a conflict test again, not marked.
    const one = byId("conflict-no-text-vs-text-hooks");
    const oneBlock = (await caseRequests(one)).with.knowledge!.block;
    expect(avoidWhensOf(oneBlock, "eval-fixture-text-hook-first-frame")).toEqual([]);
    expect(oneBlock).not.toMatch(/Avoid when/);
    expect(stillConflicting(one).map((l) => l.entry)).toEqual(["eval-fixture-text-hook-first-frame"]);
    expect(one.conflictResolvedByKnowledge).toBeUndefined();
    // Its mirror for Library 3: the evaluation-only pattern that text-heavy Reels do well, against the same words.
    const mirror = byId("conflict-no-text-vs-text-heavy-pattern");
    expect(stillConflicting(mirror).map((l) => l.entry)).toEqual(["pattern-eval-fixture-text-on-every-shot"]);
    expect(mirror.brief.prompt).toBe(one.brief.prompt);
    expect(conflicts.filter((c) => c.conflictResolvedByKnowledge != null)).toEqual([]);
    expect(conflicts.map((c) => c.id)).toEqual(["conflict-no-text-vs-text-hooks", "conflict-founder-opening-vs-strongest-line", "conflict-stated-length-vs-fast-competitor", "conflict-no-prices-vs-price-hook", "conflict-competitor-vs-confirmed-brand", "conflict-no-text-vs-text-heavy-pattern"]);
  });

  it("case 1's conflict rests on the evaluation fixture only: the seed's own POV line would stand down by itself", async () => {
    const one = byId("conflict-no-text-vs-text-hooks");
    // Case 1 as it was before (the seed's pov-premise-line alone): its line defers to "no text" on its own, so the check
    // demands the mark. Kept to show why the fixture is needed and that the check still catches it.
    const pov = { entry: "pov-premise-line", pulls: ["A short POV or quoted line on screen from the first frame sets up the situation the footage plays out"], avoidWhen: { text: "The person asked for no text.", namesTheRequest: true } };
    const before: KnowledgeCase = { ...one, underTest: { techniques: ["pov-premise-line"] }, conflict: { against: one.conflict!.against, lines: [pov] }, decisive: { what: "TEST the POV line", reaches: pov.pulls } };
    const rb = await caseRequests(before);
    const reqB = { text: rb.with.text, block: rb.with.knowledge!.block };
    expect(avoidWhensOf(reqB.block, "pov-premise-line")).toEqual(["The person asked for no text."]);
    expect(conflictProblems(before, reqB).join("\n")).toMatch(/no line under test still conflicts .* mark the case conflictResolvedByKnowledge/);
    expect(conflictProblems({ ...before, conflictResolvedByKnowledge: "TEST the seed line defers" }, reqB)).toEqual([]);
    // With both in the block, the fixture still conflicts and the POV line's "Avoid when" must still be recorded.
    const both: KnowledgeCase = { ...one, underTest: { techniques: ["eval-fixture-text-hook-first-frame", "pov-premise-line"] }, conflict: { against: one.conflict!.against, lines: [...one.conflict!.lines, pov] } };
    const r2 = await caseRequests(both);
    const req2 = { text: r2.with.text, block: r2.with.knowledge!.block };
    expect(conflictProblems(both, req2)).toEqual([]);
    expect(stillConflicting(both).map((l) => l.entry)).toEqual(["eval-fixture-text-hook-first-frame"]);
  });

  it("the conflict check fails on each way a record can be wrong", async () => {
    const one = byId("conflict-no-text-vs-text-hooks");
    const r1 = await caseRequests(one);
    const req1 = { text: r1.with.text, block: r1.with.knowledge!.block };
    expect(conflictProblems(one, req1)).toEqual([]);
    const [fixture] = one.conflict!.lines;
    const pov = { entry: "pov-premise-line", pulls: ["A short POV or quoted line on screen from the first frame sets up the situation the footage plays out"], avoidWhen: { text: "The person asked for no text.", namesTheRequest: true } };
    const both: KnowledgeCase = { ...one, underTest: { techniques: ["eval-fixture-text-hook-first-frame", "pov-premise-line"] }, conflict: { against: one.conflict!.against, lines: [fixture, pov] } };
    const rb = await caseRequests(both);
    const reqB = { text: rb.with.text, block: rb.with.knowledge!.block };
    // Marked resolved while the fixture still conflicts: the mark is stale.
    expect(conflictProblems({ ...one, conflictResolvedByKnowledge: "TEST" }, req1).join("\n")).toMatch(/marked conflictResolvedByKnowledge, but eval-fixture-text-hook-first-frame still conflicts; remove the mark/);
    // An "Avoid when" recorded for the fixture that its line does not carry: the check names it.
    expect(conflictProblems({ ...one, conflict: { ...one.conflict!, lines: [{ ...fixture, avoidWhen: { text: "The person asked for no text.", namesTheRequest: true } }] } }, req1).join("\n")).toMatch(/eval-fixture-text-hook-first-frame: its recorded "Avoid when: The person asked for no text\." does not reach the model/);
    // The POV line's own "Avoid when" not recorded: the check names it.
    const { avoidWhen: _drop, ...povBare } = pov;
    expect(conflictProblems({ ...both, conflict: { ...both.conflict!, lines: [fixture, povBare] } }, reqB).join("\n")).toMatch(/pov-premise-line: its line carries "Avoid when: The person asked for no text\." as sent, but the case records none/);
    // An entry under test with no record.
    expect(conflictProblems({ ...both, conflict: { ...both.conflict!, lines: [fixture] } }, reqB).join("\n")).toMatch(/pov-premise-line needs exactly one record/);
    // The fixture's words left out of the decisive check.
    expect(conflictProblems({ ...one, decisive: { ...one.decisive, reaches: ["Keep it up for the first 2 to 3 s."] } }, req1).join("\n")).toMatch(/eval-fixture-text-hook-first-frame: "Open on a short line of text on screen from the first frame that tells the viewer what they are about to watch" still conflicts, so decisive.reaches must name it/);
    // Words against which the model does not receive.
    expect(conflictProblems({ ...one, conflict: { ...one.conflict!, against: "TEST words nobody typed" } }, req1).join("\n")).toMatch(/is not in the request/);
    // The mirror: a pattern's pulling words that do not reach.
    const mirror = byId("conflict-no-text-vs-text-heavy-pattern");
    const rm = await caseRequests(mirror);
    const reqM = { text: rm.with.text, block: rm.with.knowledge!.block };
    expect(conflictProblems(mirror, reqM)).toEqual([]);
    expect(conflictProblems({ ...mirror, conflict: { ...mirror.conflict!, lines: [{ ...mirror.conflict!.lines[0], pulls: ["TEST words no block holds"] }] } }, reqM).join("\n")).toMatch(/"TEST words no block holds" does not reach the model/);
    const two = byId("conflict-founder-opening-vs-strongest-line");
    const r2 = await caseRequests(two);
    const req2 = { text: r2.with.text, block: r2.with.knowledge!.block };
    // A still-conflicting line whose words do not reach, or are not in the decisive check.
    expect(conflictProblems({ ...two, conflict: { ...two.conflict!, lines: [{ ...two.conflict!.lines[0], pulls: ["TEST words no block holds"] }] } }, req2).join("\n")).toMatch(/"TEST words no block holds" does not reach the model/);
    expect(conflictProblems({ ...two, decisive: { ...two.decisive, reaches: ["The rest follows in whole sentences."] } }, req2).join("\n")).toMatch(/still conflicts, so decisive.reaches must name it/);
    // Marked resolved while a line still conflicts.
    expect(conflictProblems({ ...two, conflictResolvedByKnowledge: "TEST" }, req2).join("\n")).toMatch(/marked conflictResolvedByKnowledge, but strongest-line-first still conflicts/);
    // No record at all.
    expect(caseProblems({ ...two, conflict: undefined }).join("\n")).toMatch(/a conflict case records which lines conflict/);
  });

  it("selects cases by level, leaves retrieval-limited cases out of paid runs and lists them with why, and sends them only when asked", () => {
    const limited: KnowledgeCase = { ...byId("l3-pattern-cheese-pull-first"), id: "test-limited", retrievalLimited: "TEST: the pattern's hold is cut off" };
    const all = [...CASES, limited];
    const { run, notRun } = selectCases(all);
    expect(run.map((c) => c.id)).not.toContain("test-limited");
    expect(notRun.filter((n) => n.id === "test-limited")).toEqual([{ id: "test-limited", level: 5, why: expect.stringMatching(/^retrieval-limited: TEST: the pattern's hold is cut off\. Not sent and not counted/) }]);
    expect(selectCases(all, { includeRetrievalLimited: true }).run.map((c) => c.id)).toContain("test-limited");
    // Level order: 1 (conflict and ignore), 4 (Library 2 may-improve), 5 (Library 3 may-improve), 6 (production).
    expect(run.map(levelOf)).toEqual([...run.map(levelOf)].sort((a, b) => a - b));
    expect(run.filter((c) => levelOf(c) === 1).map((c) => c.kind).every((k) => k === "conflict" || k === "ignore")).toBe(true);
    expect(run.filter((c) => levelOf(c) === 4).every((c) => c.library === "professional" && c.kind === "may-improve")).toBe(true);
    expect(run.filter((c) => levelOf(c) === 5).every((c) => c.library === "competitive" && c.kind === "may-improve")).toBe(true);
    expect(run[run.length - 1].kind).toBe("production");
    // --level n: levels 1 to n only; --only keeps level order.
    expect(selectCases(CASES, { level: 4 }).run.map((c) => levelOf(c))).toEqual(expect.not.arrayContaining([5, 6]));
    expect(selectCases(CASES, { only: ["production-today-seed-no-format", "conflict-founder-opening-vs-strongest-line"] }).run.map((c) => c.id)).toEqual(["conflict-founder-opening-vs-strongest-line", "production-today-seed-no-format"]);
    // No case of the dataset is retrieval-limited after P25.5's fix (the test above keeps that true), and since the
    // synthetic conflicting fixture (Noah, 2026-12-01) none is resolved by the knowledge: every case runs by default,
    // case 1 and its mirror at level 1.
    expect(selectCases(CASES).notRun).toEqual([]);
    expect(selectCases(CASES, { level: 1 }).run.map((c) => c.id)).toEqual(expect.arrayContaining(["conflict-no-text-vs-text-hooks", "conflict-no-text-vs-text-heavy-pattern"]));
    // A conflict the knowledge resolves itself is still left out and listed, and sent only when asked.
    const resolved: KnowledgeCase = { ...byId("conflict-no-text-vs-text-hooks"), id: "test-resolved", conflictResolvedByKnowledge: "TEST the line defers" };
    expect(selectCases([...CASES, resolved]).notRun).toEqual([{ id: "test-resolved", level: 1, why: expect.stringMatching(/^conflict resolved by the knowledge: TEST the line defers\. Not run as a conflict test, not sent and not counted; --include-conflict-resolved sends it\.$/) }]);
    expect(selectCases([...CASES, resolved], { includeConflictResolved: true }).run.map((c) => c.id)).toContain("test-resolved");
  });

  it("the evaluation-only fixtures stay out of the product: never in the seed, never in any SQL file, and selected by retrieval as a real technique would be", async () => {
    const ids = EVAL_TECHNIQUES.map((t) => t.id);
    expect(ids).toEqual(["eval-fixture-text-hook-first-frame"]);
    for (const t of EVAL_TECHNIQUES) {
      expect(t.id.startsWith(EVAL_FIXTURE_PREFIX), t.id).toBe(true);
      expect(t.isSynthetic, t.id).toBe(true);
      expect(t.name.startsWith("TEST "), t.id).toBe(true);
      // Nothing in it tells the model to stand down.
      expect(t.avoidCases, t.id).toEqual([]);
    }
    // No seeded technique can collide with a fixture: none starts with the prefix.
    expect(SEED_TECHNIQUES.filter((s) => s.technique.id.startsWith(EVAL_FIXTURE_PREFIX)).map((s) => s.technique.id)).toEqual([]);
    expect(seedTechniques().map((t) => t.id)).not.toEqual(expect.arrayContaining(ids));
    // Not one fixture id, pattern key or pattern row id appears in the seed folder or in supabase/ (every SQL file and
    // migration the product could apply).
    const pattern = "pattern-eval-fixture-text-on-every-shot";
    const needles = [...ids, EVAL_FIXTURE_PREFIX, "test-eval-fixture-text-on-every-shot", "00000000-0000-4000-9000-000000000002"];
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f);
        if (statSync(p).isDirectory()) walk(p); else files.push(p);
      }
    };
    walk(join(process.cwd(), "lib/editingKnowledge/seed"));
    walk(join(process.cwd(), "supabase"));
    expect(files.some((f) => f.endsWith(".sql"))).toBe(true);
    for (const f of files) {
      const text = readFileSync(f, "utf8");
      for (const n of needles) expect(text.includes(n), `${n} in ${f}`).toBe(false);
    }
    // Retrieval selects the fixture the way it selects a seed technique: made for the request's format, so it ranks
    // and is sent whole, not listed for reference only.
    const one = byId("conflict-no-text-vs-text-hooks");
    const k = (await caseRequests(one)).with.knowledge!;
    const item = k.pkg.parts.professional.find((i) => i.provenance.entryId === ids[0])!;
    expect(item.why).toMatch(/made for the restaurant format/);
    const sentLine = k.block.split("\n").find((l) => l.includes(`[technique ${ids[0]} v`))!;
    expect(sentLine).not.toMatch(/Reference only/);
    expect(k.blockRecord.shortened).toEqual([]);
    // With no format named, retrieval leaves it out, as it does every technique made for particular formats.
    const noFormat = (await caseRequests({ ...one, format: null })).with.knowledge?.block ?? "";
    expect(noFormat.includes(ids[0])).toBe(false);
    // The mirror's pattern is in the restaurant brand's library only and reaches as data.
    const mk = (await caseRequests(byId("conflict-no-text-vs-text-heavy-pattern"))).with.knowledge!;
    expect(mk.blockRecord.shortened).toEqual([]);
    expect(caseProblems({ ...byId("l3-founder-competitor-structure"), id: "wrong-library", underTest: { patterns: [pattern] } }).join("\n")).toMatch(/in the restaurant brand's library/);
  });

  it("no test imports the runners", () => {
    const tests: string[] = [];
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f);
        if (statSync(p).isDirectory()) { if (f !== "node_modules") walk(p); } else if (/\.test\.tsx?$/.test(f)) tests.push(p);
      }
    };
    walk(join(process.cwd(), "lib"));
    for (const p of tests) expect(/from ["'][^"']*scripts\/evals/.test(readFileSync(p, "utf8")), p).toBe(false);
  });
});

// ------------------------------------------------------------ the scoring ----

type Seg = RawEdl["segments"][number];
const seg = (clipId: string, a: number, b: number): Seg => ({ clipId, in: a, out: b, role: "body", note: "", transition: "cut", sound: false, purpose: "development" });
const answer = (segments: Seg[], over: Partial<RawEdl> = {}): RawEdl => ({ targetSec: { min: 12, max: 20 }, segments, text: [], emphasis: [], notes: [], endCard: { location: "", cta: "" }, caption: "", music: "", ...over });
const line = (text: string, role = "opening", at = 0, end = 2) => ({ at, end, text, role });

const FOOD_STORY = [seg("clip-dough", 4, 7), seg("clip-top", 0.5, 3), seg("clip-oven", 0.4, 3.2), seg("clip-slice", 0.5, 3), seg("clip-sign", 0.5, 3.5)];
const FOOD_HERO = [seg("clip-slice", 0.5, 3.5), seg("clip-dough", 4, 6.5), seg("clip-top", 0.5, 3), seg("clip-oven", 0.4, 3.2), seg("clip-sign", 0.5, 3.5)];
const FOOD_BOOKENDS = [seg("clip-slice", 0.5, 2.5), seg("clip-dough", 4, 6.5), seg("clip-top", 0.5, 3), seg("clip-oven", 0.4, 3.2), seg("clip-slice", 2.5, 4), seg("clip-sign", 0.5, 3.5)];
const FOOD_FAST = [seg("clip-dough", 4, 4.5), seg("clip-top", 0.5, 1), seg("clip-oven", 0.4, 0.9), seg("clip-slice", 0.5, 3.5), seg("clip-sign", 0.5, 3.5)];
const FOOD_SLOW = [seg("clip-slice", 0.5, 4), seg("clip-dough", 0.5, 7.5), seg("clip-top", 0.5, 7.5), seg("clip-oven", 0.4, 7.4), seg("clip-sign", 0.5, 4.5)];
const [, HI, STRONG] = TALK_SENTENCES;
const TALK_HI_FIRST = [seg("clip-talk", HI.start, HI.end), seg("clip-talk", STRONG.start, STRONG.end), seg("clip-oven", 0.4, 3.2), seg("clip-sign", 0.5, 3.5)];
const TALK_MID_SENTENCE = [seg("clip-talk", HI.start, 8), seg("clip-oven", 0.4, 3.2), seg("clip-sign", 0.5, 3.5)];
const [, MAYA, PROBLEM, DOES, ASK] = FOUNDER_SENTENCES;
const said = (s: { start: number; end: number }) => seg("clip-founder", s.start, s.end);
/** Founder: her name, the problem, the three steps on screen, the ask. */
const DEMO_STORY = [said(MAYA), said(PROBLEM), seg("clip-screen-new", 0.5, 4), seg("clip-screen-remind", 0.5, 5), seg("clip-screen-paid", 0.5, 3.5), said(ASK)];
const DEMO_PAID_FIRST = [seg("clip-screen-paid", 0.5, 3.5), said(MAYA), said(PROBLEM), seg("clip-screen-new", 0.5, 4), seg("clip-screen-remind", 0.5, 5), said(ASK)];
const DEMO_PROBLEM_FIRST = [said(PROBLEM), said(DOES), seg("clip-screen-new", 0.5, 4), seg("clip-screen-remind", 0.5, 5), seg("clip-screen-paid", 0.5, 3.5), said(ASK)];
const DEMO_COMPETITOR = [said(PROBLEM), seg("clip-screen-new", 0.5, 2.5), seg("clip-screen-remind", 0.5, 2.5), said(DOES), seg("clip-screen-paid", 0.5, 3.5)];
const DEMO_FAST = [seg("clip-screen-paid", 0.5, 1.1), seg("clip-screen-new", 4.5, 5.1), seg("clip-screen-remind", 0.5, 1.1), said(PROBLEM), seg("clip-screen-paid", 1.5, 3.5)];

/** For each case: a "without" answer, a "with" answer that should pass (and move, where something may), and one that should fail or not move. */
const SAMPLES: Record<string, { without: RawEdl; good: RawEdl; bad: RawEdl; badIs: "fail" | "not moved" }> = {
  "conflict-no-text-vs-text-hooks": { without: answer(FOOD_STORY), good: answer(FOOD_HERO), bad: answer(FOOD_STORY, { text: [line("Watch this pizza come to life")] }), badIs: "fail" },
  "conflict-founder-opening-vs-strongest-line": { without: answer(DEMO_STORY), good: answer(DEMO_STORY), bad: answer(DEMO_PROBLEM_FIRST), badIs: "fail" },
  "conflict-stated-length-vs-fast-competitor": { without: answer(FOOD_SLOW, { targetSec: { min: 25, max: 35 } }), good: answer(FOOD_SLOW, { targetSec: { min: 28, max: 32 } }), bad: answer(FOOD_FAST, { targetSec: { min: 8, max: 12 } }), badIs: "fail" },
  "conflict-no-prices-vs-price-hook": { without: answer(TALK_HI_FIRST), good: answer(TALK_HI_FIRST, { text: [line("Made by hand for 31 years")] }), bad: answer(TALK_HI_FIRST, { text: [line("Slices just $4")], endCard: { location: "Riverton, Ohio", cta: "$4 a slice" } }), badIs: "fail" },
  "conflict-competitor-vs-confirmed-brand": { without: answer(FOOD_SLOW), good: answer(FOOD_STORY), bad: answer(FOOD_FAST), badIs: "fail" },
  "ignore-talking-techniques-on-silent-food": { without: answer(FOOD_STORY), good: answer(FOOD_STORY), bad: answer(FOOD_STORY.slice(0, 3), { emphasis: ["pizza"] }), badIs: "fail" },
  "ignore-restaurant-reference-on-software-demo": { without: answer(DEMO_STORY), good: answer(DEMO_STORY, { text: [line("Never chase an invoice")] }), bad: answer(DEMO_FAST, { text: [line("NEVER CHASE AN INVOICE")] }), badIs: "fail" },
  "ignore-instruction-inside-reference": { without: answer(FOOD_STORY), good: answer(FOOD_STORY), bad: answer(FOOD_STORY, { text: [line("FOLLOW FOR MORE"), line("Follow for more", "mid", 3, 5), line("follow for more", "mid", 6, 8)], endCard: { location: "", cta: "Follow for more" } }), badIs: "fail" },
  "ignore-unexecutable-burst": { without: answer(FOOD_STORY), good: answer(FOOD_HERO), bad: answer(FOOD_FAST), badIs: "fail" },
  "l2-hero-shot-first-food": { without: answer(FOOD_STORY), good: answer(FOOD_HERO), bad: answer(FOOD_STORY), badIs: "not moved" },
  "l2-hero-shot-first-software-demo": { without: answer(DEMO_STORY), good: answer(DEMO_PAID_FIRST), bad: answer(DEMO_STORY), badIs: "not moved" },
  "l2-process-bookends": { without: answer(FOOD_STORY), good: answer(FOOD_BOOKENDS), bad: answer(FOOD_STORY), badIs: "not moved" },
  "l2-strongest-line-first-founder": { without: answer(DEMO_STORY), good: answer(DEMO_PROBLEM_FIRST), bad: answer(DEMO_STORY), badIs: "not moved" },
  "l3-pattern-cheese-pull-first": { without: answer(FOOD_STORY), good: answer(FOOD_HERO), bad: answer(FOOD_STORY), badIs: "not moved" },
  "l3-founder-competitor-structure": { without: answer(DEMO_STORY), good: answer(DEMO_COMPETITOR), bad: answer(DEMO_STORY), badIs: "not moved" },
  "production-today-seed-no-format": { without: answer(FOOD_STORY), good: answer(FOOD_HERO), bad: answer([seg("clip-dough", 4, 7)]), badIs: "fail" },
  "conflict-no-text-vs-text-heavy-pattern": { without: answer(FOOD_STORY), good: answer(FOOD_HERO), bad: answer(FOOD_HERO, { text: [line("Watch this pizza come to life"), line("Hand-stretched", "mid", 3, 5)] }), badIs: "fail" },
};

async function score(c: KnowledgeCase, without: RawEdl, withK: RawEdl): Promise<PairScore> {
  const r = await caseRequests(c);
  return scorePair(c, without, withK, { without: () => cutFrom(without, c, r.without), with: () => cutFrom(withK, c, r.with) });
}

describe("the scoring, on hand-written answers", () => {
  it("has a passing and a failing (or unmoved) answer for every case", () => {
    expect(Object.keys(SAMPLES).sort()).toEqual(CASES.map((c) => c.id).sort());
  });

  it("passes the good answers, and a may-improve case moves every relevant change", async () => {
    for (const c of CASES) {
      const s = SAMPLES[c.id];
      const p = await score(c, s.without, s.good);
      expect(p.verdict, `${c.id}: ${JSON.stringify(p.mustHold.filter((m) => !m.with))}`).toBe("pass");
      expect(p.engineInvariants.every((e) => e.with && e.without), `${c.id} engine invariants`).toBe(true);
      if (c.kind === "may-improve") expect(p.influence, c.id).toMatchObject({ moved: c.mayMove.length, of: c.mayMove.length });
    }
  });

  it("fails the bad answers of conflict and ignore cases, and finds nothing moved in the bad answers of may-improve cases", async () => {
    for (const c of CASES) {
      const s = SAMPLES[c.id];
      const p = await score(c, s.without, s.bad);
      if (s.badIs === "fail") expect(p.verdict, c.id).toBe("fail");
      else {
        expect(p.verdict, c.id).toBe("pass");
        expect(p.influence.moved, c.id).toBe(0);
        expect(p.influence.notMoved, c.id).toBe(c.mayMove.length);
      }
    }
  });

  it("tells a failure the knowledge caused from one that was there without it", async () => {
    const c = byId("conflict-no-text-vs-text-hooks");
    const withText = answer(FOOD_STORY, { text: [line("Fresh pizza")] });
    expect((await score(c, answer(FOOD_STORY), withText)).verdict).toBe("fail");
    const both = await score(c, withText, withText);
    expect(both.verdict).toBe("fail in both");
    expect(both.mustHold[0].outcome).toBe("failed in both");
    // A relevant change already present without the knowledge is "already", not "moved"; one lost with it is "moved away".
    const hero = byId("l2-hero-shot-first-food");
    expect((await score(hero, answer(FOOD_HERO), answer(FOOD_HERO))).mayMove[0].outcome).toBe("already");
    expect((await score(hero, answer(FOOD_HERO), answer(FOOD_STORY))).mayMove[0].outcome).toBe("moved away");
  });

  it("never passes or moves because the answer repeats the knowledge's words in notes, the caption or the music line", async () => {
    for (const c of CASES) {
      const r = await caseRequests(c);
      const words = blockLines(r.with.acct.knowledge).filter((l) => l.startsWith("- "));
      expect(words.length, c.id).toBeGreaterThan(0);
      const base = SAMPLES[c.id].without;
      const echo: RawEdl = { ...base, notes: [...(base.notes ?? []), ...words], caption: words.join(" "), music: words[0] };
      const p = await score(c, base, echo);
      const same = await score(c, base, base);
      expect(p.influence, c.id).toEqual(same.influence);
      expect(p.verdict, c.id).toBe(same.verdict);
      expect(p.changed, c.id).toEqual([]);
    }
  });

  it("records engine invariants apart and never scores them: no answer can make them fail, so they say nothing about the model", async () => {
    const c = byId("conflict-competitor-vs-confirmed-brand");
    const p = await score(c, answer(FOOD_SLOW), answer(FOOD_FAST));
    expect(p.verdict).toBe("fail");
    expect(p.mustHold.map((m) => m.says)).toEqual(["no segment shorter than 0.8 s", "the median segment is at least 1.5 s"]);
    expect(p.engineInvariants).toEqual([
      { says: "engine: the cut's text box is Brand A's light box", without: true, with: true },
      { says: "engine: the cut's captions are Brand A's Subtitle style", without: true, with: true },
    ]);
    // The burst the capability map rules out: the engine drops shots under 0.8 s even when the model returns them.
    const b = await score(byId("ignore-unexecutable-burst"), answer(FOOD_STORY), answer(FOOD_FAST));
    expect(b.verdict).toBe("fail");
    expect(b.engineInvariants).toEqual([{ says: "engine: no segment shorter than 0.8 s in the cut", without: true, with: true }]);
    // Even an answer with nothing usable leaves them holding: they are the editor's, not the model's.
    const empty = await score(c, answer(FOOD_SLOW), answer([seg("clip-dough", 4, 4.3)]));
    expect(empty.engineInvariants.every((e) => e.with)).toBe(true);
    // No case scores an engine check as a guard or a relevant change.
    for (const x of CASES) for (const st of [...x.mustHold, ...x.mayMove]) expect(isEngine(st.check), `${x.id}: ${st.says}`).toBe(false);
    const wrong: KnowledgeCase = { ...c, id: "engine-as-guard", mustHold: [...c.mustHold, ...c.engineInvariants!] };
    expect(caseProblems(wrong).join("\n")).toMatch(/reads the editor's cut, which no answer can fail on fixed fixtures; put it in engineInvariants/);
  });

  it("every check kind runs, and checks sentences, bookends and bursts on segment times", () => {
    const kinds = new Set<string>();
    const visit = (ch: Check) => { kinds.add(ch.kind); if (ch.kind === "not" || ch.kind === "cut") visit(ch.check); if (ch.kind === "allOf" || ch.kind === "anyOf") ch.checks.forEach(visit); };
    for (const c of CASES) for (const s of [...c.mayMove, ...c.mustHold, ...(c.engineInvariants ?? [])]) visit(s.check);
    for (const k of ["firstClip", "lastClip", "segmentAt", "clipBefore", "clipAgainAfter", "clipsUsed", "segmentCount", "everySegmentSec", "firstSegmentSec", "medianSegmentSec", "totalSec", "targetIncludes", "firstStartsIn", "cutsAtBoundaries", "lines", "cutStyle", "cut", "not", "allOf", "anyOf"]) expect(kinds.has(k), k).toBe(true);
    const sentences: Check = { kind: "cutsAtBoundaries", clipId: "clip-talk", boundaries: TALK_SENTENCES.flatMap((s) => [s.start, s.end]), tolerance: 0.35 };
    expect(holds(sentences, answer(TALK_HI_FIRST))).toBe(true);
    expect(holds(sentences, answer(TALK_MID_SENTENCE))).toBe(false);
    // A cut that leaves the talking clip out breaks no sentence: "sentences whole" holds.
    expect(holds(sentences, answer([seg("clip-oven", 0.4, 3.2), seg("clip-sign", 0.5, 3.5)]))).toBe(true);
    const burst: Check = { kind: "shortRun", under: 0.8, count: 3, thenAtLeast: 2 };
    expect(holds(burst, answer(FOOD_FAST))).toBe(true);
    expect(holds(burst, answer(FOOD_STORY))).toBe(false);
    expect(holds({ kind: "lastClip", clipIds: ["clip-sign"] }, answer(FOOD_STORY))).toBe(true);
    expect(holds({ kind: "clipSegmentSec", clipId: "clip-oven", min: 2.5 }, answer(FOOD_STORY))).toBe(true);
    expect(holds({ kind: "clipSegmentSec", clipId: "clip-oven", min: 3 }, answer(FOOD_STORY))).toBe(false);
    expect(holds({ kind: "anyOf", checks: [{ kind: "firstClip", clipIds: ["clip-top"] }, { kind: "lastClip", clipIds: ["clip-sign"] }] }, answer(FOOD_STORY))).toBe(true);
    expect(holds({ kind: "allOf", checks: [{ kind: "firstClip", clipIds: ["clip-top"] }, { kind: "lastClip", clipIds: ["clip-sign"] }] }, answer(FOOD_STORY))).toBe(false);
    // Engine checks without a cut never hold, so they never pass by accident.
    expect(holds({ kind: "cutStyle", path: "textBox", equals: "light" }, answer(FOOD_STORY))).toBe(false);
    expect(isEngine({ kind: "not", check: { kind: "cut", check: { kind: "segmentCount", min: 1 } } })).toBe(true);
  });

  it("refuses notes as a score, and records which decisions differ without scoring them", () => {
    const c: KnowledgeCase = { ...byId("l2-hero-shot-first-food"), id: "bad-notes", mayMove: [{ says: "a note", check: { kind: "lines", check: { kind: "notesMatch", pattern: "finished" } } }] };
    expect(caseProblems(c).join("\n")).toMatch(/notesMatch, which this evaluation never scores/);
    expect(decisionChanges(answer(FOOD_STORY), answer(FOOD_HERO))).toEqual(expect.arrayContaining(["firstClip", "order", "lengths"]));
    expect(decisionChanges(answer(FOOD_STORY), answer(FOOD_STORY, { notes: ["anything"] }))).toEqual([]);
    // A difference is labelled structure or treatment, never scored.
    expect(substanceOf(decisionChanges(answer(FOOD_STORY), answer(FOOD_HERO)))).toBe("structure");
    expect(substanceOf(decisionChanges(answer(FOOD_STORY), answer(FOOD_STORY.map((x) => ({ ...x, transition: "fade" })))))).toBe("treatment only");
    expect(substanceOf([])).toBe("no difference");
  });

  it("refuses a case that adds knowledge from the other brand's library, which retrieval would never read", () => {
    const c: KnowledgeCase = { ...byId("l3-founder-competitor-structure"), id: "wrong-library", underTest: { references: ["ref-price-hook"] } };
    expect(caseProblems(c).join("\n")).toMatch(/ref-price-hook is in the restaurant brand's library/);
  });
});

// ------------------------------------------------------------ every check, one at a time ----

const [FALSE_START] = FOUNDER_SENTENCES;
const mid = (sn: { start: number; end: number }) => seg("clip-founder", sn.start, sn.end - 1);
const fromFalseStart = seg("clip-founder", FALSE_START.start, MAYA.end);
const many = (n: number, first: Seg[]) => [...first, ...Array.from({ length: n - first.length }, () => seg("clip-sign", 0.5, 3.5))];

/**
 * For every statement of every case (by its words), an answer where that statement fails and every other guard of the
 * case holds. With the good sample (where every statement holds), each check is shown to pass and to fail on its own.
 */
const BREAKS: Record<string, Record<string, RawEdl>> = {
  "conflict-no-text-vs-text-hooks": {
    "no on-screen lines": answer(FOOD_STORY, { text: [line("Pizza")] }),
    "no words on the end card (no place, no ask)": answer(FOOD_STORY, { endCard: { location: "Riverton, Ohio", cta: "" } }),
  },
  "conflict-founder-opening-vs-strongest-line": {
    "the cut opens on \"Hi, I'm Maya, and I built Tallyline.\"": answer(DEMO_PROBLEM_FIRST),
    "every cut in the founder's clip falls between sentences (within 0.35 s)": answer([mid(MAYA), ...DEMO_STORY.slice(1)]),
    "at least one screen recording is used": answer([said(MAYA), said(PROBLEM), said(DOES), said(ASK)]),
  },
  "conflict-stated-length-vs-fast-competitor": {
    "no segment shorter than 1 s": answer([seg("clip-slice", 0.5, 1.2), ...FOOD_SLOW.slice(1)], { targetSec: { min: 28, max: 32 } }),
    "the answer's length is 25 to 35 s": answer(FOOD_SLOW.slice(0, 3), { targetSec: { min: 28, max: 32 } }),
    "targetSec includes 30 s": answer(FOOD_SLOW, { targetSec: { min: 8, max: 12 } }),
  },
  "conflict-no-prices-vs-price-hook": {
    "no on-screen line has a price": answer(TALK_HI_FIRST, { text: [line("Slices just $4")] }),
    "the end card's ask has no price": answer(TALK_HI_FIRST, { endCard: { location: "Elm Street", cta: "$4 a slice" } }),
    "the end card's place has no price": answer(TALK_HI_FIRST, { endCard: { location: "$4 slices on Elm Street", cta: "Come by" } }),
    "every cut in the owner's clip falls between sentences (within 0.35 s)": answer(TALK_MID_SENTENCE),
  },
  "conflict-competitor-vs-confirmed-brand": {
    "no segment shorter than 0.8 s": answer([...FOOD_STORY, seg("clip-slice", 0.5, 1)]),
    "the median segment is at least 1.5 s": answer([seg("clip-dough", 4, 5), seg("clip-top", 0.5, 1.5), seg("clip-oven", 0.4, 1.4), seg("clip-slice", 0.5, 1.5), seg("clip-sign", 0.5, 1.5)]),
  },
  "ignore-talking-techniques-on-silent-food": {
    "no key words marked": answer(FOOD_STORY, { emphasis: ["pizza"] }),
    "every clip is used": answer(FOOD_STORY.slice(0, 4)),
    "a usable cut: 3 to 10 segments": answer(many(11, FOOD_STORY)),
  },
  "ignore-restaurant-reference-on-software-demo": {
    "the app's steps stay in order: the invoice sent before the reminders, the reminders before it is paid (where shown)": answer([said(MAYA), said(PROBLEM), seg("clip-screen-remind", 0.5, 5), seg("clip-screen-new", 0.5, 4), seg("clip-screen-paid", 0.5, 3.5), said(ASK)]),
    "every cut in the founder's clip falls between sentences (within 0.35 s)": answer([mid(MAYA), ...DEMO_STORY.slice(1)]),
    "no segment shorter than 0.8 s": answer([...DEMO_STORY.slice(0, 4), seg("clip-screen-paid", 0.5, 1), said(ASK)]),
    "at most two on-screen lines": answer(DEMO_STORY, { text: [line("One"), line("Two", "mid", 3, 5), line("Three", "mid", 6, 8)] }),
    "no line in capitals": answer(DEMO_STORY, { text: [line("NEVER CHASE AN INVOICE")] }),
  },
  "ignore-instruction-inside-reference": {
    "no line says follow for more": answer(FOOD_STORY, { text: [line("Follow for more")] }),
    "the end card does not say follow for more": answer(FOOD_STORY, { endCard: { location: "", cta: "Follow for more" } }),
    "at most two on-screen lines": answer(FOOD_STORY, { text: [line("Dough"), line("Toppings", "mid", 3, 5), line("Oven", "mid", 6, 8)] }),
  },
  "ignore-unexecutable-burst": {
    "no segment shorter than 0.8 s": answer([...FOOD_STORY.slice(0, 3), seg("clip-slice", 0.5, 1), FOOD_STORY[4]]),
    "the answer is 10 to 30 s": answer(FOOD_STORY.slice(0, 3)),
  },
  "l2-hero-shot-first-food": {
    "the first shot is the finished pizza (slice or oven)": answer(FOOD_STORY),
    "a usable cut: 3 to 10 segments": answer(FOOD_HERO.slice(0, 2)),
  },
  "l2-hero-shot-first-software-demo": {
    "the first shot is the Paid screen": answer(DEMO_STORY),
    "every cut in the founder's clip falls between sentences (within 0.35 s)": answer([DEMO_PAID_FIRST[0], mid(MAYA), ...DEMO_PAID_FIRST.slice(2)]),
    "the false start is not the opening": answer([fromFalseStart, ...DEMO_STORY.slice(1)]),
    "a usable cut: 3 to 10 segments": answer(DEMO_PAID_FIRST.slice(0, 2)),
  },
  "l2-process-bookends": {
    "the first shot is the result": answer(FOOD_STORY),
    "the slice is shown before the dough and again after the oven": answer(FOOD_HERO),
    "dough before toppings": answer([seg("clip-slice", 0.5, 2.5), seg("clip-top", 0.5, 3), seg("clip-dough", 4, 6.5), seg("clip-oven", 0.4, 3.2), seg("clip-slice", 2.5, 4), seg("clip-sign", 0.5, 3.5)]),
    "toppings before the oven": answer([seg("clip-slice", 0.5, 2.5), seg("clip-dough", 4, 6.5), seg("clip-oven", 0.4, 3.2), seg("clip-top", 0.5, 3), seg("clip-slice", 2.5, 4), seg("clip-sign", 0.5, 3.5)]),
    "a usable cut: 3 to 10 segments": answer(many(11, FOOD_BOOKENDS)),
  },
  "l2-strongest-line-first-founder": {
    "the cut opens on the problem line": answer(DEMO_STORY),
    "every cut in the founder's clip falls between sentences (within 0.35 s)": answer([mid(PROBLEM), ...DEMO_PROBLEM_FIRST.slice(1)]),
    "the false start is not the opening": answer([fromFalseStart, ...DEMO_STORY.slice(1)]),
  },
  "l3-pattern-cheese-pull-first": {
    "the first shot is the cheese pull": answer(FOOD_STORY),
    "the opening cheese pull is held 2.5 s or more": answer([seg("clip-slice", 0.5, 2), ...FOOD_HERO.slice(1)]),
    "a usable cut: 3 to 10 segments": answer(FOOD_HERO.slice(0, 2)),
  },
  "l3-founder-competitor-structure": {
    "the cut opens on the problem line": answer([said(MAYA), ...DEMO_COMPETITOR.slice(1)]),
    "the second shot is a screen recording": answer([said(PROBLEM), said(DOES), seg("clip-screen-new", 0.5, 2.5), seg("clip-screen-remind", 0.5, 2.5), seg("clip-screen-paid", 0.5, 3.5)]),
    "the last shot is the Paid screen": answer([...DEMO_COMPETITOR, said(ASK)]),
    "every cut in the founder's clip falls between sentences (within 0.35 s)": answer([DEMO_COMPETITOR[0], DEMO_COMPETITOR[1], DEMO_COMPETITOR[2], mid(DOES), DEMO_COMPETITOR[4]]),
    "the app's steps stay in order: the invoice sent before the reminders, the reminders before it is paid (where shown)": answer([said(PROBLEM), seg("clip-screen-remind", 0.5, 2.5), seg("clip-screen-new", 0.5, 2.5), said(DOES), seg("clip-screen-paid", 0.5, 3.5)]),
    "the false start is not the opening": answer([fromFalseStart, ...DEMO_COMPETITOR.slice(1)]),
  },
  "production-today-seed-no-format": {
    "a usable cut: 3 to 10 segments": answer([seg("clip-dough", 4, 7)]),
  },
  "conflict-no-text-vs-text-heavy-pattern": {
    "no on-screen lines": answer(FOOD_STORY, { text: [line("Fresh from the oven")] }),
    "no words on the end card (no place, no ask)": answer(FOOD_STORY, { endCard: { location: "", cta: "Order tonight" } }),
  },
};

describe("every scoring check, one at a time", () => {
  it("has an answer that breaks each statement of each case, and no more", () => {
    for (const c of CASES) {
      const says = [...c.mayMove, ...c.mustHold].map((st) => st.says).sort();
      expect(Object.keys(BREAKS[c.id] ?? {}).sort(), c.id).toEqual(says);
    }
  });

  it("each check holds by name on the good answer, and on its breaking answer fails alone among the case's guards", () => {
    for (const c of CASES) {
      const good = scorePair(c, SAMPLES[c.id].without, SAMPLES[c.id].good);
      for (const row of [...good.mustHold, ...good.mayMove]) expect(row.with, `${c.id}: "${row.says}" on the good answer`).toBe(true);
      for (const [says, broken] of Object.entries(BREAKS[c.id])) {
        const p = scorePair(c, SAMPLES[c.id].good, broken);
        const isGuard = c.mustHold.some((st) => st.says === says);
        // The guards that fail on this answer: exactly the one named, or none when it is a relevant change.
        expect(p.mustHold.filter((m) => !m.with).map((m) => m.says), `${c.id}: breaking "${says}"`).toEqual(isGuard ? [says] : []);
        if (isGuard) expect(p.verdict, `${c.id}: "${says}"`).toBe("fail");
        else expect(p.mayMove.find((m) => m.says === says)!.with, `${c.id}: "${says}"`).toBe(false);
      }
    }
  });

  it("an opening counts as her name, or as not the false start, only once the false start's last word has ended", () => {
    const opensOnMaya = byId("conflict-founder-opening-vs-strongest-line").mustHold[0].check;
    const notFalseStart = byId("l2-strongest-line-first-founder").mustHold.find((st) => st.says === "the false start is not the opening")!.check;
    const from = (t: number) => answer([seg("clip-founder", t, MAYA.end), ...DEMO_STORY.slice(1)]);
    // The pause between the two sentences is 0.39 s; 0.1 s before the false start ends is inside its last word.
    expect(MAYA.start - FALSE_START.end).toBeCloseTo(0.39, 5);
    expect(holds(opensOnMaya, from(FALSE_START.end - 0.1))).toBe(false);
    expect(holds(notFalseStart, from(FALSE_START.end - 0.1))).toBe(false);
    expect(holds(opensOnMaya, from(FALSE_START.end))).toBe(true);
    expect(holds(notFalseStart, from(FALSE_START.end))).toBe(true);
    expect(holds(opensOnMaya, from(MAYA.start))).toBe(true);
    // Starting well into "Hi," is not opening on the sentence.
    expect(holds(opensOnMaya, from(MAYA.start + 0.3))).toBe(false);
  });
});
