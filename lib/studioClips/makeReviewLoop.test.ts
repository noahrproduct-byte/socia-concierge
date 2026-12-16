// Look, correct, look again: when a video is ready, when it isn't, how many paid looks it takes, and which version is kept.
import { describe, expect, it } from "vitest";
import { makeReviewed, NOT_STORED, type Looked } from "./makeReviewLoop";
import type { MakeIssue } from "./makeReview";

const bad = (severity: MakeIssue["severity"] = "critical", n = 1): MakeIssue[] => Array.from({ length: n }, (_, i) => ({ severity, at: i, what: `fault ${i}`, cause: "" }));
type L = Looked<string> | null;
const good: L = { issues: [], edl: null, applied: [] };
const fix = (to: string, issues = bad()): L => ({ issues, edl: to, applied: [`made ${to}`] });

/** A run with the looks answered in order; every step is written down. */
async function run(answers: L[], over: { save?: (e: string, n: number) => string | null; render?: (e: string, n: number) => string; faults?: (o: string) => string[] | null } = {}) {
  const log: string[] = []; let n = 0, renders = 0, saves = 0, stored = "v1";
  const r = await makeReviewed<string, string>("v1", {
    look: async (e, a) => { log.push(`look ${a.stage}${a.whole ? "" : " short"} ${e}${a.before ? " again" : ""}`); return n < answers.length ? answers[n++] : null; },
    save: async (e) => { log.push(`save ${e}`); const kept = over.save ? over.save(e, ++saves) : e; if (kept) stored = kept; return kept; },
    render: async (e) => { log.push(`render ${e}`); return over.render ? over.render(e, ++renders) : `file of ${e}`; },
    faults: over.faults ?? (() => []),
  });
  return { ...r, log, stored };
}

describe("making a video with SOCIA watching it", () => {
  it("a good video is looked at twice: drawn, then the finished file", async () => {
    const r = await run([good, good]);
    expect(r.log).toEqual(["look draft v1", "render v1", "look file short v1"]);
    expect(r.verdict).toEqual({ state: "ready", issues: [], fixed: [], looks: 2, watched: true });
  });
  it("a fault is corrected, seen again before the export, and the finished file is looked at", async () => {
    const r = await run([fix("v2"), good, good]);
    expect(r.log).toEqual(["look draft v1", "save v2", "look draft v2 again", "render v2", "look file short v2 again"]);
    expect(r.verdict).toMatchObject({ state: "ready", fixed: ["made v2"] });
    expect([r.edl, r.out]).toEqual(["v2", "file of v2"]);
  });
  it("is never ready because it rendered: no answer is not checked", async () => {
    expect((await run([null, null])).verdict.state).toBe("not_checked");
    expect((await run([good, null])).verdict.state).toBe("not_checked");
  });
  it("is never ready with a fault in the file itself, whatever the look says", async () => {
    const r = await run([good, good], { faults: () => ["The video has no sound."] });
    expect(r.verdict).toMatchObject({ state: "needs_work", issues: [{ severity: "critical", what: "The video has no sound." }] });
  });
  it("says what is still wrong when it can't be corrected", async () => {
    const r = await run([{ issues: bad("major"), edl: null, applied: [] }, { issues: bad("major"), edl: null, applied: [] }]);
    expect(r.log).toEqual(["look draft v1", "render v1", "look file v1"]);
    expect(r.verdict.state).toBe("needs_work");
  });
  it("leaves taste alone", async () => {
    const r = await run([{ issues: bad("minor", 3), edl: "v2", applied: ["x"] }, { issues: bad("minor"), edl: null, applied: [] }]);
    expect(r.log.some((l) => l.startsWith("save"))).toBe(false);
    expect(r.verdict.state).toBe("ready");
  });
  it("goes back when its correction made things worse", async () => {
    const r = await run([fix("v2"), { issues: bad("critical", 3), edl: "v3", applied: ["y"] }, { issues: bad(), edl: null, applied: [] }]);
    expect(r.log).toEqual(["look draft v1", "save v2", "look draft v2 again", "save v1", "render v1", "look file v1"]);
    expect(r.edl).toBe("v1");
    expect(r.verdict.fixed).toEqual([]);
  });
  it("stops: at most four looks and two exports, however bad it is", async () => {
    const r = await run([fix("v2", bad("critical", 4)), fix("v3", bad("critical", 3)), fix("v4", bad("critical", 2)), fix("v5", bad("critical", 1)), fix("v6")]);
    expect(r.log.filter((l) => l.startsWith("look"))).toHaveLength(4);
    expect(r.log.filter((l) => l.startsWith("render"))).toEqual(["render v3", "render v4"]);
    expect(r.edl).toBe("v4");
    expect(r.verdict).toMatchObject({ state: "needs_work", looks: 4 });
  });
  it("keeps the finished video when the last correction is no better, can't be seen or can't be exported", async () => {
    for (const last of [{ issues: bad(), edl: null, applied: [] }, null] as L[]) {
      const r = await run([good, fix("v2"), last]);
      expect([r.edl, r.out, r.verdict.state]).toEqual(["v1", "file of v1", "needs_work"]);
      expect(r.log.at(-1)).toBe("save v1");
    }
    const r = await run([good, fix("v2")], { render: (e) => { if (e === "v2") throw new Error("graphics lost"); return `file of ${e}`; } });
    expect([r.edl, r.out, r.verdict.state]).toEqual(["v1", "file of v1", "needs_work"]);
  });
  it("the cut, the file and what is stored are the same video when the earlier cut can't be put back", async () => {
    const r = await run([good, fix("v2"), { issues: bad("critical", 2), edl: null, applied: [] }], { save: (e) => (e === "v2" ? e : null) });
    expect([r.edl, r.out, r.stored, r.verdict.state]).toEqual(["v2", "file of v2", "v2", "needs_work"]);
  });
  it("tries again to put the earlier cut back when the second export failed, and says so when it can't", async () => {
    const render = (e: string) => { if (e === "v2") throw new Error("no memory"); return `file of ${e}`; };
    const once = await run([good, fix("v2")], { render, save: (e, n) => (n === 2 ? null : e) });
    expect([once.edl, once.out, once.stored]).toEqual(["v1", "file of v1", "v1"]);
    expect(once.verdict.issues.some((i) => i.what === NOT_STORED)).toBe(false);
    const never = await run([good, fix("v2")], { render, save: (e) => (e === "v2" ? e : null) });
    expect([never.out, never.stored, never.verdict.state]).toEqual(["file of v1", "v2", "needs_work"]);
    expect(never.verdict.issues.some((i) => i.what === NOT_STORED)).toBe(true);
  });
  it("a save whose answer was lost is made good: what is stored is the video handed over", async () => {
    let held = "v1";
    const r = await run([fix("v2"), good], { save: (e, n) => { held = e; return n === 1 ? null : e; } });
    expect([r.edl, r.out, held]).toEqual(["v1", "file of v1", "v1"]);
  });
  it("is not ready when the file couldn't be measured, and says when nobody watched it", async () => {
    expect((await run([good, good], { faults: () => null })).verdict.state).toBe("not_checked");
    expect((await run([good, null], { faults: () => ["The video has no sound."] })).verdict).toMatchObject({ state: "needs_work", watched: false });
  });
  it("stopping is a stop, at any point", async () => {
    const stop = () => { const e = new Error("Stopped."); e.name = "AbortError"; throw e; };
    await expect(run([good, fix("v2")], { render: (e) => (e === "v2" ? stop() : e) })).rejects.toThrow("Stopped.");
  });
  it("a correction that couldn't be stored changes nothing", async () => {
    const r = await run([fix("v2"), { issues: bad(), edl: null, applied: [] }], { save: () => null });
    expect([r.edl, r.verdict.fixed.length]).toEqual(["v1", 0]);
  });
});
