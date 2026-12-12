// A stand-in for the studio_clips table, for the transcript reuse tests (lib/studioClips/transcriptReuse.ts). Test-only.
// It understands the few filters those reads use: eq, in, the "card or transcript present" or(), not("id","in",..),
// order by created_at, limit, and update().eq("id").

type Row = Record<string, unknown> & { id: string };

export function fakeClipsTable(seed: Row[] = []) {
  const rows: Row[] = seed.map((r) => ({ ...r }));
  const updates: { id: string; patch: Record<string, unknown> }[] = [];
  function query() {
    const filters: ((r: Row) => boolean)[] = [];
    let desc = false;
    let max = Infinity;
    const q = {
      select() { return q; },
      eq(col: string, v: unknown) { filters.push((r) => r[col] === v); return q; },
      in(col: string, vs: unknown[]) { filters.push((r) => vs.includes(r[col])); return q; },
      or(expr: string) {
        if (expr !== "card.not.is.null,transcript.not.is.null") throw new Error(`unexpected or(${expr})`);
        filters.push((r) => r.card != null || r.transcript != null);
        return q;
      },
      not(col: string, op: string, v: string) {
        if (op !== "in") throw new Error(`unexpected not ${op}`);
        const ids = v.replace(/^\(|\)$/g, "").split(",");
        filters.push((r) => !ids.includes(String(r[col])));
        return q;
      },
      order(_col: string, o: { ascending: boolean }) { desc = !o.ascending; return q; },
      limit(n: number) { max = n; return q; },
      then(resolve: (v: { data: Row[]; error: null }) => unknown) {
        const out = rows.filter((r) => filters.every((f) => f(r))).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)) * (desc ? -1 : 1)).slice(0, max);
        return Promise.resolve({ data: out.map((r) => ({ ...r })), error: null }).then(resolve);
      },
    };
    return q;
  }
  const client = {
    from(table: string) {
      if (table !== "studio_clips") throw new Error(`unexpected table ${table}`);
      return {
        select: () => query(),
        update(patch: Record<string, unknown>) {
          return {
            eq(_col: string, id: string) {
              updates.push({ id, patch });
              const r = rows.find((x) => x.id === id);
              if (r) Object.assign(r, patch);
              return Promise.resolve({ error: null });
            },
          };
        },
      };
    },
  };
  return { client, rows, updates };
}
