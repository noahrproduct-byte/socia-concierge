// The registry and the call sites, tied at the source. Reads files; runs nothing; no parser, only text matching.
//
// What it proves:
//   - every task's file (the first word of its `where`) names the task and asks for its model, and, unless the task
//     is wired for its model only, its max_tokens and effort, through the registry;
//   - every call to the model in lib/, app/ and scripts/ (messages.create, messages.stream, createOnce, cast calls
//     included) sits in a file with no model, max_tokens or effort of its own: no literal model, no literal or
//     constant max_tokens, no literal effort, no MODEL, FAST_MODEL, SEARCH_MODEL or DEFAULT_*_MODEL, no
//     modelFor("fast"|"default"), no effortFor(model) without the task's effort. Three files are exceptions, named
//     below, and the client itself (lib/anthropic.ts) is not swept;
//   - where a call names its task literally (modelFor("x"), TASKS.x, taskMaxTokens("x"), structured("x")) in the text
//     from the end of the call before it to the end of its own argument list, every task named there is the same
//     one, and that one task gives the model, the max_tokens and the effort.
// What it does not prove:
//   - where the task travels in a variable (a shared helper such as structured(), stepCall, callJson or jsonCall),
//     only that the file uses modelFor and TASKS through that variable and names the id somewhere: not that a
//     given call passes the right id. The behaviour tests (lib/ai/cacheShape.test.ts, lib/planStepsServer.test.ts)
//     cover some of those calls;
//   - that the values reach the request at run time (a spread overwritten later, for example). Request-shape tests
//     do that for the calls that cache.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";
import { TASK_IDS, aiTask } from "./tasks";

const root = process.cwd();
const read = (f: string) => readFileSync(join(root, f), "utf8");

/**
 * The calls outside the registry: the clipper's pick (lib/clipper/socia.ts, pinned byte for byte by
 * lib/studioClips/keyWordIdentity.test.ts; its model does come from modelFor), the Editing DNA look (Phase 3,
 * lib/videoObservations/askModel.ts) and the evaluation tooling (scripts/evals/guarded.ts): its recorder replaces the
 * client's create for a measured run, and its two once-only senders (plainSender, and plainStreamSender for the cost
 * evaluation, scripts/evals/cost-efficiency.ts) pass on the request they are given; the model, effort and limit come
 * from the request, built elsewhere from the registry (lib/ai/evals/costEval.ts armsFor).
 */
// lib/videoObservations/askStory.ts is the second Editing DNA look (Phase 3, merged the same day as this test): like
// askModel.ts it picks its own model and limit and is cost-estimated before it runs.
const EXCEPTIONS = ["lib/clipper/socia.ts", "lib/videoObservations/askModel.ts", "lib/videoObservations/askStory.ts", "scripts/evals/guarded.ts"];
const NOT_SWEPT = ["lib/anthropic.ts", "lib/ai/tasks.ts"];
const CALL = /messages\.(create|stream)\b|createOnce\b/g;
/** A model call, or a call of the one shared helper that makes it for a named task (structured, lib/studioClips/analysis.ts). */
const REGION_CALL = /messages\.(create|stream)\b|createOnce\b|(?<!function )\bstructured<[^>]*>\(/g;

function sources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(join(root, dir))) {
    const rel = `${dir}/${name}`;
    if (name === "node_modules" || name.startsWith(".") || name.startsWith("__")) continue;
    if (statSync(join(root, rel)).isDirectory()) sources(rel, out);
    else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(rel);
  }
  return out;
}

/**
 * Each call's region: from the end of the call before it (or the file's start) to the close of its own argument
 * list. A call of structured() counts as a call, so each of its callers is checked on its own.
 */
function callRegions(src: string): { at: number; text: string }[] {
  const out: { at: number; text: string }[] = [];
  let from = 0;
  for (const m of src.matchAll(REGION_CALL)) {
    if (m.index! < from) continue;
    const open = m[0].endsWith("(") ? m.index! + m[0].length - 1 : src.indexOf("(", m.index! + m[0].length);
    if (open < 0) break;
    let depth = 0, end = open;
    for (; end < src.length; end++) {
      const c = src[end];
      if (c === "(") depth++;
      else if (c === ")" && --depth === 0) break;
    }
    out.push({ at: m.index!, text: src.slice(from, end + 1) });
    from = end + 1;
  }
  return out;
}

const named = (text: string) => ({
  // structured("id", ...) (lib/studioClips/analysis.ts) takes the model and the effort of the task it is given:
  // modelFor(task) and TASKS[task].effort inside it, checked per file above.
  model: [...text.matchAll(/modelFor\("([a-z0-9_]+)"\)|structured<[^>]*>\("([a-z0-9_]+)"/g)].map((m) => m[1] ?? m[2]),
  limit: [...text.matchAll(/TASKS\.([a-z0-9_]+)\.maxTokens|taskMaxTokens\("([a-z0-9_]+)"/g)].map((m) => m[1] ?? m[2]),
  effort: [...text.matchAll(/TASKS\.([a-z0-9_]+)\.effort|structured<[^>]*>\("([a-z0-9_]+)"/g)].map((m) => m[1] ?? m[2]),
});

describe("every task's call site uses that task", () => {
  for (const id of TASK_IDS) {
    it(id, () => {
      const t = aiTask(id);
      const file = t.where.split(" ")[0];
      const src = read(file);
      expect(src, `${file} names "${id}"`).toContain(`"${id}"`);
      expect(new RegExp(`modelFor\\("${id}"\\)|modelFor\\((task|id|kind)\\)`).test(src), `${file}: model of ${id}`).toBe(true);
      if (t.wired === "model only") return;
      expect(new RegExp(`TASKS\\.${id}\\.maxTokens|taskMaxTokens\\("${id}"|TASKS\\[(task|id|kind)\\]\\.maxTokens`).test(src), `${file}: max_tokens of ${id}`).toBe(true);
      if (t.effort) expect(new RegExp(`TASKS\\.${id}\\.effort|TASKS\\[(task|id|kind)\\]\\.effort`).test(src), `${file}: effort of ${id}`).toBe(true);
    });
  }

  it("clipper_pick's documented limit and effort are the ones in lib/clipper/socia.ts", () => {
    const src = read("lib/clipper/socia.ts");
    const t = aiTask("clipper_pick");
    expect([t.maxTokens, t.effort, t.wired]).toEqual([6000, "high", "model only"]);
    expect(src).toContain('const model = modelFor("clipper_pick");');
    expect(src).toContain("max_tokens: 6000");
    // effortFor's default effort is "high".
    expect(src).toContain("effortFor(model)");
  });
});

describe("no call to the model picks its own model, effort or limit", () => {
  const callers = [...sources("lib"), ...sources("app"), ...sources("scripts")]
    .filter((f) => !NOT_SWEPT.includes(f))
    .filter((f) => new RegExp(CALL.source).test(read(f)));

  it("finds the callers, cast calls included", () => {
    expect(callers.length).toBeGreaterThan(40);
    for (const f of EXCEPTIONS) expect(callers).toContain(f);
    // `(anthropic.messages.create as any)({` is a call too.
    expect(callers).toContain("lib/discoveryRun.ts");
    expect(callRegions(read("lib/discoveryRun.ts"))).toHaveLength(1);
    // structured(): its 6 callers (readDecision the sixth) and its own model call.
    expect(callRegions(read("lib/studioClips/analysis.ts"))).toHaveLength(7);
  });

  for (const f of callers.filter((x) => !EXCEPTIONS.includes(x))) {
    it(f, () => {
      const src = read(f);
      const found = [
        ...(src.match(/max_tokens:\s*\d/g) ?? []),
        ...(src.match(/max_tokens:\s*(?!TASKS\b)[A-Z_][A-Z0-9_]*\b/g) ?? []),
        ...(src.match(/model:\s*["'`]/g) ?? []),
        ...(src.match(/\b(FAST_MODEL|MODEL|SEARCH_MODEL)\b/g) ?? []),
        ...(src.match(/\bDEFAULT_\w*_MODEL\b/g) ?? []),
        ...(src.match(/modelFor\("(fast|default)"\)/g) ?? []),
        ...(src.match(/\beffort:\s*["'](low|medium|high|xhigh|max)["']/g) ?? []),
        ...(src.match(/effortFor\([^()]*["'](low|medium|high|xhigh|max)["']/g) ?? []),
        // effortFor(model) with no second argument is "high" chosen in the file.
        ...(src.match(/effortFor\(\w+\)/g) ?? []),
      ];
      expect(found, f).toEqual([]);

      // Per call, where the call names its task: one task, and it gives the model, the limit and the effort.
      for (const r of callRegions(src)) {
        const n = named(r.text);
        const ids = new Set([...n.model, ...n.limit, ...n.effort]);
        if (!ids.size) continue;
        const where = `${f} call at ${src.slice(0, r.at).split("\n").length}`;
        expect([...ids], where).toHaveLength(1);
        const [id] = ids;
        expect(n.model, `${where}: model`).toContain(id);
        expect(n.limit, `${where}: max_tokens`).toContain(id);
        if (aiTask(id as (typeof TASK_IDS)[number]).effort) expect(n.effort, `${where}: effort`).toContain(id);
      }
    });
  }
});
