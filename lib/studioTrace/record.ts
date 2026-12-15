// The step record: how SOCIA made a video, kept so a problem can be traced to the step it came from. While a video is
// being made, each step is written down: every Claude call (what it was given, its answer, the summary of its
// reasoning, tokens, cost, time) and the cut after each step of SOCIA's own code (lib/studioTrace/cut.ts). Read only on
// the admins' page (app/(app)/admin/videos); rows live in studio_build_steps (supabase/studio-build-steps.sql) for
// KEEP_DAYS, and go with the project or the account.
//
// It makes no model call and never changes, slows or fails the work it describes: every write is in the background,
// every failure is swallowed, and with no table, no service key or STUDIO_STEP_RECORD=0 nothing is recorded.
// Claude calls are seen in one place, the shared client (lib/anthropic.ts watchCall). Pictures are never kept.
// Server only.
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { createServiceClient, serviceConfigured } from "../supabase/service";
import { scheduleBackground } from "../background";
import { claudeMicros } from "../aiSpend";
import { callMeta } from "../ai/callMeta";
import { LEARNED_START } from "../studioClips/learn";
import type { Edl } from "../studioClips/types";
import { wellFormed } from "../wellFormed";
import { cutSummary, type CutSummary } from "./cut";

export const STEPS_TABLE = "studio_build_steps";
export const KEEP_DAYS = 30;
/** The longest any one text of a step is kept. */
export const TEXT_MAX = 60_000;

/** Which part of making a video a run is. */
export type Stage = "watch" | "prompt" | "cut" | "visuals" | "instruct" | "check" | "save" | "voiceover" | "auto_check" | "motion_design" | "motion_review" | "remake";
/** ai: a Claude call. code: SOCIA's own code. browser: the cut as the person's browser sent it. */
export type StepKind = "ai" | "code" | "browser";
export type Who = { ownerId: string; wsId: string | null; projectId?: string | null; buildId?: string | null;
  /** Where the past results these calls are given came from (AccountContext.learnedFrom). */
  learnedFrom?: "youtube" | "other" };

export type StepRow = {
  run_id: string; stage: Stage; seq: number; kind: StepKind; name: string;
  user_id: string; workspace_id: string | null; project_id: string | null; build_id: string | null;
  model: string | null; instructions: string | null; input: string | null; output: string | null; reasoning: string | null;
  cut: CutSummary | null; detail: unknown;
  input_tokens: number | null; output_tokens: number | null; thinking_tokens: number | null; cost_micros: number | null;
  ms: number | null; error: string | null; created_at: string;
};
type Step = Omit<StepRow, "run_id" | "stage" | "user_id" | "workspace_id" | "project_id" | "build_id">;
type Run = { id: string; stage: Stage; who: Who | null; seq: number; ready: Step[]; writes: Promise<unknown>[]; calls: Promise<unknown>[]; wroteWithoutBuild: boolean; paused: boolean };

const store = new AsyncLocalStorage<Run | undefined>();
const byAnswer = new WeakMap<object, { run: Run; step: Step }>();

// With the table not made yet, nothing is tried again for a while.
let missingUntil = 0;
const RETRY_MISSING_MS = 10 * 60_000;
export const recordingOn = (): boolean => { try { return process.env.STUDIO_STEP_RECORD !== "0" && Date.now() >= missingUntil && serviceConfigured(); } catch { return false; } };

/** The run being recorded, once it is known whose video it is. */
const active = (): Run | null => { const r = store.getStore(); return r?.who ? r : null; };
/** Nothing about the record may reach the work it describes. */
const quietly = (fn: () => void): void => { try { fn(); } catch (e) { console.error("[studio-steps]", (e as Error)?.message ?? e); } };
/** The key in a signed link, should an error or a prompt ever hold one. */
const SIGNED = /([?&](?:token|signature|sig|key|access_token|x-amz-[a-z-]+)=)[^&\s"'<>]+/gi;
/** Postgres keeps no NUL characters in text or jsonb. */
const text = (s: string | null | undefined): string | null => { const t = (s ?? "").replace(/\u0000/g, "").replace(SIGNED, "$1[left out]"); return !t ? null : t.length > TEXT_MAX ? `${t.slice(0, TEXT_MAX)}\n[${t.length - TEXT_MAX} more characters not kept]` : t; };
const json = (v: unknown): unknown => { if (v == null) return null; const s = JSON.stringify(v)?.replace(/\\u0000/g, ""); return !s ? null : s.length > TEXT_MAX ? { tooLong: s.length } : JSON.parse(s); };

const newRun = (stage: Stage, who: Who | null): Run => ({ id: randomUUID(), stage, who, seq: 0, ready: [], writes: [], calls: [], wroteWithoutBuild: false, paused: false });
const blank = (run: Run, kind: StepKind, name: string): Step => ({
  seq: ++run.seq, kind, name, model: null, instructions: null, input: null, output: null, reasoning: null, cut: null, detail: null,
  input_tokens: null, output_tokens: null, thinking_tokens: null, cost_micros: null, ms: null, error: null, created_at: new Date().toISOString(),
});

/** Sends what is ready, without waiting: steps are kept as they happen, so a run the server cuts off still shows how far it got. */
function send(run: Run): void {
  const who = run.who;
  const svc = who && run.ready.length ? createServiceClient() : null;
  if (!who || !svc) return;
  const rows: StepRow[] = wellFormed(run.ready.splice(0)).map((s) => ({ ...s, run_id: run.id, stage: run.stage, user_id: who.ownerId, workspace_id: who.wsId, project_id: who.projectId ?? null, build_id: who.buildId ?? null }));
  if (!who.buildId) run.wroteWithoutBuild = true;
  run.writes.push((async () => {
    try {
      const { error } = await svc.from(STEPS_TABLE).insert(rows);
      if (error) failed(error);
    } catch (e) { failed(e); }
  })());
}
function failed(e: unknown): void {
  const { code, message } = (e ?? {}) as { code?: string; message?: string };
  if (code === "42P01" || code === "PGRST205") { missingUntil = Date.now() + RETRY_MISSING_MS; return; }
  console.error("[studio-steps] not kept:", code ?? "", message ?? "");
}

/** The longest a finished run waits for a call still going. */
const LATE_CALL_MS = 90_000;

/** The end of a run: the last steps are sent, and steps kept before the video existed are given its id. */
function finish(run: Run): void {
  quietly(() => {
    if (!run.who) return;
    send(run);
    const { buildId } = run.who;
    const end = async () => {
      await Promise.all(run.writes);
      if (buildId && run.wroteWithoutBuild) {
        const { error } = (await createServiceClient()?.from(STEPS_TABLE).update({ build_id: buildId }).eq("run_id", run.id)) ?? { error: null };
        if (error) failed(error);
      }
      // A call the video stopped waiting for (a check past its time) was still paid for: its answer is waited for here.
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([Promise.allSettled(run.calls), new Promise((r) => { timer = setTimeout(r, LATE_CALL_MS); })]);
      clearTimeout(timer);
      await new Promise((r) => setTimeout(r, 0)); // whoever asked names it first (nameCall)
      quietly(() => send(run));
      await Promise.all(run.writes);
    };
    // Outside a request there is nothing to attach to: the writes are already on their way.
    if (!scheduleBackground("studio steps", end)) void end().catch(failed);
  });
}

function stopped(run: Run, why: string): void {
  quietly(() => { if (run.who) run.ready.push({ ...blank(run, "code", "Stopped"), error: text(why) }); });
}

/**
 * A route that takes part in making a video. Nothing is recorded until the handler says whose video it is and that this
 * request is one to keep (`recordFor`), so a refused or unrelated request leaves no trace.
 */
export function withSteps<A extends unknown[], R extends Response | undefined>(stage: Stage, handler: (...args: A) => Promise<R>): (...args: A) => Promise<R> {
  return async (...args) => {
    if (!recordingOn()) return handler(...args);
    const run = newRun(stage, null);
    return store.run(run, async () => {
      try {
        const res = await handler(...args);
        if (run.who && res && res.status >= 400) stopped(run, String(((await res.clone().json().catch(() => null)) as { error?: unknown } | null)?.error ?? `Answered ${res.status}`));
        return res;
      } catch (e) {
        stopped(run, (e as Error)?.message ?? String(e));
        throw e;
      } finally { finish(run); }
    });
  };
}
/** Record this request, for this owner's video. `stage` when the route does more than one. */
export function recordFor(who: Who, stage?: Stage): void {
  const run = store.getStore();
  if (run) { run.who = who; if (stage) run.stage = stage; }
}
/** The video the run made, once it is saved. */
export function recordBuild(buildId: string): void { const run = active(); if (run?.who) run.who = { ...run.who, buildId }; }

/** The same for work that is not a route (a job). `buildOf` gives the video's id from the result. */
export async function runSteps<T>(stage: Stage, who: Who, fn: () => Promise<T>, buildOf?: (result: T) => string | null | undefined): Promise<T> {
  if (!recordingOn()) return fn();
  const run = newRun(stage, who);
  return store.run(run, async () => {
    try {
      const out = await fn();
      quietly(() => { const id = buildOf?.(out); if (id) recordBuild(id); });
      return out;
    } catch (e) {
      stopped(run, (e as Error)?.message ?? String(e));
      throw e;
    } finally { finish(run); }
  });
}
/** Leaves out the cuts of work in between that says nothing about the video (a trial measurement). Around synchronous code only. */
export function pauseSteps(on: boolean): void { const run = store.getStore(); if (run) run.paused = on; }

/** The cut after a step of SOCIA's own code. Hands the same cut back, so it can wrap the step. */
export function cutAfter(name: string, edl: Edl, detail?: unknown): Edl {
  const run = active();
  if (run && !run.paused) quietly(() => { run.ready.push({ ...blank(run, "code", name), cut: cutSummary(edl), detail: held(run) ? null : json(detail) }); });
  return edl;
}
/** The cut as the browser sent it: what differs from the step before was done there (the look, word graphics, placement). */
export function cutReceived(edl: Edl, detail?: unknown): void {
  const run = active();
  if (run) quietly(() => { run.ready.push({ ...blank(run, "browser", "Cut sent by the browser"), cut: cutSummary(edl), detail: held(run) ? null : json(detail) }); });
}
/** A decision SOCIA's code made that is not a cut. */
export function noteStep(name: string, detail: unknown): void {
  const run = active();
  if (run) quietly(() => { run.ready.push({ ...blank(run, "code", name), detail: held(run) ? null : json(detail) }); });
}

/**
 * Whether this video's calls may be given results from the account's own YouTube channel (lib/studioClips/learn.ts
 * learnedBlock). SOCIA promises that people don't read those (app/privacy, "Google user data and Limited Use"), and an
 * answer, its reasoning or the decision drawn from it can repeat what it was told: every call of the run is kept with
 * its model, time and cost and none of its words, and code steps without their details. Decided by where the results
 * came from, never by looking for the platform's name in the prompt, which a pattern drawn from them doesn't hold.
 * A call that was given results nobody said the source of is held too.
 */
export const WITHHELD = "youtube_results";
const held = (run: Run, given = ""): boolean => run.who?.learnedFrom === "youtube" || (run.who?.learnedFrom !== "other" && given.includes(LEARNED_START));

// ---- Claude calls ---------------------------------------------------------------------------------

type Block = { type?: string; text?: string; thinking?: string; source?: unknown };
type Params = { model?: string; system?: string | Block[]; messages?: { role?: string; content?: string | Block[] }[]; thinking?: unknown };
type Answer = { model?: string; content?: Block[]; stop_reason?: string | null; usage?: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null; output_tokens_details?: { thinking_tokens?: number } | null } };

const flat = (c: string | Block[] | undefined): string => (typeof c === "string" ? c : (c ?? []).map((b) => (b.type === "text" ? b.text ?? "" : b.type === "image" ? "[picture]" : `[${b.type ?? "part"}]`)).join("\n"));

/**
 * The request with the model's reasoning summary asked for. Claude 5 models always reason and are billed for it either
 * way; by default the summary is left out of the answer. Asking for it changes neither the answer nor the price
 * (platform.claude.com/docs/en/build-with-claude/thinking, "Controlling thinking display"). Other models, and a call
 * that sets its own thinking, are sent as they are.
 */
export function withReasoning<P extends Params>(params: P): P {
  return params.thinking !== undefined || !/^claude-(fable|opus|sonnet|haiku)-5(-|$)/.test(params.model ?? "") ? params : { ...params, thinking: { type: "adaptive", display: "summarized" } };
}

/** One call of the shared client (lib/anthropic.ts). Outside a recorded run it is sent untouched. */
export function watchCall<T>(params: Params, call: (params: Params) => Promise<T>): Promise<T> {
  const run = active();
  if (!run) return call(params);
  // What led up to the call goes first: a call the server never gets an answer to still shows what came before it.
  quietly(() => send(run));
  const step = blank(run, "ai", "Claude call");
  const began = Date.now();
  quietly(() => {
    step.model = params.model ?? null;
    step.instructions = text(flat(params.system));
    const given = (params.messages ?? []).map((m) => flat(m.content)).join("\n\n");
    if (held(run, `${flat(params.system)}\n${given}`)) Object.assign(step, { instructions: null, detail: { withheld: WITHHELD } });
    else step.input = text(given);
  });
  const asked = (async () => {
    try {
      const res = await call(withReasoning(params));
      quietly(() => {
        const r = res as Answer;
        const of = (type: string, key: "text" | "thinking") => text((r.content ?? []).filter((b) => b.type === type).map((b) => b[key] ?? "").join("\n\n"));
        const u = r.usage;
        Object.assign(step, {
          model: r.model ?? step.model, ...(step.detail ? {} : { output: of("text", "text"), reasoning: of("thinking", "thinking") }), ms: callMeta(res)?.ms ?? Date.now() - began,
          input_tokens: u ? (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) : null,
          output_tokens: u?.output_tokens ?? null, thinking_tokens: u?.output_tokens_details?.thinking_tokens ?? null,
          cost_micros: u ? Math.round(claudeMicros(r.model ?? params.model, u as Parameters<typeof claudeMicros>[1])) : null,
          ...(r.stop_reason && r.stop_reason !== "end_turn" ? { error: `Stopped early: ${r.stop_reason}` } : {}),
        });
        run.ready.push(step);
        // Named, then sent, by nameCall as its usage is recorded (lib/aiUsage.ts), in the same turn of the event loop.
        byAnswer.set(res as object, { run, step });
      });
      return res;
    } catch (e) {
      quietly(() => { run.ready.push({ ...step, ms: Date.now() - began, error: text((e as Error)?.message ?? String(e)) }); send(run); });
      throw e;
    }
  })();
  run.calls.push(asked);
  return asked;
}
/** Which task an answer was for. */
export function nameCall(res: unknown, name: string): void {
  quietly(() => {
    const hit = res && typeof res === "object" ? byAnswer.get(res) : undefined;
    if (hit) { hit.step.name = name; send(hit.run); }
  });
}

/** Deletes steps past KEEP_DAYS (the nightly job, app/api/jobs/studio-purge). False when it couldn't. */
export async function pruneSteps(svc: ReturnType<typeof createServiceClient>, now = new Date()): Promise<boolean> {
  if (!svc) return false;
  const { error } = await svc.from(STEPS_TABLE).delete().lt("created_at", new Date(now.getTime() - KEEP_DAYS * 86_400_000).toISOString());
  return !error || error.code === "42P01" || error.code === "PGRST205";
}
