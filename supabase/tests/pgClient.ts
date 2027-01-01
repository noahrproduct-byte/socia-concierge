// A small Supabase-shaped client over the PGlite test database, so server code
// that takes a Supabase client (lib/editingKnowledge/store.ts, and the studio
// routes' request path in editingKnowledgeMembers.test.ts) runs against the
// real migrations and row policies. Each call runs as one API request would
// (harness.ts asRequest: the role and JWT claims PostgREST sets) and commits.
//
// Requests on one database run one after the other (serial below).
//
// Supports: from(t).select(cols, { count, head }) / insert(row | rows) / upsert(row | rows,
// { onConflict, ignoreDuplicates }) / update(patch) / delete(), then eq, neq,
// gt, gte, lt, lte, in, is, not(col, "is" | "eq" | "in", v), match, order, limit,
// range, select, single, maybeSingle; and rpc. Anything else throws, so a test
// can't pass by silently ignoring a filter.

import { asRequest, type As, type Db } from "./harness";

type Result = { data: unknown; error: { message: string; code?: string } | null; count?: number | null };
type ColType = { array: boolean; json: boolean; udt: string };
type Filter = { col: string; op: "=" | "<>" | ">" | ">=" | "<" | "<=" | "in" | "not in" | "is" | "is not"; value: unknown };

const IDENT = /^[a-z_][a-z0-9_]*$/;
const ident = (s: string) => {
  if (!IDENT.test(s)) throw new Error(`pgClient: unsupported identifier ${s}`);
  return s;
};

// One request at a time per database: a request is a transaction on PGlite's single connection, so two run together
// would interleave their begin, role and commit. Server code reads in parallel (Promise.all); here those reads queue.
const queues = new WeakMap<Db, Promise<unknown>>();
function serial<T>(db: Db, fn: () => Promise<T>): Promise<T> {
  const prev = queues.get(db) ?? Promise.resolve();
  const next = prev.then(fn, fn);
  queues.set(db, next.catch(() => undefined));
  return next;
}

export function pgClient(db: Db, who: As) {
  const types = new Map<string, Map<string, ColType>>();
  const keys = new Map<string, string[]>();
  async function colTypes(table: string): Promise<Map<string, ColType>> {
    if (!types.has(table)) {
      const r = await serial(db, () => db.query<{ column_name: string; data_type: string; udt_name: string }>(
        `select column_name, data_type, udt_name from information_schema.columns where table_schema = 'public' and table_name = $1`, [table]));
      types.set(table, new Map(r.rows.map((c) => [c.column_name, { array: c.data_type === "ARRAY", json: c.udt_name === "jsonb" || c.udt_name === "json", udt: c.udt_name }])));
    }
    return types.get(table)!;
  }
  async function primaryKey(table: string): Promise<string[]> {
    if (!keys.has(table)) {
      const r = await serial(db, () => db.query<{ col: string }>(
        `select a.attname as col from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey)
         where i.indrelid = ('public.' || $1)::regclass and i.indisprimary order by a.attnum`, [table]));
      keys.set(table, r.rows.map((x) => x.col));
    }
    return keys.get(table)!;
  }

  return {
    /** A call to a public function with named arguments that returns one value (PostgREST rpc). */
    async rpc(fn: string, args: Record<string, unknown> = {}): Promise<Result> {
      const names = Object.keys(args).map(ident);
      const call = `public.${ident(fn)}(${names.map((k, i) => `${k} => $${i + 1}`).join(", ")})`;
      try {
        // A function that returns a table (returns table / setof) answers with its rows, as PostgREST does;
        // any other function with its one value.
        const sql = `select (select p.proretset from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = $1 limit 1) as rs`;
        const set = (await serial(db, () => asRequest(db, who, (tx) => tx.query<{ rs: boolean | null }>(sql, [fn]), true))).rows[0]?.rs === true;
        if (set) {
          const r = await serial(db, () => asRequest(db, who, (tx) => tx.query<Record<string, unknown>>(`select * from ${call}`, names.map((k) => args[k] ?? null)), true));
          return { data: r.rows, error: null };
        }
        const r = await serial(db, () => asRequest(db, who, (tx) => tx.query<{ v: unknown }>(`select ${call} as v`, names.map((k) => args[k] ?? null)), true));
        return { data: r.rows[0]?.v ?? null, error: null };
      } catch (e) {
        const err = e as { message: string; code?: string };
        return { data: null, error: { message: err.message, code: err.code } };
      }
    },
    from(table: string) {
      ident(table);
      let op: "select" | "insert" | "upsert" | "update" | "delete" = "select";
      let cols = "*";
      let returning: string | null = null;
      let values: Record<string, unknown> | null = null;
      // Several rows in one insert or upsert (one statement, as PostgREST makes it); every row has the first row's keys.
      let rowsIn: Record<string, unknown>[] | null = null;
      let conflict: { cols: string[] | null; ignore: boolean } = { cols: null, ignore: false };
      const where: Filter[] = [];
      const orders: string[] = [];
      let limit: number | null = null;
      let offset: number | null = null;
      let mode: "many" | "single" | "maybe" = "many";
      let count = false;
      let head = false;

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
        const cond = (f: Filter) => {
          // A value inside a json column, as PostgREST writes it: edl->motionRun->>at.
          const inside = f.col.match(/^([a-z_][a-z0-9_]*)((?:->[A-Za-z_]\w*)*)->>([A-Za-z_]\w*)$/);
          if (inside) {
            if (!ct.get(inside[1])?.json) throw new Error(`pgClient: ${table}.${inside[1]} is not json`);
            const path = `${ident(inside[1])}${inside[2].replace(/->(\w+)/g, "->'$1'")}->>'${inside[3]}'`;
            if (f.op === "is" && f.value === null) return `${path} is null`;
            if (f.op !== "=") throw new Error(`pgClient: ${f.op} on a json value is not supported`);
            params.push(String(f.value));
            return `${path} = $${params.length}`;
          }
          const c = ident(f.col);
          if (!ct.has(c)) throw new Error(`pgClient: ${table}.${c} does not exist`);
          if (f.op === "is" || f.op === "is not") {
            if (f.value !== null && f.value !== true && f.value !== false) throw new Error(`pgClient: is() takes null, true or false`);
            return `${c} ${f.op} ${f.value === null ? "null" : String(f.value)}`;
          }
          if (f.op === "in" || f.op === "not in") {
            const t = ct.get(c)!;
            params.push(f.value);
            return f.op === "in" ? `${c} = any($${params.length}::${t.udt}[])` : `not (${c} = any($${params.length}::${t.udt}[]))`;
          }
          // PGlite hands a time back to the millisecond, PostgREST whole: what was read must still match.
          if (f.op === "=" && f.value instanceof Date) { params.push(f.value.getTime()); return `date_trunc('milliseconds', ${c}) = 'epoch'::timestamptz + $${params.length}::bigint * interval '1 millisecond'`; }
          return `${c} ${f.op} ${param(c, f.value)}`;
        };
        const whereSql = where.length ? ` where ${where.map(cond).join(" and ")}` : "";
        let sql: string;
        if (op === "select") {
          sql = `select ${cols === "*" ? "*" : colList(cols)} from public.${table}${whereSql}`;
          if (orders.length) sql += ` order by ${orders.join(", ")}`;
          if (limit != null) sql += ` limit ${limit}`;
          if (offset != null) sql += ` offset ${offset}`;
        } else if (op === "insert" || op === "upsert") {
          const list = rowsIn ?? [values!];
          const names = Object.keys(list[0]).map(ident);
          sql = `insert into public.${table} (${names.join(", ")}) values ${list.map((row) => `(${names.map((k) => param(k, row[k])).join(", ")})`).join(", ")}`;
          if (op === "upsert") {
            const target = (conflict.cols ?? (await primaryKey(table))).map(ident);
            const rest = names.filter((k) => !target.includes(k));
            sql += ` on conflict (${target.join(", ")}) ` + (conflict.ignore || !rest.length ? "do nothing" : `do update set ${rest.map((k) => `${k} = excluded.${k}`).join(", ")}`);
          }
          if (returning) sql += ` returning ${returning === "*" ? "*" : colList(returning)}`;
        } else if (op === "update") {
          const names = Object.keys(values!).map(ident);
          const set = names.map((k) => `${k} = ${param(k, values![k])}`).join(", ");
          sql = `update public.${table} set ${set}${whereSql}`;
          if (returning) sql += ` returning ${returning === "*" ? "*" : colList(returning)}`;
        } else {
          sql = `delete from public.${table}${whereSql}`;
          if (returning) sql += ` returning ${returning === "*" ? "*" : colList(returning)}`;
        }
        try {
          const r = await serial(db, () => asRequest(db, who, (tx) => tx.query<Record<string, unknown>>(sql, params), true));
          const rows = r.rows;
          if (count) return { data: head ? null : rows, error: null, count: rows.length };
          if (mode === "many") return { data: rows, error: null };
          if (rows.length > 1) return { data: null, error: { message: "more than one row" } };
          if (mode === "single" && rows.length === 0) return { data: null, error: { message: "no rows", code: "PGRST116" } };
          return { data: rows[0] ?? null, error: null };
        } catch (e) {
          const err = e as { message: string; code?: string };
          return { data: null, error: { message: err.message, code: err.code } };
        }
      }

      const filter = (col: string, o: Filter["op"], value: unknown) => { where.push({ col, op: o, value }); return b; };
      const b = {
        select(c = "*", o: { count?: string; head?: boolean } = {}) {
          if (op === "select") cols = c; else returning = c;
          if (o.count) { count = true; head = Boolean(o.head); }
          return b;
        },
        insert(row: Record<string, unknown> | Record<string, unknown>[]) {
          op = "insert";
          if (Array.isArray(row)) { if (!row.length) throw new Error("pgClient: no rows"); rowsIn = row; values = row[0]; } else values = row;
          return b;
        },
        upsert(row: Record<string, unknown> | Record<string, unknown>[], o: { onConflict?: string; ignoreDuplicates?: boolean } = {}) {
          op = "upsert";
          if (Array.isArray(row)) { if (!row.length) throw new Error("pgClient: no rows"); rowsIn = row; values = row[0]; } else values = row;
          conflict = { cols: o.onConflict ? o.onConflict.split(",").map((s) => s.trim()) : null, ignore: Boolean(o.ignoreDuplicates) };
          return b;
        },
        update(patch: Record<string, unknown>) { op = "update"; values = patch; return b; },
        delete() { op = "delete"; return b; },
        eq: (c: string, v: unknown) => filter(c, "=", v),
        neq: (c: string, v: unknown) => filter(c, "<>", v),
        gt: (c: string, v: unknown) => filter(c, ">", v),
        gte: (c: string, v: unknown) => filter(c, ">=", v),
        lt: (c: string, v: unknown) => filter(c, "<", v),
        lte: (c: string, v: unknown) => filter(c, "<=", v),
        in: (c: string, v: unknown[]) => filter(c, "in", v),
        is: (c: string, v: unknown) => filter(c, "is", v),
        not(c: string, o: string, v: unknown) {
          if (o === "is") return filter(c, "is not", v);
          if (o === "eq") return filter(c, "<>", v);
          // PostgREST's list form, "(a,b)".
          if (o === "in" && typeof v === "string" && /^\(.*\)$/.test(v)) return filter(c, "not in", v.slice(1, -1).split(",").map((x) => x.trim()).filter(Boolean));
          throw new Error(`pgClient: unsupported not(${o})`);
        },
        match(m: Record<string, unknown>) { for (const [c, v] of Object.entries(m)) filter(c, "=", v); return b; },
        order(c: string, o: { ascending?: boolean; nullsFirst?: boolean } = {}) {
          orders.push(`${ident(c)} ${o.ascending === false ? "desc" : "asc"}${o.nullsFirst === undefined ? "" : o.nullsFirst ? " nulls first" : " nulls last"}`);
          return b;
        },
        limit(n: number) { limit = Math.max(0, Math.floor(n)); return b; },
        range(from: number, to: number) { offset = Math.max(0, Math.floor(from)); limit = Math.max(0, Math.floor(to) - offset + 1); return b; },
        single() { mode = "single"; return run(); },
        maybeSingle() { mode = "maybe"; return run(); },
        then<T>(ok: (r: Result) => T, bad?: (e: unknown) => T) { return run().then(ok, bad); },
      };
      return b;
    },
  };
}
