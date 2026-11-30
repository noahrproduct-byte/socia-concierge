// A small Supabase-shaped client over the PGlite test database, so server code
// that takes a Supabase client (lib/editingKnowledge/store.ts) runs against the
// real migrations and row policies. Each call runs as one API request would
// (harness.ts asRequest: the role and JWT claims PostgREST sets) and commits.
//
// Supports what the store uses: from(t).select(cols) / insert(row) /
// update(patch) / delete(), then eq, order, limit, select, single, maybeSingle.
// Anything else throws, so a test can't pass by silently ignoring a filter.

import { asRequest, type As, type Db } from "./harness";

type Result = { data: unknown; error: { message: string; code?: string } | null };
type ColType = { array: boolean; json: boolean; udt: string };

const IDENT = /^[a-z_][a-z0-9_]*$/;
const ident = (s: string) => {
  if (!IDENT.test(s)) throw new Error(`pgClient: unsupported identifier ${s}`);
  return s;
};

export function pgClient(db: Db, who: As) {
  const types = new Map<string, Map<string, ColType>>();
  async function colTypes(table: string): Promise<Map<string, ColType>> {
    if (!types.has(table)) {
      const r = await db.query<{ column_name: string; data_type: string; udt_name: string }>(
        `select column_name, data_type, udt_name from information_schema.columns where table_schema = 'public' and table_name = $1`, [table]);
      types.set(table, new Map(r.rows.map((c) => [c.column_name, { array: c.data_type === "ARRAY", json: c.udt_name === "jsonb" || c.udt_name === "json", udt: c.udt_name }])));
    }
    return types.get(table)!;
  }

  return {
    /** A call to a public function with named arguments that returns one value (PostgREST rpc). */
    async rpc(fn: string, args: Record<string, unknown> = {}): Promise<Result> {
      const keys = Object.keys(args).map(ident);
      const sql = `select public.${ident(fn)}(${keys.map((k, i) => `${k} => $${i + 1}`).join(", ")}) as v`;
      try {
        const r = await asRequest(db, who, (tx) => tx.query<{ v: unknown }>(sql, keys.map((k) => args[k] ?? null)), true);
        return { data: r.rows[0]?.v ?? null, error: null };
      } catch (e) {
        const err = e as { message: string; code?: string };
        return { data: null, error: { message: err.message, code: err.code } };
      }
    },
    from(table: string) {
      ident(table);
      let op: "select" | "insert" | "update" | "delete" = "select";
      let cols = "*";
      let returning: string | null = null;
      let values: Record<string, unknown> | null = null;
      const where: [string, unknown][] = [];
      const orders: string[] = [];
      let limit: number | null = null;
      let mode: "many" | "single" | "maybe" = "many";

      const colList = (s: string) => s.split(",").map((c) => ident(c.trim())).join(", ");

      async function run(): Promise<Result> {
        const ct = await colTypes(table);
        const params: unknown[] = [];
        const param = (col: string, v: unknown) => {
          const t = ct.get(col);
          if (!t) throw new Error(`pgClient: ${table}.${col} does not exist`);
          if (v === null || v === undefined) { params.push(null); return `$${params.length}`; }
          if (t.json) { params.push(JSON.stringify(v)); return `$${params.length}::jsonb`; }
          if (t.array) { params.push(v); return `$${params.length}::${t.udt.slice(1)}[]`; }
          params.push(v);
          return `$${params.length}::${t.udt}`;
        };
        const whereSql = where.length ? ` where ${where.map(([c, v]) => `${ident(c)} = ${param(c, v)}`).join(" and ")}` : "";
        let sql: string;
        if (op === "select") {
          sql = `select ${cols === "*" ? "*" : colList(cols)} from public.${table}${whereSql}`;
          if (orders.length) sql += ` order by ${orders.join(", ")}`;
          if (limit != null) sql += ` limit ${limit}`;
        } else if (op === "insert") {
          const keys = Object.keys(values!).map(ident);
          sql = `insert into public.${table} (${keys.join(", ")}) values (${keys.map((k) => param(k, values![k])).join(", ")})`;
          if (returning) sql += ` returning ${returning === "*" ? "*" : colList(returning)}`;
        } else if (op === "update") {
          const keys = Object.keys(values!).map(ident);
          const set = keys.map((k) => `${k} = ${param(k, values![k])}`).join(", ");
          sql = `update public.${table} set ${set}${whereSql}`;
          if (returning) sql += ` returning ${returning === "*" ? "*" : colList(returning)}`;
        } else {
          sql = `delete from public.${table}${whereSql}`;
          if (returning) sql += ` returning ${returning === "*" ? "*" : colList(returning)}`;
        }
        try {
          const r = await asRequest(db, who, (tx) => tx.query<Record<string, unknown>>(sql, params), true);
          const rows = r.rows;
          if (mode === "many") return { data: rows, error: null };
          if (rows.length > 1) return { data: null, error: { message: "more than one row" } };
          if (mode === "single" && rows.length === 0) return { data: null, error: { message: "no rows", code: "PGRST116" } };
          return { data: rows[0] ?? null, error: null };
        } catch (e) {
          const err = e as { message: string; code?: string };
          return { data: null, error: { message: err.message, code: err.code } };
        }
      }

      const b = {
        select(c = "*") {
          if (op === "select") cols = c; else returning = c;
          return b;
        },
        insert(row: Record<string, unknown>) {
          if (Array.isArray(row)) throw new Error("pgClient: one row per insert");
          op = "insert"; values = row; return b;
        },
        update(patch: Record<string, unknown>) { op = "update"; values = patch; return b; },
        delete() { op = "delete"; return b; },
        eq(c: string, v: unknown) { where.push([c, v]); return b; },
        order(c: string, o: { ascending?: boolean } = {}) { orders.push(`${ident(c)} ${o.ascending === false ? "desc" : "asc"}`); return b; },
        limit(n: number) { limit = Math.max(0, Math.floor(n)); return b; },
        single() { mode = "single"; return run(); },
        maybeSingle() { mode = "maybe"; return run(); },
        then<T>(ok: (r: Result) => T, bad?: (e: unknown) => T) { return run().then(ok, bad); },
      };
      return b;
    },
  };
}
