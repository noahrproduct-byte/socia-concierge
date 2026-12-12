// The technique plan (./plan.ts): caps, a combination whole or not at all, conflicts settled by the one ladder, a
// preference or the person's instruction always above a technique, hypotheses said as hypotheses, nothing unsupported
// sent or claimed, the guide's size, and what the record holds. Pure; then over real retrieval with the whole seed and
// staged knowledge released, the guide's contents and its measured size for three representative requests.

import { describe, expect, it } from "vitest";
import { KNOWLEDGE_KINDS, SUPPORT_LEVELS, type ConflictRank, type PlanningCombination, type PlanningTechnique, type Provenance, type StyleDecision } from "@/lib/editingKnowledge/types";
import { personalizeEdl } from "@/lib/editingKnowledge/personalize";
import { retrieveEditingContext, type RetrieveInput } from "@/lib/editingKnowledge/retrieve";
import { CUT_LIMITS } from "@/lib/editingKnowledge/cut";
import { contextBlock } from "@/lib/editingKnowledge/contextBlock";
import { keyWordsRule } from "@/lib/editingKnowledge/personalize";
import { brandAPrefs, deps, ref, seedTechniques, seen, WS_A } from "@/lib/editingKnowledge/testFixtures";
import { listPrice } from "@/lib/aiSpend";
import { modelFor } from "@/lib/anthropic";
import { DEFAULT_STYLE } from "@/lib/studioClips/style";
import type { Edl } from "@/lib/studioClips/types";
import { EXECUTE_PATHS, GUIDE_HEADING, GUIDE_INTRO, KIND_WORDS, PLAN_LIMITS, directiveOf, planAfterCut, planTechniques, type PlanInput } from "./plan";
import { cutDecisionSchema, PLAN_KNOWLEDGE, PLAN_SUPPORT } from "./types";

// ------------------------------------------------------------ fixtures ----

let n = 0;
function tech(id: string, over: Partial<PlanningTechnique> = {}): PlanningTechnique {
  return {
    id, name: id.replace(/-/g, " "), category: "cutting", version: 1, reach: "staged", kind: "established_principle", evidenceClass: "professional_principle",
    rank: "professional_principle", order: n++, fit: 1, named: false, industry: false, words: 0,
    description: `TEST ${id} description. A second sentence.`, steps: [`TEST step of ${id}`], avoidCases: [`TEST avoid ${id}`], conflicts: [], evaluation: [],
    capabilities: ["cut_trim_reorder"], style: {}, ...over,
  };
}
function combo(id: string, members: string[], over: Partial<PlanningCombination> = {}): PlanningCombination {
  return {
    id, name: id, category: "storytelling", version: 2, kind: "hypothesis", evidenceClass: "hypothesis", rank: "hypothesis",
    members: members.map((m, i) => ({ id: m, role: `TEST role of ${m}`, order: i + 1 })), memberConflicts: [], rules: [],
    description: `TEST ${id} together.`, steps: [], avoidCases: [`TEST avoid ${id}`], evaluation: [], capabilities: [], style: {},
    eligibleMembers: members, group: true, ...over,
  };
}
const prov = (library: Provenance["library"], entryId?: string, confidence: Provenance["confidence"] = "medium"): Provenance => ({ library, ...(entryId ? { entryId } : {}), source: "TEST", evidence: "professional_principle", confidence });
const decision = (path: string, winner: [ConflictRank, Provenance, unknown], losers: [ConflictRank, Provenance, unknown][] = []): StyleDecision =>
  ({ path, winner: { rank: winner[0], provenance: winner[1], value: winner[2] }, losers: losers.map(([rank, provenance, value]) => ({ rank, provenance, value })), rule: "TEST", why: "TEST" });
const pkgOf = (techniques: PlanningTechnique[], combinations: PlanningCombination[] = [], decisions: StyleDecision[] = []): PlanInput["pkg"] => ({ planning: { techniques, combinations }, decisions });
const input = (pkg: PlanInput["pkg"], over: Partial<PlanInput> = {}): PlanInput => ({ pkg, classification: { style: null, format: null }, footage: { clips: 2, withSpeech: 1, unread: 0 }, personSpoke: false, ...over });
const plan = (pkg: PlanInput["pkg"], over: Partial<PlanInput> = {}) => planTechniques(input(pkg, over))!;
const why = (p: ReturnType<typeof plan>, id: string) => p.unchosen.find((u) => u.id === id);

// ------------------------------------------------------------ pure ----

describe("the technique plan", () => {
  it("is null where retrieval was not asked for its candidates", () => {
    expect(planTechniques(input({ decisions: [] }))).toBeNull();
  });

  it("keeps the copies of the library's kinds and support levels equal", () => {
    expect(PLAN_KNOWLEDGE.filter((k) => k !== "unknown")).toEqual([...KNOWLEDGE_KINDS]);
    expect(PLAN_SUPPORT.filter((k) => k !== "unknown")).toEqual([...SUPPORT_LEVELS]);
  });

  it("caps: two techniques a category, three in all, one combination, and their own cap for what is kept on the record only", () => {
    expect(PLAN_LIMITS).toMatchObject({ combinations: 1, techniques: 3, perCategory: 2, recordOnly: 3, guideChars: 1200 });
    const ts = [
      tech("a-cut", { category: "cutting" }), tech("b-cut", { category: "cutting" }), tech("b2-cut", { category: "cutting" }),
      tech("c-hook", { category: "visual_hooks" }), tech("d-type", { category: "typography" }),
      ...["f", "g", "h", "i"].map((x) => tech(`${x}-none`, { category: "color_grading", capabilities: ["text_free_position"] })),
    ];
    const p = plan(pkgOf(ts));
    const sent = p.items.filter((x) => x.fate !== "record_only").map((x) => x.unit.id);
    expect(sent).toEqual(["a-cut", "b-cut", "c-hook"]);
    expect(why(p, "b2-cut")).toMatchObject({ reason: "over_category_cap" });
    expect(why(p, "d-type")).toMatchObject({ reason: "over_cap" });
    // One combination: a second whose members are all eligible is over the cap.
    const ms = ["s1", "s2", "s3", "s4"].map((x) => tech(x, { category: "storytelling" }));
    const two = plan(pkgOf(ms, [combo("first-pair", ["s1", "s2"]), combo("second-pair", ["s3", "s4"])]));
    expect(two.items.map((x) => x.unit.id)).toEqual(["first-pair", "s3", "s4"]);
    expect(why(two, "second-pair")).toMatchObject({ reason: "over_cap" });
    // Not supported: kept on the record only, at most three, with what the editor lacks.
    const kept = p.items.filter((x) => x.fate === "record_only");
    expect(kept.map((x) => x.unit.id)).toEqual(["f-none", "g-none", "h-none"]);
    expect(why(p, "i-none")).toMatchObject({ reason: "over_cap" });
    expect(p.record.items.find((x) => x.id === "f-none")).toMatchObject({ support: "not_supported", fate: "record_only", missing: ["text_free_position"] });
  });

  it("never sends or claims what the editor cannot do: not supported is record only and absent from the guide", () => {
    const p = plan(pkgOf([tech("can-do"), tech("cannot-do", { capabilities: ["text_free_position"], category: "typography" })]));
    expect(p.items.find((x) => x.unit.id === "cannot-do")!.fate).toBe("record_only");
    expect(p.guide).toContain("- can-do (");
    expect(p.guide).not.toContain("cannot-do");
    expect(p.guide).not.toContain("TEST step of cannot-do");
  });

  it("a technique retrieval scored nothing for is not planned; one whose category needs speech is not, on footage with none", () => {
    const p = plan(pkgOf([tech("unscored", { fit: 0 }), tech("by-industry", { fit: 0, industry: true, category: "music" }), tech("spoken", { category: "spoken_hooks" })]), { footage: { clips: 2, withSpeech: 0, unread: 0 } });
    expect(why(p, "unscored")).toMatchObject({ reason: "no_score" });
    expect(why(p, "spoken")).toMatchObject({ reason: "not_eligible", why: "no_speech" });
    expect(p.items.map((x) => x.unit.id)).toEqual(["by-industry"]);
    expect(p.record.for).toEqual({ style: null, format: null, speech: false, objective: false });
    // Sound not read yet: its speech is unknown, so nothing is left out for it.
    expect(why(plan(pkgOf([tech("spoken2", { category: "spoken_hooks" })]), { footage: { clips: 2, withSpeech: 0, unread: 1 } }), "spoken2")).toBeUndefined();
  });

  it("a combination is taken whole or not at all, with its members' roles in order, and its members are not planned again", () => {
    const [a, b, c] = [tech("m-one", { category: "storytelling" }), tech("m-two", { category: "storytelling" }), tech("m-three", { category: "attention" })];
    const withRules = combo("all-three", ["m-one", "m-two", "m-three"], { rules: ["end-on-the-payoff", "music-ducks-under-speech"] });
    const whole = plan({ ...pkgOf([a, b, c], [withRules]), editorRules: [{ id: "end-on-the-payoff", name: "x", category: "storytelling", evaluation: [], provenance: prov("techniques", "end-on-the-payoff") }] });
    expect(whole.items.map((x) => x.unit.id)).toEqual(["all-three"]);
    const r = whole.record.items[0];
    expect(r).toMatchObject({ type: "combination", fate: "guide", knowledge: "hypothesis" });
    expect(r.members!.map((m) => [m.id, m.order])).toEqual([["m-one", 1], ["m-two", 2], ["m-three", 3]]);
    // The rules it names: the editor rule known to the package, the held-back one said as held.
    expect(r.rules).toEqual([{ id: "end-on-the-payoff", held: false }, { id: "music-ducks-under-speech", held: true }]);
    expect(whole.guide).toContain("- Combination all-three (hypothesis, untested), taken whole: TEST all-three together. In order: 1 m-one: TEST role of m-one; 2 m-two: TEST role of m-two; 3 m-three: TEST role of m-three.");
    // The rules are never in the guide.
    expect(whole.guide).not.toContain("end-on-the-payoff");
    // A member not eligible for this request: not the combination, and its members are planned on their own.
    const missing = plan(pkgOf([a, b], [combo("all-three", ["m-one", "m-two", "m-three"], { eligibleMembers: ["m-one", "m-two"], group: false })]));
    expect(why(missing, "all-three")).toMatchObject({ reason: "missing_member", missing: ["m-three"] });
    expect(missing.items.map((x) => x.unit.id)).toEqual(["m-one", "m-two"]);
    // A member the editor cannot do: the combination is kept on the record only, never sent.
    const cannot = plan(pkgOf([a, b, tech("m-three", { capabilities: ["text_free_position"], order: c.order })], [combo("all-three", ["m-one", "m-two", "m-three"])]));
    expect(cannot.items.find((x) => x.unit.id === "all-three")!.fate).toBe("record_only");
    expect(cannot.record.items.find((x) => x.id === "all-three")!.members!.map((m) => m.fate)).toEqual(["record_only", "record_only", "record_only"]);
    expect(cannot.guide ?? "").not.toContain("all-three");
    // No member selected by retrieval: not eligible.
    expect(why(plan(pkgOf([a, b, c], [combo("all-three", ["m-one", "m-two", "m-three"], { group: false })])), "all-three")).toMatchObject({ reason: "not_eligible", why: "no_member_selected" });
  });

  it("conflicts are settled by the ladder: the stronger rank, else the earlier in retrieval's order", () => {
    // The hypothesis comes first in retrieval's order; the principle that conflicts with it ranks above it and takes its place.
    const hyp = tech("guess", { rank: "hypothesis", kind: "hypothesis", evidenceClass: "hypothesis", conflicts: ["rule"], category: "retention" });
    const principle = tech("rule", { category: "cutting" });
    const p = plan(pkgOf([hyp, principle]));
    expect(p.items.map((x) => x.unit.id)).toEqual(["rule"]);
    expect(why(p, "guess")).toMatchObject({ reason: "lost_conflict", to: "rule", rank: "professional_principle" });
    // The same rank: the earlier stands.
    const first = tech("first", { conflicts: ["second"], category: "transitions" });
    const second = tech("second", { category: "cutting" });
    const q = plan(pkgOf([first, second]));
    expect(q.items.map((x) => x.unit.id)).toEqual(["first"]);
    expect(why(q, "second")).toMatchObject({ reason: "lost_conflict", to: "first" });
    // Something kept on the record only is never sent, so it displaces nothing.
    const cannot = tech("cannot", { conflicts: ["can"], capabilities: ["text_free_position"], category: "typography" });
    const can = tech("can", { rank: "hypothesis", kind: "hypothesis", category: "cutting" });
    expect(plan(pkgOf([cannot, can])).items.map((x) => [x.unit.id, x.fate])).toEqual([["cannot", "record_only"], ["can", "guide"]]);
  });

  it("a preference or the person's instruction always outranks a technique: one that lost every value is not planned, one that lost some is planned for the rest and never set where they spoke", () => {
    const box = tech("no-box", { style: { typography: { background: { kind: "none" } } } as never, capabilities: [] , category: "typography" });
    const both = tech("no-box-no-italic", { style: { typography: { background: { kind: "none" }, italic: false } } as never, capabilities: [], category: "typography" });
    const lostToPreference = decision("typography.background", ["confirmed_preference", prov("preferences", "pref-1", "confirmed"), { kind: "box", color: "#ffffff" }], [["professional_principle", prov("techniques", "no-box"), { kind: "none" }]]);
    const p = plan(pkgOf([box], [], [lostToPreference]));
    expect(p.items).toEqual([]);
    expect(why(p, "no-box")).toMatchObject({ reason: "lost_conflict", library: "preferences", rank: "confirmed_preference" });
    expect(p.record.unchosen[0]).not.toHaveProperty("to");
    // The person's instruction for this video, the same.
    const lostToInstruction = decision("typography.background", ["project_instruction", prov("request"), { kind: "box", color: "#000000" }], [["professional_principle", prov("techniques", "no-box"), { kind: "none" }]]);
    expect(why(plan(pkgOf([box], [], [lostToInstruction])), "no-box")).toMatchObject({ reason: "lost_conflict", library: "request", rank: "project_instruction" });
    // Lost one path, won another: planned, with the lost path counted.
    const wonItalic = decision("typography.italic", ["professional_principle", prov("techniques", "no-box-no-italic"), false]);
    const lostBox = decision("typography.background", ["confirmed_preference", prov("preferences", "pref-1", "confirmed"), { kind: "box" }], [["professional_principle", prov("techniques", "no-box-no-italic"), { kind: "none" }]]);
    const q = plan(pkgOf([both], [], [wonItalic, lostBox]));
    expect(q.record.items[0]).toMatchObject({ id: "no-box-no-italic", lostPaths: 1, fate: "guide" });
  });

  it("execute: only a path in EXECUTE_PATHS the technique won with nothing of the brand's on it, the person silent for this video, never a hypothesis or a chosen look; each blocker recorded", () => {
    expect([...EXECUTE_PATHS].sort()).toEqual(["captions.background", "captions.placement", "captions.style", "typography.background", "typography.font", "typography.shadow"]);
    const t = tech("dark-box", { category: "typography", capabilities: [], style: { typography: { background: { kind: "box", color: "#000000" } } } as never });
    const alone = decision("typography.background", ["professional_principle", prov("techniques", "dark-box"), { kind: "box", color: "#000000" }], [["competitive_pattern", prov("references", "ref-1"), { kind: "box", color: "#c1121f" }]]);
    const p = plan(pkgOf([t], [], [alone]));
    expect(p.items[0]).toMatchObject({ fate: "execute", executePaths: ["typography.background"], blocked: null });
    expect(p.execute).toEqual(new Map([["dark-box", ["typography.background"]]]));
    expect(p.guide).toContain("- dark-box (established principle; the editor may set its supported setting where nothing else has): ");
    const blockedBy = (pk: PlanInput["pkg"], over: Partial<PlanInput> = {}) => { const q = plan(pk, over); return [q.items[0].fate, q.record.items[0].blocked]; };
    // The person said anything for this video (typed words, a fuller version they accepted, chosen settings): guidance only.
    expect(blockedBy(pkgOf([t], [], [alone]), { personSpoke: true })).toEqual(["guide", "person_spoke"]);
    // A caller that does not say whether the person spoke never lets a technique act.
    expect(planTechniques({ ...input(pkgOf([t], [], [alone])), personSpoke: undefined })!.items[0].fate).toBe("guide");
    // A look the person chose; a hypothesis.
    expect(blockedBy(pkgOf([t], [], [alone]), { lookKept: true })).toEqual(["guide", "look_chosen"]);
    expect(blockedBy(pkgOf([{ ...t, kind: "hypothesis" }], [], [alone]))).toEqual(["guide", "hypothesis"]);
    // A preference spoke to the path (even one that lost to the technique on the ladder): never set over it.
    const overObserved = decision("typography.background", ["professional_principle", prov("techniques", "dark-box"), { kind: "box", color: "#000000" }], [["observed_preference", prov("preferences", "seen-1"), { kind: "none" }]]);
    expect(blockedBy(pkgOf([t], [], [overObserved]))).toEqual(["guide", "preference"]);
    // The key words: a field the model's answer always sets, so never executed, whatever else holds.
    const kw = tech("highlight-some", { category: "captions", capabilities: [], style: { captions: { highlight: { mode: "selective" } } } as never });
    const kwWon = decision("captions.highlight", ["professional_principle", prov("techniques", "highlight-some"), { mode: "selective" }]);
    expect(blockedBy(pkgOf([kw], [], [kwWon]))).toEqual(["guide", "model_field"]);
    // A path the editor's rule does not set (pacing): guidance, nothing blocked.
    const pace = tech("slow", { style: { pacing: { rhythm: "slow" } } as never, capabilities: [] });
    expect(blockedBy(pkgOf([pace], [], [decision("pacing.rhythm", ["professional_principle", prov("techniques", "slow"), "slow"])]))).toEqual(["guide", undefined]);
  });

  it("the editor sets an executed technique's value through personalizeEdl at the technique's rank, never the key words; the record reads the finished cut", () => {
    const t = tech("dark-box", { category: "typography", capabilities: [], style: { typography: { background: { kind: "box", color: "#000000" } } } as never });
    const d = decision("typography.background", ["professional_principle", prov("techniques", "dark-box"), { kind: "box", color: "#000000" }]);
    const p = plan(pkgOf([t], [], [d]));
    const edl = { segments: [], text: [], enhance: [], notes: [], style: { ...DEFAULT_STYLE, textBox: "none" } } as unknown as Edl;
    const pk = { decisions: [d], filtered: { items: [], counts: [] } };
    const off = personalizeEdl(edl, pk, {});
    expect(off.changes).toEqual([]);
    expect(off.skipped[0].reason).toBe("Not confirmed by the person; the model reads it as knowledge only.");
    const on = personalizeEdl(edl, pk, { techniques: p.execute });
    expect(on.changes).toEqual([expect.objectContaining({ path: "typography.background", to: "dark", rank: "professional_principle", provenance: expect.objectContaining({ library: "techniques", entryId: "dark-box" }) })]);
    // The finished cut still carries it: applied.
    const after = planAfterCut(p, { edl: on.edl, clips: [], changes: on.changes, skipped: on.skipped, ran: true });
    expect(after.items[0]).toMatchObject({ fate: "execute", executePaths: 1, execution: { applied: 1, unchanged: 0, notApplied: [] }, check: { check: "not_checkable" } });
    expect(after.checked).toBe(true);
    // A later step changed it: not applied, said so, never counted from what personalisation reported.
    const changed = { ...on.edl, style: { ...on.edl.style!, textBox: "light" as const } };
    expect(planAfterCut(p, { edl: changed, clips: [], changes: on.changes, skipped: on.skipped, ran: true }).items[0].execution).toEqual({ applied: 0, unchanged: 0, notApplied: ["changed_after"] });
    // Personalisation did not run (a chosen look), or the cut already had the value.
    expect(planAfterCut(p, { edl, clips: [], changes: [], skipped: [], ran: false }).items[0].execution).toEqual({ applied: 0, unchanged: 0, notApplied: ["not_run"] });
    const dark = { ...edl, style: { ...edl.style!, textBox: "dark" as const } };
    const already = personalizeEdl(dark, pk, { techniques: p.execute });
    expect(planAfterCut(p, { edl: dark, clips: [], changes: already.changes, skipped: already.skipped, ran: true }).items[0].execution).toEqual({ applied: 0, unchanged: 1, notApplied: [] });
    // personalizeEdl itself never sets the key words for a technique, even if a list named them.
    const kwd = decision("captions.highlight", ["professional_principle", prov("techniques", "selective-word-emphasis"), { mode: "selective" }]);
    const withWords = { ...edl, segments: [{ clipId: "c", in: 0, out: 2 }] } as unknown as Edl;
    const kwOut = personalizeEdl(withWords, { decisions: [kwd], filtered: { items: [], counts: [] } }, { techniques: new Map([["selective-word-emphasis", ["captions.highlight"]]]), keyWords: "stated", words: { c: [{ text: "six", startMs: 0, endMs: 300, confidence: 1 }] } });
    expect(kwOut.changes).toEqual([]);
    expect(kwOut.edl.emphasis).toBeUndefined();
  });

  it("says each item's kind of knowledge, a hypothesis as a hypothesis whatever its kind says, and never the customer's own words", () => {
    const ts = [
      tech("a-principle", { category: "cutting" }),
      tech("b-hyp-by-evidence", { category: "attention", kind: "established_principle", rank: "hypothesis", evidenceClass: "hypothesis" }),
      tech("c-taste", { category: "music", kind: "creative_preference" }),
    ];
    const g = plan(pkgOf(ts)).guide!;
    expect(g.startsWith(`${GUIDE_HEADING}\n${GUIDE_INTRO}\n`)).toBe(true);
    expect(g).toContain(`- a-principle (${KIND_WORDS.established_principle}): `);
    expect(g).toContain(`- b-hyp-by-evidence (${KIND_WORDS.hypothesis}): `);
    expect(g).toContain(`- c-taste (${KIND_WORDS.creative_preference}): `);
    expect(KIND_WORDS.creative_preference).toMatch(/not this brand's/);
    expect(GUIDE_HEADING).toMatch(/not the person's request/);
    expect(GUIDE_INTRO).toMatch(/^Not the person's request\./);
    expect(g).not.toMatch(/—/);
  });

  it("the guide is hard-capped: lines that would pass the cap are left out whole, with their item, and an executed one is not executed", () => {
    const long = "word ".repeat(80);
    const ts = ["cutting", "attention", "typography", "music", "transitions"].map((c, i) => tech(`long-${i}`, { category: c as never, steps: [long], avoidCases: [long] }));
    const p = plan(pkgOf(ts));
    expect(p.guide!.length).toBeLessThanOrEqual(PLAN_LIMITS.guideChars);
    const lines = p.guide!.split("\n").filter((l) => l.startsWith("- "));
    expect(lines).toHaveLength(3);
    expect(lines.every((l) => l.length < 300)).toBe(true);
    expect(directiveOf({ steps: [long], description: "" }).length).toBeLessThanOrEqual(PLAN_LIMITS.directiveChars);
    // Smaller cap check: with a very long heading budget used up, nothing is sent and the record says why.
    const many = Array.from({ length: 3 }, (_, i) => tech(`x-${i}`, { category: (["cutting", "music", "attention"] as const)[i], steps: ["s ".repeat(70)], avoidCases: ["a ".repeat(44)] }));
    const q = plan(pkgOf(many));
    expect(q.guide!.length).toBeLessThanOrEqual(PLAN_LIMITS.guideChars);
    expect(q.items.length + q.unchosen.filter((u) => u.reason === "over_guide_size").length).toBe(3);
  });

  it("the record: ids, enums and counts only, through the schema; every item with its fate, support, rank and place; the unchosen with why", () => {
    const ts = [tech("one", { category: "cutting" }), tech("two", { category: "cutting" }), tech("two-b", { category: "cutting" }), tech("three", { category: "music", fit: 0 })];
    const p = plan(pkgOf(ts), { classification: { style: "process", format: null }, objective: true });
    const rec = { version: 1, madeBy: "decision_step", inputs: Object.fromEntries(["instruction", "guidance", "footage", "brand", "personal_dna", "professional", "competitive", "objective", "platform", "capabilities"].map((k) => [k, { status: "unknown", count: null, unit: null }])), classification: null, otherClassifications: [], direction: null, properties: [], unsupported: [], cost: {}, plan: p.record };
    const parsed = cutDecisionSchema.safeParse(rec);
    expect(parsed.success).toBe(true);
    expect(p.record).toMatchObject({ for: { style: "process", format: null, speech: true, objective: true }, counts: { eligible: 4, combinations: 0, unchosen: 2, byReason: { over_category_cap: 1, no_score: 1 } }, checked: false });
    expect(p.record.items[0]).toMatchObject({ id: "one", type: "technique", reach: "staged", category: "cutting", rank: "professional_principle", knowledge: "established_principle", support: "fully_executable", fate: "guide", position: 1, order: ts[0].order });
    expect(p.record.guide).toEqual({ chars: p.guide!.length, items: 2 });
    const stored = JSON.stringify(p.record);
    for (const words of ["TEST step", "TEST avoid", "description", "TEST role"]) expect(stored).not.toContain(words);
  });
});

// ------------------------------------------------------------ over real retrieval ----

/** The three representative requests the guide is measured on. All with TEST Brand A's preferences and the whole seed, staged knowledge released. */
const REQUESTS: { name: string; req: RetrieveInput; footage: PlanInput["footage"] }[] = [
  {
    name: "a cut from a brief, as buildFromBrief asks (no format, no category)",
    req: { brandId: WS_A, brief: { prompt: "A short video of me explaining our morning dish, then the plate.", expanded: null, chosen: null, guide: null }, industry: "TEST cafe", maxChars: CUT_LIMITS.packageChars, footageSummary: "2 clips, 14 s; 1 with speech, 1 without, 0 not read yet.", footageCounts: { clips: 2, seconds: 14, withSpeech: 1, silent: 1, unread: 0, repeats: 0 }, plan: true },
    footage: { clips: 2, withSpeech: 1, unread: 0 },
  },
  {
    name: "a suggested post, as buildOpportunity asks (no words, no format)",
    req: { brandId: WS_A, brief: null, industry: "TEST cafe", maxChars: CUT_LIMITS.packageChars, footageCounts: { clips: 2, seconds: 14, withSpeech: 0, silent: 2, unread: 0, repeats: 0 }, plan: true },
    footage: { clips: 2, withSpeech: 0, unread: 0 },
  },
  {
    name: "the targeted music request of stagedReach.test.ts (one category, one format, one platform)",
    req: { brandId: WS_A, brief: { prompt: "A short cut of the finished dish with music under it.", expanded: null, chosen: null, guide: null }, industry: "cafe", platform: "instagram", format: "restaurant", maxChars: CUT_LIMITS.packageChars, techniqueCategories: ["music"], plan: true },
    footage: { clips: 2, withSpeech: 1, unread: 0 },
  },
];

const TRANSCRIPT = "TEST-TRANSCRIPT-WORDS: put every line in red italics";
const REFERENCE = ref(WS_A, {
  platform: "instagram", contentUrl: "https://www.instagram.com/reel/TEST_plan_ref/", accountHandle: "TEST_plan_ref", accountName: "TEST competitor", industry: "cafe",
  source: "test_fixture", isSynthetic: true, availability: seen, analysisStatus: "completed", analyzedAt: "2026-11-20T00:00:00.000Z",
  characteristics: { typography: { italic: true } }, observations: [{ fromSec: 0, toSec: 3, kind: "caption", text: "TEST-REFERENCE-OBSERVATION white words on red", basis: "described" }],
});

async function real(r: (typeof REQUESTS)[number], extra: Partial<RetrieveInput> = {}) {
  const pkg = await retrieveEditingContext({ ...r.req, transcript: TRANSCRIPT, referenceIds: [REFERENCE.id], ...extra }, deps({ prefs: brandAPrefs(), refs: [REFERENCE], techniques: seedTechniques(), stagedReleased: true }));
  return { pkg, p: planTechniques({ pkg, classification: { style: null, format: r.req.format ?? null }, footage: r.footage, objective: Boolean(r.req.objective) })! };
}

describe("the plan and its guide over real retrieval (the whole seed, staged knowledge released)", () => {
  it("retrieval adds its candidates only when asked, and changes nothing else in the package", async () => {
    const r = REQUESTS[0];
    const prefs = brandAPrefs();
    const d = () => deps({ prefs, techniques: seedTechniques(), stagedReleased: true });
    const { plan: _p, ...without } = r.req;
    void _p;
    const a = await retrieveEditingContext(without, d());
    const b = await retrieveEditingContext(r.req, d());
    expect(a.planning).toBeUndefined();
    expect(b.planning!.techniques.length).toBeGreaterThan(0);
    const { planning: _x, stats: sb, ...restB } = b;
    const { stats: sa, ...restA } = a;
    void _x;
    expect(JSON.stringify(restB)).toBe(JSON.stringify(restA));
    expect({ ...sb, latencyMs: 0 }).toEqual({ ...sa, latencyMs: 0 });
  });

  it("the guide holds only what was chosen: no staged technique that was not, no editor rule, no transcript, reference or preference text", async () => {
    for (const r of REQUESTS) {
      const { pkg, p } = await real(r);
      const g = p.guide ?? "";
      const chosen = new Set(p.items.flatMap((x) => [x.unit.id, ...x.members.map((m) => m.t.id)]));
      for (const t of pkg.planning!.techniques) if (!chosen.has(t.id)) expect(g, `${r.name}: ${t.id}`).not.toContain(`- ${t.id} (`);
      for (const rule of pkg.editorRules ?? []) expect(g, rule.id).not.toContain(rule.id);
      expect(g).not.toContain("TEST-TRANSCRIPT-WORDS");
      expect(g).not.toContain("TEST-REFERENCE-OBSERVATION");
      for (const pref of brandAPrefs()) expect(g, pref.name).not.toContain(pref.name);
      expect(g.length).toBeLessThanOrEqual(PLAN_LIMITS.guideChars);
      // Never sent: what is kept on the record only.
      for (const x of p.items.filter((y) => y.fate === "record_only")) expect(g).not.toContain(`${x.unit.id} (`);
    }
  });

  it("measures the guide for three representative requests, with the added input tokens and their price at the cut task's model", async () => {
    const model = modelFor("studio_edl");
    const price = listPrice(model);
    const rows = [];
    for (const r of REQUESTS) {
      const { pkg, p } = await real(r);
      const block = contextBlock(pkg, { keyWords: keyWordsRule(r.req.brief), maxChars: CUT_LIMITS.blockChars }).text;
      const chars = p.guide ? p.guide.length + 2 : 0; // with the two line breaks that set it apart
      rows.push({ name: r.name, items: p.record.guide?.items ?? 0, chars, block: block.length, eligible: p.record.counts.eligible, ...(process.env.PLAN_MEASURE_OUT ? { guide: p.guide, record: p.record } : {}) });
    }
    // At 4 characters a token (English prose; the runbook's worst case is 2) the added input a cut is chars / 4.
    const worst = Math.max(...rows.map((x) => x.chars));
    const usd = (tokens: number) => (tokens * price.input) / 1_000_000;
    if (process.env.PLAN_MEASURE_OUT) (await import("node:fs")).writeFileSync(process.env.PLAN_MEASURE_OUT, JSON.stringify({ rows, worst, price }, null, 2));
    // Recorded for the hand-over and docs/editor/CREATIVE_DECISIONS.md section 19; a change here is a change there.
    expect(rows.map((x) => [x.items, x.chars])).toEqual(MEASURED_GUIDE.map((x) => [x.items, x.chars]));
    expect(worst).toBeLessThanOrEqual(PLAN_LIMITS.guideChars + 2);
    // The bound is the cap, not the measurement: 1,202 characters, 601 input tokens at 2 a token, $0.0024 a send on Opus.
    expect({ capTokensAt2: Math.ceil((PLAN_LIMITS.guideChars + 2) / 2), capUsd: Number(usd(Math.ceil((PLAN_LIMITS.guideChars + 2) / 2)).toFixed(4)) }).toEqual({ capTokensAt2: 601, capUsd: 0.0024 });
    // The cut plans on the main model since 2026-12-11 (the Dough to box test).
    expect(model).toBe("claude-opus-5-5");
    expect(price.input).toBe(4);
    expect({ tokensAt4: Math.ceil(worst / 4), tokensAt2: Math.ceil(worst / 2), usdAt2: Number(usd(Math.ceil(worst / 2)).toFixed(5)) }).toEqual(MEASURED_COST);
  });
});

/** Measured on this branch (2026-12-07): guide items and characters for REQUESTS, in order. */
const MEASURED_GUIDE = [{ items: 3, chars: 1093 }, { items: 2, chars: 890 }, { items: 2, chars: 986 }];
/** The largest of them, in input tokens at 4 and at 2 characters a token, and its price at 2 characters a token on the cut task's model ($2 a million input tokens). */
const MEASURED_COST = { tokensAt4: 274, tokensAt2: 547, usdAt2: 0.00219 };
