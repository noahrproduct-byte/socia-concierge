// The stand-in model for the cost evaluation's dry run (scripts/evals/cost-efficiency.ts --dry-run) and its tests:
// canned answers shaped by each request's own answer format, so the whole pipeline runs (requests, the guard, the
// journal, the product's validators, the judge, the report) with no key and no network. The numbers it returns
// (tokens, durations, verdicts) are made up and say nothing about any model; the report of a dry run says so.
//
// So the failure paths run too, a few arms are made to fail on purpose: a lower-effort arm writes an em dash on the
// second case, a cheaper-model arm is cut off at its limit on the third case of a task, and the judge prefers the
// baseline on some criteria.
import type { BuiltPlan, Unit } from "./run";
import { HAIKU, JUDGE, OPUS, type ArmId, type Params } from "./costEval";

type Schema = { type?: string; enum?: readonly string[]; properties?: Record<string, Schema>; required?: readonly string[]; items?: Schema };

const WEEK = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** A small valid instance of a JSON schema, with plain made-up text. */
function instanceOf(s: Schema, key = "", i = 0, hints: Record<string, (i: number) => unknown> = {}): unknown {
  if (hints[key]) return hints[key](i);
  if (s.enum) return s.enum[0];
  switch (s.type) {
    case "object": return Object.fromEntries(Object.entries(s.properties ?? {}).map(([k, v]) => [k, instanceOf(v, k, i, hints)]));
    case "array": return [0, 1, 2].map((n) => instanceOf(s.items ?? { type: "string" }, key, n, hints));
    case "integer": case "number": return 10 + i * 5;
    case "boolean": return false;
    default: return `fixture ${key || "text"} ${i + 1}`;
  }
}

const schemaOf = (p: Params): Schema | null => ((p.output_config as { format?: { schema?: Schema } } | undefined)?.format?.schema ?? null);
const textOf = (p: Params): string => {
  const m = (p.messages as { content: unknown }[])[0].content;
  return typeof m === "string" ? m : (m as { text?: string }[]).map((b) => b.text ?? "").join("\n");
};

/** The canned answer for one arm call. */
function answerFor(u: Unit, arm: ArmId, p: Params): string {
  const schema = schemaOf(p);
  const brief = textOf(p);
  if (u.task === "comment_reply") {
    if (/Promote your page/.test(brief)) return "NO_REPLY";
    const auto = /AUTO: or REVIEW:/.test(String(p.system)) ? "AUTO: " : "";
    return `${auto}So glad you noticed, thank you for stopping by. Send us a DM and the team will help.`;
  }
  const hints: Record<string, (i: number) => unknown> = {
    day: (i) => WEEK[i], format: () => "Reel", predictedPerformance: () => "Experiment", hook: () => "First line of the video",
    title: () => "A short working title", pillar: () => "Kitchen", description: () => "What the video shows and why it fits.", template: () => "",
    confidence: () => 80, candidates: () => [], niche: () => (u.evalCase.given.match(/Food & Restaurant|Tech & Gadgets|Education & How-to/)?.[0] ?? "Food & Restaurant"),
    lengthSec: () => 20, durationSec: () => 20, hashtags: () => ["brentwood", "pasta"], from: (i) => i * 5, to: (i) => i * 5 + 5,
    style: () => {
      const task = brief.slice(brief.lastIndexOf("# Task"));
      return task.includes("face to camera") ? "face" : task.includes("in person") ? "in_person" : "animation";
    },
    reel_ids: () => ["R1", "R2"],
  };
  let out = instanceOf(schema ?? { type: "string" }, "", 0, hints) as Record<string, unknown>;
  if (u.task === "content_plan") {
    const n = Number(brief.match(/a plan of exactly (\d+) post/)?.[1] ?? 5);
    const items = Array.from({ length: n }, (_, i) => instanceOf((schema!.properties!.weeklyPlan.items)!, "", i, hints));
    out = { ...out, weeklyPlan: items };
  }
  if (u.task === "video_ideas") {
    const idea = (schema!.properties!.ideas.items)!;
    out = { ideas: Array.from({ length: 5 }, (_, i) => ({ ...(instanceOf(idea, "", i, hints) as object), title: `Idea number ${i + 1}`, shots: [0, 1, 2].map((k) => ({ from: k * 5, to: k * 5 + 5, onCamera: "Phone on the counter, the dough in frame first", onScreenText: "the 7am roll", say: "" })) })) };
  }
  if (u.task === "discover_adapt") out = { ...out, steps: ["Set the phone on the pass", "Film the first pizza", "Film the second", "Say the mood for each"], shots: ["Close, from above", "Wide, the pass"], onScreenText: ["three moods"], hook: "Three pizzas, three moods" };
  if (u.task === "caption") out = { understanding: "A short video.", purpose: "Bring people in.", captions: (schema!.properties!.captions.items!.properties!.target.enum ?? ["all"]).map((t) => ({ target: t, hook: "Rolled by hand this morning", body: "Fresh pasta, made today.", cta: "Come in tonight.", hashtags: ["pasta"] })) };
  if (u.task === "account_audit" || u.task === "niche_describe") {
    const words = (u.evalCase.given.match(/"caption": "([^"]+)"|create content about: ([^\n]+)/g) ?? []).join(" ").match(/[a-z]{5,}/gi) ?? ["fixture"];
    out = { ...out, signals: words.slice(0, 3), candidates: [], confidence: 80, summary: "Plain summary.", highlights: ["A plain highlight"] };
  }
  if (u.task === "niche_scan_templates") {
    const ids = (brief.match(/\[(R\d+)\]/g) ?? []).map((x) => x.slice(1, -1));
    out = { texts: [{ template: "pov: the ___", reel_ids: ids.slice(0, 2) }], hooks: [] };
  }
  if (u.task === "plan_step_idea") out = { ...out, template: /animated post SOCIA makes/.test(brief) ? "words" : "", hook: /animated post SOCIA makes/.test(brief) ? "Three moves for short climbers" : "", title: "Marco shaping the dough" };
  let text = JSON.stringify(out);
  // A lower-effort arm writes an em dash on the second case (inside the first string value).
  if ((arm === "effort-low" || arm === "cheaper-model-lower-effort") && u.caseIndex === 1) text = text.replace(/":"/, "\":\"Made in a rush — ");
  return text;
}

/** The canned verdicts for a judge call: ties, with the baseline ahead on one criterion every third case. */
function judgeFor(p: Params, n: number): string {
  const ids = [...textOf(p).matchAll(/^- ([a-z]+): /gm)].map((m) => m[1]);
  return JSON.stringify({ criteria: ids.map((id, k) => ({ id, winner: n % 3 === 0 && k === 0 ? "1" : n % 4 === 1 && k === 1 ? "2" : "tie", reason: "Made-up verdict from the dry run." })) });
}

const ms: Record<string, number> = { [OPUS]: 9000, [HAIKU]: 1800 };

/**
 * A stand-in sender for a built plan: answers every arm and judge request with canned text and made-up usage, and
 * advances a clock by a made-up duration (pass `clock` to the run so the report has latencies).
 */
export function fakeSender(plan: BuiltPlan): { send: (p: Params) => Promise<unknown>; clock: () => number; sent: Params[] } {
  const byParams = new Map<unknown, { u: Unit; arm: ArmId }>();
  for (const u of plan.units) u.arms.forEach((a, i) => byParams.set(u.jobs[i].params, { u, arm: a.id }));
  for (const j of plan.cacheProbe?.jobs ?? []) {
    const u = plan.units.find((x) => x.id === j.caseId);
    if (u) byParams.set(j.params, { u, arm: "baseline" });
  }
  let now = 0, judged = 0;
  const cached = new Set<string>();
  const sent: Params[] = [];
  const send = async (p: Params): Promise<unknown> => {
    sent.push(p);
    const chars = JSON.stringify(p.system ?? "").length + textOf(p).length;
    const model = String(p.model);
    const effort = String((p.output_config as { effort?: string } | undefined)?.effort ?? "none");
    now += Math.round((ms[model] ?? 5000) * (effort === "high" ? 1.5 : effort === "low" ? 0.6 : 1));
    if (model === JUDGE.model && String(p.system).startsWith("You compare two answers")) {
      judged += 1;
      return { model, stop_reason: "end_turn", usage: { input_tokens: Math.ceil(chars / 4), output_tokens: 700 }, content: [{ type: "text", text: judgeFor(p, judged) }] };
    }
    const job = byParams.get(p);
    if (!job) throw new Error("The dry run's stand-in got a request it did not plan.");
    const max = Number(p.max_tokens);
    if (job.arm === "cheaper-model" && job.u.caseIndex === 2) {
      return { model, stop_reason: "max_tokens", usage: { input_tokens: Math.ceil(chars / 4), output_tokens: max }, content: [{ type: "text", text: "{\"cut" }] };
    }
    const text = answerFor(job.u, job.arm, p);
    // The Planner's steps send a cached context: the first call on a model writes it, later ones read it.
    const cacheable = JSON.stringify(p.messages).includes("cache_control");
    const key = `${model}:${job.u.evalCase.id.split("-")[0]}`;
    const cache = cacheable ? (cached.has(key) ? { cache_read_input_tokens: Math.ceil(chars / 4 * 0.9) } : { cache_creation_input_tokens: Math.ceil(chars / 4 * 0.9), cache_creation: { ephemeral_1h_input_tokens: Math.ceil(chars / 4 * 0.9) } }) : {};
    if (cacheable) cached.add(key);
    const thinking = effort === "high" ? 1500 : effort === "medium" ? 800 : 300;
    return {
      model, stop_reason: "end_turn",
      usage: { input_tokens: cacheable ? Math.ceil(chars / 4 * 0.1) : Math.ceil(chars / 4), output_tokens: Math.min(max, thinking + Math.ceil(text.length / 4)), ...cache },
      content: [{ type: "text", text }],
    };
  };
  return { send, clock: () => now, sent };
}
