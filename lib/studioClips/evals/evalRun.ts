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
// The spend ledger is shared by both runners (one small line per event, same rules), so two runners pointed at the
// same ledger share one budget. Spent so far = every call in the ledger or the journal, counted once.

import { createHash, randomUUID } from "node:crypto";
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, writeSync } from "node:fs";
import { dirname } from "node:path";
import { SpendGuard, sizeOf, worstCaseUsd, type Price, type RequestSize, type Usage } from "./spendGuard";

export type Params = Record<string, unknown>;

/** One call to make: a stable key (case, condition, run), the case it belongs to, the group that must fit the budget whole (a pair), and the request. */
export type EvalJob = { key: string; caseId: string; group: string; label: string; params: Params };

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
export type LedgerLine = Pick<JournalEntry, "callId" | "runner" | "key" | "at" | "status" | "model" | "usage" | "usd" | "basis">;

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

/** Append one line and flush it to disk before returning. */
export function appendDurable(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  const fd = openSync(path, "a");
  try {
    writeSync(fd, `${JSON.stringify(value)}\n`);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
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
  /** Stop after this many calls in this run (the person's --max-calls). */
  maxCalls?: number;
  log?: (line: string) => void;
  now?: () => string;
};

export type RunReport = {
  plan: PlannedJob[];
  sent: JournalEntry[];
  spentBeforeUsd: number;
  spentThisRunUsd: number;
  spentUsd: number;
  stopped: string | null;
  damagedLines: { journal: number; ledger: number };
};

/** Run the jobs in order, under the budget, each at most once, resuming from the journal. */
export async function runJobs(o: RunOptions): Promise<RunReport> {
  const log = o.log ?? (() => undefined);
  const now = o.now ?? (() => new Date().toISOString());
  const journal = readJsonl<JournalEntry>(o.journalPath);
  const ledger = readJsonl<LedgerLine>(o.ledgerPath);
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

  const sent: JournalEntry[] = [];
  let stopped: string | null = null;
  const groups = [...new Set(plan.map((p) => p.job.group))];
  outer: for (const g of groups) {
    const pending = plan.filter((p) => p.job.group === g && (p.state === "new" || p.state === "rerun"));
    if (!pending.length) continue;
    const sizes = pending.map((p) => sizeOf(p.job.params));
    // A group (a pair) is started only when all its pending calls fit: half a pair says nothing.
    const fit = guard.allows(sizes);
    if (!fit.ok) { stopped = `Stopped before ${g}: ${fit.reason}`; break; }
    for (const [i, p] of pending.entries()) {
      if (o.maxCalls != null && sent.length >= o.maxCalls) { stopped = `Stopped after ${sent.length} call(s): --max-calls ${o.maxCalls}.`; break outer; }
      const size: RequestSize = sizes[i];
      const callId = randomUUID();
      const base = {
        v: 1 as const, callId, runner: o.runner, key: p.job.key, caseId: p.job.caseId, group: p.job.group, label: p.job.label, hash: p.hash,
        rerun: p.state === "rerun", model: String(p.job.params.model ?? ""), request: p.job.params,
      };
      const reserved = worstCaseUsd(size, o.price);
      const sending: JournalEntry = { ...base, at: now(), status: "sending", response: null, data: null, usage: null, usd: reserved, basis: "reserved worst case (no answer recorded yet)", stopReason: null, error: null };
      appendDurable(o.journalPath, sending);
      appendDurable(o.ledgerPath, ledgerLine(sending));
      let entry: JournalEntry;
      try {
        const res = await o.send(p.job.params);
        const r = (res ?? {}) as Response;
        const model = r.model ?? base.model;
        const cost = guard.record(model, r.usage ?? null, size);
        const read = readAnswer(res);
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
  return { plan, sent, spentBeforeUsd: before, spentThisRunUsd: guard.spentUsd - before, spentUsd: guard.spentUsd, stopped, damagedLines: { journal: journal.damaged, ledger: ledger.damaged } };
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

/** The journal beside a results file. */
export const journalPathFor = (out: string): string => `${out.replace(/\.json$/i, "")}.journal.jsonl`;
