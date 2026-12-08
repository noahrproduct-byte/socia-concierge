// The guarded, resumable run both model evaluation runners use (scripts/evals/creative-properties.ts and
// scripts/evals/knowledge-influence.ts). Noah, 2026-12-01: "Establish a spending guard and account for retries. Do not
// automatically retry every failed evaluation. Stop and report before exceeding the approved budget. Record actual
// model usage and cost." "For the evaluation runner, preserve completed results so interrupted evaluations can resume
// without repeating paid calls."
//
// The runners build every request first, with no call (a recorder stands in for the model client), and hand them here
// as jobs. Each job is sent at most once, by the `send` the runner gives (a plain SDK client with maxRetries 0 and none
// of lib/anthropic.ts's retry on a cut-off answer; in the tests, a stand-in). Nothing here imports a model client.
//
// The journal (one JSON line per event, beside the results file) is what makes a run resumable:
//   - before a call, a "sending" line: the request, its hash, and the most the call can cost (reserved);
//   - when it returns, the final line: the response as it came, its usage, its cost from that usage, and its status
//     (answered, cut off, unreadable, refused, failed).
// Each line is flushed to disk (fsync) before the next call. Started again with the same journal, a run reads it and:
//   - skips every job already answered or otherwise finished, and counts its recorded cost against the budget;
//   - never sends a finished job again, with or without --rerun: a completed paid call is never repeated;
//   - does not send a failed, cut-off, unreadable or refused job again unless the person names its case in --rerun;
//   - treats a "sending" line with no final line (the process stopped mid-call) as possibly billed: counted at its
//     reserved worst case, and not sent again unless named in --rerun;
//   - when a job's request no longer hashes to what the journal recorded (the cases, the fixtures, the knowledge, the
//     prompt or the model changed), says so, and neither reuses the old answer nor sends the new request unless the
//     case is named in --rerun.
// The spend ledger is shared by both runners (one small line per event, same rules). Spent so far = every call in the
// ledger or the journal, counted once.
//
// One run at a time per ledger and per journal. A run takes two lock files before it reads either (<ledger>.lock and
// <journal>.lock, each created with O_EXCL, so only one process can make it) and keeps them until it ends. A second run
// pointed at the same ledger (the other runner, in another terminal) or the same results file refuses to start and
// sends nothing; it never reads a budget another run is spending. So two runners pointed at the same ledger share one
// budget: whichever starts second waits its turn and counts what the first spent. The locks are removed when the run
// ends, fails or is stopped with Ctrl-C. A run killed outright (kill -9, the machine stopping) leaves its lock behind:
// the refusal names the file and what holds it; when no run is going, delete the file and start again.
//
// A line cut off mid-write (the process stopped while writing) is skipped and counted as damaged when read, and the
// next line written starts on a new line, so the fragment never takes a later line down with it.

import { createHash, randomUUID } from "node:crypto";
import { closeSync, existsSync, fstatSync, fsyncSync, mkdirSync, openSync, readFileSync, readSync, unlinkSync, writeSync } from "node:fs";
import { hostname } from "node:os";
import { dirname } from "node:path";
import { SpendGuard, sizeOf, worstCaseUsd, type Price, type RequestSize, type Usage } from "./spendGuard";

export type Params = Record<string, unknown>;

/**
 * One call to make: a stable key (case, condition, run), the case it belongs to, the group that must fit the budget
 * whole (a pair), and the request. `score`, where the runner gives one: how an answered call is scored, from its
 * parsed answer and its response as it came (the decision cases: the answer run through the decision step, the record
 * and the cut scored; decisions.ts decisionJobs). Never sent, never hashed: a change to it does not change the request.
 */
export type EvalJob = { key: string; caseId: string; group: string; label: string; params: Params; score?: (data: unknown, response: unknown) => JobScore };

/**
 * An answered call scored by its job's `score`. `detail`: what the score was made from (a decision case: the record).
 * "not scored", with `reason`: the answer cannot be scored as a live cut would be (a decision case whose cut would make
 * buildFromBrief ask the model again); never counted as passed.
 */
export type JobScore = { result: "pass" | "fail" | "not scored"; failed: string[]; notCompared?: string[]; reason?: string; detail?: unknown };

export type CallStatus = "sending" | "answered" | "cut off" | "unreadable" | "refused" | "failed";
export type CostBasis = "reserved worst case (no answer recorded yet)" | "usage" | "worst case (no usage returned)" | "none (the request was refused before generation)";

export type JournalEntry = {
  v: 1; callId: string; runner: string; key: string; caseId: string; group: string; label: string; hash: string; at: string;
  status: CallStatus;
  /** Named in --rerun by the person. */
  rerun: boolean;
  model: string; request: Params; response: unknown | null; data: unknown | null;
  usage: Usage | null; usd: number; basis: CostBasis; stopReason: string | null; error: string | null;
};
/** A ledger line: a call's cost, or (status "prior spend") the provider cost spent outside the runners (--prior-spend). */
export type LedgerLine = Pick<JournalEntry, "callId" | "runner" | "key" | "at" | "model" | "usage" | "usd"> & {
  status: CallStatus | "prior spend";
  basis: CostBasis | typeof PRIOR_SPEND_BASIS;
};

// ------------------------------------------------------------ hashing ----

const sortKeys = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(sortKeys) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, sortKeys((v as Record<string, unknown>)[k])])) : v;
/** The request's fingerprint: every field sent (model, answer limit, system, messages, answer format), keys sorted. */
export const requestHash = (params: Params): string => createHash("sha256").update(JSON.stringify(sortKeys(params))).digest("hex");

// ------------------------------------------------------------ files ----

/** The lines of a JSON-lines file. A last line cut off mid-write (the process stopped) is skipped and reported. */
export function readJsonl<T>(path: string): { entries: T[]; damaged: number } {
  if (!existsSync(path)) return { entries: [], damaged: 0 };
  const lines = readFileSync(path, "utf8").split("\n").filter((l) => l.trim());
  const entries: T[] = [];
  let damaged = 0;
  for (const l of lines) {
    try { entries.push(JSON.parse(l) as T); } catch { damaged += 1; }
  }
  return { entries, damaged };
}

/**
 * Append one line and flush it to disk before returning. When the file does not end in a newline (a line was cut off
 * mid-write), the new line starts on a line of its own, so the fragment stays one damaged line and this one is readable.
 */
export function appendDurable(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  const fd = openSync(path, "a+");
  try {
    const size = fstatSync(fd).size;
    let lead = "";
    if (size > 0) {
      const last = Buffer.alloc(1);
      readSync(fd, last, 0, 1, size - 1);
      if (last[0] !== 0x0a) lead = "\n";
    }
    writeSync(fd, `${lead}${JSON.stringify(value)}\n`);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

// ------------------------------------------------------------ one run at a time ----

/** A run refused because another run holds the ledger or the results file. Nothing was sent. */
export class RunLocked extends Error {
  constructor(message: string, readonly lockPath: string) {
    super(message);
    this.name = "RunLocked";
  }
}

/** The lock file beside a ledger or a journal. */
export const lockPathFor = (path: string): string => `${path}.lock`;

/**
 * Take the lock on a ledger or a journal: create <path>.lock with O_EXCL (fails if it exists, so two processes can
 * never both make it), write who holds it, and return the release. Throws RunLocked when another run holds it.
 */
export function takeLock(path: string, holder: { runner: string; what: string }): () => void {
  const lock = lockPathFor(path);
  mkdirSync(dirname(lock), { recursive: true });
  let fd: number;
  try {
    fd = openSync(lock, "wx");
  } catch (e) {
    if ((e as { code?: string }).code !== "EEXIST") throw e;
    let held = "no details";
    try {
      const h = JSON.parse(readFileSync(lock, "utf8")) as { runner?: string; pid?: number; host?: string; since?: string };
      held = `the ${h.runner ?? "unknown"} runner, process ${h.pid ?? "?"} on ${h.host ?? "?"}, since ${h.since ?? "?"}`;
    } catch { /* an empty or cut-off lock file still holds the lock */ }
    throw new RunLocked(
      `Another run is using the ${holder.what} ${path} (held by ${held}). Nothing was sent. Two runs on one ${holder.what} would each count the whole budget as theirs, so only one may run at a time. Wait for that run to end. If no run is going (it was killed and left its lock), delete ${lock} and start again.`,
      lock,
    );
  }
  try {
    writeSync(fd, JSON.stringify({ runner: holder.runner, pid: process.pid, host: hostname(), since: new Date().toISOString(), path }));
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    try { unlinkSync(lock); } catch { /* already gone */ }
  };
}

/** The last line for each call id, in the order the calls were first written. */
export function latestByCall<T extends { callId: string }>(entries: T[]): T[] {
  const m = new Map<string, T>();
  for (const e of entries) m.set(e.callId, e);
  return [...m.values()];
}

/** Everything spent so far: every call in the ledger or the journal, counted once at its latest cost. */
export function spentSoFar(ledger: Pick<LedgerLine, "callId" | "usd">[], journal: Pick<JournalEntry, "callId" | "usd">[]): number {
  const m = new Map<string, number>();
  for (const e of [...ledger, ...journal]) m.set(e.callId, Number(e.usd) || 0);
  return [...m.values()].reduce((a, n) => a + n, 0);
}

// ------------------------------------------------------------ spend outside the runners ----
//
// Noah, 2026-12-01: the $10 is the total actual provider cost, including any connectivity test already made. The person
// states that outside spend once (--prior-spend <usd>); the run writes it to the shared ledger, under its lock, as one
// line with a fixed call id. spentSoFar counts each call id once at its latest line, so the amount is counted once
// whichever runner records it, however often a run is resumed, and whether or not the flag is given again. It is one
// total, not added per run: the same amount again writes nothing; a larger amount replaces it (the line with the same
// id, written later, is the one counted); a smaller one is refused before anything is sent, so the budget is never
// lowered by mistake.

/** The call id of the ledger line holding the spend outside the runners: fixed, so it is counted once. */
export const PRIOR_SPEND_CALL_ID = "prior-spend-outside-the-runners";
export const PRIOR_SPEND_BASIS = "stated by the person (--prior-spend): provider cost outside these runners, such as a connectivity test";

/** What the ledger holds of spend outside the runners, and what a run given `given` (--prior-spend, or null) does. Pure. */
export function priorSpend(ledger: Pick<LedgerLine, "callId" | "usd">[], given: number | null): { recordedUsd: number | null; usd: number; write: boolean; error: string | null } {
  const lines = ledger.filter((e) => e.callId === PRIOR_SPEND_CALL_ID);
  const recordedUsd = lines.length ? Number(lines[lines.length - 1].usd) || 0 : null;
  if (given == null) return { recordedUsd, usd: recordedUsd ?? 0, write: false, error: null };
  if (!Number.isFinite(given) || given < 0) return { recordedUsd, usd: recordedUsd ?? 0, write: false, error: "--prior-spend must be a number of dollars, 0 or more. Nothing was sent." };
  if (recordedUsd == null) return { recordedUsd, usd: given, write: true, error: null };
  if (Math.abs(given - recordedUsd) < 1e-9) return { recordedUsd, usd: recordedUsd, write: false, error: null };
  if (given > recordedUsd) return { recordedUsd, usd: given, write: true, error: null };
  return {
    recordedUsd, usd: recordedUsd, write: false,
    error: `The ledger already records $${recordedUsd.toFixed(4)} spent outside the runners; --prior-spend $${given.toFixed(4)} is less. It is one total, not added per run, and a run never lowers it. Nothing was sent. Give the same or a larger total, or leave the flag out.`,
  };
}

/** Spent so far, with the outside spend a run given `given` would record (for the plan printed before a run). */
export function spentWithPrior(ledger: LedgerLine[], journal: JournalEntry[], given: number | null): { spentUsd: number; priorUsd: number; error: string | null } {
  const latest = latestByCall(ledger);
  const p = priorSpend(latest, given);
  const others = latest.filter((e) => e.callId !== PRIOR_SPEND_CALL_ID);
  return { spentUsd: spentSoFar(others, latestByCall(journal)) + p.usd, priorUsd: p.usd, error: p.error };
}

// ------------------------------------------------------------ the plan ----

export type JobState =
  | "new" // never sent
  | "done" // answered: never sent again
  | "finished, not answered" // cut off, unreadable, refused or failed: sent again only when named in --rerun
  | "in flight" // a "sending" line with no answer: possibly billed; sent again only when named in --rerun
  | "changed" // the recorded request differs from this one: neither reused nor sent unless named in --rerun
  | "rerun"; // named in --rerun, and not answered: will be sent

export type PlannedJob = { job: EvalJob; hash: string; state: JobState; last: JournalEntry | null };

/** What a run will do with each job, from the journal. Pure. */
export function planRun(jobs: EvalJob[], journal: JournalEntry[], rerun: ReadonlySet<string> = new Set()): PlannedJob[] {
  const byKey = new Map<string, JournalEntry>();
  for (const e of journal) byKey.set(e.key, e);
  return jobs.map((job) => {
    const hash = requestHash(job.params);
    const last = byKey.get(job.key) ?? null;
    const named = rerun.has(job.caseId);
    if (!last) return { job, hash, state: "new", last };
    if (last.hash !== hash) return { job, hash, state: named ? "rerun" : "changed", last };
    if (last.status === "answered") return { job, hash, state: "done", last };
    if (last.status === "sending") return { job, hash, state: named ? "rerun" : "in flight", last };
    return { job, hash, state: named ? "rerun" : "finished, not answered", last };
  });
}

// ------------------------------------------------------------ reading an answer ----

type Response = { model?: string; usage?: Usage; stop_reason?: string; content?: { type?: string; text?: string }[] };

/**
 * An answer read the way the cut reads it (lib/studioClips/analysis.ts structured): a refusal, the text block parsed as
 * JSON (code fences stripped). An answer that stopped at its answer limit is "cut off" whatever it holds: the app's
 * client would have asked again with more room, which this run never does.
 */
export function readAnswer(res: unknown): { status: Exclude<CallStatus, "sending" | "failed">; data: unknown | null; error: string | null } {
  const r = (res ?? {}) as Response;
  const text = (r.content ?? []).find((b) => b?.type === "text")?.text ?? "";
  let data: unknown | null = null;
  try { data = text ? JSON.parse(text.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim()) : null; } catch { data = null; }
  if (r.stop_reason === "refusal") return { status: "refused", data: null, error: "The model declined this request." };
  if (r.stop_reason === "max_tokens") return { status: "cut off", data, error: "The answer stopped at its limit; not asked again." };
  if (data === null) return { status: "unreadable", data: null, error: text ? "The answer is not readable JSON." : "Empty answer." };
  return { status: "answered", data, error: null };
}

// ------------------------------------------------------------ the run ----

export type RunOptions = {
  runner: string;
  jobs: EvalJob[];
  journalPath: string;
  ledgerPath: string;
  budgetUsd: number;
  price: Price;
  /** Sends one request once and returns the response as it came. Must not retry. */
  send: (params: Params) => Promise<unknown>;
  /** Case ids the person named to send again (failed, cut off, in flight or changed; never an answered one). */
  rerun?: ReadonlySet<string>;
  /** At most this many calls in this run (the person's --max-calls); a pair that would pass it is not started. */
  maxCalls?: number;
  /** Provider cost spent outside the runners, in dollars (--prior-spend): recorded once in the ledger (priorSpend). */
  priorSpendUsd?: number | null;
  /**
   * The price of a request's model, when a run sends to more than one model (scripts/evals/cost-efficiency.ts). Each
   * call's worst case is then priced on its own model; without it every call is priced on `price`.
   */
  priceFor?: (model: string) => Price;
  /**
   * Dollars that must still be left after a group's worst case for the group to start: the calls a later run will make
   * from this group's answers (the cost evaluation's judge), so the budget can't be spent before they are made.
   */
  reserveUsd?: (group: string) => number;
  /** How a request is sized for its worst case (default sizeOf); the cost evaluation gives strictSizeOf. */
  sizeFor?: (params: Params) => RequestSize;
  /** How an answer is read into a status (default readAnswer: JSON). A run whose answers are plain text gives its own. */
  read?: (res: unknown) => ReturnType<typeof readAnswer>;
  log?: (line: string) => void;
  now?: () => string;
};

export type RunReport = {
  plan: PlannedJob[];
  sent: JournalEntry[];
  spentBeforeUsd: number;
  /** The spend outside the runners counted in spentBeforeUsd (the ledger's prior-spend line), 0 when none. */
  priorSpendUsd: number;
  spentThisRunUsd: number;
  spentUsd: number;
  stopped: string | null;
  damagedLines: { journal: number; ledger: number };
};

/** Run the jobs in order, under the budget, each at most once, resuming from the journal. */
export async function runJobs(o: RunOptions): Promise<RunReport> {
  // Both locks before anything is read: the results file first, then the ledger. If the second is held, the first is
  // let go and nothing is read or sent.
  const releases: (() => void)[] = [];
  const releaseAll = () => { for (const r of releases.splice(0).reverse()) r(); };
  try {
    releases.push(takeLock(o.journalPath, { runner: o.runner, what: "results journal" }));
    releases.push(takeLock(o.ledgerPath, { runner: o.runner, what: "spend ledger" }));
  } catch (e) {
    releaseAll();
    throw e;
  }
  // process.exit (the runners' Ctrl-C handler, or their normal end) runs "exit" listeners, so the locks go then too.
  process.once("exit", releaseAll);
  try {
    return await runLocked(o);
  } finally {
    releaseAll();
    process.removeListener("exit", releaseAll);
  }
}

async function runLocked(o: RunOptions): Promise<RunReport> {
  const log = o.log ?? (() => undefined);
  const now = o.now ?? (() => new Date().toISOString());
  const journal = readJsonl<JournalEntry>(o.journalPath);
  const ledger = readJsonl<LedgerLine>(o.ledgerPath);
  // The spend outside the runners, recorded once (priorSpend), before anything is sent; a smaller total is refused.
  const prior = priorSpend(latestByCall(ledger.entries), o.priorSpendUsd ?? null);
  if (prior.error) throw new Error(prior.error);
  if (prior.write) {
    const line: LedgerLine = { callId: PRIOR_SPEND_CALL_ID, runner: o.runner, key: "prior-spend", at: now(), status: "prior spend", model: "", usage: null, usd: prior.usd, basis: PRIOR_SPEND_BASIS };
    appendDurable(o.ledgerPath, line);
    ledger.entries.push(line);
    log(`Recorded $${prior.usd.toFixed(4)} spent outside the runners in ${o.ledgerPath}${prior.recordedUsd != null ? ` (it was $${prior.recordedUsd.toFixed(4)})` : ""}; counted once against the budget.`);
  }
  const before = spentSoFar(latestByCall(ledger.entries), latestByCall(journal.entries));
  const guard = new SpendGuard(o.budgetUsd, o.price, before);
  const plan = planRun(o.jobs, journal.entries, o.rerun);
  if (journal.damaged || ledger.damaged) log(`Skipped ${journal.damaged + ledger.damaged} unreadable line(s) in the journal or ledger (a write cut off mid-line).`);

  for (const id of o.rerun ?? []) {
    const mine = plan.filter((p) => p.job.caseId === id);
    if (!mine.length) log(`--rerun ${id}: no such case in this run.`);
    for (const p of mine.filter((p) => p.state === "done")) log(`--rerun ${id}: ${p.job.label} was answered; a completed call is never sent again.`);
  }
  for (const p of plan) {
    if (p.state === "changed") log(`${p.job.label}: CHANGED since its recorded call (${p.last!.at}, ${p.last!.status}). Not reused and not sent. Name ${p.job.caseId} in --rerun to send the new request.`);
    if (p.state === "in flight") log(`${p.job.label}: a call was started at ${p.last!.at} and never recorded an answer. It may have been billed: counted at its worst case. Not sent again unless ${p.job.caseId} is named in --rerun.`);
    if (p.state === "finished, not answered") log(`${p.job.label}: ${p.last!.status} at ${p.last!.at}; not retried. Name ${p.job.caseId} in --rerun to send it again.`);
  }
  const skipped = plan.filter((p) => p.state === "done").length;
  if (skipped) log(`${skipped} call(s) already answered in ${o.journalPath}: kept, not sent again.`);

  const priceOfJob = (job: EvalJob): Price => (o.priceFor ? o.priceFor(String(job.params.model ?? "")) : o.price);
  const sent: JournalEntry[] = [];
  let stopped: string | null = null;
  const groups = [...new Set(plan.map((p) => p.job.group))];
  for (const g of groups) {
    const pending = plan.filter((p) => p.job.group === g && (p.state === "new" || p.state === "rerun"));
    if (!pending.length) continue;
    const sizes = pending.map((p) => (o.sizeFor ?? sizeOf)(p.job.params));
    // A group (a pair) is started only when all its pending calls fit, under the budget and under --max-calls: half a
    // pair says nothing.
    if (o.maxCalls != null && sent.length + pending.length > o.maxCalls) {
      stopped = `Stopped before ${g}: its ${pending.length} call(s) would take this run past --max-calls ${o.maxCalls} (${sent.length} sent), and a pair is never split.`;
      break;
    }
    const prices = pending.map((p) => priceOfJob(p.job));
    const fit = guard.allows(sizes, prices, o.reserveUsd?.(g) ?? 0);
    if (!fit.ok) { stopped = `Stopped before ${g}: ${fit.reason}`; break; }
    for (const [i, p] of pending.entries()) {
      const size: RequestSize = sizes[i];
      const callId = randomUUID();
      const base = {
        v: 1 as const, callId, runner: o.runner, key: p.job.key, caseId: p.job.caseId, group: p.job.group, label: p.job.label, hash: p.hash,
        rerun: p.state === "rerun", model: String(p.job.params.model ?? ""), request: p.job.params,
      };
      const reserved = worstCaseUsd(size, prices[i]);
      const sending: JournalEntry = { ...base, at: now(), status: "sending", response: null, data: null, usage: null, usd: reserved, basis: "reserved worst case (no answer recorded yet)", stopReason: null, error: null };
      appendDurable(o.journalPath, sending);
      appendDurable(o.ledgerPath, ledgerLine(sending));
      let entry: JournalEntry;
      try {
        const res = await o.send(p.job.params);
        const r = (res ?? {}) as Response;
        const model = r.model ?? base.model;
        const cost = guard.record(model, r.usage ?? null, size);
        const read = (o.read ?? readAnswer)(res);
        entry = { ...base, model, at: now(), status: read.status, response: res, data: read.data, usage: r.usage ?? null, usd: cost.usd, basis: cost.basis, stopReason: r.stop_reason ?? null, error: read.error };
      } catch (e) {
        // A refusal with an HTTP status came back before any answer was made: not billed. Anything else (a dropped
        // connection, a timeout) may have been billed, so it counts at the worst case.
        const billed = typeof (e as { status?: unknown })?.status !== "number";
        const cost = billed ? guard.record(base.model, null, size) : { usd: 0, basis: "none (the request was refused before generation)" as const };
        entry = { ...base, at: now(), status: "failed", response: null, data: null, usage: null, usd: cost.usd, basis: cost.basis, stopReason: null, error: e instanceof Error ? e.message : String(e) };
      }
      appendDurable(o.journalPath, entry);
      appendDurable(o.ledgerPath, ledgerLine(entry));
      sent.push(entry);
      log(`${p.job.label}: ${entry.status}${entry.status === "answered" ? "" : ", not retried"}, $${entry.usd.toFixed(4)} (${entry.basis})`);
    }
  }
  return { plan, sent, spentBeforeUsd: before, priorSpendUsd: prior.usd, spentThisRunUsd: guard.spentUsd - before, spentUsd: guard.spentUsd, stopped, damagedLines: { journal: journal.damaged, ledger: ledger.damaged } };
}

const ledgerLine = (e: JournalEntry): LedgerLine => ({ callId: e.callId, runner: e.runner, key: e.key, at: e.at, status: e.status, model: e.model, usage: e.usage, usd: e.usd, basis: e.basis });

/** The latest recorded call for each job key that matches the job's request now; for the results file. */
export function recordedFor(jobs: EvalJob[], journalPath: string): Map<string, JournalEntry> {
  const byKey = new Map<string, JournalEntry>();
  for (const e of readJsonl<JournalEntry>(journalPath).entries) byKey.set(e.key, e);
  const out = new Map<string, JournalEntry>();
  for (const j of jobs) {
    const e = byKey.get(j.key);
    if (e && e.hash === requestHash(j.params)) out.set(j.key, e);
  }
  return out;
}

/**
 * Every job with a `score`, scored on its recorded answer (recordedFor: the latest call whose request still matches):
 * the score where it was answered; else null, with the status (not sent, failed, cut off, unreadable, refused). A score
 * that throws is a failure that says so, never a pass. Reads the journal only; sends nothing.
 */
export function scoreRecorded(jobs: EvalJob[], journalPath: string): { job: EvalJob; entry: JournalEntry | null; status: CallStatus | "not sent"; score: JobScore | null }[] {
  const rec = recordedFor(jobs, journalPath);
  return jobs.filter((j) => j.score).map((job) => {
    const entry = rec.get(job.key) ?? null;
    if (entry?.status !== "answered" || entry.data == null) return { job, entry, status: entry?.status ?? "not sent", score: null };
    let score: JobScore;
    try { score = job.score!(entry.data, entry.response); } catch (e) { score = { result: "fail", failed: [`could not be scored: ${e instanceof Error ? e.message : String(e)}`] }; }
    return { job, entry, status: entry.status, score };
  });
}

/** The journal beside a results file. */
export const journalPathFor = (out: string): string => `${out.replace(/\.json$/i, "")}.journal.jsonl`;
