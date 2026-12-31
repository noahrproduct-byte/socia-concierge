// A small database in memory for tests that follow an account through several tables: rows are filtered, sorted and
// paged as asked, and socia_credit_grant works as in supabase/credits-monthly.sql (fill the month up to an amount,
// never take away). Nothing is sent anywhere.
type Row = Record<string, unknown>;
export type Tables = Record<string, Row[]>;

export function fakeTables(tables: Tables, x: { /** tables that can't be read */ down?: string[] } = {}) {
  const from = (name: string) => {
    const rows = (tables[name] ??= []);
    const tests: ((r: Row) => boolean)[] = [];
    let sort: { k: string; up: boolean } | null = null;
    let patch: Row | null = null;
    const answer = () => {
      if (x.down?.includes(name)) return { data: null, error: { message: `${name} is down` } };
      const found = rows.filter((r) => tests.every((t) => t(r)));
      if (patch) { for (const r of found) Object.assign(r, patch); return { data: null, error: null }; }
      const by = sort;
      if (by) found.sort((a, b) => (String(a[by.k]) < String(b[by.k]) ? -1 : 1) * (by.up ? 1 : -1));
      return { data: found, error: null };
    };
    const cut = (a: number, b: number) => { const r = answer(); return { ...r, data: r.data?.slice(a, b) ?? null }; };
    const q = {
      select: () => q,
      update: (p: Row) => { patch = p; return q; },
      insert: async (r: Row) => { rows.push({ ...r }); return { error: null }; },
      eq: (k: string, v: unknown) => { tests.push((r) => r[k] === v); return q; },
      in: (k: string, v: unknown[]) => { tests.push((r) => v.includes(r[k])); return q; },
      gte: (k: string, v: string) => { tests.push((r) => Date.parse(String(r[k])) >= Date.parse(v)); return q; },
      lt: (k: string, v: string) => { tests.push((r) => Date.parse(String(r[k])) < Date.parse(v)); return q; },
      order: (k: string, by?: { ascending?: boolean }) => { sort = { k, up: by?.ascending !== false }; return q; },
      limit: async (n: number) => cut(0, n),
      // PostgREST gives at most 1,000 rows a request, whatever is asked.
      range: async (a: number, b: number) => cut(a, Math.min(b + 1, a + 1000)),
      maybeSingle: async () => { const r = cut(0, 1); return { ...r, data: r.data?.[0] ?? null }; },
      then: (ok: (v: unknown) => unknown) => Promise.resolve(answer()).then(ok),
    };
    return q;
  };
  const ledger = () => (tables.credit_ledger ??= []);
  const balance = (user: string) => ledger().filter((r) => r.user_id === user).reduce((n, r) => n + Number(r.amount), 0);
  const rpc = async (fn: string, a: { p_user: string; p_amount: number; p_month: string }) => {
    if (fn !== "socia_credit_grant") return { data: null, error: { message: `no ${fn}` } };
    const granted = ledger().filter((r) => r.user_id === a.p_user && r.kind === "grant" && r.month === a.p_month).reduce((n, r) => n + Number(r.amount), 0);
    if (a.p_amount > granted) ledger().push({ user_id: a.p_user, kind: "grant", amount: a.p_amount - granted, month: a.p_month, created_at: new Date().toISOString() });
    return { data: balance(a.p_user), error: null };
  };
  return { svc: { from, rpc } as unknown as import("@supabase/supabase-js").SupabaseClient, tables, balance };
}
