// The guarded, resumable run (evalRun.ts) with a stand-in client: no model, no network, no key. Each test writes its
// journal and ledger to a fresh temporary folder.
import { existsSync, mkdtempSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PRIOR_SPEND_CALL_ID, RunLocked, appendDurable, journalPathFor, lockPathFor, planRun, priorSpend, readAnswer, readJsonl, recordedFor, requestHash, runJobs, spentSoFar, spentWithPrior, type EvalJob, type JournalEntry, type LedgerLine, type Params } from "./evalRun";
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
    // --max-calls 3 with pairs of two: the second pair would take it to 4, so it is not started. A pair is never split.
    const r1 = await runJobs(base(f, first.send, { maxCalls: 3 }));
    expect(first.texts()).toEqual(["case a without", "case a with"]);
    expect(r1.stopped).toMatch(/Stopped before b\/run1: its 2 call\(s\) would take this run past --max-calls 3 \(2 sent\), and a pair is never split/);
    const second = standIn();
    const log: string[] = [];
    const r2 = await runJobs(base(f, second.send, { log: (l) => log.push(l) }));
    expect(second.texts()).toEqual(["case b without", "case b with", "case c without", "case c with"]);
    expect(log.join("\n")).toMatch(/2 call\(s\) already answered/);
    expect(r2.spentBeforeUsd).toBeCloseTo(2 * USAGE_USD, 10);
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

  it("--max-calls never splits a pair: a limit below one pair sends nothing, and a lone pending half still goes", async () => {
    const f = folder();
    const none = standIn();
    const r = await runJobs(base(f, none.send, { maxCalls: 1 }));
    expect(none.sent).toHaveLength(0);
    expect(r.stopped).toMatch(/Stopped before a\/run1: its 2 call\(s\) would take this run past --max-calls 1 \(0 sent\)/);
    const two = standIn();
    await runJobs(base(f, two.send, { maxCalls: 2 }));
    expect(two.texts()).toEqual(["case a without", "case a with"]);
  });

  it("treats a call that started but never recorded an answer as possibly billed: counted at its worst case, not sent unless named", async () => {
    const f = folder();
    await runJobs(base(f, standIn().send, { maxCalls: 2 }));
    // The process stopped mid-call: a "sending" line with no answer, and half a line after it.
    const j = JOBS[2];
    const sending: Partial<JournalEntry> = { v: 1, callId: "in-flight-1", runner: "test", key: j.key, caseId: j.caseId, group: j.group, label: j.label, hash: requestHash(j.params), at: "t", status: "sending", rerun: false, model: "claude-sonnet-5-5", request: j.params, usd: WORST, basis: "reserved worst case (no answer recorded yet)" };
    writeFileSync(f.journalPath, `${readFileSync(f.journalPath, "utf8")}${JSON.stringify(sending)}\n{"callId": "half`);
    const c = standIn();
    const log: string[] = [];
    const r = await runJobs(base(f, c.send, { log: (l) => log.push(l) }));
    expect(r.damagedLines.journal).toBe(1);
    expect(r.spentBeforeUsd).toBeCloseTo(2 * USAGE_USD + WORST, 10);
    expect(c.texts()).not.toContain("case b without");
    expect(c.texts()).toContain("case b with");
    expect(log.join("\n")).toMatch(/b without: a call was started .* may have been billed/);
    // Every line written after the torn one is readable: still exactly one damaged line.
    const after = readJsonl<JournalEntry>(f.journalPath);
    expect(after.damaged).toBe(1);
    expect(after.entries.filter((e) => e.status !== "sending")).toHaveLength(2 + 3);
    const named = standIn();
    await runJobs(base(f, named.send, { rerun: new Set(["b"]) }));
    expect(named.texts()).toEqual(["case b without"]);
  });

  it("a line cut off mid-write never takes the next line down with it", () => {
    const f = folder();
    writeFileSync(f.journalPath, '{"callId": "half');
    appendDurable(f.journalPath, { callId: "next" });
    appendDurable(f.journalPath, { callId: "after" });
    expect(readJsonl(f.journalPath)).toEqual({ entries: [{ callId: "next" }, { callId: "after" }], damaged: 1 });
    // An empty file and a file that ends in a newline get no blank line.
    appendDurable(f.ledgerPath, { callId: "first" });
    appendDurable(f.ledgerPath, { callId: "second" });
    expect(readFileSync(f.ledgerPath, "utf8")).toBe('{"callId":"first"}\n{"callId":"second"}\n');
  });

  it("after a torn tail, a call that then dies in flight is readable as in flight: on resume it is counted and not sent again", async () => {
    const f = folder();
    // A one-call job, so nothing else in its group is sent.
    const one: EvalJob[] = [{ key: "a/only", caseId: "a", group: "a", label: "a only", params: params("case a only") }];
    // The last run stopped mid-line in both files.
    writeFileSync(f.journalPath, '{"callId": "half');
    writeFileSync(f.ledgerPath, '{"callId": "half');
    // This run dies while its call is in flight: keep the files exactly as they are during the call.
    let during: { journal: string; ledger: string; readable: number; damaged: number; state: string } | null = null;
    const dying = standIn(() => {
      const r = readJsonl<JournalEntry>(f.journalPath);
      during = { journal: readFileSync(f.journalPath, "utf8"), ledger: readFileSync(f.ledgerPath, "utf8"), readable: r.entries.length, damaged: r.damaged, state: planRun(one, r.entries)[0].state };
      return answered();
    });
    await runJobs(base(f, dying.send, { jobs: one }));
    expect(during).toMatchObject({ readable: 1, damaged: 1, state: "in flight" });
    writeFileSync(f.journalPath, during!.journal);
    writeFileSync(f.ledgerPath, during!.ledger);
    // Resume: the call that may have been billed is counted at its worst case and not sent again.
    const resumed = standIn();
    const log: string[] = [];
    const r = await runJobs(base(f, resumed.send, { jobs: one, log: (l) => log.push(l) }));
    expect(resumed.sent).toHaveLength(0);
    expect(r.plan[0].state).toBe("in flight");
    expect(r.spentBeforeUsd).toBeCloseTo(worstCaseUsd(sizeOf(one[0].params), price), 10);
    expect(r.damagedLines).toEqual({ journal: 1, ledger: 1 });
    expect(log.join("\n")).toMatch(/a only: a call was started .* Not sent again unless a is named in --rerun/);
  });

  it("only one run at a time per ledger: a second runner on the same ledger refuses while the first is in flight, then counts what it spent", async () => {
    const dir = mkdtempSync(join(tmpdir(), "eval-run-"));
    const ledgerPath = join(dir, "eval-spend-ledger.jsonl");
    const a = { journalPath: join(dir, "knowledge.journal.jsonl"), ledgerPath };
    const b = { journalPath: join(dir, "creative.journal.jsonl"), ledgerPath };
    // Room for one pair at the worst case and not much more.
    const budget = 2 * WORST + WORST / 2;
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    let inFlight!: () => void;
    const started = new Promise<void>((r) => { inFlight = r; });
    const dear = () => ({ ...answered(), usage: { input_tokens: Math.ceil(sizeOf(JOBS[0].params).chars / 2), output_tokens: 1000 } });
    const first = standIn(() => dear());
    const firstRun = runJobs(base(a, async (p) => { inFlight(); await gate; return first.send(p); }, { runner: "knowledge-influence", budgetUsd: budget }));
    await started;
    // The other runner, in "another terminal", with the same budget: refused, nothing sent, nothing locked by it.
    const second = standIn();
    const refused = await runJobs(base(b, second.send, { runner: "creative-properties", budgetUsd: budget })).catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(RunLocked);
    expect((refused as RunLocked).message).toMatch(/Another run is using the spend ledger .*eval-spend-ledger\.jsonl \(held by the knowledge-influence runner, process \d+/);
    expect((refused as RunLocked).message).toMatch(/Nothing was sent\..*delete .*eval-spend-ledger\.jsonl\.lock and start again/);
    expect(second.sent).toHaveLength(0);
    expect(existsSync(lockPathFor(b.journalPath))).toBe(false);
    release();
    const r1 = await firstRun;
    expect(first.sent).toHaveLength(2);
    expect(existsSync(lockPathFor(ledgerPath))).toBe(false);
    expect(existsSync(lockPathFor(a.journalPath))).toBe(false);
    // Started again after the first ended: it counts the first runner's spend and stops before passing the budget.
    const again = standIn();
    const r2 = await runJobs(base(b, again.send, { runner: "creative-properties", budgetUsd: budget }));
    expect(r2.spentBeforeUsd).toBeCloseTo(r1.spentUsd, 10);
    expect(again.sent).toHaveLength(0);
    expect(r2.stopped).toMatch(/would pass the budget/);
    expect(r1.spentUsd + r2.spentThisRunUsd).toBeLessThanOrEqual(budget);
  });

  it("only one run at a time per results file: a second run on the same --out refuses, even with another ledger, and sends nothing twice", async () => {
    const f = folder();
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    let inFlight!: () => void;
    const started = new Promise<void>((r) => { inFlight = r; });
    const first = standIn();
    const firstRun = runJobs(base(f, async (p) => { inFlight(); await gate; return first.send(p); }));
    await started;
    const second = standIn();
    const refused = await runJobs(base({ ...f, ledgerPath: join(tmpdir(), `other-ledger-${Date.now()}.jsonl`) }, second.send)).catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(RunLocked);
    expect((refused as RunLocked).message).toMatch(/Another run is using the results journal .*out\.journal\.jsonl/);
    release();
    await firstRun;
    expect(second.sent).toHaveLength(0);
    expect(first.sent).toHaveLength(6);
    expect(new Set(first.texts()).size).toBe(6);
  });

  it("a lock left by a killed run refuses every start until it is deleted, and a run that throws lets its locks go", async () => {
    const f = folder();
    writeFileSync(lockPathFor(f.ledgerPath), JSON.stringify({ runner: "knowledge-influence", pid: 99999, host: "h", since: "2026-12-01T00:00:00Z" }));
    const c = standIn();
    const refused = await runJobs(base(f, c.send)).catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(RunLocked);
    expect((refused as RunLocked).message).toMatch(/held by the knowledge-influence runner, process 99999 on h, since 2026-12-01T00:00:00Z/);
    expect(c.sent).toHaveLength(0);
    expect(existsSync(f.journalPath)).toBe(false);
    unlinkSync(lockPathFor(f.ledgerPath));
    await runJobs(base(f, c.send));
    expect(c.sent).toHaveLength(6);
    // A run that fails inside (here a budget of $0) still removes both locks.
    const g = folder();
    await expect(runJobs(base(g, standIn().send, { budgetUsd: 0 }))).rejects.toThrow(/budget must be more than/);
    expect(existsSync(lockPathFor(g.ledgerPath))).toBe(false);
    expect(existsSync(lockPathFor(g.journalPath))).toBe(false);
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

describe("runs across models and with calls held back (the cost evaluation, scripts/evals/cost-efficiency.ts)", () => {
  const opusJob: EvalJob = { key: "o", caseId: "o", group: "pair", label: "o", params: { ...params("opus"), model: "claude-opus-5-5" } };
  const sonnetJob: EvalJob = { key: "s", caseId: "s", group: "pair", label: "s", params: params("sonnet") };
  const opusWorst = worstCaseUsd(sizeOf(opusJob.params), priceOf("claude-opus-5-5"));
  const sonnetWorst = worstCaseUsd(sizeOf(sonnetJob.params), price);

  it("priceFor prices each call's worst case on its own model; without it every call is priced on the run's price", async () => {
    const budget = opusWorst + sonnetWorst + 1e-6;
    const withPrices = await runJobs(base(folder(), standIn().send, { jobs: [opusJob, sonnetJob], budgetUsd: budget, price: priceOf("claude-opus-5-5"), priceFor: priceOf }));
    expect(withPrices.sent).toHaveLength(2);
    const opusOnly = await runJobs(base(folder(), standIn().send, { jobs: [opusJob, sonnetJob], budgetUsd: budget, price: priceOf("claude-opus-5-5") }));
    expect(opusOnly.sent).toHaveLength(0);
    expect(opusOnly.stopped).toMatch(/Stopped before pair/);
  });

  it("reserveUsd holds back money for calls made later from a group's answers: a group that fits alone but not with them is not started", async () => {
    const f = folder();
    const c = standIn();
    const r = await runJobs(base(f, c.send, { jobs: [sonnetJob], budgetUsd: sonnetWorst + 0.01, reserveUsd: () => 0.02 }));
    expect(c.sent).toHaveLength(0);
    expect(r.stopped).toMatch(/held for the calls made from their answers/);
    const ok = await runJobs(base(folder(), standIn().send, { jobs: [sonnetJob], budgetUsd: sonnetWorst + 0.03, reserveUsd: () => 0.02 }));
    expect(ok.sent).toHaveLength(1);
  });

  it("read lets a run whose answers are plain text record them as answered", async () => {
    const plain = { ...answered("Thanks, see you Sunday."), stop_reason: "end_turn" };
    const r = await runJobs(base(folder(), standIn(() => plain).send, { jobs: [sonnetJob], read: (res) => ({ status: "answered", data: (res as { content: { text: string }[] }).content[0].text, error: null }) }));
    expect(r.sent[0].status).toBe("answered");
    expect(r.sent[0].data).toBe("Thanks, see you Sunday.");
    const json = await runJobs(base(folder(), standIn(() => plain).send, { jobs: [sonnetJob] }));
    expect(json.sent[0].status).toBe("unreadable");
  });
});

describe("spend outside the runners (--prior-spend)", () => {
  const priorLines = (f: ReturnType<typeof folder>) => readJsonl<LedgerLine>(f.ledgerPath).entries.filter((e) => e.callId === PRIOR_SPEND_CALL_ID);

  it("is counted against the budget: a pair that would fit without it is not started", async () => {
    const f = folder();
    const c = standIn();
    // Room for one pair at the worst case only once the prior spend is counted.
    const r = await runJobs(base(f, c.send, { budgetUsd: 0.12 + 2 * WORST + WORST / 2, priorSpendUsd: 0.12, jobs: JOBS.slice(0, 2) }));
    expect(r.priorSpendUsd).toBeCloseTo(0.12, 10);
    expect(r.spentBeforeUsd).toBeCloseTo(0.12, 10);
    expect(c.sent).toHaveLength(2);
    const g = folder();
    const none = standIn();
    const r2 = await runJobs(base(g, none.send, { budgetUsd: 0.12 + WORST * 1.5, priorSpendUsd: 0.12 }));
    expect(none.sent).toHaveLength(0);
    expect(r2.stopped).toMatch(/Stopped before a\/run1: Spent \$0\.1200/);
    // Recorded in the ledger even when nothing was sent.
    expect(priorLines(g)).toHaveLength(1);
  });

  it("is recorded once and counted once: on resume, again with the flag, without it, and by the other runner", async () => {
    const f = folder();
    await runJobs(base(f, standIn().send, { priorSpendUsd: 0.12, maxCalls: 2 }));
    expect(priorLines(f)).toHaveLength(1);
    // Resumed with the same flag: nothing new is written, the earlier calls and the prior spend each counted once.
    const r2 = await runJobs(base(f, standIn().send, { priorSpendUsd: 0.12, maxCalls: 2 }));
    expect(priorLines(f)).toHaveLength(1);
    expect(r2.spentBeforeUsd).toBeCloseTo(0.12 + 2 * USAGE_USD, 10);
    // Resumed without the flag: still counted.
    const r3 = await runJobs(base(f, standIn().send, { maxCalls: 2 }));
    expect(r3.priorSpendUsd).toBeCloseTo(0.12, 10);
    expect(r3.spentBeforeUsd).toBeCloseTo(0.12 + 4 * USAGE_USD, 10);
    // The other runner, same ledger, its own results file, the same flag: counted once in all.
    const other = { ...f, journalPath: f.journalPath.replace("out.journal", "creative.journal") };
    const r4 = await runJobs(base(other, standIn().send, { runner: "creative-properties", priorSpendUsd: 0.12, maxCalls: 2 }));
    expect(priorLines(f)).toHaveLength(1);
    expect(r4.spentBeforeUsd).toBeCloseTo(0.12 + 6 * USAGE_USD, 10);
    // The printed plan, read without the lock, agrees.
    const plan = spentWithPrior(readJsonl<LedgerLine>(f.ledgerPath).entries, [], 0.12);
    expect(plan.spentUsd).toBeCloseTo(0.12 + 8 * USAGE_USD, 10);
  });

  it("is one total: a larger one replaces it, a smaller one is refused before anything is sent", async () => {
    const f = folder();
    await runJobs(base(f, standIn().send, { priorSpendUsd: 0.12, maxCalls: 2 }));
    const r = await runJobs(base(f, standIn().send, { priorSpendUsd: 0.2, maxCalls: 2 }));
    expect(r.priorSpendUsd).toBeCloseTo(0.2, 10);
    expect(r.spentBeforeUsd).toBeCloseTo(0.2 + 2 * USAGE_USD, 10);
    const c = standIn();
    await expect(runJobs(base(f, c.send, { priorSpendUsd: 0.05 }))).rejects.toThrow(/is less\. It is one total.*Nothing was sent/);
    expect(c.sent).toHaveLength(0);
    // The locks were let go: the next run starts.
    await runJobs(base(f, standIn().send, { maxCalls: 2 }));
    expect(priorSpend(readJsonl<LedgerLine>(f.ledgerPath).entries, null).usd).toBeCloseTo(0.2, 10);
    expect(priorSpend([], -1).error).toMatch(/0 or more/);
  });
});
