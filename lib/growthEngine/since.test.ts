// Whether a finished experiment's lesson still holds in the regular posts built on it (plan section 7e).
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Evidence } from "../planEvidence";
import type { PlanOutcome } from "../planOutcomes";
import { polishItem } from "../planGenerate";
import { cleanEvidenceSplit, normalizePlanItem, sanitizePlanItems } from "../planItems";
import { citableResults, experimentsForPlan, lessonAction, lessonInsights, lessonsEvidence, lessonsFrom, type LessonRow, type Since } from "./lessons";
import { recordSince, sinceEnded } from "./since";
import { recordExperiments } from "./store";

const { loadPlanOutcomes } = vi.hoisted(() => ({ loadPlanOutcomes: vi.fn() }));
vi.mock("../planOutcomesLoad", async (real) => ({ ...(await real<object>()), loadPlanOutcomes }));

const NOW = new Date("2026-12-23T12:00:00Z");
const ago = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString();
const ID = "emw1c21u00", TWO = "emw1c21u03";
type Item = Record<string, unknown>;
const post = (o: Item = {}): Item => ({ day: "Monday", concept: "c", title: "t", builtOn: [ID], ...o });
const plan = (id: string, made: number, items: Item[]) => ({ id, created_at: ago(made), data: { weeklyPlan: items } as never });
/** One outcome per item: its multiplier on Instagram, and how many days ago it went out. */
const outcome = (rows: ({ x: number | null; out: number; early?: boolean; extra?: Item; result?: Item } | null)[]) => ({
  items: rows.map((r) => (r ? { state: "published", publishedAt: ago(r.out), results: [{ platform: "instagram", multiplier: r.x, measured: r.x != null, early: r.early ?? false, ...r.result }], ...r.extra } : { state: "draft", publishedAt: null, results: [] })),
}) as unknown as PlanOutcome;
const read = (items: Item[], rows: Parameters<typeof outcome>[0], ended = 60) => sinceEnded(ID, ago(ended), [plan("p", 40, items)], new Map([["p", outcome(rows)]]), NOW);

describe("reading the regular posts built on a lesson", () => {
  it("says it still holds, or has stopped, by the one verdict rule", () => {
    expect(read([post(), post(), post()], [{ x: 1.4, out: 30 }, { x: 1.6, out: 25 }, { x: 1.3, out: 20 }])).toMatchObject({ verdict: "supported", measured: 3, endedAt: ago(60), lastAt: ago(20) });
    expect(read([post(), post(), post()], [{ x: 0.5, out: 30 }, { x: 0.7, out: 25 }, { x: 0.8, out: 20 }])).toMatchObject({ verdict: "not_supported", measured: 3 });
  });
  it("says nothing on too few posts, unsettled ones, or low numbers under two weeks old", () => {
    expect(read([post(), post()], [{ x: 0.5, out: 30 }, { x: 0.5, out: 25 }])).toBeNull();
    expect(read([post(), post(), post()], [{ x: 0.5, out: 30 }, { x: 0.5, out: 25 }, { x: 0.5, out: 1, early: true }])).toBeNull();
    expect(read([post(), post(), post()], [{ x: 0.5, out: 9 }, { x: 0.5, out: 8 }, { x: 0.5, out: 7 }])).toBeNull();
    expect(read([post(), post(), post()], [null, null, null])).toBeNull();
  });
  it("counts only regular posts that were really built on it, once each, from plans made after it ended", () => {
    const good = { x: 1.5, out: 30 };
    const not = (item: Item, row: Parameters<typeof outcome>[0][number] = good) => read([post(), post(), item], [good, good, row]);
    expect(not(post())).not.toBeNull();
    expect(not(post({ builtOn: undefined }))).toBeNull();
    expect(not(post({ builtOn: ["e9other"] }))).toBeNull();
    expect(not(post({ experiment: "e9other" }))).toBeNull();
    expect(not(post({ decision: { status: "rejected" } }))).toBeNull();
    expect(not(post(), { ...good, extra: { duplicate: true } })).toBeNull();
    expect(not(post(), { ...good, result: { apart: "trial" } })).toBeNull();
    expect(read([post(), post(), post()], [good, good, good], 30)).toBeNull();
  });
  it("keeps no platform numbers, only the verdict and how many posts", () => {
    expect(Object.keys(read([post(), post(), post()], [{ x: 1.4, out: 30 }, { x: 1.6, out: 25 }, { x: 1.3, out: 20 }])!).sort()).toEqual(["at", "endedAt", "lastAt", "measured", "verdict"]);
  });
  it("gives no answer while the platform it would be read on can't be read, and isn't stopped by a lesser one", () => {
    const on = (ig: Item, yt: Item | null) => ({ state: "published", publishedAt: ago(30), results: [{ platform: "instagram", measured: true, early: false, ...ig }, ...(yt ? [{ platform: "youtube", measured: true, early: false, ...yt }] : [])] });
    const say = (rows: unknown[]) => sinceEnded(ID, ago(60), [plan("p", 40, rows.map(() => post()))], new Map([["p", { items: rows } as unknown as PlanOutcome]]), NOW);
    const four = (ig: Item, yt: Item) => [on(ig, yt), on(ig, yt), on(ig, yt), on(ig, null)];
    const lost = { multiplier: null, measured: false, unread: true };
    expect(say(four({ multiplier: 1.5 }, { multiplier: 0.5 }))).toMatchObject({ verdict: "supported", measured: 4 });
    expect(say(four(lost, { multiplier: 0.5 }))).toBeNull();
    expect(say(four({ multiplier: 1.5 }, lost))).toMatchObject({ verdict: "supported", measured: 4 });
  });
});

const row = (since: Since | null, o: Partial<LessonRow> = {}, verdict: "supported" | "not_supported" = "supported"): LessonRow => ({
  id: "r1", experiment_id: ID, hypothesis: "Faces first get more saves.", status: "done", versions: null, result: { verdict, measured: 5, ahead: null, posts: null, since }, closed_at: ago(60), updated_at: ago(1), ...o,
});
const since = (verdict: Since["verdict"], last = 20, ended = 60): Since => ({ verdict, measured: 4, endedAt: ago(ended), lastAt: ago(last), at: ago(1) });
const lesson = (r: LessonRow) => lessonsFrom([r], new Set(), NOW)[0];

describe("a lesson with regular posts since", () => {
  it("is marked for testing again once those posts fall below the usual, with a next step", () => {
    const l = lesson(row(since("not_supported")));
    expect(l.recheck).toBe("stopped");
    const text = lessonsEvidence([l]);
    expect(text).toContain("Since then, 4 regular posts built on it typically fell below your usual.");
    expect(text).toContain("Worth testing again: the regular posts built on it since are below your usual.");
    expect(lessonAction(l)).toMatch(/^Leave it out of the next plan/);
    expect(lessonInsights([l], NOW)[0].fingerprint).toBe(`lesson:${ID}:supported:stopped`);
    expect(lessonsEvidence([lesson(row(since("faded")))])).toContain("the latest regular posts built on it fell below your usual");
  });
  it("isn't called old while recent regular posts still beat the usual, and is once they are old too", () => {
    const old = { closed_at: ago(200) };
    expect(lesson(row(null, old)).recheck).toBe("old");
    expect(lesson(row(since("supported", 20, 200), old)).recheck).toBe(false);
    expect(lesson(row(since("supported", 120, 200), old)).recheck).toBe("old");
    expect(lesson(row(since("mixed", 20, 200), old)).recheck).toBe("old");
  });
  it("forgets the posts counted from an earlier end once the experiment was run again", () => {
    const again = lesson(row(since("not_supported"), { closed_at: ago(2) }));
    expect(again).toMatchObject({ since: null, recheck: false });
    expect(again.line).not.toContain("Since then");
  });
  it("is said once: the live reading of an experiment that is a lesson now is left out", () => {
    const l = lesson(row(since("not_supported")));
    const live = (id: string, status: string) => ({ id, hypothesis: "h", status, result: { verdict: "supported", interpretation: "Beat the usual.", nextAction: "Make it a regular part of your plan." } }) as never;
    const out = experimentsForPlan([live(ID, "done"), live("e1run", "running")], [l]);
    expect(out.experimentsBlock).toContain("[e1run]");
    expect(out.experimentsBlock).not.toContain(ID);
    expect(out.lessonsBlock).toContain("Leave it out of the next plan");
    expect(out.experimentResults).toEqual([{ id: ID, ended: true, lead: false }, { id: "e1run", ended: false, lead: true }]);
  });
  it("says nothing of a finished experiment while the lessons can't be read: it may have stopped holding", () => {
    const live = (id: string, status: string) => ({ id, hypothesis: "h", status, result: { verdict: "supported", interpretation: "Beat the usual.", nextAction: "Make it a regular part of your plan." } }) as never;
    const out = experimentsForPlan([live(ID, "done"), live("e1run", "running")], null);
    expect(out.experimentsBlock).not.toContain(ID);
    expect(out).toMatchObject({ lessonsBlock: "", experimentResults: [{ id: "e1run", ended: false, lead: true }] });
  });
  it("is as before without any, and a lesson that isn't a lead has none", () => {
    expect(lesson(row(null))).toMatchObject({ recheck: false, since: null });
    expect(lesson(row(null)).line).not.toContain("Since then");
    expect(lesson(row(since("supported"), {}, "not_supported")).since).toBeNull();
  });
});

describe("a plan post that cites an experiment's result", () => {
  const evidence = { experimentResults: [{ id: ID, ended: true, lead: true }, { id: "emw1c21u01", ended: true, lead: false }, { id: "emw1c21u02", ended: false, lead: true }] } as unknown as Evidence;
  const item = (o: Item) => polishItem({ day: "Monday", concept: "c", hook: "h", format: "Reel", rationale: "", evidence: "", predictedPerformance: "", ...o } as never, evidence);
  const split = (...observed: string[]) => ({ evidenceSplit: { observed, reading: "r", expect: "e", basis: "data" } });

  it("keeps the line without the code, stays 'data', and carries the experiment", () => {
    const p = item(split(`[${ID}, ended Dec 21, 2026] supported by 5 test posts: faces first.`));
    expect(p.evidenceSplit).toMatchObject({ observed: ["Supported by 5 test posts: faces first."], basis: "data" });
    expect(p.builtOn).toEqual([ID]);
  });
  it("doesn't build on one that isn't a lead, though it is still a source", () => {
    const p = item(split("[emw1c21u01] Not supported by 3 test posts: long intros."));
    expect(p.evidenceSplit?.basis).toBe("data");
    expect(p.builtOn).toBeUndefined();
  });
  it("never marks a test post, and turns a 'test' of a finished experiment into a post built on it", () => {
    expect(item({ ...split(`[${ID}] Supported.`), experiment: "emw1c21u02" })).toMatchObject({ experiment: "emw1c21u02", builtOn: undefined });
    expect(item({ ...split(), experiment: ID, version: "a" })).toMatchObject({ experiment: undefined, version: undefined, builtOn: [ID] });
  });
  it("doesn't leave such a post calling itself a test", () => {
    const test = { evidenceSplit: { observed: [`[${ID}] Supported by 5 test posts.`], reading: "r", expect: "e", basis: "experiment" }, predictedPerformance: "Experiment" };
    expect(item({ ...test, experiment: ID })).toMatchObject({ evidenceSplit: { basis: "data" }, predictedPerformance: "" });
    expect(item({ ...test, experiment: "emw1c21u01" })).toMatchObject({ experiment: undefined, evidenceSplit: { basis: "data" } });
    expect(item({ ...test, experiment: "emw1c21u02" })).toMatchObject({ evidenceSplit: { basis: "experiment" }, predictedPerformance: "Experiment" });
  });
  it("doesn't leave its reasons saying so either, and keeps what test posts showed", () => {
    const moved = (o: Item) => item({ experiment: ID, evidenceSplit: { observed: [`[${ID}] Supported by 5 test posts.`], reading: "This tests whether faces win. Your 5 test posts beat your usual.", expect: "A small test.", basis: "experiment" }, ...o });
    expect(moved({ rationale: "Part of a test in your strategy. People save faces.", purpose: "To test if faces win", successMetric: "Saves", predictedPerformance: "High confidence test" })).toMatchObject({
      rationale: "People save faces.", purpose: undefined, successMetric: "Saves", predictedPerformance: "", evidenceSplit: { reading: "Your 5 test posts beat your usual.", expect: "" },
    });
    expect(moved({ rationale: "Your last test posts led. Customer testimonials work.", predictedPerformance: "Above your usual, like your testimonials" })).toMatchObject({ rationale: "Your last test posts led. Customer testimonials work.", predictedPerformance: "Above your usual, like your testimonials" });
    // A post that really is a test keeps its words.
    expect(item({ experiment: "emw1c21u02", rationale: "Part of a test in your strategy." }).rationale).toBe("Part of a test in your strategy.");
  });
  it("takes the code out and leaves the rest of the sentence as it was meant", () => {
    const of = (l: string) => cleanEvidenceSplit(split(l).evidenceSplit, new Set(["P3", "P4"]), [ID, TWO])?.observed[0];
    for (const [wrote, reads] of [
      [`[${ID}] -40% saves on long intros.`, "-40% saves on long intros."],
      [`[${ID}, ended Dec 21, 2026] - faces first did 1.4x.`, "Faces first did 1.4x."],
      [`Faces first was supported by 5 test posts (${ID}).`, "Faces first was supported by 5 test posts."],
      [`Per ${ID}, faces first did 1.4x.`, "Per one of your experiments, faces first did 1.4x."],
      [`From [${ID}, ended Dec 21, 2026] and [P3], faces lead.`, "From one of your experiments and [P3], faces lead."],
      [`[${ID}] iPhone clips beat studio ones.`, "iPhone clips beat studio ones."],
      [`[${ID}: supported by 5 test posts, faces first]`, "Supported by 5 test posts, faces first"],
      [`${ID} was supported by 5 test posts.`, "One of your experiments was supported by 5 test posts."],
      [`${ID}: supported by 5 test posts.`, "Supported by 5 test posts."],
      [`Experiment ${ID} was supported (3 of 4 posts).`, "Experiment was supported (3 of 4 posts)."],
      [`Your test ${ID} was supported by 5 posts.`, "Your test was supported by 5 posts."],
      [`The faces-first lesson ${ID} held.`, "The faces-first lesson held."],
      [`[${ID}] .5x your usual`, ".5x your usual"],
      [`[${ID}] - 40% saves on long intros`, "- 40% saves on long intros"],
      [`[${ID} and ${TWO}] Both.`, "Both."],
      [`[${ID}, ended Dec 21, 2026, and ${TWO}, ended Dec 2, 2026] Both.`, "Both."],
      [`[${ID}] and [${TWO}] Both.`, "Both."],
      [`[${ID} and P3] Both.`, "[P3] Both."],
      [`[P3, ${ID}, and P4] All three.`, "[P3, P4] All three."],
      [`[P3/${ID}] Both.`, "[P3] Both."],
      [`${ID} and ${TWO} agree.`, "Some of your experiments agree."],
      [`From [${ID}, ${TWO}], faces lead.`, "From some of your experiments, faces lead."],
    ]) expect(of(wrote)).toBe(reads);
  });
  it("counts a result cited as its stored finding too, only when that experiment is a lead", () => {
    const findings = [{ ref: "F1", id: "x", fingerprint: "ig:overview:format:reel" }, { ref: "F2", id: "y", fingerprint: `experiment:${ID}:supported` }, { ref: "F3", id: "z", fingerprint: "experiment:emw1c21u01:not_supported" }];
    const p = (l: string) => polishItem({ day: "Monday", concept: "c", hook: "h", format: "Reel", rationale: "", evidence: "", predictedPerformance: "", ...split(l) } as never, { ...evidence, findings } as Evidence);
    expect(p("[F2] Faces first beat your median.")).toMatchObject({ builtOn: [ID], evidenceSplit: { observed: ["[F2] Faces first beat your median."] } });
    expect(p("[F1] Reels beat your median.").builtOn).toBeUndefined();
    expect(p("[F3] Long intros fell short.").builtOn).toBeUndefined();
    expect(p(`[F2, ${ID}] Faces first led.`).evidenceSplit?.observed).toEqual(["[F2] Faces first led."]);
  });
  it("ignores what the model writes under builtOn, and an id it wasn't shown", () => {
    const p = item({ ...split("[e5unknown] Supported."), builtOn: ["e5unknown"] });
    expect(p.builtOn).toBeUndefined();
    expect(p.evidenceSplit).toMatchObject({ observed: [], basis: "thin" });
  });
  it("keeps a post cited in the same bracket, and still refuses one that was never listed", () => {
    const known = new Set(["P3"]);
    const of = (l: string) => cleanEvidenceSplit(split(l).evidenceSplit, known, [ID])?.observed;
    expect(of(`[P3, ${ID}] Your kitchen Reel led.`)).toEqual(["[P3] Your kitchen Reel led."]);
    for (const l of [`[P9, ${ID}] Your kitchen Reel led.`, `[F9, ${ID}] Faces.`, `[F9/${ID}] Faces.`, `[F9 + ${ID}] Faces.`, `(F9) [${ID} F9] Faces.`]) expect(of(l)).toEqual([]);
  });
  it("survives a save from the browser, bounded and never beside a test", () => {
    const [p] = sanitizePlanItems([{ day: "Monday", concept: "c", builtOn: [ID, ID, "nope!", 4] }]);
    expect(p.builtOn).toEqual([ID]);
    expect(normalizePlanItem({ day: "Monday", concept: "c", builtOn: [ID], experiment: "e1abc" } as never).builtOn).toBeUndefined();
  });
  it("offers only results it showed: a rechecked lesson can be cited, not built on", () => {
    const l = lesson(row(since("not_supported")));
    expect(citableResults([{ id: "e1run", result: { verdict: "supported" } }, { id: "e2early", result: { verdict: "too_early" } }, { id: ID, result: { verdict: "supported" } }], [l])).toEqual([{ id: ID, ended: true, lead: false }, { id: "e1run", ended: false, lead: true }]);
  });
});

describe("keeping it on the record", () => {
  type Answer = { data?: unknown; error?: unknown };
  const db = (answers: Record<string, Answer>) => {
    const writes: { set: unknown; where: string[] }[] = [], filters: string[] = [];
    return { writes, filters, from: (t: string) => {
      const where: string[] = [];
      let set: unknown;
      const q: Record<string, unknown> = {};
      for (const k of ["select", "not", "order", "limit", "or"]) q[k] = () => q;
      q.eq = (c: string, v: unknown) => { (set ? where : filters).push(`${set ? "" : `${t} `}${c}=${v}`); return q; };
      q.is = (c: string, v: unknown) => { filters.push(`${t} ${c} is ${v}`); return q; };
      q.update = (v: unknown) => { set = v; writes.push({ set: v, where }); return q; };
      q.then = (ok: (v: unknown) => void) => ok(set ? { error: null } : { data: [], error: null, ...answers[t] });
      return q;
    } };
  };
  const strategy = (...running: string[]) => ({ experiments: running.map((id) => ({ id, status: "running" })) }) as never;
  const plans = { data: [plan("p", 40, [post(), post(), post()])] };
  const low = () => new Map([["p", outcome([{ x: 0.5, out: 30 }, { x: 0.7, out: 25 }, { x: 0.8, out: 20 }])]]);
  beforeEach(() => { loadPlanOutcomes.mockReset(); loadPlanOutcomes.mockResolvedValue(low()); });

  it("adds what the posts showed to this owner's record and changes nothing else in it", async () => {
    const svc = db({ growth_experiments: { data: [row(null)] }, plans });
    expect(await recordSince(svc, "owner1", "ws1", strategy(), NOW, svc)).toBe(1);
    expect(svc.writes).toEqual([{ set: { result: { ...row(null).result, since: { verdict: "not_supported", measured: 3, endedAt: ago(60), lastAt: ago(20), at: NOW.toISOString() } } }, where: ["id=r1", "user_id=owner1", `updated_at=${ago(1)}`] }]);
    expect(svc.filters).toEqual(expect.arrayContaining(["growth_experiments user_id=owner1", "growth_experiments workspace_id=ws1", "plans user_id=owner1"]));
  });
  it("writes nothing when nothing changed, or there are too few posts to say", async () => {
    const kept = row({ verdict: "not_supported", measured: 3, endedAt: ago(60), lastAt: ago(20), at: ago(5) });
    const svc = db({ growth_experiments: { data: [kept] }, plans });
    expect(await recordSince(svc, "o", null, strategy(), NOW, svc)).toBe(0);
    loadPlanOutcomes.mockResolvedValue(new Map([["p", outcome([null, null, null])]]));
    expect(await recordSince(svc, "o", null, strategy(), NOW, svc)).toBe(0);
    expect(svc.writes).toEqual([]);
  });
  it("leaves a running experiment alone, and does nothing without the strategy", async () => {
    const svc = db({ growth_experiments: { data: [row(null)] }, plans });
    expect(await recordSince(svc, "o", null, strategy(ID), NOW, svc)).toBe(0);
    expect(await recordSince(svc, "o", null, null, NOW, svc)).toBe(0);
    expect(loadPlanOutcomes).not.toHaveBeenCalled();
  });
  it("throws on a failed read instead of recording an answer", async () => {
    const bad = db({ growth_experiments: { data: null, error: { code: "57014", message: "timeout" } } });
    await expect(recordSince(bad, "o", null, strategy(), NOW, bad)).rejects.toMatchObject({ code: "57014" });
    const svc = db({ growth_experiments: { data: [row(null)] }, plans });
    loadPlanOutcomes.mockRejectedValue(new Error("no numbers"));
    await expect(recordSince(svc, "o", null, strategy(), NOW, svc)).rejects.toThrow("no numbers");
    expect(svc.writes).toEqual([]);
  });

  it("survives the daily refresh of an experiment the strategy still lists, unless its verdict changed", async () => {
    const kept = since("supported");
    const refresh = async (verdict: string, measured = 5, status = "done") => {
      const had = { ...row(kept), workspace_id: null, platform: null };
      const svc = db({ growth_experiments: { data: [had] } });
      // The refresh reads the row back after writing it.
      const from = svc.from;
      svc.from = (t: string) => { const q = from(t); q.single = async () => ({ data: { id: "r1" }, error: null }); return q; };
      const strat = { primary_objective: "o", experiments: [{ id: ID, hypothesis: "h", status }] } as never;
      await recordExperiments({ ownerId: "o", workspace: null } as never, strat, [{ id: ID, hypothesis: "h", status, result: { verdict, measured, tests: [] } }] as never, [], NOW, svc);
      return (svc.writes[0].set as { result: { since?: Since; verdict: string; measured: number } }).result;
    };
    expect((await refresh("supported")).since).toEqual(kept);
    expect((await refresh("too_early")).since).toEqual(kept);
    expect((await refresh("mixed")).since).toBeUndefined();
    // Some of its plans rolled off: fewer posts can't overturn, or shrink, the whole answer.
    expect(await refresh("mixed", 3)).toMatchObject({ verdict: "supported", measured: 5, since: kept });
    expect(await refresh("supported", 3)).toMatchObject({ measured: 5, since: kept });
    // One still running is read as it stands.
    expect(await refresh("mixed", 3, "running")).toMatchObject({ verdict: "mixed", measured: 3 });
  });
});
