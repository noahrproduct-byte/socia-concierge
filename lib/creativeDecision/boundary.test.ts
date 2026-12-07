// The decision record is imported by the learning and evaluation work, and its types may reach the browser with the
// cut (Edl.decision). Neither file may pull in code that reads a server setting or makes a service client: this walks
// every runtime import from them, the same marks lib/clientBoundary.test.ts uses for client components.

import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const SERVER_MARK = /process\.env\.(?!NEXT_PUBLIC_|NODE_ENV\b)[A-Z_]+|createServiceClient\(|from "node:|from "next\/headers"/;

function resolve(from: string, spec: string): string | null {
  const base = spec.startsWith("@/") ? join(ROOT, spec.slice(2)) : spec.startsWith(".") ? join(ROOT, dirname(from), spec) : null;
  if (!base) return null;
  for (const c of [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")]) if (existsSync(c) && statSync(c).isFile()) return relative(ROOT, c);
  return null;
}
const imports = (file: string): string[] => [...readFileSync(join(ROOT, file), "utf8").matchAll(/^\s*(?:import|export)\s+(?!type\b)[^;]*?from\s+"([^"]+)"/gm)]
  .map((m) => resolve(file, m[1])).filter((x): x is string => Boolean(x));

describe("the decision record's imports", () => {
  for (const start of ["lib/creativeDecision/types.ts", "lib/creativeDecision/record.ts"]) {
    it(`${start} reaches no server-only code`, () => {
      const seen = new Set<string>();
      const todo = [start];
      const leaks: string[] = [];
      while (todo.length) {
        const f = todo.pop()!;
        if (seen.has(f)) continue;
        seen.add(f);
        if (SERVER_MARK.test(readFileSync(join(ROOT, f), "utf8"))) leaks.push(f);
        todo.push(...imports(f));
      }
      expect(seen.size).toBeGreaterThan(1);
      expect(leaks).toEqual([]);
    });
  }
});
