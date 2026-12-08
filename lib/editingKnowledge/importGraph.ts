// A small import graph of repository files, for tests (importGraph.test.ts). Pure apart from reading files.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
/** Every repository file a module loads at run time (value imports and re-exports; `import type` left out), with one path to each. */
export function importGraph(entry: string, root = process.cwd()): Map<string, string[]> {
  const seen = new Map<string, string[]>([[entry, [entry]]]);
  const queue = [entry];
  const resolveSpec = (from: string, spec: string): string | null => {
    let base: string;
    if (spec.startsWith("@/")) base = join(root, spec.slice(2));
    else if (spec.startsWith(".")) base = resolve(dirname(join(root, from)), spec);
    else return null;
    for (const c of [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")]) if (existsSync(c) && !c.endsWith("/") && /\.(ts|tsx|js|mjs|json)$/.test(c)) return c.slice(root.length + 1);
    return null;
  };
  while (queue.length) {
    const file = queue.shift()!;
    const src = readFileSync(join(root, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    const specs = [
      ...[...src.matchAll(/^\s*import\s+(?!type\b)[^"';]*?from\s*["']([^"']+)["']/gm)].map((m) => m[1]),
      ...[...src.matchAll(/^\s*import\s*["']([^"']+)["']/gm)].map((m) => m[1]),
      ...[...src.matchAll(/^\s*export\s+(?!type\b)[^"';]*?from\s*["']([^"']+)["']/gm)].map((m) => m[1]),
      ...[...src.matchAll(/\bimport\(\s*["']([^"']+)["']\s*\)/g)].map((m) => m[1]),
    ];
    for (const spec of specs) {
      const f = resolveSpec(file, spec);
      if (f && !seen.has(f)) { seen.set(f, [...seen.get(file)!, f]); queue.push(f); }
    }
  }
  return seen;
}
