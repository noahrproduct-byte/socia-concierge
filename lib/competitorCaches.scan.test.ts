// lib/competitorCaches.ts is the one place the app writes ig_competitor_snapshots, discovered_accounts and
// discovered_content (supabase/competitor-caches-server-only.sql takes the owner's own writes away). This scans every
// source file in app/, components/, lib/ and scripts/ for a write to those tables anywhere else (direct, through a
// wrapper such as scope(x.from("t")).delete(), or a table named by a variable), and fails on one.

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const TABLES = ["ig_competitor_snapshots", "discovered_accounts", "discovered_content"];
const WRITER = "lib/competitorCaches.ts";
const WRITE = /\.(insert|upsert|update|delete)\s*\(/;

function files(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(join(process.cwd(), dir))) {
    const p = join(dir, n);
    if (statSync(join(process.cwd(), p)).isDirectory()) { if (n !== "node_modules") files(p, out); }
    else if (/\.(tsx?|mjs|cjs|js)$/.test(n) && !/\.test(-util)?\./.test(n)) out.push(p);
  }
  return out;
}

/** The rest of the statement a query starts in: to the first ";" outside brackets, or a blank line. */
function statement(src: string, at: number): string {
  let depth = 0;
  for (let i = at; i < src.length; i++) {
    const c = src[i];
    if (c === "(" || c === "[" || c === "{") depth++;
    else if (c === ")" || c === "]" || c === "}") { if (--depth < -2) return src.slice(at, i); }
    else if (c === ";" && depth <= 0) return src.slice(at, i);
    else if (c === "\n" && src[i + 1] === "\n") return src.slice(at, i);
  }
  return src.slice(at);
}

/** Every write to the three tables in a source text: "op table" for each. */
export function cacheWrites(src: string): string[] {
  const out: string[] = [];
  for (const m of src.matchAll(/\.from\(\s*["'`]([a-z_]+)["'`]\s*\)/g)) {
    if (!TABLES.includes(m[1])) continue;
    const w = statement(src, m.index! + m[0].length).match(WRITE);
    if (w) out.push(`${w[1]} ${m[1]}`);
  }
  // A table name held in a variable and written through it.
  if (TABLES.some((t) => new RegExp(`["'\`]${t}["'\`]`).test(src)) && /\.from\(\s*[a-zA-Z_$][\w$]*\s*\)[^;]*?\.(insert|upsert|update|delete)\s*\(/.test(src)) out.push("write to a table named by a variable");
  return out;
}

describe("the competitor caches have one writer", () => {
  it("the scan sees direct writes, writes through a wrapper, and leaves reads alone", () => {
    expect(cacheWrites(`await svc.from("discovered_content").delete().eq("user_id", u);`)).toEqual(["delete discovered_content"]);
    expect(cacheWrites(`let q = scope(ctx.client.from("discovered_accounts")).delete();`)).toEqual(["delete discovered_accounts"]);
    expect(cacheWrites(`await scopeToWorkspace(c.from("ig_competitor_snapshots"), ws)\n  .upsert(row);`)).toEqual(["upsert ig_competitor_snapshots"]);
    expect(cacheWrites(`const t = "discovered_content"; await c.from(t).update({ x: 1 });`)).toEqual(["write to a table named by a variable"]);
    expect(cacheWrites(`const { data } = await scope(c.from("discovered_content").select("*").eq("user_id", u)).order("x");\nawait c.from("plans").update({});`)).toEqual([]);
  });

  it("no write to them outside lib/competitorCaches.ts", () => {
    const found: string[] = [];
    let writerWrites = 0;
    for (const f of [...files("app"), ...files("components"), ...files("lib"), ...files("scripts")]) {
      const writes = cacheWrites(readFileSync(join(process.cwd(), f), "utf8"));
      if (f === WRITER) writerWrites = writes.length;
      else found.push(...writes.map((w) => `${f} ${w}`));
    }
    expect(found).toEqual([]);
    expect(writerWrites).toBe(5);
  });
});
