// The registry and the call sites, tied at the source: every task's file asks for that task's model, effort and
// limit, and no call to the model anywhere in lib/ or app/ picks a model, effort or limit of its own (apart from
// the two files that can't use the registry, named below). Reads the files; runs nothing.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";
import { TASK_IDS, aiTask } from "./tasks";

const root = process.cwd();
const read = (f: string) => readFileSync(join(root, f), "utf8");
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The two calls outside the registry: the clipper's pick (lib/clipper/socia.ts, pinned byte for byte by
 * lib/studioClips/keyWordIdentity.test.ts; its model does come from modelFor) and the Editing DNA look (Phase 3).
 */
const EXCEPTIONS = ["lib/clipper/socia.ts", "lib/videoObservations/askModel.ts"];

function sources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(join(root, dir))) {
    const rel = `${dir}/${name}`;
    if (name === "node_modules" || name.startsWith(".") || name.startsWith("__")) continue;
    if (statSync(join(root, rel)).isDirectory()) sources(rel, out);
    else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(rel);
  }
  return out;
}

describe("every task's call site uses that task", () => {
  for (const id of TASK_IDS) {
    it(id, () => {
      const t = aiTask(id);
      const file = t.where.split(" ")[0];
      const src = read(file);
      // The id itself is in the file (a literal, or the value a shared helper is called with).
      expect(src, `${file} names "${id}"`).toContain(`"${id}"`);
      // The model: modelFor with this id, or modelFor with the variable that carries it.
      expect(new RegExp(`modelFor\\("${id}"\\)|modelFor\\((task|id|kind)\\)`).test(src), `${file}: model of ${id}`).toBe(true);
      if (t.wired === "model only") return;
      // The limit and the effort: this task's registry values, by name or through the variable.
      expect(new RegExp(`TASKS\\.${id}\\.maxTokens|taskMaxTokens\\("${id}"|TASKS\\[(task|id|kind)\\]\\.maxTokens`).test(src), `${file}: max_tokens of ${id}`).toBe(true);
      if (t.effort) expect(new RegExp(`TASKS\\.${id}\\.effort|TASKS\\[(task|id|kind)\\]\\.effort`).test(src), `${file}: effort of ${id}`).toBe(true);
    });
  }
});

describe("no call to the model picks its own model, effort or limit", () => {
  const callers = [...sources("lib"), ...sources("app")]
    .filter((f) => f !== "lib/anthropic.ts" && !f.startsWith("lib/ai/"))
    .filter((f) => /messages\.(create|stream)\(|createOnce\(/.test(read(f)));

  it("finds the callers", () => {
    expect(callers.length).toBeGreaterThan(40);
    for (const f of EXCEPTIONS) expect(callers).toContain(f);
  });

  for (const f of callers.filter((x) => !EXCEPTIONS.includes(x))) {
    it(f, () => {
      const src = read(f);
      const found = [
        ...(src.match(/max_tokens:\s*\d/g) ?? []),
        ...(src.match(/model:\s*["'`]/g) ?? []),
        ...(src.match(/\b(FAST_MODEL|MODEL|SEARCH_MODEL)\b/g) ?? []),
        ...(src.match(/modelFor\("(fast|default)"\)/g) ?? []),
        ...(src.match(/effortFor\([^()]*["'](low|medium|high|xhigh|max)["']/g) ?? []),
        // effortFor(model) with no second argument is "high" chosen in the file.
        ...(src.match(/effortFor\(\w+\)/g) ?? []),
      ];
      expect(found, f).toEqual([]);
    });
  }

  it("the two exceptions are still the only ones, and still what they were", () => {
    expect(read("lib/clipper/socia.ts")).toMatch(new RegExp(esc('const model = modelFor("clipper_pick");')));
    expect(read("lib/videoObservations/askModel.ts")).toContain("process.env.ANTHROPIC_MODEL_DNA_LOOK || FAST_MODEL");
  });
});
