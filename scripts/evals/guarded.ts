// What the two model evaluation runners share (scripts/evals/creative-properties.ts, scripts/evals/knowledge-influence.ts):
// the arguments and their checks, the recorder that builds every request with no call, the plan printed before any
// call, and the sender. The run itself (budget, journal, resume, no retries) is lib/studioClips/evals/evalRun.ts, which
// the tests drive with a stand-in client. Never imported by a test; vitest excludes scripts/evals/.
//
// The recorder. opportunityEdl (lib/studioClips/analysis.ts) calls `anthropic.messages.create` on SOCIA's client
// (lib/anthropic.ts). The recorder replaces `create` on that same object (the way the no-model tests do with vi.mock):
// it keeps the request, made well-formed exactly as SOCIA's client would (wellFormed), answers with an empty cut and
// sends nothing. Every request is built this way before any paid call, and for --estimate, which needs no key.
//
// The sender. A plain SDK client with maxRetries 0, built only after every check has passed, sends the recorded
// request once. SOCIA's client is not used to send: its retryOnMaxTokens would ask again with 2.5 times the room when
// an answer is cut off, and that may not happen here. An answer cut off at its limit is recorded as "cut off".
import { dirname, resolve } from "node:path";
import type { EvalJob, Params, PlannedJob } from "../../lib/studioClips/evals/evalRun";
import type { Estimate, Price } from "../../lib/studioClips/evals/spendGuard";

export const args = process.argv.slice(2);
export const flag = (name: string) => args.includes(name);
export const value = (name: string): string | null => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : null;
};
export const list = (name: string): string[] | null => value(name)?.split(",").map((s) => s.trim()).filter(Boolean) ?? null;

/** The ledger next to the results unless --ledger names one: both runners default to the same file for the same folder. */
export const ledgerPath = (out: string): string => resolve(value("--ledger") ?? resolve(dirname(resolve(out)), "eval-spend-ledger.jsonl"));

export const money = (n: number) => `$${n.toFixed(n < 1 ? 4 : 2)}`;

/**
 * The checks every runner makes before it loads anything that could call a model. Returns an error message, or null.
 * --estimate needs nothing; a run needs --run-model, ANTHROPIC_API_KEY and --out.
 */
export function refusal(what: string): string | null {
  if (flag("--estimate")) return null;
  if (!flag("--run-model")) return `${what} Run it with --run-model, ANTHROPIC_API_KEY and --out <results.json>, only with approval to spend; or --estimate to measure the requests with no key and no call. Nothing was run.`;
  if (!process.env.ANTHROPIC_API_KEY?.trim()) return "ANTHROPIC_API_KEY is not set. Nothing was run.";
  if (!value("--out")) return "Give the results file: --out <path.json>. Nothing was run.";
  const b = value("--budget");
  if (b != null && !(Number(b) > 0)) return "--budget must be a number of dollars above 0. Nothing was run.";
  const m = value("--max-calls");
  if (m != null && !(Number.isInteger(Number(m)) && Number(m) > 0)) return "--max-calls must be a whole number above 0. Nothing was run.";
  return null;
}

/** Checks of the options both modes read (--estimate too): --level, --prior-spend, and the replaced --priority. */
export function optionRefusal(): string | null {
  if (flag("--priority")) return "--priority is replaced by --level <1-6> (Noah's six levels, docs/editing-knowledge/EVALUATIONS.md). Nothing was run.";
  const l = value("--level");
  if (flag("--level") && (l == null || !/^[1-6]$/.test(l))) return "--level must be a whole number from 1 to 6. Nothing was run.";
  const p = value("--prior-spend");
  if (flag("--prior-spend") && (p == null || !(Number(p) >= 0) || !Number.isFinite(Number(p)))) return "--prior-spend must be a number of dollars, 0 or more (provider cost already spent outside these runners, such as a connectivity test). Nothing was run.";
  return null;
}

/** --prior-spend in dollars, or null when not given. */
export const priorSpendArg = (): number | null => (value("--prior-spend") == null ? null : Number(value("--prior-spend")));

type Create = (params: Params) => Promise<unknown>;

/** Replace the cut's model call with the recorder. Every request lands in `calls`, well-formed as it would be sent; nothing is sent. */
export async function installRecorder(calls: Params[]): Promise<void> {
  const mod = await import("../../lib/anthropic");
  const messages = mod.anthropic.messages as unknown as { create: Create };
  messages.create = async (params) => {
    calls.push({ ...params, system: mod.wellFormed(params.system), messages: mod.wellFormed(params.messages) });
    return { stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ segments: [], text: [] }) }], usage: {} };
  };
}

/** A sender that sends one request once: a plain SDK client, no retry wrapper, maxRetries 0. Built only when called. */
export async function plainSender(): Promise<(params: Params) => Promise<unknown>> {
  const Anthropic = (await import("@anthropic-ai/sdk")).default;
  const client = new Anthropic({ maxRetries: 0 });
  return async (params) => {
    if (params.stream) throw new Error("A streamed call is not expected here; nothing was sent.");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return client.messages.create(params as any);
  };
}

/**
 * The same sender, streamed: one request sent once and read to its end (a plain SDK client, maxRetries 0, no retry
 * on a cut-off answer). For requests whose answer limit is too large for a call that isn't streamed (the Content
 * Plan's 32,000, which the product streams too); the cost evaluation (scripts/evals/cost-efficiency.ts) sends every
 * request this way. The key comes from ANTHROPIC_API_KEY, read by the SDK; it is never printed.
 */
export async function plainStreamSender(): Promise<(params: Params) => Promise<unknown>> {
  const Anthropic = (await import("@anthropic-ai/sdk")).default;
  const client = new Anthropic({ maxRetries: 0 });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return async (params) => client.messages.stream(params as any).finalMessage();
}

/** What is printed before any call: the model, the price and where it comes from, the calls, the estimate, the budget. */
export function printPlan(o: { model: string; price: Price; warning: string; all: Estimate; pending: Estimate; plan: PlannedJob[] | null; budget: number; spentBefore: number | null; ledger: string | null; priorSpend?: number }): void {
  console.log(`Model the cut uses here: ${o.model} (modelFor("studio_edl"): ANTHROPIC_MODEL_STUDIO_EDL, else ANTHROPIC_MODEL_FAST, else the code's default; the same function the cut calls).`);
  console.log(`Price used: ${money(o.price.inputPerM)} per million tokens in, ${money(o.price.outputPerM)} out, from ${o.price.source}.`);
  console.log(`WARNING: ${o.warning}`);
  console.log(`All selected: ${o.all.calls} calls, ${o.all.chars.toLocaleString("en-US")} characters sent. Estimate low ${money(o.all.low.usd)} (${money(o.all.perCall.lowUsd)} a call), high ${money(o.all.high.usd)} (${money(o.all.perCall.highUsd)} a call); with no retry, at most ${money(o.all.ceilingUsd)}.`);
  if (o.plan) {
    const count = (s: string) => o.plan!.filter((p) => p.state === s).length;
    console.log(`From the journal: ${count("done")} answered (kept), ${count("finished, not answered")} finished without an answer, ${count("in flight")} in flight, ${count("changed")} changed, ${count("rerun")} named in --rerun, ${count("new")} new.`);
    console.log(`To send now: ${o.pending.calls} calls. Estimate low ${money(o.pending.low.usd)}, high ${money(o.pending.high.usd)}; at most ${money(o.pending.ceilingUsd)}.`);
  }
  if (o.spentBefore != null) console.log(`Budget ${money(o.budget)}; already spent (ledger ${o.ledger} and journal${o.priorSpend ? `, with ${money(o.priorSpend)} spent outside the runners, counted once` : ""}): ${money(o.spentBefore)}; left ${money(Math.max(0, o.budget - o.spentBefore))}.`);
}

/**
 * Ctrl-C (or a stop signal) ends the run through process.exit, so the run's lock files are removed (evalRun.ts removes
 * them on "exit"). A call in flight at that moment is in the journal as in flight: counted, not sent again unless named.
 */
export function exitOnStop(): void {
  for (const sig of ["SIGINT", "SIGTERM"] as const) {
    process.once(sig, () => {
      console.error(`\nStopped (${sig}). A call in flight is recorded as in flight and not sent again unless named in --rerun. Run the same command to resume.`);
      process.exit(130);
    });
  }
}

/** How a runner ends on an error: another run holding the ledger or the results file is a plain message, not a trace. */
export function fail(e: unknown): void {
  const locked = e instanceof Error && e.name === "RunLocked";
  console.error(locked ? e.message : e);
  process.exit(locked ? 2 : 1);
}

/** The jobs still to send, for the estimate. */
export const pendingJobs = (plan: PlannedJob[]): EvalJob[] => plan.filter((p) => p.state === "new" || p.state === "rerun").map((p) => p.job);
