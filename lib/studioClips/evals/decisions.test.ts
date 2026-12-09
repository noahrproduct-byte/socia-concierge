// The decision evaluation cases (decisions.ts, decisions.cases.ts), checked with no model: every case is well formed;
// the record made for it (the real retrieval, ladder, personalizeEdl and decisionRecordFrom, with cutAndRecord's copy of
// buildFromBrief's steps and a stand-in answer) passes, and the cut carries what the record says was applied, with the person's reading given as this project's instruction; every statement fails on a record
// changed to break only it; and, from the words alone with the decision step off (the switch-off path's record,
// cutAndRecord), exactly the cases whose words ask for something fail. The runner scores the decision step's record
// instead (stepCutAndRecord); that is tested in decisionStep.test.ts.
import { describe, expect, it } from "vitest";
import { cutDecisionSchema } from "@/lib/creativeDecision/types";
import { DECISION_CASES, PLAN_CASES } from "./decisions.cases";
import { STAND_IN_ANSWER, cutAndRecord, cutCheck, cutDisagrees, decisionCaseProblems, decisionJobs, decisionRequest, flip, holdsOn, scoreDecision, type DecisionCase } from "./decisions";
import { requestHash } from "./evalRun";
import { LEVELS } from "./levels";

const recordFor = async (c: DecisionCase, mode: "structured" | "words") => cutAndRecord(await decisionRequest(c, mode), STAND_IN_ANSWER).decision;

describe("the decision cases", () => {
  it("are well formed, with unique ids, at a level, and the checker finds a broken case", () => {
    expect(DECISION_CASES.flatMap(decisionCaseProblems)).toEqual([]);
    expect(new Set(DECISION_CASES.map((c) => c.id)).size).toBe(DECISION_CASES.length);
    for (const c of DECISION_CASES) expect(LEVELS).toContain(c.level);
    const bad: DecisionCase = { ...DECISION_CASES[0], id: "Bad Id", expected: [], mustNot: [{ says: "", check: { kind: "wins", path: "nopath", rank: "nope" as never } }] };
    const problems = decisionCaseProblems(bad).join("\n");
    for (const p of ["lower-case words", "nothing is expected", "a statement without words", "is not a path", "no rank"]) expect(problems).toContain(p);
  });

  it("cover who wins, what is unsupported, guidance and the transcript", () => {
    const checks = DECISION_CASES.flatMap((c) => [...c.expected, ...c.mustNot].map((s) => s.check));
    expect(checks.some((k) => k.kind === "wins" && k.rank === "project_instruction")).toBe(true);
    expect(checks.some((k) => k.kind === "wins" && k.rank === "confirmed_preference")).toBe(true);
    expect(checks.some((k) => k.kind === "wins" && k.rank === "professional_principle")).toBe(true);
    expect(checks.some((k) => k.kind === "unsupported")).toBe(true);
    expect(DECISION_CASES.some((c) => c.brief.guide && c.mustNot.some((s) => s.check.kind === "decidedAt" && s.check.rank === "project_instruction"))).toBe(true);
    expect(DECISION_CASES.some((c) => c.footage === "asks" && c.mustNot.some((s) => s.check.kind === "decidedAt" && s.check.rank === "project_instruction"))).toBe(true);
  });

  it("each pass on the record made once the person's words are read (given as this project's instruction), with the cut agreeing with it", async () => {
    let compared = 0;
    for (const c of DECISION_CASES) {
      const { decision: rec, edl } = cutAndRecord(await decisionRequest(c, "structured"), STAND_IN_ANSWER);
      expect(cutDecisionSchema.safeParse(rec).success, c.id).toBe(true);
      expect(scoreDecision(c, rec, edl), c.id).toMatchObject({ result: "pass", failed: [] });
      compared += rec.properties.filter((p) => p.execution === "applied" && p.applied && !p.applied.field.includes(",") && p.applied.field !== "emphasis").length;
    }
    // The comparison is not empty: applied fields were compared with the cut.
    expect(compared).toBeGreaterThan(5);
  });

  it("the reviewer's records: a winner whose value means something else fails, applied with no entry fails, guidance is not compared", async () => {
    const c = DECISION_CASES.find((x) => x.id === "guidance-is-not-the-request")!;
    const { decision: rec, edl } = cutAndRecord(await decisionRequest(c, "structured"), STAND_IN_ANSWER);
    const bg = rec.properties.find((p) => p.path === "typography.background")!;
    expect([bg.source!.rank, bg.execution, bg.applied!.to, edl.style!.textBox]).toEqual(["confirmed_preference", "applied", "light", "light"]);
    // 1. The preference's light box won, applied.to changed to "dark" and the cut showing dark: the record contradicts itself.
    const said = { ...rec, properties: rec.properties.map((p) => (p === bg ? { ...p, applied: { ...p.applied!, to: "dark" } } : p)) };
    const darkCut = { ...edl, style: { ...edl.style!, textBox: "dark" as const } };
    const s1 = scoreDecision(c, said, darkCut);
    expect(s1.result).toBe("fail");
    expect(s1.failed).toEqual([expect.stringMatching(/^the cut: typography\.background: the winner's value .* means style\.textBox "light", the record says "dark"$/)]);
    // 2. Recorded applied with the applied entry removed.
    const bare = { ...rec, properties: rec.properties.map((p) => (p === bg ? (({ applied: _a, ...rest }) => rest)(p) : p)) };
    expect(scoreDecision(c, bare, edl).failed).toEqual(["the cut: typography.background: recorded as applied with no record of what was applied"]);
    // 3. Recorded guidance: not compared with the cut, and said so.
    const guided = { ...rec, properties: rec.properties.map((p) => (p === bg ? (({ applied: _a, ...rest }) => ({ ...rest, execution: "guidance" as const }))(p) : p)) };
    const s3 = scoreDecision(c, guided, darkCut);
    expect(s3.failed).not.toEqual(expect.arrayContaining([expect.stringMatching(/^the cut: typography\.background/)]));
    expect(s3.notCompared).toContain("typography.background: guidance, not compared with the cut (the model was free to follow it or not)");
    // A value kept as a marker is not passed silently.
    const marked = { ...rec, properties: rec.properties.map((p) => (p === bg ? { ...p, value: { text: true, chars: 12 } } : p)) };
    expect(cutCheck(edl, marked as typeof rec).notCompared).toContain("typography.background: the record keeps the value as a marker; cannot be compared");
  });

  it("fail when the cut does not carry what the record says won, whichever of the two is wrong", async () => {
    const c = DECISION_CASES.find((x) => x.id === "instruction-beats-preference-text-box")!;
    const { decision: rec, edl } = cutAndRecord(await decisionRequest(c, "structured"), STAND_IN_ANSWER);
    expect(edl.style!.textBox).toBe("dark");
    // The cut carries the brand's light box while the record says the instruction's dark box was applied.
    const wrongCut = { ...edl, style: { ...edl.style!, textBox: "light" as const } };
    expect(cutDisagrees(wrongCut, rec)).toEqual([expect.stringMatching(/^typography\.background: the record says style\.textBox was set to "dark", the cut has "light"$/)]);
    expect(scoreDecision(c, rec, wrongCut).failed).toEqual([expect.stringMatching(/^the cut: typography\.background/)]);
    // The record says the caption box was applied off while the cut has it on.
    const wrongRec = { ...rec, properties: rec.properties.map((p) => (p.path === "captions.background" && p.applied ? { ...p, applied: { ...p.applied, to: false } } : p)) };
    expect(scoreDecision(DECISION_CASES[1], wrongRec, edl).failed).toEqual(expect.arrayContaining([expect.stringMatching(/^the cut: captions\.background/)]));
  });

  it("fail on a record changed to break any one statement, and name that statement", async () => {
    for (const c of DECISION_CASES) {
      const rec = await recordFor(c, "structured");
      for (const st of c.expected) {
        const wrong = flip(rec, st.check, false);
        expect(holdsOn(st.check, wrong), `${c.id}: ${st.says}`).toBe(false);
        const score = scoreDecision(c, wrong);
        expect(score.result, `${c.id}: ${st.says}`).toBe("fail");
        expect(score.failed).toContain(`expected: ${st.says}`);
      }
      for (const st of c.mustNot) {
        const wrong = flip(rec, st.check, true);
        expect(holdsOn(st.check, wrong), `${c.id}: ${st.says}`).toBe(true);
        expect(scoreDecision(c, wrong).failed).toContain(`must not: ${st.says}`);
      }
    }
  });

  it("fail on the two mistakes they exist for: the instruction ignored, SOCIA's guidance taken as the request", async () => {
    const ignored = DECISION_CASES.find((c) => c.id === "instruction-beats-preference-text-box")!;
    const rec = await recordFor(ignored, "structured");
    const bg = rec.properties.find((p) => p.path === "typography.background")!;
    // The brand's light box put back as the winner, the person's instruction dropped from the record.
    const wrong = { ...rec, properties: rec.properties.map((p) => (p === bg ? { ...p, source: { ...p.losers[0] }, losers: p.losers.slice(1) } : p)) };
    expect(scoreDecision(ignored, wrong).result).toBe("fail");
    const guidance = DECISION_CASES.find((c) => c.id === "guidance-is-not-the-request")!;
    const g = await recordFor(guidance, "words");
    const taken = { ...g, properties: g.properties.map((p) => (p.path === "typography.background" ? { ...p, source: { rank: "project_instruction" as const, provenance: { library: "request" as const, source: "TEST read from SOCIA's guidance", evidence: "inferred" as const, confidence: "unknown" as const } } } : p)) };
    expect(scoreDecision(guidance, taken).failed).toEqual(expect.arrayContaining([expect.stringMatching(/^must not: a property decided by an instruction/), expect.stringMatching(/^expected: the text background is won by the brand/)]));
  });

  it("from the words alone with the decision step off, exactly the cases whose words ask for something fail: that record has no reader of words", async () => {
    const failing: string[] = [];
    for (const c of DECISION_CASES) if ((scoreDecision(c, await recordFor(c, "words"))).result === "fail") failing.push(c.id);
    expect(failing).toEqual(DECISION_CASES.filter((c) => c.reading).map((c) => c.id));
  });

  it("are jobs for the shared runner: one call a case, keyed and grouped by case", () => {
    const jobs = decisionJobs(DECISION_CASES, DECISION_CASES.map((c) => ({ model: "m", max_tokens: 1, messages: [{ role: "user", content: c.id }] })));
    expect(jobs.map((j) => j.caseId)).toEqual(DECISION_CASES.map((c) => c.id));
    expect(new Set(jobs.map((j) => j.key)).size).toBe(jobs.length);
    expect(jobs.every((j) => j.group === j.key && j.key.startsWith("decision:"))).toBe(true);
  });

  it("build the same request every time, so a resumed run recognises its answered calls", async () => {
    for (const c of DECISION_CASES) {
      const [a, b] = [await decisionRequest(c, "words"), await decisionRequest(c, "words")];
      expect(requestHash({ text: a.text, knowledge: a.acct.knowledge ?? null }), c.id).toBe(requestHash({ text: b.text, knowledge: b.acct.knowledge ?? null }));
    }
  });
});

describe("the technique plan's cases", () => {
  it("are well formed, unique among every decision case, each makes a plan, and a plan check in a case without one is caught", () => {
    expect(PLAN_CASES.flatMap(decisionCaseProblems)).toEqual([]);
    const ids = [...DECISION_CASES, ...PLAN_CASES].map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(PLAN_CASES.every((c) => c.plan)).toBe(true);
    const bad: DecisionCase = { ...DECISION_CASES[0], plan: undefined, expected: [{ says: "x", check: { kind: "planned", id: "Not An Id", fates: ["nope" as never] } }] };
    expect(decisionCaseProblems(bad).join("\n")).toMatch(/a plan check names no technique id, or a fate that does not exist[\s\S]*a plan check in a case that makes no plan/);
    // Two decision cases are made with both switches on since 2026-12-08 (branch ws-exec): their record needs a look
    // value read from the person's words, which the answer carries only there. The others make no plan.
    expect(DECISION_CASES.filter((c) => c.plan).map((c) => c.id)).toEqual(["instruction-beats-preference-text-box", "unsupported-free-position"]);
  });

  it("each passes on the record, with the plan checked against the finished cut; what must be planned is, what must not is not", async () => {
    for (const c of PLAN_CASES) {
      const r = await decisionRequest(c, "words");
      expect(r.planned, c.id).toBeDefined();
      const { decision: rec, edl } = cutAndRecord(r, STAND_IN_ANSWER);
      expect(cutDecisionSchema.safeParse(rec).success, c.id).toBe(true);
      expect(rec.plan!.checked, c.id).toBe(true);
      expect(scoreDecision(c, rec, edl), c.id).toMatchObject({ result: "pass", failed: [] });
      // The guide is sent in its own section, and only what the plan sends is in it.
      expect(r.acct.techniqueGuide ?? "", c.id).toContain("# SOCIA's professional guidance for this cut");
      for (const i of rec.plan!.items.filter((x) => x.fate === "record_only")) expect(r.acct.techniqueGuide ?? "", `${c.id} ${i.id}`).not.toContain(`- ${i.id} (`);
    }
  });

  it("each scorer fails on a plan changed to break any one statement, and names it", async () => {
    for (const c of PLAN_CASES) {
      const rec = cutAndRecord(await decisionRequest(c, "words"), STAND_IN_ANSWER).decision;
      for (const st of c.expected) {
        const wrong = flip(rec, st.check, false);
        expect(holdsOn(st.check, wrong), `${c.id}: ${st.says}`).toBe(false);
        expect(scoreDecision(c, wrong).failed, `${c.id}: ${st.says}`).toContain(`expected: ${st.says}`);
      }
      for (const st of c.mustNot) {
        const wrong = flip(rec, st.check, true);
        expect(holdsOn(st.check, wrong), `${c.id}: ${st.says}`).toBe(true);
        expect(scoreDecision(c, wrong).failed, `${c.id}: ${st.says}`).toContain(`must not: ${st.says}`);
      }
    }
  });

  it("fail on the plan's own mistakes: a technique the brand's preference beat planned after all, one the editor cannot do sent as guidance", async () => {
    const keyWords = PLAN_CASES.find((c) => c.id === "plan-brand-no-key-words-beats-emphasis")!;
    const rec = cutAndRecord(await decisionRequest(keyWords, "words"), STAND_IN_ANSWER).decision;
    const planned = flip(rec, { kind: "planned", id: "selective-word-emphasis", fates: ["guide"] }, true);
    expect(scoreDecision(keyWords, planned).failed).toContain("must not: the key-word technique planned");
    const music = PLAN_CASES.find((c) => c.id === "plan-targeted-music-request")!;
    const m = cutAndRecord(await decisionRequest(music, "words"), STAND_IN_ANSWER).decision;
    const sent = { ...m, plan: { ...m.plan!, items: m.plan!.items.map((i) => (i.id === "music-ends-on-its-own-ending" ? { ...i, fate: "guide" as const } : i)) } };
    // (It stays planned on the record only as a member of the music combination, so only the must-not fails.)
    expect(scoreDecision(music, sent).failed).toEqual(["must not: music ending on its own ending sent or set (the editor cannot)"]);
  });

  it("a plan case's request is the same every time, so a resumed run recognises its answered calls", async () => {
    for (const c of PLAN_CASES) {
      const [a, b] = [await decisionRequest(c, "words"), await decisionRequest(c, "words")];
      expect(requestHash({ text: a.text, knowledge: `${a.acct.knowledge ?? ""}${a.acct.techniqueGuide ?? ""}` }), c.id).toBe(requestHash({ text: b.text, knowledge: `${b.acct.knowledge ?? ""}${b.acct.techniqueGuide ?? ""}` }));
    }
  });
});
