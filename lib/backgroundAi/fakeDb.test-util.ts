// A stand-in for the Supabase client in the active-brand rule's tests: every query is recorded with its table,
// operation, filters and payload, and answered by the test's handler. Test-only.
import type { SupabaseClient } from "@supabase/supabase-js";

export type Q = {
  table: string;
  op: "select" | "insert" | "upsert" | "update" | "delete";
  filters: [string, string, unknown][];
  payload?: unknown;
  range?: [number, number];
  limit?: number;
  single: boolean;
};
export type Answer = { data: unknown; error: unknown; count?: number | null };

// The client's own type is far wider than what the code under test uses; the fake stands in for it, with its log.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type FakeDb = SupabaseClient<any, any, any> & { log: Q[] };

export function fakeDb(handler: (q: Q) => Answer | undefined): FakeDb {
  const log: Q[] = [];
  const from = (table: string) => {
    const q: Q = { table, op: "select", filters: [], single: false };
    const run = (): Promise<Answer> => { log.push(q); return Promise.resolve(handler(q) ?? { data: q.single ? null : [], error: null }); };
    const b: Record<string, unknown> = {
      select: () => b,
      insert: (p: unknown) => { q.op = "insert"; q.payload = p; return b; },
      upsert: (p: unknown) => { q.op = "upsert"; q.payload = p; return b; },
      update: (p: unknown) => { q.op = "update"; q.payload = p; return b; },
      delete: () => { q.op = "delete"; return b; },
      order: () => b,
      limit: (n: number) => { q.limit = n; return b; },
      range: (a: number, z: number) => { q.range = [a, z]; return b; },
      maybeSingle: () => { q.single = true; return run(); },
      single: () => { q.single = true; return run(); },
      then: (ok: (a: Answer) => unknown, bad?: (e: unknown) => unknown) => run().then(ok, bad),
    };
    // A three-part filter (`.not(col, op, value)`) keeps its operator and value together.
    for (const f of ["eq", "is", "in", "gte", "lte", "lt", "like", "or", "not"]) b[f] = (col: string, v: unknown, w?: unknown) => { q.filters.push([f, col, w === undefined ? v : [v, w]]); return b; };
    return b;
  };
  return { from, log } as unknown as FakeDb;
}

/** The value a query filtered `col` on with `op` (eq by default). */
export const filterOf = (q: Q, col: string, op = "eq"): unknown => q.filters.find(([f, c]) => f === op && c === col)?.[2];
