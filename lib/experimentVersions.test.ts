import { describe, expect, it } from "vitest";
import { experimentInsights, experimentsEvidence, type ExperimentTest } from "./experiments";
import { evaluateVersions, type WeekNumber } from "./experimentVersions";
import { growthLines } from "./growthEngine/lines";
import { standingOf, testsView } from "./growthEngine/tests";
import { cleanDraft } from "./intel/insight";
import { normalizePlanItem, sanitizePlanItems } from "./planItems";
import { applyEdits, cleanVersions, differenceMissing, halfNamed, withoutLeftover, normalizeStrategy, strategyLines, type ExperimentVersion, type VersionKey } from "./strategy";

const V: ExperimentVersion[] = [{ key: "a", label: "Question hook", does: "Opens on a question" }, { key: "b", label: "Bold claim", does: "Opens on a claim" }];
const NOW = new Date("2026-12-18T12:00:00.000Z");
type O = Partial<WeekNumber> & { state?: ExperimentTest["state"] };
const post = (version: VersionKey | undefined, value: number | null, o: O = {}) => {
  const { state = "published", ...w } = o;
  return {
    test: { planId: "p", planCreatedAt: "2026-11-01", day: "Friday", title: "T", state, platform: null, permalink: null, multiplier: 9, early: false, publishedAt: "2026-11-03T12:00:00Z", version } as ExperimentTest,
    weeks: state === "published" ? [{ platform: "instagram" as const, trial: false, value, waiting: false, ...w }] : [],
  };
};
const set = (a: number[], b: number[], o: O = {}) => [...a.map((v) => post("a", v, o)), ...b.map((v) => post("b", v, o))];

describe("versions compared with each other", () => {
  it("says nothing before four posts of each, however far apart they are", () => {
    const r = evaluateVersions(set([900, 800, 950, 870], [10, 12, 11]), V);
    expect(r.verdict).toBe("too_early");
    expect(r.versions!.ahead).toBeNull();
    expect(r.interpretation).toContain('4 of "Question hook" and 3 of "Bold claim". It needs 4 of each.');
    expect(r.nextAction).toBe('Plan 1 "Bold claim". Your next weekly plans include them.');
  });

  it("names the version ahead when the posts agree, and calls it a hint", () => {
    const r = evaluateVersions(set([90, 80, 95, 87], [40, 42, 51, 38]), V);
    expect(r).toMatchObject({ verdict: "ahead", measured: 8, versions: { ahead: "a", platform: "instagram", trial: false, number: "interactions" } });
    expect(r.interpretation).toContain("a hint, not proof");
    expect(standingOf(r)).toBe("promising");
    expect(standingOf(evaluateVersions(set([90, 80, 95, 87, 88, 91], [40, 42, 51, 38, 41, 44]), V))).toBe("confirmed");
  });

  it("calls it too close when one huge post makes the difference, or the numbers are tiny", () => {
    expect(evaluateVersions(set([9000, 41, 39, 43], [40, 42, 51, 38]), V).verdict).toBe("level");
    const tiny = evaluateVersions(set([4, 4, 4, 4], [1, 1, 1, 1]), V);
    expect(tiny.verdict).toBe("level");
    expect(tiny.interpretation).toContain("too small to compare");
  });

  it("seldom names a winner between identical versions, even when looked at after every post", () => {
    let seed = 7, wins = 0;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const one = () => 1000 * Math.exp(0.6 * Math.sqrt(-2 * Math.log(rnd() || 1e-9)) * Math.cos(2 * Math.PI * rnd()));
    for (let i = 0; i < 1000; i++) {
      const a: number[] = [], b: number[] = [];
      let won = false;
      for (let n = 1; n <= 8; n++) { a.push(one()); b.push(one()); if (n >= 4 && evaluateVersions(set(a, b), V).verdict === "ahead") won = true; }
      if (won) wins++;
    }
    expect(wins / 1000).toBeLessThan(0.12);
  });

  it("never mixes Trial Reels with normal posts, platforms, or collab posts", () => {
    const trials = set([900, 910, 920, 930], []).map((r) => ({ ...r, weeks: [{ ...r.weeks[0], trial: true }] }));
    expect(evaluateVersions([...trials, ...set([], [10, 11, 12, 13])], V).verdict).toBe("too_early");
    expect(evaluateVersions([...set([900, 910, 920, 930], [], { platform: "youtube" }), ...set([], [10, 11, 12, 13])], V).verdict).toBe("too_early");
    expect(evaluateVersions(set([90, 80, 95, 87], [40, 42, 51, 38], { collab: true }), V).measured).toBe(0);
    const both = evaluateVersions(set([90, 80, 95, 87], [40, 42, 51, 38], { trial: true }), V);
    expect(both.versions).toMatchObject({ trial: true, ahead: "a" });
    expect(both.interpretation).toContain("as Trial Reels");
  });

  it("leaves out posts with no version or no reading, and waits for the week to pass", () => {
    const r = evaluateVersions([...set([90, 80], [40]), post(undefined, 500), post("b", null), post("a", null, { waiting: true }), post("b", null, { state: "scheduled" })], V);
    expect(r.measured).toBe(3);
    expect(r.interpretation).toContain("2 test posts aren't counted");
    expect(r.nextAction).toBe('Post the ones waiting: 1 "Bold claim". Then plan 1 "Question hook" and 2 "Bold claim".');
    expect(r.tests.every((t) => t.multiplier === null)).toBe(true);
    expect(evaluateVersions([1, 2, 3, 4].flatMap(() => [post("a", null, { waiting: true }), post("b", null, { waiting: true })]), V).nextAction).toContain("Wait for the posts already out");
  });

  it("promises no more posts for an experiment that has ended", () => {
    const few = evaluateVersions(set([90], [40]), V, true);
    expect(few.nextAction).toBe("It ended before each version had enough posts to say.");
    expect(testsView([{ id: "eabc1", hypothesis: "H", status: "stopped", result: few }], [], [], NOW).results[0].next).toBe(few.nextAction);
    expect(evaluateVersions(set([90, 80, 95, 87], [40, 42, 51, 38]), V, true).nextAction).not.toMatch(/post \d|plan/i);
  });

  it("says versions that match match", () => {
    const same = Array<number>(8).fill(50);
    expect(evaluateVersions(set(same, same), V).interpretation).toContain("There's little between them.");
    expect(evaluateVersions(set([9000, 4000, 39, 43], [40, 42, 51, 38]), V).interpretation).toContain("vary too much");
  });

  it("gives every page the same answer", () => {
    const strategy = { id: "eabc1", hypothesis: "Questions may hold people", test: "Four of each", measure: "interactions", versions: V, same: "Same topic." };
    const row = { id: "eabc1", hypothesis: strategy.hypothesis, status: "running", result: evaluateVersions(set([90, 80, 95, 87], [40, 42, 51, 38]), V) };
    const view = testsView([row], [strategy], [], NOW), [t] = view.results;
    expect(t.versions).toEqual([{ label: "Question hook", does: V[0].does, measured: 4, typical: "89 interactions", ahead: true }, { label: "Bold claim", does: V[1].does, measured: 4, typical: "41 interactions", ahead: false }]);
    expect(t.posts[0]).toMatchObject({ version: "Question hook", number: "90 interactions", note: null });
    for (const text of [t.reading, experimentsEvidence([row]), growthLines({ trends: [], followers: null, limit: null, gap: null, ...view })]) expect(text).toContain('"Question hook" is ahead');
    const [d] = experimentInsights([row], NOW);
    expect(cleanDraft(d)).not.toBeNull();
    expect(d).toMatchObject({ fingerprint: "experiment:eabc1:ahead:a", title: "Experiment has a version ahead: Questions may hold people" });
    expect(JSON.stringify([t, d])).not.toContain("your median");
  });
});

describe("watch time and skip rate beside the versions (stage 5)", () => {
  const watched = (value: number, watchMs: number | null, skipRate: number | null = null) => ({ watchMs, skipRate, value });
  const rows = (a: ReturnType<typeof watched>[], b: ReturnType<typeof watched>[]) => [
    ...a.map((x) => post("a", x.value, { watchMs: x.watchMs, skipRate: x.skipRate })),
    ...b.map((x) => post("b", x.value, { watchMs: x.watchMs, skipRate: x.skipRate })),
  ];

  it("shows the typical of each when every counted post has it, after the call, and never changes the call", () => {
    const a = [90, 80, 95, 87].map((v, i) => watched(v, [6000, 6200, 5800, 6100][i], [40, 42, 38, 41][i]));
    const b = [40, 42, 51, 38].map((v, i) => watched(v, [9000, 9400, 8800, 9100][i], [30, 31, 29, 33][i]));
    const r = evaluateVersions(rows(a, b), V);
    const plain = evaluateVersions(set([90, 80, 95, 87], [40, 42, 51, 38]), V);
    expect(r.verdict).toBe(plain.verdict);
    expect(r.versions!.ahead).toBe("a");
    expect(r.versions!.results.map((x) => [x.watchMs, x.skipRate])).toEqual([[6050, 40.5], [9050, 30.5]]);
    expect(r.interpretation).toContain('a hint, not proof. Also, a typical view lasted 6.1 seconds on "Question hook" and 9.1 seconds on "Bold claim"; typically 41% of viewers of "Question hook" and 31% of viewers of "Bold claim" scrolled away within 3 seconds. The call is on interactions only.');
  });

  it("leaves a number out when one post of any version lacks it, and says nothing of it before the call is possible", () => {
    const a = [90, 80, 95, 87].map((v) => watched(v, 6000, 40));
    const b = [40, 42, 51, 38].map((v, i) => watched(v, i === 0 ? null : 9000, 30));
    const r = evaluateVersions(rows(a, b), V);
    expect(r.versions!.results[1].watchMs).toBeNull();
    expect(r.interpretation).not.toContain("a typical view lasted");
    expect(r.interpretation).toContain("typically 40% of viewers");
    const early = evaluateVersions(rows(a.slice(0, 3), b), V);
    expect(early.verdict).toBe("too_early");
    expect(early.interpretation).not.toContain("view lasted");
    expect(evaluateVersions(set([90, 80, 95, 87], [40, 42, 51, 38]), V).interpretation).not.toContain("Also,");
  });
});

describe("versions on the strategy and the plan", () => {
  const raw = { experiments: [{ dimension: "hook", hypothesis: "H", test: "t", measure: "m", versions: [{ label: "Question hook", does: "x" }, { label: "Bold claim", does: "y" }], same: "Topic" }] };
  const s = normalizeStrategy(raw, { growth: null, goalLine: null, basedOn: [], now: NOW });

  it("keeps two that differ, and none when there is nothing to compare", () => {
    expect(s.experiments[0].versions!.map((v) => v.key)).toEqual(["a", "b"]);
    expect(strategyLines(s)).toContain("Versions: a = Question hook (x); b = Bold claim (y).");
    expect(cleanVersions([{ label: "Question hook" }, { label: "question  hook!" }])).toEqual([]);
    expect(cleanVersions([{ label: "One" }, { label: "" }])).toEqual([]);
    expect(cleanVersions([{ label: "Gancho de niño" }, { label: "質問" }])).toHaveLength(2);
    expect(cleanVersions("nope")).toEqual([]);
  });

  it("does not let an edit change what posts already out were made as", () => {
    const e = applyEdits(s, { experiments: [{ ...s.experiments[0], hypothesis: "New words", versions: [{ key: "a", label: "Other", does: "" }, { key: "b", label: "Thing", does: "" }] }] }, NOW);
    expect(e.experiments[0]).toMatchObject({ hypothesis: "New words", versions: s.experiments[0].versions, same: "Topic" });
  });

  it("gives versions to a new experiment only, and spots one that's half named", () => {
    const plain = { ...s, experiments: [{ ...s.experiments[0], id: "eold1", versions: undefined, same: undefined }] };
    const e = applyEdits(plain, { experiments: [{ ...plain.experiments[0], versions: V }, { hypothesis: "New", test: "t", measure: "m", versions: V }] }, NOW);
    expect(e.experiments.map((x) => x.versions?.length ?? 0)).toEqual([0, 2]);
    expect(halfNamed([{ label: "One" }, { label: "" }])).toBe(true);
    expect(halfNamed([{ label: "One" }, { label: "one" }])).toBe(true);
    expect([halfNamed(undefined), halfNamed([{ label: "" }, { label: " " }]), halfNamed(V)]).toEqual([false, false, false]);
    // Without what differs, "Make versions to test" can't be offered (canMakeVersions), so the form asks.
    expect([differenceMissing({ versions: V }), differenceMissing({ versions: V, dimension: "hook" }), differenceMissing({}), differenceMissing({ versions: [{ key: "a", label: "", does: "" }] })]).toEqual([true, false, false, false]);
    const row = { hypothesis: "h", test: "t", measure: "m", dimension: "topic" as const };
    expect([withoutLeftover(row).dimension, withoutLeftover({ ...row, versions: V }).dimension, withoutLeftover({ ...row, id: "e0lab1" }).dimension]).toEqual([undefined, "topic", "topic"]);
  });

  it("tags a plan post with a version only beside an experiment, through a round trip", () => {
    const base = { day: "Friday", concept: "c", hook: "h", format: "Reel", rationale: "", evidence: "", predictedPerformance: "" };
    expect(normalizePlanItem({ ...base, experiment: "eabc1", version: "b" }).version).toBe("b");
    expect(normalizePlanItem({ ...base, version: "b" }).version).toBeUndefined();
    expect(normalizePlanItem({ ...base, experiment: "eabc1", version: "z" as never }).version).toBeUndefined();
    expect(sanitizePlanItems([{ ...base, experiment: "eabc1", version: "a" }])[0].version).toBe("a");
  });
});
