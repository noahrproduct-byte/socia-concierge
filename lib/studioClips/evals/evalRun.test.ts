// The guarded, resumable run (evalRun.ts) with a stand-in client: no model, no network, no key. Each test writes its
// journal and ledger to a fresh temporary folder.
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { journalPathFor, planRun, readAnswer, readJsonl, recordedFor, requestHash, runJobs, spentSoFar, type EvalJob, type JournalEntry, type Params } from "./evalRun";
import { priceOf, sizeOf, worstCaseUsd } from "./spendGuard";

const price = priceOf("claude-sonnet-5-5");
const params = (text: string): Params => ({ model: "claude-sonnet-5-5", max_tokens: 1000, system: "s".repeat(200), messages: [{ role: "user", content: [{ type: "text", text }] }] });
/** Three cases, each a pair (without, with). */
const JOBS: EvalJob[] = ["a", "b", "c"].flatMap((id) => (["without", "with"] as const).map((cond) => ({ key: `${id}/${cond}/run1`, caseId: id, group: `${id}/run1`, label: `${id} ${cond}`, params: params(`case ${id} ${cond}`) })));
const WORST = worstCaseUsd(sizeOf(JOBS[0].params), price);
const USAGE = { input_tokens: 100, output_tokens: 200 };
const USAGE_USD = (100 * 2 + 200 * 10) / 1e6;

function folder() {
  const dir = mkdtempSync(join(tmpdir(), "eval-run-"));
  return { journalPath: join(dir, "out.journal.jsonl"), ledgerPath: join(dir, "eval-spend-ledger.jsonl") };
}
const answered = (text = JSON.stringify({ segments: [{ clipId: "x", in: 0, out: 2 }] })) => ({ model: "claude-sonnet-5-5", stop_reason: "end_turn", usage: USAGE, content: [{ type: "text", text }] });

/** A stand-in client: answers, records what it was sent, can be told how to answer a given request. */
function standIn(how: (p: Params, n: number) => unknown = () => answered()) {
  const sent: Params[] = [];
  const send = async (p: Params) => {
    sent.push(p);
    const r = how(p, sent.length);
    if (r instanceof Error) throw r;
    return r;
  };
  return { sent, send, texts: () => sent.map((p) => ((p.messages as { content: { text: string }[] }[])[0].content[0].text)) };
}
const base = (f: ReturnType<typeof folder>, send: (p: Params) => Promise<unknown>, over: Partial<Parameters<typeof runJobs>[0]> = {}) =>
  ({ runner: "test", jobs: JOBS, ...f, budgetUsd: 10, price, send, ...over });

describe("the evaluation run", () => {
  it("sends each call once, in order, and records request, response, usage and cost for each", async () => {
    const f = folder();
    const c = standIn();
    const r = await runJobs(base(f, c.send));
    expect(c.texts()).toEqual(JOBS.map((j) => (j.params.messages as { content: { text: string }[] }[])[0].content[0].text));
    expect(r.sent.map((e) => e.status)).toEqual(Array(6).fill("answered"));
    expect(r.spentThisRunUsd).toBeCloseTo(6 * USAGE_USD, 10);
    const final = readJsonl<JournalEntry>(f.journalPath).entries.filter((e) => e.status !== "sending");
    expect(final).toHaveLength(6);
    expect(final[0]).toMatchObject({ request: JOBS[0].params, response: answered(), usage: USAGE, basis: "usage", hash: requestHash(JOBS[0].params) });
    expect(final[0].usd).toBeCloseTo(USAGE_USD, 10);
    expect(recordedFor(JOBS, f.journalPath).size).toBe(6);
  });

  it("writes the sending line and the answer to disk before the next call", async () => {
    const f = folder();
    const seen: number[] = [];
    const c = standIn(() => {
      seen.push(readJsonl<JournalEntry>(f.journalPath).entries.length);
      return answered();
    });
    await runJobs(base(f, c.send));
    // Before call n: (n - 1) finished calls of two lines each, plus this call's "sending" line.
    expect(seen).toEqual([1, 3, 5, 7, 9, 11]);
    expect(readJsonl(f.ledgerPath).entries).toHaveLength(12);
  });

  it("resumes after an interruption: skips what was answered, sends the rest, never sends a call twice", async () => {
    const f = folder();
    const first = standIn();
    const r1 = await runJobs(base(f, first.send, { maxCalls: 3 }));
    expect(first.sent).toHaveLength(3);
    expect(r1.stopped).toMatch(/--max-calls 3/);
    const second = standIn();
    const log: string[] = [];
    const r2 = await runJobs(base(f, second.send, { log: (l) => log.push(l) }));
    expect(second.texts()).toEqual(["case b with", "case c without", "case c with"]);
    expect(log.join("\n")).toMatch(/3 call\(s\) already answered/);
    expect(r2.spentBeforeUsd).toBeCloseTo(3 * USAGE_USD, 10);
    // A third start sends nothing.
    const third = standIn();
    await runJobs(base(f, third.send));
    expect(third.sent).toHaveLength(0);
    expect(recordedFor(JOBS, f.journalPath).size).toBe(6);
  });

  it("counts earlier spend, from both the journal and the shared ledger, against the budget, and stops before a pair that could pass it", async () => {
    const f = folder();
    // Another runner already spent most of the budget.
    writeFileSync(f.ledgerPath, `${JSON.stringify({ callId: "other-1", runner: "creative-properties", key: "x", at: "t", status: "answered", model: "m", usage: null, usd: 0.5, basis: "usage" })}\n`);
    const c = standIn();
    // Room for one pair at the worst case, not two.
    const budget = 0.5 + 2 * WORST + WORST / 2;
    const r = await runJobs(base(f, c.send, { budgetUsd: budget }));
    expect(r.spentBeforeUsd).toBeCloseTo(0.5, 10);
    // Actual usage is far below the worst case, so the second pair fits after the first is counted at its actual cost.
    expect(c.sent.length).toBeGreaterThanOrEqual(2);
    expect(r.spentUsd).toBeLessThanOrEqual(budget);
    // With the actual cost at the worst case every time, only one pair fits.
    const g = folder();
    writeFileSync(g.ledgerPath, readFileSync(f.ledgerPath, "utf8").split("\n")[0] + "\n");
    const dear = standIn(() => ({ ...answered(), usage: { input_tokens: Math.ceil(sizeOf(JOBS[0].params).chars / 2), output_tokens: 1000 } }));
    const r2 = await runJobs(base(g, dear.send, { budgetUsd: budget }));
    expect(dear.sent).toHaveLength(2);
    expect(r2.stopped).toMatch(/Stopped before b\/run1: .*would pass the budget/);
    // Never half a pair: a budget below one pair's worst case sends nothing.
    const h = folder();
    const none = standIn();
    const r3 = await runJobs(base(h, none.send, { budgetUsd: WORST * 1.5 }));
    expect(none.sent).toHaveLength(0);
    expect(r3.stopped).toMatch(/Stopped before a\/run1/);
  });

  it("does not retry a failed call; sends it again only when its case is named in --rerun, and counts both", async () => {
    const f = folder();
    const c = standIn((p) => (JSON.stringify(p).includes("case b without") ? new Error("connection reset") : answered()));
    const r = await runJobs(base(f, c.send));
    expect(c.sent).toHaveLength(6);
    const failed = r.sent.find((e) => e.key === "b/without/run1")!;
    expect(failed).toMatchObject({ status: "failed", basis: "worst case (no usage returned)", error: "connection reset" });
    expect(failed.usd).toBeCloseTo(WORST, 10);
    // Started again without --rerun: nothing is sent, and the log says why.
    const again = standIn();
    const log: string[] = [];
    await runJobs(base(f, again.send, { log: (l) => log.push(l) }));
    expect(again.sent).toHaveLength(0);
    expect(log.join("\n")).toMatch(/b without: failed .*not retried\. Name b in --rerun/);
    // Named: sent once more, only the failed one, and its earlier cost still counts.
    const named = standIn();
    const r3 = await runJobs(base(f, named.send, { rerun: new Set(["b"]) }));
    expect(named.texts()).toEqual(["case b without"]);
    expect(r3.sent[0]).toMatchObject({ status: "answered", rerun: true });
    expect(r3.spentBeforeUsd).toBeCloseTo(5 * USAGE_USD + WORST, 10);
  });

  it("records an answer cut off at its limit as cut off, from its usage, and never asks again with more room", async () => {
    const f = folder();
    const c = standIn((p) => (JSON.stringify(p).includes("case a with") ? { ...answered("{\"segments\": [{\"clip"), stop_reason: "max_tokens" } : answered()));
    const r = await runJobs(base(f, c.send));
    expect(c.sent).toHaveLength(6);
    expect(c.sent.every((p) => p.max_tokens === 1000)).toBe(true);
    expect(r.sent.find((e) => e.key === "a/with/run1")).toMatchObject({ status: "cut off", basis: "usage", stopReason: "max_tokens" });
    const again = standIn();
    await runJobs(base(f, again.send));
    expect(again.sent).toHaveLength(0);
  });

  it("a refusal with a status (nothing generated) costs nothing and is not retried", async () => {
    const f = folder();
    const c = standIn((p) => (JSON.stringify(p).includes("case c with") ? Object.assign(new Error("overloaded"), { status: 529 }) : answered()));
    const r = await runJobs(base(f, c.send));
    expect(r.sent.find((e) => e.key === "c/with/run1")).toMatchObject({ status: "failed", usd: 0, basis: "none (the request was refused before generation)" });
    expect(c.sent).toHaveLength(6);
  });

  it("reports a case whose request changed since its recorded call, and neither reuses its answer nor sends it unless named", async () => {
    const f = folder();
    await runJobs(base(f, standIn().send));
    const changed = JOBS.map((j) => (j.caseId === "a" && j.key.includes("/with/") ? { ...j, params: params("case a with, new knowledge fixture") } : j));
    const c = standIn();
    const log: string[] = [];
    const r = await runJobs(base(f, c.send, { jobs: changed, log: (l) => log.push(l) }));
    expect(c.sent).toHaveLength(0);
    expect(r.plan.find((p) => p.job.key === "a/with/run1")!.state).toBe("changed");
    expect(log.join("\n")).toMatch(/a with: CHANGED since its recorded call .* Not reused and not sent\. Name a in --rerun/);
    // Its old answer is not used for the results.
    expect(recordedFor(changed, f.journalPath).has("a/with/run1")).toBe(false);
    expect(recordedFor(changed, f.journalPath).has("a/without/run1")).toBe(true);
    // Named: the new request is sent; the unchanged half of the pair is not sent again.
    const named = standIn();
    await runJobs(base(f, named.send, { jobs: changed, rerun: new Set(["a"]) }));
    expect(named.texts()).toEqual(["case a with, new knowledge fixture"]);
    expect(recordedFor(changed, f.journalPath).has("a/with/run1")).toBe(true);
  });

  it("never sends an answered call again, even when its case is named in --rerun", async () => {
    const f = folder();
    await runJobs(base(f, standIn().send));
    const c = standIn();
    const log: string[] = [];
    await runJobs(base(f, c.send, { rerun: new Set(["a"]), log: (l) => log.push(l) }));
    expect(c.sent).toHaveLength(0);
    expect(log.join("\n")).toMatch(/--rerun a: a without was answered; a completed call is never sent again/);
  });

  it("treats a call that started but never recorded an answer as possibly billed: counted at its worst case, not sent unless named", async () => {
    const f = folder();
    await runJobs(base(f, standIn().send, { maxCalls: 1 }));
    // The process stopped mid-call: a "sending" line with no answer, and half a line after it.
    const j = JOBS[1];
    const sending: Partial<JournalEntry> = { v: 1, callId: "in-flight-1", runner: "test", key: j.key, caseId: j.caseId, group: j.group, label: j.label, hash: requestHash(j.params), at: "t", status: "sending", rerun: false, model: "claude-sonnet-5-5", request: j.params, usd: WORST, basis: "reserved worst case (no answer recorded yet)" };
    writeFileSync(f.journalPath, `${readFileSync(f.journalPath, "utf8")}${JSON.stringify(sending)}\n{"callId": "half`);
    const c = standIn();
    const log: string[] = [];
    const r = await runJobs(base(f, c.send, { log: (l) => log.push(l) }));
    expect(r.damagedLines.journal).toBe(1);
    expect(r.spentBeforeUsd).toBeCloseTo(USAGE_USD + WORST, 10);
    expect(c.texts()).not.toContain("case a with");
    expect(log.join("\n")).toMatch(/a with: a call was started .* may have been billed/);
    const named = standIn();
    await runJobs(base(f, named.send, { rerun: new Set(["a"]) }));
    expect(named.texts()).toEqual(["case a with"]);
  });

  it("reads an answer the way the cut does, and plans from the journal without sending", () => {
    expect(readAnswer(answered("```json\n{\"segments\": []}\n```"))).toEqual({ status: "answered", data: { segments: [] }, error: null });
    expect(readAnswer({ stop_reason: "refusal", content: [] }).status).toBe("refused");
    expect(readAnswer(answered("not json")).status).toBe("unreadable");
    expect(readAnswer({ ...answered(), stop_reason: "max_tokens" }).status).toBe("cut off");
    expect(planRun(JOBS, []).every((p) => p.state === "new")).toBe(true);
    expect(spentSoFar([{ callId: "x", usd: 1 }], [{ callId: "x", usd: 1 }, { callId: "y", usd: 2 }])).toBe(3);
    expect(journalPathFor("/r/results.json")).toBe("/r/results.journal.jsonl");
    expect(requestHash({ b: 1, a: [1, { d: 1, c: 2 }] })).toBe(requestHash({ a: [1, { c: 2, d: 1 }], b: 1 }));
    expect(existsSync(join(tmpdir(), "never-written.jsonl"))).toBe(false);
  });
});
