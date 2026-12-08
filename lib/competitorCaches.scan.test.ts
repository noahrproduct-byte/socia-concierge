// lib/competitorCaches.ts is the one place the app writes ig_competitor_snapshots, discovered_accounts and
// discovered_content (supabase/competitor-caches-server-only.sql takes the owner's own writes away). This scans every
// app, component and lib source file for a write to those tables anywhere else, and fails on one.

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const TABLES = ["ig_competitor_snapshots", "discovered_accounts", "discovered_content"];
const WRITER = "lib/competitorCaches.ts";

function files(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(join(process.cwd(), dir))) {
    const p = join(dir, n);
    if (statSync(join(process.cwd(), p)).isDirectory()) files(p, out);
    else if (/\.tsx?$/.test(n) && !/\.test(-util)?\./.test(n)) out.push(p);
  }
  return out;
}

describe("the competitor caches have one writer", () => {
  it("no write to them outside lib/competitorCaches.ts", () => {
    const found: string[] = [];
    let writerWrites = 0;
    for (const f of [...files("app"), ...files("components"), ...files("lib")]) {
      const src = readFileSync(join(process.cwd(), f), "utf8");
      for (const m of src.matchAll(/\.from\(\s*["'`]([a-z_]+)["'`]\s*\)\s*\.(insert|upsert|update|delete)\(/g)) {
        if (!TABLES.includes(m[1])) continue;
        if (f === WRITER) writerWrites++;
        else found.push(`${f} ${m[2]} ${m[1]}`);
      }
      // A table name held in a variable and written through it would slip past the pattern above.
      if (f !== WRITER && TABLES.some((t) => new RegExp(`["'\`]${t}["'\`]`).test(src)) && /\.from\(\s*[a-zA-Z_$][\w$]*\s*\)\s*\.(insert|upsert|update|delete)\(/.test(src)) found.push(`${f} writes a table named by a variable`);
    }
    expect(found).toEqual([]);
    expect(writerWrites).toBe(5);
  });
});
