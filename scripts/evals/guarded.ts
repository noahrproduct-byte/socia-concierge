// What the two model evaluation runners share (scripts/evals/creative-properties.ts, scripts/evals/knowledge-influence.ts):
// the arguments, the spend ledger both read and append to (so they share one budget), and the sender that replaces the
// cut's model call. Never imported by a test; vitest excludes scripts/evals/.
//
// The sender. opportunityEdl (lib/studioClips/analysis.ts) calls `anthropic.messages.create` on SOCIA's client
// (lib/anthropic.ts). That client asks again with 2.5 times the room when an answer is cut off (retryOnMaxTokens), and
// the SDK under it retries some failures by itself. Neither may happen here. So the runner replaces `create` on that
// same object (the way the no-model tests do with vi.mock) with one of two senders:
//   - the recorder: keeps the request, answers with an empty cut, sends nothing. Used to measure every request before
//     any paid call, and for --estimate, which needs no key.
//   - the guarded sender: asks the guard whether the worst case of this request still fits the budget, sends it once
//     through a plain SDK client with maxRetries 0 and no retry wrapper, records the response's own usage and cost in
//     the ledger, and returns the response as it came. An answer cut off at max_tokens is returned as it is (the cut's
//     parser then fails and the runner records "cut off, not retried").
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { SpendGuard, ledgerTotal, sizeOf, type LedgerEntry, type RequestSize, type Usage } from "../../lib/studioClips/evals/spendGuard";

export const args = process.argv.slice(2);
export const flag = (name: string) => args.includes(name);
export const value = (name: string): string | null => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : null;
};

/** The ledger next to the results unless --ledger names one: both runners default to the same file for the same folder. */
export const ledgerPath = (out: string): string => resolve(value("--ledger") ?? resolve(dirname(resolve(out)), "eval-spend-ledger.jsonl"));

export function readLedger(path: string): LedgerEntry[] {
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l) as LedgerEntry);
}
export const ledgerSpent = (path: string): number => ledgerTotal(readLedger(path));

/** One request as the model would have received it, and what came back. */
export type Call = { params: Record<string, unknown>; size: RequestSize; response: unknown | null; entry: LedgerEntry | null };

/** Thrown before a call the budget cannot cover. The runner stops and reports; nothing after it is sent. */
export class BudgetStop extends Error {
  constructor(message: string) { super(message); this.name = "BudgetStop"; }
}

type Create = (params: Record<string, unknown>) => Promise<unknown>;
type Messages = { create: Create };

/** SOCIA's client, with `create` replaced. Loaded here so nothing builds it before the runner's own checks. */
async function socia(): Promise<{ messages: Messages; wellFormed: <T>(v: T) => T }> {
  const mod = await import("../../lib/anthropic");
  return { messages: mod.anthropic.messages as unknown as Messages, wellFormed: mod.wellFormed };
}

/** Replace the cut's model call with the recorder. Every request lands in `calls`; nothing is sent. */
export async function installRecorder(calls: Call[]): Promise<void> {
  const { messages } = await socia();
  messages.create = async (params) => {
    calls.push({ params, size: sizeOf(params), response: null, entry: null });
    return { stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ segments: [], text: [] }) }], usage: {} };
  };
}

/** Replace the cut's model call with the guarded sender. `context` says which case and condition the next call is for. */
export async function installGuarded(o: { guard: SpendGuard; ledger: string; runner: string; calls: Call[]; context: () => { caseId: string; condition?: string } }): Promise<void> {
  const { messages, wellFormed } = await socia();
  const Anthropic = (await import("@anthropic-ai/sdk")).default;
  // A plain client: no retry wrapper, no automatic retries by the SDK.
  const plain = new Anthropic({ maxRetries: 0 });
  mkdirSync(dirname(o.ledger), { recursive: true });
  messages.create = async (params) => {
    if (params.stream) throw new Error("A streamed call is not expected here; nothing was sent.");
    const size = sizeOf(params);
    const ok = o.guard.allows([size]);
    if (!ok.ok) throw new BudgetStop(ok.reason ?? "Over budget.");
    const clean = { ...params, system: wellFormed(params.system), messages: wellFormed(params.messages) };
    const { caseId, condition } = o.context();
    const base = { at: new Date().toISOString(), runner: o.runner, caseId, ...(condition ? { condition } : {}) };
    type Answer = { model?: string; usage?: Usage; stop_reason?: string };
    let response: Answer | null = null;
    let entry: LedgerEntry;
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      response = (await plain.messages.create(clean as any)) as unknown as Answer;
      const model = response?.model ?? String(params.model);
      const cost = o.guard.record(model, response?.usage ?? null, size);
      entry = { ...base, model, usage: response?.usage ?? null, usd: cost.usd, basis: cost.basis, stopReason: response?.stop_reason ?? null, error: null };
    } catch (e) {
      // A refusal with a status came back before any answer was made: not billed. Anything else (a dropped connection,
      // a timeout) may have been billed, so it counts at the worst case.
      const status = (e as { status?: unknown })?.status;
      const billed = typeof status !== "number";
      const cost = billed ? o.guard.record(String(params.model), null, size) : { usd: 0, basis: "none (the request was refused before generation)" as const };
      entry = { ...base, model: String(params.model), usage: null, usd: cost.usd, basis: cost.basis, stopReason: null, error: e instanceof Error ? e.message : String(e) };
      appendFileSync(o.ledger, `${JSON.stringify(entry)}\n`);
      o.calls.push({ params, size, response: null, entry });
      throw e;
    }
    appendFileSync(o.ledger, `${JSON.stringify(entry)}\n`);
    o.calls.push({ params, size, response, entry });
    return response;
  };
}

export const money = (n: number) => `$${n.toFixed(n < 1 ? 4 : 2)}`;
